/* eslint-disable @typescript-eslint/no-explicit-any -- mock.fn() is deliberately loose for test scaffolding. */
import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";
import { getRlsContext, type RlsContext } from "@/lib/rls-context";

// The cron has no session. Every per-student helper below records the RLS
// context it was called under so the test can prove the body ran as that
// student (review F5, 2026-09-01): under vq_app an app-client query with no
// context fails closed, and the route's per-student catch turned that into
// a silent "sent 0/N".
const seen: Record<"arc" | "advance" | "context" | "notify", (RlsContext | undefined)[]> = {
  arc: [],
  advance: [],
  context: [],
  notify: [],
};

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
let arcStartedAt = new Date();

const findManyMock = mock.fn() as any;
mock.module("@/lib/db", {
  namedExports: { prismaAdmin: { student: { findMany: findManyMock } } },
});

const getOrCreateCoachingArcMock = mock.fn() as any;
const advanceArcWeekMock = mock.fn() as any;
mock.module("@/lib/sage/coaching-arcs", {
  namedExports: {
    getOrCreateCoachingArc: getOrCreateCoachingArcMock,
    advanceArcWeek: advanceArcWeekMock,
  },
});

const gatherDailyPromptContextMock = mock.fn() as any;
mock.module("@/lib/sage/daily-prompt-data", {
  namedExports: { gatherDailyPromptContext: gatherDailyPromptContextMock },
});
mock.module("@/lib/sage/daily-prompts", {
  namedExports: { selectDailyPrompt: () => ({ title: "Today", body: "One small step." }) },
});

const sendMultiChannelNotificationMock = mock.fn() as any;
mock.module("@/lib/notifications", {
  namedExports: { sendMultiChannelNotification: sendMultiChannelNotificationMock },
});

const loggerErrorMock = mock.fn() as any;
mock.module("@/lib/logger", {
  namedExports: {
    logger: { debug: mock.fn(), info: mock.fn(), warn: mock.fn(), error: loggerErrorMock },
  },
});

let route: typeof import("./route");
before(async () => {
  route = await import("./route");
});

function request(auth?: string): Request {
  return new Request("http://localhost:3000/api/internal/coaching/daily", {
    method: "GET",
    headers: auth ? { authorization: auth } : {},
  });
}

function studentContext(studentId: string): RlsContext {
  return { userId: studentId, role: "student", studentId };
}

describe("GET /api/internal/coaching/daily", () => {
  beforeEach(() => {
    process.env.CRON_SECRET = "test-cron-secret";
    for (const key of Object.keys(seen) as (keyof typeof seen)[]) seen[key].length = 0;
    arcStartedAt = new Date();

    findManyMock.mock.resetCalls();
    getOrCreateCoachingArcMock.mock.resetCalls();
    advanceArcWeekMock.mock.resetCalls();
    gatherDailyPromptContextMock.mock.resetCalls();
    sendMultiChannelNotificationMock.mock.resetCalls();
    loggerErrorMock.mock.resetCalls();

    findManyMock.mock.mockImplementation(async () => [{ id: "student-a" }, { id: "student-b" }]);
    getOrCreateCoachingArcMock.mock.mockImplementation(async () => {
      seen.arc.push(getRlsContext());
      return { status: "active", weekNumber: 1, startedAt: arcStartedAt };
    });
    advanceArcWeekMock.mock.mockImplementation(async () => {
      seen.advance.push(getRlsContext());
    });
    gatherDailyPromptContextMock.mock.mockImplementation(async () => {
      seen.context.push(getRlsContext());
      return { displayName: "Sam" };
    });
    sendMultiChannelNotificationMock.mock.mockImplementation(async () => {
      seen.notify.push(getRlsContext());
      return { inApp: true, email: false, sms: false };
    });
  });
  afterEach(() => {
    delete process.env.CRON_SECRET;
  });

  it("401s without the bearer secret and touches nothing", async () => {
    const res = await route.GET(request());
    assert.equal(res.status, 401);
    assert.equal(findManyMock.mock.callCount(), 0);
  });

  it("runs each student's arc, prompt context, and notification as that student", async () => {
    const res = await route.GET(request("Bearer test-cron-secret"));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { sent: 2, total: 2 });

    const expected = [studentContext("student-a"), studentContext("student-b")];
    assert.deepEqual(seen.arc, expected, "coaching arc read/upsert ran as the student");
    assert.deepEqual(seen.context, expected, "daily prompt context gathered as the student");
    assert.deepEqual(seen.notify, expected, "notification written as the student");
    assert.equal(getRlsContext(), undefined, "no context leaks out of the loop");
  });

  it("advances an elapsed arc week as the student", async () => {
    arcStartedAt = new Date(Date.now() - 8 * ONE_DAY_MS);
    await route.GET(request("Bearer test-cron-secret"));

    assert.equal(advanceArcWeekMock.mock.callCount(), 2);
    assert.deepEqual(seen.advance, [studentContext("student-a"), studentContext("student-b")]);
  });

  // The thrown messages quote the student id, as Prisma messages do when they
  // echo a query's arguments, so the log must carry the error's name and not
  // its text.
  it("one student's failure does not stop the run or leak the student id into the log", async () => {
    gatherDailyPromptContextMock.mock.mockImplementation(async () => {
      seen.context.push(getRlsContext());
      const id = getRlsContext()?.studentId;
      if (id === "student-a") throw new Error(`no prompt context for ${id}`);
      return { displayName: "Sam" };
    });

    const res = await route.GET(request("Bearer test-cron-secret"));
    assert.deepEqual(await res.json(), { sent: 1, total: 2 });
    assert.deepEqual(seen.notify, [studentContext("student-b")]);

    assert.equal(loggerErrorMock.mock.callCount(), 1);
    const payload = JSON.stringify(loggerErrorMock.mock.calls[0].arguments[1]);
    assert.ok(!payload.includes("student-a"), `log payload carries a raw student id: ${payload}`);
  });

  it("a failed arc advance logs without the student id and still sends the prompt", async () => {
    arcStartedAt = new Date(Date.now() - 8 * ONE_DAY_MS);
    advanceArcWeekMock.mock.mockImplementation(async (id: string) => {
      throw new Error(`arc row missing for ${id}`);
    });

    const res = await route.GET(request("Bearer test-cron-secret"));
    assert.deepEqual(await res.json(), { sent: 2, total: 2 });

    assert.equal(loggerErrorMock.mock.callCount(), 2);
    for (const call of loggerErrorMock.mock.calls) {
      const payload = JSON.stringify(call.arguments[1]);
      assert.ok(!/student-[ab]/.test(payload), `log payload carries a raw student id: ${payload}`);
    }
  });
});

