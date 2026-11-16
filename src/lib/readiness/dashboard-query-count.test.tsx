/**
 * M1: database queries for one student dashboard render.
 *
 * What the numbers are: the Prisma calls the student layout, the dashboard
 * page and every server component under them issue for the fixture student
 * below, with `@/lib/db` replaced by a counter. The real layout, page, session
 * lookup and readers run; only client components are stubbed. "Cold" is the
 * first render in a new process. "Warm" is a second render straight after,
 * with the in-process caches the first one filled.
 *
 * What they are not: production truth. No SQL is sent. The calls are counted;
 * round trips are estimated from them by `estimateRoundTrips` (the rules are in
 * src/lib/query-counter.test-support.ts). Real data can take branches
 * this fixture does not. Requests the browser makes after the page loads
 * (notifications, progression check-in) are a different metric, M2.
 *
 * Caches under this renderer (proved by measurement-renderer-caches.test.tsx):
 * - `React.cache` does NOT memoize here. The render runs `react-dom/static`
 *   with no `react-server` export condition, so `react` resolves to its client
 *   build, whose `cache(fn)` is a pass-through. Production server components
 *   use the react-server build, where it memoizes per request. A loader wrapped
 *   only in `React.cache` would therefore count every caller here, an
 *   overcount, and a later change that dedupes reads that way would not show.
 *   A builder adding a per-request loader must make the measurement see it:
 *   either key the loader on a request-scoped object the code already passes
 *   down (so its memo works under any renderer), or mock `react` in this test
 *   with a `cache` that memoizes and is reset between the cold and warm
 *   renders, so each render is one request. Do not run the test under
 *   `--conditions=react-server`: `react-dom/static` is not served there.
 * - The process cache `cached()` (src/lib/cache.ts) IS live, including its
 *   in-flight coalescing, which is why the warm render differs from the cold.
 * - The per-request reads (src/lib/dashboard/request-reads.ts) ARE live. They
 *   are keyed on the object `headers()` resolves to, which Next keeps one of
 *   per request. This test hands each render its own, so one render is one
 *   request: the layout and the page share reads, and the warm render shares
 *   nothing with the cold one through it.
 *
 * Read, not executed: 0 queries. `src/proxy.ts` and the root layout
 * (`src/app/layout.tsx:45-47`) run on every request and read only cookies and
 * headers. Nothing on this path had to be counted by reading.
 *
 * The fixture student and its branches are in dashboard-fixture.test-support.ts,
 * shared with the idle measurement (M2) so both describe the same student.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, describe, it, mock } from "node:test";
import type { ReactNode } from "react";
import { prerenderToNodeStream } from "react-dom/static";
import {
  countsByFunction,
  createQueryCounter,
  estimateRoundTrips,
  formatQueryBreakdown,
  queryCountLine,
  summarizeQueries,
  type RecordedQuery,
  type RecordedTransaction,
} from "@/lib/query-counter.test-support";
import { unansweredLoadProblems, type UnansweredAllowances } from "./unanswered-loads";
import { DASHBOARD_FIXTURES, SESSION_COOKIE, sessionToken } from "./dashboard-fixture.test-support";

// Set to the measured value. A change to any of these is a change in what the
// dashboard costs, and belongs in the diff that caused it.
// The 2026-11-10 review estimated about 39 app queries by reading. It missed
// the mood check-in gate (1) and counted the reader block as 24, not 25.
// H6 (Sage notice gate in the student layout) added 1: 40 to 41.
// F2 step 2 (2026-11-15) took out the seven exact repeats, 41 to 34: the
// planning-goal count was read three times, and the progression row, the
// orientation-done count, the resume row, the application count and the
// visible-alert count twice each. The layout and the page now share them
// through src/lib/dashboard/request-reads.ts.
// F2 step 5, 34 to 30: the dashboard reads the student's goals once and
// counts them itself, in place of three more goal counts and the BHAG lookup
// (4 queries to 1), and reads the visible alerts once for the total and the
// one type the next step asks about (2 to 1).
const DASHBOARD_APP_QUERIES_COLD = 30;
/** The session lookup and its revocation check; both cached for seconds. */
const DASHBOARD_ADMIN_QUERIES_COLD = 2;
/**
 * F2 step 3: the two one-time gates (recovery questions, Sage notice) are
 * remembered once satisfied, so a warm render skips both reads: 34 to 32.
 * A new process still asks once, so the cold count does not move.
 * F2 step 4: the orientation item count and the Ready-to-Work templates are
 * the same for every student, and are kept for ten minutes: 32 to 30.
 * F2 step 5: the student's slow signals and overview records are kept for
 * that student and cleared by the writes that change them: 30 to 14. What a
 * warm render still reads is the layout's three nav rows, the SMS preference,
 * the Sage panel, the mood gate, and everything that is never cached: alerts,
 * tasks (three reads), the next appointment, saved jobs and applications.
 */
