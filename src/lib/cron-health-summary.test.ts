/**
 * MON2: the nightly check reads one summary function, monitoring.cron_health(),
 * through a role that can call it and nothing else. These cases run the
 * check's query path over a fake client: what it asks the database for, how
 * the function's rows become the verdict's input, and that nothing it prints
 * names a host or a database (Actions logs on this repository are public).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CronUnavailableError,
  EXPECTED_CRON_JOBS,
  HEALTH_SUMMARY_FUNCTION,
  describeCheckError,
  evaluateCronHealth,
  fetchHealthSummary,
  formatCronHealthReport,
  fromHealthSummaryRows,
} from "../../scripts/lib/cron-health.mjs";

type Row = Record<string, unknown>;

const EMPTY = {
  schedule: null,
  active: null,
  last_status: null,
  last_start: null,
  last_message: null,
  row_count: null,
  latest_at: null,
  oldest_at: null,
};

function jobRow(name: string, overrides: Row = {}): Row {
  return {
    ...EMPTY,
    section: "cron_job",
    name,
    schedule: "0 * * * *",
    active: true,
    last_status: "succeeded",
    last_start: new Date("2026-12-01T10:00:00Z"),
    last_message: "1 row",
    ...overrides,
  };
}

const httpRow = (name: string, count: number, latest: string): Row => ({
  ...EMPTY,
  section: "http",
  name,
  row_count: BigInt(count),
  latest_at: new Date(latest),
});

const queueRow = (name: string, count: number, oldest: string | null = null): Row => ({
  ...EMPTY,
  section: "queue",
  name,
  row_count: BigInt(count),
  oldest_at: oldest ? new Date(oldest) : null,
});

function healthyRows(): Row[] {
  return [
    ...EXPECTED_CRON_JOBS.map((name: string) => jobRow(name)),
    httpRow("200", 48, "2026-12-01T10:30:00Z"),
    queueRow("completed", 4210),
    queueRow("pending", 3, "2026-12-01T09:00:00Z"),
  ];
}

/** A client with only $queryRaw, recording the SQL text of every call. */
function fakeClient(responses: Row[][]) {
  const queries: string[] = [];
  let call = 0;
  return {
    queries,
    $queryRaw(strings: TemplateStringsArray, ...values: unknown[]) {
      queries.push(strings.join("?"));
      assert.deepEqual(values, [], "the check passes no value to the database");
      return Promise.resolve(responses[call++] ?? []);
    },
  };
}

describe("fetchHealthSummary", () => {
  it("calls only monitoring.cron_health() and the current role, with no parameters", async () => {
    const client = fakeClient([[{ role: "vq_cron_monitor" }], healthyRows()]);
    const summary = await fetchHealthSummary(client);
    assert.equal(summary.role, "vq_cron_monitor");
    assert.equal(client.queries.length, 2);
    assert.match(client.queries[1], /FROM monitoring\.cron_health\(\)/);
    assert.equal(HEALTH_SUMMARY_FUNCTION, "monitoring.cron_health()");
    for (const sql of client.queries) {
      assert.doesNotMatch(sql, /cron\.job|net\._http_response|BackgroundJob|visionquest/i);
    }
  });

  it("turns a healthy summary into an OK verdict", async () => {
    const client = fakeClient([[{ role: "vq_cron_monitor" }], healthyRows()]);
    const { evaluation, backgroundJobs } = await fetchHealthSummary(client);
    assert.equal(evaluation.ok, true, evaluation.problems.join("; "));
    assert.deepEqual(evaluation.httpResponses, { available: true, windowHours: 6, total: 48, failed: 0 });
    assert.deepEqual(backgroundJobs.countsByStatus, [
      { status: "completed", count: 4210 },
      { status: "pending", count: 3 },
    ]);
    assert.ok(backgroundJobs.oldestPendingCreatedAt instanceof Date);
    assert.equal(backgroundJobs.oldestPendingCreatedAt.toISOString(), "2026-12-01T09:00:00.000Z");
  });
});

