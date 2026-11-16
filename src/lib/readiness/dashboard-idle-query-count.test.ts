/**
 * M2: database statements one open, idle student dashboard costs per minute.
 *
 * What the number is: the Prisma calls the dashboard's polled endpoints issue
 * for the fixture student over a simulated idle hour, with `@/lib/db` replaced
 * by a counter. The real route handlers, session lookup and readers run. One
 * poll cycle is every polled endpoint requested at once, as the browser does:
 * the queries mount together, so their timers fire together. Cycles are spaced
 * by the real `freshness.refetchInterval` on a mocked clock, so every
 * in-process cache (`cached()` in src/lib/cache.ts) fills and expires as it
 * would in production. The total over the hour, divided by 60, is M2.
 *
 * Why an hour and not one cycle times cycles per minute: a cache whose TTL is
 * longer than the poll interval makes cycles unequal. One cold cycle would
 * overstate the rate and one warm cycle would understate it. With no cache
 * longer than the interval, as when this was first pinned, the two agree.
 *
 * The unit is statements that carry a query, app plus admin, as
 * `estimateRoundTrips` counts them (src/lib/query-counter.test-support.ts):
 * one per call, less admin findUnique calls Prisma sends together, plus one
 * per nested relation load. The transaction statements around each app call
 * (BEGIN, set_config, COMMIT) are not counted here; M1 counts those.
 *
 * What it is not: production truth. No SQL is sent, the tab is assumed
 * visible for the whole hour (a hidden tab does not poll at all), and nothing
 * is written, so no cache is cleared early. Focus and reconnect refetches,
 * and the refetch a notification triggers, are extra and are not idle.
 *
 * Read, not executed: 0. The notification stream the layout holds open
 * (`/api/notifications/stream`) reads the database only when it reconnects
 * with a cursor; its 30 second heartbeat writes to the socket and issues no
 * query. Nothing else in the student shell polls.
 */
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { readFileSync } from "node:fs";
import { before, describe, it, mock } from "node:test";
import { freshness } from "@/lib/dashboard/query";
import {
  countsByFunction,
  createQueryCounter,
  estimateRoundTrips,
  formatQueryBreakdown,
  type RecordedQuery,
  type RecordedTransaction,
} from "@/lib/query-counter.test-support";
import { DASHBOARD_FIXTURES, SESSION_COOKIE, sessionToken } from "./dashboard-fixture.test-support";

// Set to the measured values. A change to any of these is a change in what an
// open dashboard costs the database while nobody touches it, and belongs in
// the diff that caused it. They move down only.
/**
 * M2: what `node scripts/readiness/query-count.mjs dashboard-idle` prints.
 * First measured 2026-11-15 at 74: 37 statements a cycle, 2 cycles a minute.
 * The 2026-11-10 review's "about 64" is the 32 app calls alone; it left out
 * the 3 nested loads and the 2 session lookups every cycle also pays.
 * F2 step 2: 72. The support poll counted the visible alerts twice; once now.
 * F2 step 4: 70.1. The overview poll's Ready-to-Work templates are read once
 * in ten minutes, not once a cycle.
 * F2 step 5: 24. The slow signals and the overview's records are kept for the
 * student for ten minutes, so most cycles are 11 statements, not 31.
 * F2 step 6: 7.5. The dashboard polls every two minutes, not every 30
 * seconds: 30 cycles an hour, 24 of them 11 statements and 6 of them 31.
 * Pinned as the hour's total so a rate that is not whole compares exactly.
 */
const IDLE_STATEMENTS_PER_HOUR = 450;
/**
 * One poll cycle in a new process, when nothing is kept yet: support 16,
 * overview 7, tasks 2, activity 1. A cycle that finds the student's entry
 * kept is 9: the reads that are never cached.
 */
const IDLE_COLD_CYCLE_APP_CALLS = 26;
/**
 * The session lookup and its revocation check. Both are cached for 10 seconds,
 * which is shorter than any poll interval, so every cycle pays them once (the
 * four requests of one cycle share them).
 */