const DASHBOARD_APP_QUERIES_WARM = 14;
const DASHBOARD_ADMIN_QUERIES_WARM = 0;
/** [app, admin] nested relation loads, counted only below a level that returned rows. */
const DASHBOARD_NESTED_LOADS_COLD: [number, number] = [3, 0];
/**
 * M1: app plus admin round trips, what `node scripts/readiness/query-count.mjs dashboard` prints.
 * An admin call costs a round trip too, so both clients count.
 * 167 before F2. Step 2: 139 (seven fewer app calls at 4 round trips each).
 * Step 5: 123 (four fewer).
 */
const DASHBOARD_ROUND_TRIPS_COLD = 123;
/** 165 before F2. Step 2: 137. Step 3: 129 (the two gate reads). Step 4: 121 (the two global reads). Step 5: 54. */
const DASHBOARD_ROUND_TRIPS_WARM = 54;
/** "file › function" -> [app, admin] for the cold render. */
const DASHBOARD_COLD_BY_FUNCTION: Record<string, [number, number]> = {
  "src/lib/session-revocation.ts › (anonymous)": [0, 1],
  "src/lib/auth.ts › (anonymous)": [0, 1],
  // Read once per request, for the layout and the page both.
  "src/lib/dashboard/request-reads.ts › readPlanningGoalCount": [1, 0],
  "src/lib/dashboard/request-reads.ts › readProgression": [1, 0],
  "src/lib/dashboard/request-reads.ts › readOrientationDoneCount": [1, 0],
  "src/lib/dashboard/request-reads.ts › readResume": [1, 0],
  "src/lib/dashboard/request-reads.ts › readApplicationCount": [1, 0],
  // The two one-time gates. A satisfied answer is remembered, so these are cold-only.
  "src/lib/dashboard/one-time-gates.ts › findRecoveryQuestionKeys": [1, 0],
  "src/lib/consent.ts › hasAcknowledgedSageNotice": [1, 0],
  "src/app/(student)/dashboard/page.tsx › DashboardPage": [1, 0],
  // Rows that are the same for everyone, kept for ten minutes: cold-only.
  "src/lib/dashboard/global-rows.ts › countOrientationItems": [1, 0],
  "src/lib/dashboard/global-rows.ts › findReadyToWorkTemplates": [1, 0],
  // The student's slow signals and overview records, kept for that student: cold-only.
  "src/lib/dashboard/goal-facts.ts › readGoalFacts": [1, 0],
  "src/lib/progression/fetch-readiness-data.ts › fetchStudentReadinessData": [3, 0],
  "src/lib/progression/student-next-step.ts › readDiscoverySignals": [2, 0],
  "src/lib/dashboard/support.ts › readNextOrientationItems": [1, 0],
  "src/lib/dashboard/readers.ts › readOverviewFacts": [4, 0],
  // Never cached: read on every render and every poll.
  "src/lib/dashboard/readers.ts › readActivity": [1, 0],
  "src/lib/dashboard/tasks.ts › (anonymous)": [2, 0],
  "src/lib/dashboard/support.ts › readNextAppointment": [1, 0],
  "src/lib/progression/student-next-step.ts › readFollowUpSignals": [2, 0],
  "src/lib/student-alerts.ts › countStudentVisibleAlertsByType": [1, 0],
  "src/lib/sage/panel-data.ts › getLatestPanelSpec": [1, 0],
  "src/lib/mood.ts › hasMoodEntryToday": [1, 0],
};
/**
 * Calls on the measured path that no fixture answers although they load a
 * nested relation, each with why. Anything else unanswered with a nested
 * relation fails the test below: the empty default hides what real rows load.
 */
