import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { before, beforeEach, it, mock } from "node:test";
import { fakeDb, freshState, type FakeDbState } from "./fake-db";

let state: FakeDbState = freshState();
let collectOpsStatus: typeof import("./collect").collectOpsStatus;
let opsStatusBodySchema: typeof import("./schema").opsStatusBodySchema;
let EXPECTED_SETTINGS: typeof import("./schema").EXPECTED_SETTINGS;
let OPS_CRON_JOBS: typeof import("./schema").OPS_CRON_JOBS;

const MIGRATIONS = readdirSync(path.join(process.cwd(), "prisma/migrations"))
  .filter((name) => /^\d{14}_/.test(name)).sort();
const PLANTED_EMAIL = "planted.person@example.com";
const PLANTED_CUID = "cjld2cjxh0000qzrmn831i7rn";
// Built from parts so a secret scanner does not read the fake as a real connection string.
const PLANTED_URL = ["postgresql://vq_admin", "s3cret@db.internal.example:5432/postgres"].join(":");

before(async () => {
  mock.module("@/lib/db", { namedExports: { prismaAdmin: new Proxy({}, { get: (_t, key) => Reflect.get(fakeDb(state), key) }) } });
  mock.module("@/lib/sage-availability", { namedExports: { getSageAvailability: async () => ({ connected: true, checkedAt: "x" }) } });
  mock.module("@/lib/logger", { namedExports: { logger: { error() {}, warn() {}, info() {} } } });
  ({ collectOpsStatus } = await import("./collect"));
  ({ opsStatusBodySchema, EXPECTED_SETTINGS, OPS_CRON_JOBS } = await import("./schema"));
});
beforeEach(() => { state = freshState(); });

function allSet(): NodeJS.ProcessEnv {
  return { NODE_ENV: "test", ...Object.fromEntries(EXPECTED_SETTINGS.map((name) => [name, "set"])) };
}

it("the job list matches the cron health check's expected jobs", async () => {
  const { EXPECTED_CRON_JOBS } = await import("../../../scripts/lib/cron-health.mjs");
  assert.deepEqual([...OPS_CRON_JOBS], [...EXPECTED_CRON_JOBS]);
});

it("counts applied, pending and failed migrations against the migrations folder", async () => {
  state.ledger = [
    ...MIGRATIONS.slice(0, -2).map((name) => ({ name, finished: true })),
    { name: MIGRATIONS.at(-2)!, finished: false },
  ];
  const status = await collectOpsStatus({ env: allSet(), commit: "abc1234" });
  assert.equal(status.migrations.applied, MIGRATIONS.length - 2);
  assert.equal(status.migrations.failed, 1);
  assert.equal(status.migrations.pending, 2);
  assert.equal(status.migrations.newestApplied, MIGRATIONS.at(-3));
  assert.equal(status.migrations.state, "failed");
});

it("reads the ledger from public when that is where it lives", async () => {
  state.ledgerIn = "public";
  state.ledger = MIGRATIONS.map((name) => ({ name, finished: true }));
  const status = await collectOpsStatus({ env: allSet(), commit: null });
  assert.equal(status.migrations.state, "ok");
  assert.equal(status.migrations.pending, 0);
});

it("reports pending as unknown when the shipped migrations folder cannot be found", async () => {
  state.ledger = [...MIGRATIONS.slice(0, 3).map((name) => ({ name, finished: true })), { name: PLANTED_EMAIL, finished: true }];
  const home = process.cwd();
  const empty = mkdtempSync(path.join(tmpdir(), "ops-status-"));
  try {
    process.chdir(empty);
    const { migrations } = await collectOpsStatus({ env: allSet(), commit: null });
    assert.deepEqual(migrations, { state: "ok", applied: 4, pending: null, failed: 0, newestApplied: MIGRATIONS[2] });
  } finally {
    process.chdir(home);
    rmSync(empty, { recursive: true, force: true });
  }
});

it("reports each expected job's last run and result, and never-run jobs", async () => {
  state.cronJobs = [{ jobname: "job-processor", active: true }, { jobname: "alert-sync", active: false }];
  state.latestRuns = [{ jobname: "job-processor", status: "succeeded", start_time: new Date("2026-12-01T10:00:00Z") },
    { jobname: "alert-sync", status: "failed", start_time: new Date("2026-12-01T09:00:00Z") }];
  const { scheduledJobs } = await collectOpsStatus({ env: allSet(), commit: null });
  assert.equal(scheduledJobs.state, "ok");
  assert.equal(scheduledJobs.jobs.length, OPS_CRON_JOBS.length);
  const byName = new Map(scheduledJobs.jobs.map((job) => [job.name, job]));
  assert.deepEqual(byName.get("job-processor"), { name: "job-processor", registered: true, active: true, lastRunAt: "2026-12-01T10:00:00.000Z", lastResult: "succeeded" });
  assert.equal(byName.get("alert-sync")?.lastResult, "failed");
  assert.deepEqual(byName.get("daily-coaching"), { name: "daily-coaching", registered: false, active: null, lastRunAt: null, lastResult: "never" });
});