const IDLE_COLD_CYCLE_ADMIN_CALLS = 2;
/** readOverviewFacts: a certification's requirements, and the class's requirements through the enrollment. */
const IDLE_COLD_CYCLE_NESTED_LOADS = 3;
/** "file › function" -> [app, admin] for that cycle. */
const IDLE_COLD_CYCLE_BY_FUNCTION: Record<string, [number, number]> = {
  "src/lib/session-revocation.ts › (anonymous)": [0, 1],
  "src/lib/auth.ts › (anonymous)": [0, 1],
  // Never cached: every cycle.
  "src/lib/dashboard/student-signals.ts › readStudentOverview": [1, 0],
  "src/lib/dashboard/readers.ts › readActivity": [1, 0],
  "src/lib/dashboard/tasks.ts › (anonymous)": [2, 0],
  "src/lib/dashboard/support.ts › readNextAppointment": [1, 0],
  "src/lib/progression/student-next-step.ts › readFollowUpSignals": [3, 0],
  "src/lib/student-alerts.ts › countStudentVisibleAlertsByType": [1, 0],
  // Kept for the student or for everyone: only a cycle that finds nothing kept.
  // The resume is read by both requests that fill an entry, support and overview.
  "src/lib/dashboard/request-reads.ts › readResume": [2, 0],
  "src/lib/dashboard/request-reads.ts › readProgression": [1, 0],
  "src/lib/dashboard/request-reads.ts › readOrientationDoneCount": [1, 0],
  "src/lib/dashboard/goal-facts.ts › readGoalFacts": [1, 0],
  "src/lib/progression/fetch-readiness-data.ts › fetchStudentReadinessData": [3, 0],
  "src/lib/progression/student-next-step.ts › readDiscoverySignals": [2, 0],
  "src/lib/dashboard/support.ts › readNextOrientationItems": [1, 0],
  "src/lib/dashboard/readers.ts › readOverviewFacts": [4, 0],
  "src/lib/dashboard/global-rows.ts › findReadyToWorkTemplates": [1, 0],
  "src/lib/dashboard/global-rows.ts › countOrientationItems": [1, 0],
};

const WINDOW_MINUTES = 60;
const MINUTE_MS = 60_000;
/**
 * A browser timer fires on time or late, never early. Every poll after the
 * first is this much late, so an entry whose TTL is an exact multiple of the
 * poll interval has expired when its poll arrives, as it would in production.
 * Without it such a TTL would read one poll better than it is.
 */
const POLL_LATENESS_MS = 50;

/** Every query the open dashboard refetches on its interval, with the handler that answers it. */
const POLLED_ENDPOINTS = [
  { url: "/api/dashboard/overview", module: "@/app/api/dashboard/overview/route" },
  { url: "/api/dashboard/activity", module: "@/app/api/dashboard/activity/route" },
  { url: "/api/dashboard/support", module: "@/app/api/dashboard/support/route" },
  { url: "/api/tasks", module: "@/app/api/tasks/route" },
] as const;
const DASHBOARD_CLIENT_SOURCE = "src/app/(student)/dashboard/DashboardClient.tsx";

const counter = createQueryCounter(DASHBOARD_FIXTURES);

/** One store per request, as Next keeps one: `headers()` resolves to the same object all through a request. */
const requestScope = new AsyncLocalStorage<{ headers: Headers }>();

mock.module("@/lib/db", { exports: counter.dbModule });
mock.module("next/headers", {
  exports: {
    cookies: async () => ({
      get: (name: string) => (name === SESSION_COOKIE ? { name, value: sessionToken } : undefined),
    }),
    headers: async () => requestScope.getStore()?.headers ?? new Headers(),
  },
});

type Handler = (request: Request) => Promise<Response>;

interface Cycle {
  queries: readonly RecordedQuery[];
  transactions: readonly RecordedTransaction[];
  bodies: unknown[];
  statuses: number[];
}

let handlers: Handler[];
let cycles: Cycle[];

/** Every polled endpoint requested at once, each in its own request scope. */
async function pollOnce(): Promise<Cycle> {
  const section = await counter.section(() =>
    Promise.all(POLLED_ENDPOINTS.map((endpoint, index) =>
      requestScope.run({ headers: new Headers() }, async () => {
        const response = await handlers[index](new Request(`http://localhost${endpoint.url}`));
        return { status: response.status, body: await response.json() };
      }))));
  return {
    queries: section.queries,
    transactions: section.transactions,
    bodies: section.value.map((result) => result.body),
    statuses: section.value.map((result) => result.status),
  };
}

function statements(queries: readonly RecordedQuery[], transactions: readonly RecordedTransaction[]) {
  const { app, admin } = estimateRoundTrips(queries, transactions);
  return { app, admin, total: app.statements + admin.statements };
}

