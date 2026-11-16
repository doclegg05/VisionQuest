// Tests for the query-count script's options. They never run a measurement.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "query-count.mjs");
const queryCount = () => import("../query-count.mjs");

function run(...args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
}

// Counting only the app client once made a move from `prisma` to `prismaAdmin`
// read as 4 round trips saved, while it still cost 1 and skipped row-level security.
test("every measured path counts app and admin round trips by default", async () => {
  const { PATHS, parseArguments } = await queryCount();
  for (const name of Object.keys(PATHS)) {
    assert.equal(parseArguments([name]).client, "all", `${name} must count every client by default`);
  }
});

test("the gate number adds app and admin round trips", async () => {
  const { total } = await queryCount();
  const count = { appRoundTrips: 10, adminRoundTrips: 3, appStatements: 0, adminStatements: 0, app: 0, admin: 0, read: 1 };
  assert.equal(total(count, { client: "all", unit: "round-trips" }), 14);
  assert.equal(total(count, { client: "app", unit: "round-trips" }), 11);
  assert.equal(total(count, { client: "admin", unit: "round-trips" }), 4);
});

test("--client takes app, admin or all", async () => {
  const { parseArguments } = await queryCount();
  for (const client of ["app", "admin", "all"]) {
    assert.equal(parseArguments(["dashboard", `--client=${client}`]).client, client);
  }
});

test("a bare --client exits 2 and names the forms it takes", () => {
  const result = run("dashboard", "--client");
  assert.equal(result.status, 2);
  assert.match(result.stderr, /--client needs a value: --client=app, --client=admin or --client=all/);
});

test("the usage text says the default counts every client", () => {
  const result = run("nowhere");
  assert.equal(result.status, 2);
  assert.match(result.stderr, /--client=all \(the default\)/);
});

test("the usage text says what 4 per app call assumes, and that every number is a floor", () => {
  const { stderr } = run("nowhere");
  assert.match(stderr, /already prepared/);
  assert.match(stderr, /pgbouncer=true/);
  assert.match(stderr, /floor on wire round trips/);
});

test("reads both chat-send boundaries and says the gate takes the larger", async () => {
  const { parseBoundaries, describeBoundary } = await queryCount();
  const output = [
    "# QUERY_BOUNDARY path=chat-send cache=cold beforeStream=150 beforeProvider=190",
    "# QUERY_BOUNDARY path=chat-send cache=warm beforeStream=127 beforeProvider=127",
    "# QUERY_BOUNDARY path=dashboard cache=cold beforeStream=1 beforeProvider=2",
  ].join("\n");
  const boundaries = parseBoundaries("chat-send", output);
  assert.deepEqual(boundaries.cold, { beforeStream: 150, beforeProvider: 190 });
  assert.equal(
    describeBoundary("cold", boundaries.cold),
    "  cold: before the stream 150, before the provider call 190; the gate reads the larger",
  );
  assert.deepEqual(parseBoundaries("dashboard", "nothing"), {});
});

// M2: the idle path reports a rate over a simulated hour, not one render's count.
const IDLE_OUTPUT = [
  "# IDLE_CYCLE path=dashboard-idle cache=cold app=32 admin=2 appNested=3 adminNested=0 appStatements=35 adminStatements=2",
  "# IDLE_COUNT path=dashboard-idle intervalMs=30000 windowMinutes=60 cycles=120 app=3840 admin=240 appNested=360 adminNested=0 appStatements=4200 adminStatements=240",
  "# IDLE_COUNT path=somewhere-else intervalMs=1 windowMinutes=1 cycles=1 app=1 admin=1 appNested=1 adminNested=1 appStatements=1 adminStatements=1",
].join("\n");

test("the idle path reports statements per minute, app plus admin, by default", async () => {
  const { parseArguments } = await queryCount();
  const options = parseArguments(["dashboard-idle"]);
  assert.equal(options.unit, "statements");
  assert.equal(options.client, "all");
});

test("reads the idle hour and divides it by its minutes", async () => {
  const { parseIdle, idleRate } = await queryCount();
  const idle = parseIdle("dashboard-idle", IDLE_OUTPUT);
  assert.equal(idle.intervalMs, 30000);
  assert.equal(idle.cycles, 120);
  assert.equal(idleRate(idle, { client: "all", unit: "statements" }), 74);
  assert.equal(idleRate(idle, { client: "app", unit: "statements" }), 70);
  assert.equal(idleRate(idle, { client: "admin", unit: "statements" }), 4);
  assert.equal(idleRate(idle, { client: "all", unit: "calls" }), 68);
  assert.equal(parseIdle("dashboard-idle", "nothing"), null);
});

test("a rate that is not whole is printed to two places, with no trailing zeros", async () => {
  const { formatRate } = await queryCount();
  assert.equal(formatRate(74), "74");
  assert.equal(formatRate(7.5), "7.5");
  assert.equal(formatRate(22 / 3), "7.33");
});

test("the idle path refuses a cache or a round-trip unit, which it does not measure", () => {
  const cache = run("dashboard-idle", "--cache=warm");
  assert.equal(cache.status, 2);
  assert.match(cache.stderr, /dashboard-idle does not take --cache/);
  const unit = run("dashboard-idle", "--unit=round-trips");
  assert.equal(unit.status, 2);
  assert.match(unit.stderr, /dashboard-idle counts statements or calls/);
});