describe("fromHealthSummaryRows", () => {
  it("reports a failed last run with the message the function allowed through", () => {
    const rows = healthyRows().map((row) =>
      row.name === "daily-coaching" ? { ...row, last_status: "failed", last_message: "error, text withheld" } : row,
    );
    const evaluation = evaluateCronHealth(fromHealthSummaryRows(rows));
    assert.deepEqual(evaluation.problems, [
      "daily-coaching: latest run failed at 2026-12-01T10:00:00.000Z: error, text withheld",
    ]);
  });

  it("treats a job with no run as never run", () => {
    const rows = healthyRows().map((row) =>
      row.name === "alert-sync" ? { ...row, last_status: null, last_start: null, last_message: null } : row,
    );
    const evaluation = evaluateCronHealth(fromHealthSummaryRows(rows));
    assert.deepEqual(evaluation.problems, ["alert-sync: never run"]);
  });

  it("counts failed HTTP outcomes from grouped rows the same way the row path does", () => {
    const rows = [
      ...healthyRows().filter((row) => row.section !== "http"),
      httpRow("200", 40, "2026-12-01T10:30:00Z"),
      httpRow("500", 2, "2026-12-01T10:45:00Z"),
      httpRow("timed_out", 1, "2026-12-01T10:10:00Z"),
      httpRow("error", 1, "2026-12-01T09:10:00Z"),
      httpRow("no_status", 1, "2026-12-01T10:50:00Z"),
    ];
    const evaluation = evaluateCronHealth(fromHealthSummaryRows(rows));
    assert.deepEqual(evaluation.httpResponses, { available: true, windowHours: 6, total: 45, failed: 4 });
    assert.deepEqual(evaluation.problems, [
      "net._http_response: 4 of 45 responses in the last 6h failed: status 500 x2, timed_out x1, error x1; latest failure 2026-12-01T10:45:00.000Z",
    ]);
  });

  it("reports net._http_response as unavailable when the function says so, without failing", () => {
    const rows = [
      ...healthyRows().filter((row) => row.section !== "http"),
      { ...EMPTY, section: "http_unavailable", name: "net._http_response is absent" },
    ];
    const evaluation = evaluateCronHealth(fromHealthSummaryRows(rows));
    assert.equal(evaluation.ok, true);
    assert.deepEqual(evaluation.httpResponses, { available: false, reason: "net._http_response is absent" });
  });

  // Review of PR #312: the first version mapped this row to twelve "missing
  // from cron.job" failures and exit 1. That was the regression: before MON2 a
  // database without pg_cron made the check exit 2, "did not run".
  it("says the check did not run when pg_cron is absent or unreadable, instead of failing twelve jobs", async () => {
    const rows = [{ ...EMPTY, section: "cron_unavailable", name: "cron.job is absent or unreadable" }, queueRow("pending", 0)];
    assert.throws(() => fromHealthSummaryRows(rows), (error: unknown) => {
      assert.ok(error instanceof CronUnavailableError);
      assert.equal(error.message, "pg_cron is not readable: cron.job is absent or unreadable");
      return true;
    });
    const client = fakeClient([[{ role: "vq_cron_monitor" }], rows]);
    await assert.rejects(fetchHealthSummary(client), CronUnavailableError);
  });

  it("reports a job whose newest run failed before it started (no start time)", () => {
    const rows = healthyRows().map((row) =>
      row.name === "job-processor"
        ? { ...row, last_status: "failed", last_start: null, last_message: "job startup timeout" }
        : row,
    );
    const evaluation = evaluateCronHealth(fromHealthSummaryRows(rows));
    assert.deepEqual(evaluation.problems, ["job-processor: latest run failed at unknown: job startup timeout"]);
  });

  it("refuses a row from a section it does not know", () => {
    assert.throws(() => fromHealthSummaryRows([{ ...EMPTY, section: "student", name: "x" }]), /unknown section/);
  });
});

describe("nothing printed names a host or a database", () => {
  // Built from parts so no secret scanner reads a connection string here.
  const FAKE_PASSWORD = ["hun", "ter", "2"].join("");
  const URL_UNDER_TEST = ["postgresql://vq_cron_monitor.projref:", FAKE_PASSWORD, "@aws-0-us-east-1.pooler.supabase.com:6543/postgres"].join("");

  it("the report header carries the time and the role only", () => {
    const evaluation = evaluateCronHealth(fromHealthSummaryRows(healthyRows()));
    const lines = formatCronHealthReport({
      evaluation,
      backgroundJobs: { countsByStatus: [], oldestPendingCreatedAt: null },
      connection: { role: "vq_cron_monitor" },
      generatedAt: "2026-12-01T12:00:00.000Z",
    });
    assert.equal(lines[0], "cron-health-check 2026-12-01T12:00:00.000Z role=vq_cron_monitor");
    const text = lines.join("\n");
    assert.doesNotMatch(text, /supabase|pooler|postgres\b|localhost|5432|6543/);
  });

  it("a connection error loses the host, port, database, user and password", () => {
    const error = new Error(
      "Can't reach database server at `aws-0-us-east-1.pooler.supabase.com:6543`\n\nPlease make sure your database server is running at `aws-0-us-east-1.pooler.supabase.com:6543`.",
    );
    const line = describeCheckError(error, URL_UNDER_TEST);
    assert.doesNotMatch(line, /aws-0|supabase|6543|hunter2|projref/);
    assert.match(line, /Can't reach database server/);
  });

  it("a Postgres message keeps its text with the database name removed", () => {
    const error = new Error(
      'Invalid `prisma.$queryRaw()` invocation:\n\nRaw query failed. Code: `42883`. Message: `function monitoring.cron_health() does not exist in database "postgres"`',
    );
    const line = describeCheckError(error, URL_UNDER_TEST);
    assert.match(line, /function monitoring\.cron_health\(\) does not exist/);
    assert.doesNotMatch(line, /"postgres"/);
  });
});

describe("describeCheckError withholds every part of where the database is", () => {
  const REF = "abcdefghijklmnopqrst";
  const EDGY_PASSWORD = ["!", "Zq9", "x#"].join("");
  const url = ["postgresql://vq_cron_monitor.", REF, ":", encodeURIComponent(EDGY_PASSWORD), "@aws-0-us-east-1.pooler.supabase.com:5432/postgres"].join("");
  const clean = (message: string) => describeCheckError(new Error(message), url);

  it("removes a password that starts and ends with a non-word character", () => {
    const line = clean(`password authentication failed: ${EDGY_PASSWORD}`);
    assert.ok(!line.includes(EDGY_PASSWORD), line);
  });

  it("removes the bare project ref", () => {
    const line = clean(`FATAL: Tenant or user not found (${REF})`);
    assert.ok(!line.includes(REF), line);
  });

  it("removes IPv4 and IPv6 addresses", () => {
    assert.doesNotMatch(clean("connect ECONNREFUSED 10.1.2.3:5432"), /10\.1\.2\.3/);
    assert.doesNotMatch(clean("connect ENETUNREACH 2600:1f18:abcd::1:5432"), /2600|1f18|abcd/);
  });

  it("removes any supabase.co or supabase.com host, not only the one in the URL", () => {
    const line = clean(`getaddrinfo ENOTFOUND db.${REF}.supabase.co`);
    assert.doesNotMatch(line, /supabase|db\./);
    assert.doesNotMatch(clean("connect to other-thing.pooler.supabase.com failed"), /supabase/);
    assert.match(line, /ENOTFOUND/);
  });
});