// FS14: the daily prompt sends a student to Sage (/chat), which the FS10 lock
// closes, so a student whose orientation is not approved gets none. The roster
// stub applies the route's own `where`, so the filter itself is under test.
describe("GET /api/internal/coaching/daily and the orientation lock (FS14)", () => {
  interface RosterRow {
    id: string;
    role: string;
    isActive: boolean;
    orientationApprovedAt: Date | null;
  }
  const ROSTER: RosterRow[] = [
    { id: "approved", role: "student", isActive: true, orientationApprovedAt: new Date("2026-11-30") },
    { id: "locked", role: "student", isActive: true, orientationApprovedAt: null },
    { id: "teacher", role: "teacher", isActive: true, orientationApprovedAt: null },
  ];

  /** The parts of a Prisma `where` this roster read uses: equality and `{ not: null }`. */
  function matches(row: RosterRow, where: Record<string, unknown>): boolean {
    return Object.entries(where).every(([key, want]) => {
      const have = row[key as keyof RosterRow];
      if (want && typeof want === "object" && "not" in want) return have !== (want as { not: unknown }).not;
      return have === want;
    });
  }

  beforeEach(() => {
    process.env.CRON_SECRET = "test-cron-secret";
    sendMultiChannelNotificationMock.mock.resetCalls();
    findManyMock.mock.mockImplementation(async ({ where }: { where: Record<string, unknown> }) =>
      ROSTER.filter((row) => matches(row, where)).map(({ id }) => ({ id })),
    );
    getOrCreateCoachingArcMock.mock.mockImplementation(async () => ({ status: "active", weekNumber: 1, startedAt: new Date() }));
    gatherDailyPromptContextMock.mock.mockImplementation(async () => ({ displayName: "Sam" }));
    sendMultiChannelNotificationMock.mock.mockImplementation(async () => ({ inApp: true, email: false, sms: false }));
  });
  afterEach(() => {
    delete process.env.CRON_SECRET;
  });

  it("sends no prompt to a student whose orientation is not approved", async () => {
    const res = await route.GET(request("Bearer test-cron-secret"));
    assert.equal(res.status, 200);
    const sentTo = sendMultiChannelNotificationMock.mock.calls.map((call: any) => call.arguments[0]);
    assert.ok(!sentTo.includes("locked"), "the locked student got a prompt");
  });

  it("sends an approved student the same prompt as before", async () => {
    const res = await route.GET(request("Bearer test-cron-secret"));
    assert.deepEqual(await res.json(), { sent: 1, total: 1 });
    const calls = sendMultiChannelNotificationMock.mock.calls.map((call: any) => call.arguments);
    assert.deepEqual(calls, [["approved", { type: "sage_daily_prompt", title: "Today", body: "One small step." }, 20]]);
  });

  it("still never prompts staff: the roster is students only, as before", async () => {
    await route.GET(request("Bearer test-cron-secret"));
    const sentTo = sendMultiChannelNotificationMock.mock.calls.map((call: any) => call.arguments[0]);
    assert.ok(!sentTo.includes("teacher"));
  });
});