const DASHBOARD_UNANSWERED_WITH_NESTED: UnansweredAllowances = {};

const counter = createQueryCounter(DASHBOARD_FIXTURES);

/** The current render's request headers: one object per render, as Next keeps one per request. */
let requestHeaders = new Headers();

mock.module("@/lib/db", { exports: counter.dbModule });
mock.module("next/headers", {
  exports: {
    cookies: async () => ({
      get: (name: string) => (name === SESSION_COOKIE ? { name, value: sessionToken } : undefined),
    }),
    headers: async () => requestHeaders,
  },
});
mock.module("next/navigation", {
  exports: {
    redirect: (to: string) => {
      throw new Error(`The fixture student was redirected to ${to}; the dashboard did not render.`);
    },
  },
});
// Node does not process CSS modules.
mock.module("@/components/dashboard/dashboard.module.css", { exports: { default: { workspace: "workspace" } } });

// Client components are stubbed: they run no server queries. Each stub renders
// the server-rendered nodes it is handed, so server components passed as props
// still run. CLIENT_COMPONENT_SOURCES is checked below.
const CLIENT_COMPONENT_SOURCES = [
  "src/components/ui/NavBar.tsx",
  "src/components/ui/NotificationProvider.tsx",
  "src/components/progression/ProgressionProvider.tsx",
  "src/app/(student)/dashboard/DashboardClient.tsx",
  "src/components/student/SmsReconsentNotice.tsx",
  "src/components/dashboard/MoodCheckInCard.tsx",
];
const passThrough = ({ children }: { children?: ReactNode }) => <>{children}</>;
interface DashboardClientProps {
  intro?: ReactNode;
  moodContent?: ReactNode;
  initialOverview?: unknown;
  initialActivity?: unknown;
  initialTasks?: unknown;
  initialSupport?: unknown;
}
const dashboardClientRenders: DashboardClientProps[] = [];
mock.module("@/components/ui/NavBar", { exports: { default: () => null } });
mock.module("@/components/ui/NotificationProvider", { exports: { default: passThrough } });
mock.module("@/components/progression/ProgressionProvider", { exports: { default: passThrough } });
mock.module("@/app/(student)/dashboard/DashboardClient", {
  exports: {
    default: (props: DashboardClientProps) => {
      dashboardClientRenders.push(props);
      return <>{props.intro}{props.moodContent}</>;
    },
  },
});
mock.module("@/components/student/SmsReconsentNotice", { exports: { SmsReconsentNotice: () => null } });
mock.module("@/components/dashboard/MoodCheckInCard", {
  exports: { MoodCheckInCard: () => <p>mood-check-in-card</p> },
});

interface Render {
  html: string;
  queries: readonly RecordedQuery[];
  transactions: readonly RecordedTransaction[];
  errors: unknown[];
}

let cold: Render;
let warm: Render;

async function renderDashboard(
  StudentLayout: typeof import("@/app/(student)/layout").default,
  DashboardPage: typeof import("@/app/(student)/dashboard/page").default,
): Promise<Render> {
  const errors: unknown[] = [];
  requestHeaders = new Headers();
  const section = await counter.section(async () => {
    const { prelude } = await prerenderToNodeStream(
      <StudentLayout><DashboardPage /></StudentLayout>,
      { onError: (error) => { errors.push(error); } },
    );
    let html = "";
    for await (const chunk of prelude) html += String(chunk);
    // Let anything the render deferred be issued before the section closes.
    await new Promise((resolve) => setImmediate(resolve));
    return html;
  });
  return { html: section.value, queries: section.queries, transactions: section.transactions, errors };
}