it("counts the queue, dead letters, Sage and missing settings by name", async () => {
  state.counts = { pending: 4, processing: 1, failed: 3 };
  state.openFailedExtractions = 2;
  const env = { ...allSet(), CRON_SECRET: "", JWT_SECRET: undefined };
  const status = await collectOpsStatus({ env, commit: null });
  assert.deepEqual(status.queue, { state: "ok", pending: 4, processing: 1 });
  assert.deepEqual(status.deadLetters, { state: "ok", failedJobs: 3, openFailedExtractions: 2 });
  assert.deepEqual(status.sage, { connected: true });
  assert.deepEqual([...status.settings.missing].sort(), ["CRON_SECRET", "JWT_SECRET"]);
});

it("a failing read reports unavailable instead of an error text", async () => {
  state.cronFails = true;
  state.failCounts = true;
  state.ledgerIn = "none";
  const status = await collectOpsStatus({ env: allSet(), commit: null });
  assert.equal(status.scheduledJobs.state, "unavailable");
  assert.deepEqual(status.queue, { state: "unavailable", pending: null, processing: null });
  assert.equal(status.migrations.state, "unavailable");
  assert.ok(opsStatusBodySchema.safeParse({ success: true, data: status, error: null }).success);
});

it("planted personal values and connection strings never reach the body", async () => {
  state.ledger = [{ name: PLANTED_EMAIL, finished: true }, { name: `20990101000000_${PLANTED_CUID}x`, finished: true }];
  state.cronJobs = [{ jobname: PLANTED_EMAIL, active: true }, { jobname: "job-processor", active: true }];
  state.latestRuns = [{ jobname: "job-processor", status: PLANTED_URL, start_time: new Date(), return_message: PLANTED_URL },
    { jobname: PLANTED_CUID, status: "succeeded", start_time: new Date() }];
  const env = { ...allSet(), [PLANTED_EMAIL]: "", OPS_EXTRA: PLANTED_URL };
  const status = await collectOpsStatus({ env, commit: PLANTED_CUID });
  const text = JSON.stringify({ success: true, data: status, error: null });
  for (const planted of [PLANTED_EMAIL, PLANTED_CUID, PLANTED_URL, "s3cret", "db.internal"]) {
    assert.ok(!text.includes(planted), `body leaked ${planted}`);
  }
  assert.ok(opsStatusBodySchema.safeParse(JSON.parse(text)).success);
});

it("the schema refuses an unknown key at every level", () => {
  const good = { success: true, error: null, data: {
    commit: "abc1234", checkedAt: "2026-12-01T00:00:00.000Z",
    migrations: { state: "ok", applied: 1, pending: 0, failed: 0, newestApplied: "20260101000000_init" },
    scheduledJobs: { state: "ok", jobs: [{ name: "job-processor", registered: true, active: true, lastRunAt: null, lastResult: "never" }] },
    queue: { state: "ok", pending: 0, processing: 0 },
    deadLetters: { state: "ok", failedJobs: 0, openFailedExtractions: 0 },
    sage: { connected: true },
    settings: { missing: ["SENTRY_DSN"] },
  } };
  assert.ok(opsStatusBodySchema.safeParse(good).success);
  const variants: Array<[string, (b: typeof good) => unknown]> = [
    ["top", (b) => ({ ...b, extra: 1 })],
    ["data", (b) => ({ ...b, data: { ...b.data, host: "h" } })],
    ["migrations", (b) => ({ ...b, data: { ...b.data, migrations: { ...b.data.migrations, note: "x" } } })],
    ["job", (b) => ({ ...b, data: { ...b.data, scheduledJobs: { state: "ok", jobs: [{ ...b.data.scheduledJobs.jobs[0], message: "x" }] } } })],
    ["job name", (b) => ({ ...b, data: { ...b.data, scheduledJobs: { state: "ok", jobs: [{ ...b.data.scheduledJobs.jobs[0], name: PLANTED_EMAIL }] } } })],
    ["setting name", (b) => ({ ...b, data: { ...b.data, settings: { missing: [PLANTED_URL] } } })],
    ["migration name", (b) => ({ ...b, data: { ...b.data, migrations: { ...b.data.migrations, newestApplied: PLANTED_EMAIL } } })],
    ["commit", (b) => ({ ...b, data: { ...b.data, commit: PLANTED_CUID } })],
    ["error text", (b) => ({ ...b, error: "anything" })],
  ];
  for (const [label, change] of variants) {
    assert.equal(opsStatusBodySchema.safeParse(change(good)).success, false, `${label} should be refused`);
  }
});