before(async () => {
  handlers = await Promise.all(POLLED_ENDPOINTS.map(async (endpoint) => {
    const route: { GET: Handler } = await import(endpoint.module);
    return route.GET;
  }));
  // Only the clock is mocked: `cached()` reads Date.now() to expire entries,
  // and the counter answers each query on a real setImmediate.
  mock.timers.enable({ apis: ["Date"], now: Date.now() });
  cycles = [];
  const cycleCount = (WINDOW_MINUTES * MINUTE_MS) / freshness.refetchInterval;
  for (let index = 0; index < cycleCount; index += 1) {
    cycles.push(await pollOnce());
    mock.timers.tick(freshness.refetchInterval + (index === 0 ? POLL_LATENESS_MS : 0));
  }
  mock.timers.reset();
});

describe("M2: open dashboard, statements per minute at idle", () => {
  it("measures every query the dashboard polls, and nothing it does not", () => {
    const source = readFileSync(DASHBOARD_CLIENT_SOURCE, "utf8");
    // Each useQuery's queryFn fetches one URL; a template literal ends at its query string.
    const fetched = [...source.matchAll(/queryFn:[^\n]*?dashboardFetch<[^>]+>\(\s*[`"']([^`"'?$]+)/g)].map((match) => match[1]);
    assert.deepEqual([...fetched].sort(), POLLED_ENDPOINTS.map((endpoint) => endpoint.url).sort());
    assert.equal(fetched.length, (source.match(/useQuery\(/g) ?? []).length, "a useQuery in the dashboard is not measured");
  });

  it("polls on the interval the dashboard really uses, and only while visible", () => {
    assert.equal(Number.isInteger((WINDOW_MINUTES * MINUTE_MS) / freshness.refetchInterval), true);
    assert.equal(freshness.refetchIntervalInBackground, false);
  });

  it("every poll in the hour answers with data, so no reader stopped early", () => {
    for (const [index, cycle] of cycles.entries()) {
      assert.deepEqual(cycle.statuses, POLLED_ENDPOINTS.map(() => 200), `cycle ${index} had a failed poll`);
      for (const body of cycle.bodies) assert.equal(typeof body === "object" && body !== null && "fetchedAt" in body, true);
    }
  });

  it("one poll cycle in a new process issues the pinned queries", (t) => {
    const [cold] = cycles;
    for (const line of formatQueryBreakdown("M2 dashboard-idle, one cycle, new process", cold.queries).split("\n")) t.diagnostic(line);
    const { app, admin } = statements(cold.queries, cold.transactions);
    t.diagnostic(
      `IDLE_CYCLE path=dashboard-idle cache=cold app=${app.calls} admin=${admin.calls} appNested=${app.nestedLoads}` +
        ` adminNested=${admin.nestedLoads} appStatements=${app.statements} adminStatements=${admin.statements}`,
    );
    assert.equal(app.calls, IDLE_COLD_CYCLE_APP_CALLS);
    assert.equal(admin.calls, IDLE_COLD_CYCLE_ADMIN_CALLS);
    assert.equal(app.nestedLoads + admin.nestedLoads, IDLE_COLD_CYCLE_NESTED_LOADS);
    assert.deepEqual(countsByFunction(cold.queries), IDLE_COLD_CYCLE_BY_FUNCTION);
  });

  it("an idle hour costs the pinned statements", (t) => {
    const queries = cycles.flatMap((cycle) => cycle.queries);
    const transactions = cycles.flatMap((cycle) => cycle.transactions);
    const { app, admin, total } = statements(queries, transactions);
    t.diagnostic(
      `IDLE_COUNT path=dashboard-idle intervalMs=${freshness.refetchInterval} windowMinutes=${WINDOW_MINUTES}` +
        ` cycles=${cycles.length} app=${app.calls} admin=${admin.calls} appNested=${app.nestedLoads}` +
        ` adminNested=${admin.nestedLoads} appStatements=${app.statements} adminStatements=${admin.statements}`,
    );
    t.diagnostic(`M2 = ${total} statements / ${WINDOW_MINUTES} minutes = ${Number((total / WINDOW_MINUTES).toFixed(2))} a minute`);
    assert.equal(total, IDLE_STATEMENTS_PER_HOUR);
  });
});