before(async () => {
  const { default: StudentLayout } = await import("@/app/(student)/layout");
  const { default: DashboardPage } = await import("@/app/(student)/dashboard/page");
  cold = await renderDashboard(StudentLayout, DashboardPage);
  warm = await renderDashboard(StudentLayout, DashboardPage);
});


/** App plus admin round trips: the gate's number. */
function allRoundTrips(queries: readonly RecordedQuery[], transactions: readonly RecordedTransaction[]): number {
  const { app, admin } = estimateRoundTrips(queries, transactions);
  return app.roundTrips + admin.roundTrips;
}

describe("M1: student dashboard query count", () => {
  it("renders the whole dashboard for the fixture student, so no reader's queries are missing", () => {
    assert.deepEqual(cold.errors, []);
    assert.deepEqual(warm.errors, []);
    assert.match(cold.html, /Your Dashboard/);
    assert.match(cold.html, /mood-check-in-card/);
    assert.doesNotMatch(cold.html, /could not load/);
    const props = dashboardClientRenders[0];
    assert.ok(props, "DashboardClient was not rendered");
    for (const region of ["initialOverview", "initialActivity", "initialTasks", "initialSupport"] as const) {
      assert.notEqual(props[region], undefined, `${region} was rejected, so its reader stopped early`);
    }
  });

  it("stubs only client components", () => {
    for (const source of CLIENT_COMPONENT_SOURCES) {
      assert.match(readFileSync(source, "utf8"), /^\s*["']use client["']/, `${source} is not a client component`);
    }
  });

  it("cold render issues the pinned number of queries on each client", (t) => {
    for (const line of formatQueryBreakdown("M1 dashboard, cold", cold.queries).split("\n")) t.diagnostic(line);
    const summary = summarizeQueries(cold.queries);
    t.diagnostic(queryCountLine({ path: "dashboard", cache: "cold", queries: cold.queries, transactions: cold.transactions, readNotExecuted: 0 }));

    assert.equal(summary.app, DASHBOARD_APP_QUERIES_COLD);
    assert.equal(summary.admin, DASHBOARD_ADMIN_QUERIES_COLD);
    assert.deepEqual([summary.appNestedLoads, summary.adminNestedLoads], DASHBOARD_NESTED_LOADS_COLD);
    assert.equal(allRoundTrips(cold.queries, cold.transactions), DASHBOARD_ROUND_TRIPS_COLD);
  });

  it("cold render's queries come from the pinned functions", () => {
    assert.deepEqual(countsByFunction(cold.queries), DASHBOARD_COLD_BY_FUNCTION);
  });

  it("warm render issues the pinned number of queries on each client", (t) => {
    for (const line of formatQueryBreakdown("M1 dashboard, warm", warm.queries).split("\n")) t.diagnostic(line);
    const summary = summarizeQueries(warm.queries);
    t.diagnostic(queryCountLine({ path: "dashboard", cache: "warm", queries: warm.queries, transactions: warm.transactions, readNotExecuted: 0 }));

    assert.equal(summary.app, DASHBOARD_APP_QUERIES_WARM);
    assert.equal(summary.admin, DASHBOARD_ADMIN_QUERIES_WARM);
    assert.equal(allRoundTrips(warm.queries, warm.transactions), DASHBOARD_ROUND_TRIPS_WARM);
  });

  it("answers every call that loads a nested relation, or names it with a reason", () => {
    assert.deepEqual(unansweredLoadProblems([...cold.queries, ...warm.queries], DASHBOARD_UNANSWERED_WITH_NESTED), []);
  });
});
