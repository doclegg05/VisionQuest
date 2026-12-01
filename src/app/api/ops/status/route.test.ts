import assert from "node:assert/strict";
import { after, before, beforeEach, it, mock } from "node:test";
import { fakeDb, freshState, type FakeDbState } from "@/lib/ops-status/fake-db";

// Real path: the route, its token check, the rate limiter and the collector
// all run; only the database, Sage's network probe and the logger are faked.
const TOKEN = "a".repeat(64);
let state: FakeDbState = freshState();
const logs: Array<{ level: string; message: string; context: unknown }> = [];
/** Every log line in this file, never reset: the once-per-process alert is counted here. */
const allLogs: typeof logs = [];
let GET: typeof import("./route").GET;
let opsStatusBodySchema: typeof import("@/lib/ops-status/schema").opsStatusBodySchema;
const savedToken = process.env.OPS_READ_TOKEN;

before(async () => {
  mock.module("@/lib/db", { namedExports: { prismaAdmin: new Proxy({}, { get: (_t, key) => Reflect.get(fakeDb(state), key) }) } });
  mock.module("@/lib/sage-availability", { namedExports: { getSageAvailability: async () => ({ connected: false, checkedAt: "x" }) } });
  const record = (level: string) => (message: string, context: unknown) => { logs.push({ level, message, context }); allLogs.push({ level, message, context }); };
  mock.module("@/lib/logger", { namedExports: { logger: { error: record("error"), warn: record("warn"), info: record("info") } } });
  ({ GET } = await import("./route"));
  ({ opsStatusBodySchema } = await import("@/lib/ops-status/schema"));
});
after(() => { if (savedToken === undefined) delete process.env.OPS_READ_TOKEN; else process.env.OPS_READ_TOKEN = savedToken; });
beforeEach(() => { state = freshState(); logs.length = 0; process.env.OPS_READ_TOKEN = TOKEN; });

function request(authorization?: string): Request {
  const headers = new Headers({ "x-forwarded-for": "203.0.113.9" });
  if (authorization !== undefined) headers.set("authorization", authorization);
  return new Request("https://visionquest.test/api/ops/status", { headers });
}

async function expectUnauthorized(res: Response) {
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { success: false, data: null, error: "Unauthorized" });
}

it("answers 401 with no authorization header", async () => {
  await expectUnauthorized(await GET(request()));
});

it("answers 401 to a wrong token of the same length, and logs it without the token", async () => {
  const wrong = "f".repeat(64);
  await expectUnauthorized(await GET(request(`Bearer ${wrong}`)));
  assert.equal(logs.length, 1);
  assert.ok(!JSON.stringify(logs).includes(wrong));
  assert.ok(!JSON.stringify(logs).includes(TOKEN));
});

it("answers 401 to a wrong token of a different length", async () => {
  await expectUnauthorized(await GET(request(`Bearer ${TOKEN.slice(0, 20)}`)));
  await expectUnauthorized(await GET(request(`Bearer ${TOKEN}0`)));
});

it("answers a plain 401, never open, when the token is unset or not 64 hex characters", async () => {
  for (const configured of [undefined, "", "short", "g".repeat(64), "a".repeat(63)]) {
    state.rateCount = 0;
    if (configured === undefined) delete process.env.OPS_READ_TOKEN; else process.env.OPS_READ_TOKEN = configured;
    for (const header of [undefined, "Bearer ", `Bearer ${configured ?? ""}`, `Bearer ${TOKEN}`]) {
      await expectUnauthorized(await GET(request(header)));
    }
  }
});

it("logs the unconfigured alert at most once per process, and no per-call line for it", async () => {
  delete process.env.OPS_READ_TOKEN;
  for (let call = 0; call < 3; call += 1) await GET(request(`Bearer ${TOKEN}`));
  const alerts = allLogs.filter((entry) => JSON.stringify(entry.context).includes("ops_token_unconfigured"));
  assert.equal(alerts.length, 1, `alert logged ${alerts.length} times in this process`);
  assert.equal(logs.filter((entry) => entry.level !== "error").length, 0);
});

it("answers 503 only when the rate limiter itself is down", async () => {
  state.rateFails = true;
  const res = await GET(request(`Bearer ${TOKEN}`));
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { success: false, data: null, error: "Unavailable" });
});

it("answers 200 with a body the strict schema accepts for the right token", async () => {
  state.counts = { pending: 2, processing: 0, failed: 1 };
  const res = await GET(request(`Bearer ${TOKEN}`));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const body = await res.json();
  const parsed = opsStatusBodySchema.safeParse(body);
  assert.ok(parsed.success, JSON.stringify(parsed.error?.issues));
  assert.equal(body.data.queue.pending, 2);
  assert.equal(body.data.sage.connected, false);
});

it("rate limits after 10 attempts in the window, right token or not", async () => {
  for (let attempt = 1; attempt <= 10; attempt += 1) {
    assert.notEqual((await GET(request("Bearer nope"))).status, 429);
  }
  const res = await GET(request(`Bearer ${TOKEN}`));
  assert.equal(res.status, 429);
  assert.deepEqual(await res.json(), { success: false, data: null, error: "Too many requests" });
  assert.ok(res.headers.get("retry-after"));
});
