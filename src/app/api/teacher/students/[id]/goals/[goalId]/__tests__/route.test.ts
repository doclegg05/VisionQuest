import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import type { Session } from "@/lib/api-error";
import { createInitialState, type ProgressionState } from "@/lib/progression/engine";
import { mockRequest, mockStudentSession, mockTeacherSession } from "@/lib/test-helpers";

// ---------------------------------------------------------------------------
// PATCH /api/teacher/students/[id]/goals/[goalId], the staff goal route.
//
// FS13: a goal Sage wrote down cannot count toward the plan until an
// instructor has confirmed it, and a staff move that accepts such a goal must
// record who confirmed it and when. The rule lives in
// src/lib/goals/transition-goal-status.ts, which this file does NOT mock.
// The classroom predicate (assertStaffCanManageStudent) is real too; only
// @/lib/db, the session read in @/lib/auth, the audit write and the
// side-effect modules are mocked.
//
// The calls the teacher screen sends today (GoalsPlanTab.tsx: `confirm`,
// `reviewed`; GoalPathwayAssigner.tsx: `pathwayId`) are pinned below so the
// route behaves exactly as before for them.
//
// The real withTeacherAuth runs: only the session it reads is faked, through
// @/lib/auth, so its role check is exercised too.
// ---------------------------------------------------------------------------

const teacherSession = mockTeacherSession();
let currentSession: Session | null = teacherSession;

type UpdateArgs = { where: { id: string }; data: Record<string, unknown> };
type GoalWhere = { id?: string; studentId?: string };

const mockGoalFindFirst = mock.fn<(args: unknown) => Promise<unknown>>();
const mockGoalUpdate = mock.fn<(args: UpdateArgs) => Promise<unknown>>();
const mockPathwayFindUnique = mock.fn<(args: unknown) => Promise<unknown>>();
const mockStudentFindFirst = mock.fn<(args: unknown) => Promise<unknown>>();
const mockInvalidatePrefix = mock.fn<(prefix: string) => void>();
const mockEnsureGoalLevelProgression = mock.fn<(...args: unknown[]) => Promise<number>>(async () => 0);
const mockUpdateProgression = mock.fn<(...args: unknown[]) => Promise<void>>(async () => {});
const mockRecordGoalConfirmationMemory = mock.fn<(params: Record<string, unknown>) => Promise<string>>(
  async () => "stored",
);
const mockTryLogAuditEvent = mock.fn<(input: Record<string, unknown>) => Promise<{ audited: boolean }>>(
  async () => ({ audited: true }),
);

mock.module("@/lib/auth", { namedExports: { getSession: async () => currentSession } });
mock.module("@/lib/db", {
  namedExports: {
    prisma: {
      goal: { findFirst: mockGoalFindFirst, update: mockGoalUpdate },
      pathway: { findUnique: mockPathwayFindUnique },
      student: { findFirst: mockStudentFindFirst },
    },
  },
});
mock.module("@/lib/cache", { namedExports: { invalidatePrefix: mockInvalidatePrefix } });
mock.module("@/lib/goal-progression", {
  namedExports: { ensureGoalLevelProgression: mockEnsureGoalLevelProgression },
});
mock.module("@/lib/progression/service", { namedExports: { updateProgression: mockUpdateProgression } });
mock.module("@/lib/sage/memory/operation-memory", {
  namedExports: { recordGoalConfirmationMemory: mockRecordGoalConfirmationMemory },
});
mock.module("@/lib/audit", { namedExports: { tryLogAuditEvent: mockTryLogAuditEvent } });

let route: typeof import("../route");

before(async () => {
  route = await import("../route");
});

const STUDENT_ID = "stu-test-001";

function goalRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "goal-sage-1",
    studentId: STUDENT_ID,
    level: "monthly",
    content: "Earn the OSHA-10 card",
    status: "proposed",
    sourceMessageId: "msg-123",
    confirmedAt: null,
    ...overrides,
  };
}

let current = goalRow();

function patch(body: Record<string, unknown>): Promise<Response> {
  return route.PATCH(
    mockRequest(`/api/teacher/students/${STUDENT_ID}/goals/${current.id}`, { method: "PATCH", body }),
    { params: Promise.resolve({ id: STUDENT_ID, goalId: current.id }) },
  );
}

function updateData(): Record<string, unknown> {
  assert.equal(mockGoalUpdate.mock.callCount(), 1, "exactly one goal write");
  return mockGoalUpdate.mock.calls[0].arguments[0].data;
}

/** Like Prisma: the read returns only the fields the route selected. */
function selected(row: Record<string, unknown>, args: unknown): Record<string, unknown> {
  const select = (args as { select?: Record<string, boolean> }).select;
  if (!select) return row;
  return Object.fromEntries(Object.keys(select).filter((key) => select[key]).map((key) => [key, row[key]]));
}

/** Like Prisma: a row matches only when every field in `where` matches. */
function matches(row: Record<string, unknown>, args: unknown): boolean {
  const where = ((args as { where?: GoalWhere }).where ?? {}) as Record<string, unknown>;
  return Object.entries(where).every(([key, value]) => row[key] === value);
}

function useGoal(overrides: Record<string, unknown> = {}) {
  current = goalRow(overrides);
  mockGoalFindFirst.mock.mockImplementation(async (args) => (matches(current, args) ? selected(current, args) : null));
}

beforeEach(() => {
  for (const fn of [
    mockGoalFindFirst,
    mockGoalUpdate,
    mockPathwayFindUnique,
    mockStudentFindFirst,
    mockInvalidatePrefix,
    mockEnsureGoalLevelProgression,
    mockUpdateProgression,
    mockRecordGoalConfirmationMemory,
    mockTryLogAuditEvent,
  ]) {
    fn.mock.resetCalls();
  }
  currentSession = teacherSession;
  mockEnsureGoalLevelProgression.mock.mockImplementation(async () => 0);
  useGoal();
  mockStudentFindFirst.mock.mockImplementation(async () => ({
    id: STUDENT_ID,
    displayName: "Test Student",
    studentId: "teststudent",
    role: "student",
    isActive: true,
  }));
  mockGoalUpdate.mock.mockImplementation(async ({ data }) => ({ ...current, ...data }));
});

describe("staff status moves on a Sage goal nobody confirmed (FS13)", () => {
  for (const status of ["active", "blocked"]) {
    it(`{status:"${status}"} records who confirmed it and when`, async () => {
      const before = Date.now();
      const res = await patch({ status });

      assert.equal(res.status, 200);
      const data = updateData();
      assert.equal(data.status, status);
      assert.equal(data.confirmedBy, teacherSession.id);
      assert.ok(data.confirmedAt instanceof Date, "confirmedAt is stamped");
      assert.ok((data.confirmedAt as Date).getTime() >= before);
      const body = await res.json();
      assert.equal(body.goal.status, status);
    });
  }

  it("writes the confirmation memory for a status move that confirms", async () => {
    await patch({ status: "active" });
    assert.equal(mockRecordGoalConfirmationMemory.mock.callCount(), 1);
    const params = mockRecordGoalConfirmationMemory.mock.calls[0].arguments[0];
    assert.equal(params.studentId, STUDENT_ID);
    assert.equal(params.goalId, current.id);
    assert.equal(params.level, "monthly");
  });

  it("records progression for the counting status, once", async () => {
    await patch({ status: "active" });
    assert.deepEqual(
      mockEnsureGoalLevelProgression.mock.calls.map((c) => c.arguments),
      [[STUDENT_ID, ["monthly"]]],
    );
    assert.deepEqual(
      mockInvalidatePrefix.mock.calls.map((c) => c.arguments[0]),
      [`goals:${STUDENT_ID}`],
    );
  });

  it("a staff dismissal records no confirmation and no memory", async () => {
    await patch({ status: "abandoned" });
    const data = updateData();
    assert.equal(data.status, "abandoned");
    assert.equal(data.confirmedAt, undefined);
    assert.equal(mockRecordGoalConfirmationMemory.mock.callCount(), 0);
  });

  it("leaves an earlier confirmation alone", async () => {
    const earlier = new Date("2026-11-20T10:00:00Z");
    useGoal({ status: "abandoned", confirmedAt: earlier });
    await patch({ status: "active" });
    assert.deepEqual(updateData(), { status: "active" });
    assert.equal(mockRecordGoalConfirmationMemory.mock.callCount(), 0);
  });
});

describe("staff {status:'proposed'} (FS13)", () => {
  for (const status of ["active", "confirmed", "abandoned"]) {
    it(`is refused as invalid input from '${status}' and writes nothing`, async () => {
      useGoal({ status, confirmedAt: status === "confirmed" ? new Date() : null });
      const res = await patch({ status: "proposed" });

      assert.equal(res.status, 400);
      const body = await res.json();
      assert.equal(body.error, "A goal cannot be moved back to proposed.");
      assert.equal(mockGoalUpdate.mock.callCount(), 0);
    });
  }
});

describe("what the teacher screen sends today stays the same", () => {
  it("{confirm:true} confirms a Sage-proposed goal, stamps the teacher, and writes the memory", async () => {
    const res = await patch({ confirm: true });

    assert.equal(res.status, 200);
    const data = updateData();
    assert.equal(data.status, "confirmed");
    assert.equal(data.confirmedBy, teacherSession.id);
    assert.ok(data.confirmedAt instanceof Date);
    assert.equal(mockRecordGoalConfirmationMemory.mock.callCount(), 1);
    assert.deepEqual(
      mockEnsureGoalLevelProgression.mock.calls.map((c) => c.arguments),
      [[STUDENT_ID, ["monthly"]]],
    );
    const body = await res.json();
    assert.equal(body.goal.status, "confirmed");
  });

  it("{confirm:true} on a completed goal is refused with the same 400 as before", async () => {
    useGoal({ status: "completed", confirmedAt: new Date() });
    const res = await patch({ confirm: true });

    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, "Cannot confirm a goal with status 'completed'.");
    assert.equal(mockGoalUpdate.mock.callCount(), 0);
  });

  it("{reviewed:true} stamps lastReviewedAt and leaves the status and confirmation alone", async () => {
    const res = await patch({ reviewed: true });

    assert.equal(res.status, 200);
    const data = updateData();
    assert.ok(data.lastReviewedAt instanceof Date);
    assert.equal(data.status, undefined);
    assert.equal(data.confirmedAt, undefined);
    assert.equal(mockRecordGoalConfirmationMemory.mock.callCount(), 0);
  });

  it("{pathwayId} assigns an active pathway", async () => {
    mockPathwayFindUnique.mock.mockImplementation(async () => ({ id: "path-1", active: true }));
    const res = await patch({ pathwayId: "path-1" });

    assert.equal(res.status, 200);
    assert.deepEqual(updateData(), { pathwayId: "path-1" });
  });

  it("{pathwayId:null} clears the pathway", async () => {
    const res = await patch({ pathwayId: null });

    assert.equal(res.status, 200);
    assert.deepEqual(updateData(), { pathwayId: null });
  });

  it("{pathwayId} refuses an inactive pathway with the same 400 as before", async () => {
    mockPathwayFindUnique.mock.mockImplementation(async () => ({ id: "path-1", active: false }));
    const res = await patch({ pathwayId: "path-1" });

    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, "Cannot assign an inactive pathway.");
    assert.equal(mockGoalUpdate.mock.callCount(), 0);
  });

  it("an empty change returns the goal as loaded, in the same four fields", async () => {
    const res = await patch({});

    assert.equal(res.status, 200);
    assert.deepEqual((await res.json()).goal, {
      id: current.id,
      level: "monthly",
      content: "Earn the OSHA-10 card",
      status: "proposed",
    });
    assert.equal(mockGoalUpdate.mock.callCount(), 0);
  });

  it("an unknown status is still a 400", async () => {
    const res = await patch({ status: "bogus" });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, "Invalid goal status.");
  });

  it("a student this teacher does not manage is refused by the real classroom check", async () => {
    mockStudentFindFirst.mock.mockImplementation(async () => null);
    const res = await patch({ confirm: true });

    assert.equal(res.status, 403);
    assert.equal(mockGoalFindFirst.mock.callCount(), 0);
    assert.equal(mockGoalUpdate.mock.callCount(), 0);
  });
});

describe("legacy statuses and repair (FS13 review)", () => {
  it("staff {status:'active'} repairs a stored 'paused' Sage goal and records the confirmation", async () => {
    useGoal({ status: "paused" });
    const res = await patch({ status: "active" });

    assert.equal(res.status, 200);
    const data = updateData();
    assert.equal(data.status, "active");
    assert.equal(data.confirmedBy, teacherSession.id);
  });

  it("staff {status:'active'} repairs a stored 'paused' goal the student wrote, with no confirmation", async () => {
    useGoal({ status: "paused", sourceMessageId: null });
    const res = await patch({ status: "active" });

    assert.equal(res.status, 200);
    assert.deepEqual(updateData(), { status: "active" });
  });
});

describe("BHAG XP on the staff route (FS13 review)", () => {
  // The real progression engine runs against one in-memory state per test,
  // so "paid" means the student's XP went up, and the engine's own flag is
  // what keeps a second award from paying twice.
  let state: ProgressionState;

  beforeEach(() => {
    state = createInitialState();
    mockUpdateProgression.mock.mockImplementation(async (_studentId: unknown, mutate: unknown) => {
      (mutate as (s: ProgressionState) => void)(state);
    });
  });

  it("completing a Big Vision pays the BHAG-completed XP", async () => {
    useGoal({ level: "bhag", status: "confirmed", confirmedAt: new Date() });
    const res = await patch({ status: "completed" });

    assert.equal(res.status, 200);
    assert.equal(mockUpdateProgression.mock.calls[0].arguments[0], STUDENT_ID);
    assert.equal(state.bhagCompleted, true);
    assert.equal(state.xp, 100);
  });

  it("{reviewed:true} on a completed Big Vision pays once and only once", async () => {
    useGoal({ level: "bhag", status: "completed", confirmedAt: new Date() });
    await patch({ reviewed: true });
    await patch({ reviewed: true });

    assert.equal(mockGoalUpdate.mock.callCount(), 2);
    assert.equal(state.xp, 100, "a second write pays nothing more");
  });

  it("XP skipped by a progression failure is paid on the next write, exactly once", async () => {
    useGoal({ level: "bhag", status: "confirmed", confirmedAt: new Date() });
    mockEnsureGoalLevelProgression.mock.mockImplementationOnce(async () => {
      throw new Error("progression down");
    });
    const first = await patch({ status: "completed" });
    assert.equal(first.status, 200);
    assert.equal(state.xp, 0, "skipped by the failure");

    useGoal({ level: "bhag", status: "completed", confirmedAt: new Date() });
    await patch({ reviewed: true });
    await patch({ reviewed: true });
    assert.equal(state.xp, 100, "paid on the next write, once");
  });
});

describe("scoping and the role check (FS13 review)", () => {
  it("another student's goal id under a managed student returns 404 and writes nothing", async () => {
    useGoal({ studentId: "stu-someone-else" });
    const res = await patch({ confirm: true });

    assert.equal(res.status, 404);
    assert.equal((await res.json()).error, "Goal not found for this student.");
    assert.equal(mockGoalUpdate.mock.callCount(), 0);
    const where = (mockGoalFindFirst.mock.calls[0].arguments[0] as { where: GoalWhere }).where;
    assert.deepEqual(where, { id: current.id, studentId: STUDENT_ID });
  });

  it("a student session is refused by the real withTeacherAuth", async () => {
    currentSession = mockStudentSession();
    const res = await patch({ confirm: true });

    assert.equal(res.status, 403);
    assert.equal(mockStudentFindFirst.mock.callCount(), 0);
    assert.equal(mockGoalFindFirst.mock.callCount(), 0);
    assert.equal(mockGoalUpdate.mock.callCount(), 0);
  });

  it("an unreadable body is still a 400 'Invalid JSON body.'", async () => {
    const res = await route.PATCH(
      new Request(`http://localhost/api/teacher/students/${STUDENT_ID}/goals/${current.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: "{not json",
      }),
      { params: Promise.resolve({ id: STUDENT_ID, goalId: current.id }) },
    );
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, "Invalid JSON body.");
  });
});

describe("audit record for a staff confirmation (FS13 review)", () => {
  for (const [label, body] of [
    ["an explicit confirm", { confirm: true }],
    ["a confirming move", { status: "active" }],
  ] as const) {
    it(`records ${label}: who, which student, which goal, no goal text`, async () => {
      const res = await patch(body);

      assert.equal(res.status, 200);
      assert.equal(mockTryLogAuditEvent.mock.callCount(), 1);
      const input = mockTryLogAuditEvent.mock.calls[0].arguments[0];
      assert.equal(input.actorId, teacherSession.id);
      assert.equal(input.actorRole, "teacher");
      assert.equal(input.action, "teacher.goal.confirm");
      assert.equal(input.targetType, "goal");
      assert.equal(input.targetId, current.id);
      assert.deepEqual(input.metadata, { studentId: STUDENT_ID, status: body.confirm ? "confirmed" : "active" });
      assert.doesNotMatch(JSON.stringify(input), /OSHA-10/, "no goal text in the audit row");
    });
  }

  it("records nothing for a review, a pathway change or a dismissal", async () => {
    await patch({ reviewed: true });
    await patch({ pathwayId: null });
    await patch({ status: "abandoned" });
    assert.equal(mockTryLogAuditEvent.mock.callCount(), 0);
  });

  it("a progression failure after the write answers 200 with the changed goal, and keeps the audit row and the memory", async () => {
    mockEnsureGoalLevelProgression.mock.mockImplementation(async () => {
      throw new Error("progression down");
    });
    const res = await patch({ confirm: true });

    assert.equal(res.status, 200);
    assert.equal((await res.json()).goal.status, "confirmed");
    assert.equal(mockGoalUpdate.mock.callCount(), 1);
    assert.equal(mockTryLogAuditEvent.mock.callCount(), 1);
    assert.equal(mockRecordGoalConfirmationMemory.mock.callCount(), 1);
  });
});

describe("wrong-typed body fields (FS13 review)", () => {
  for (const [body, message] of [
    [{ confirm: "true" }, "Confirm must be true or false."],
    [{ reviewed: 1 }, "Reviewed must be true or false."],
    [{ pathwayId: 5 }, "Choose a pathway from the list."],
  ] as const) {
    it(`${JSON.stringify(body)} answers 400 in plain words and writes nothing`, async () => {
      const res = await patch(body);

      assert.equal(res.status, 400);
      assert.equal((await res.json()).error, message);
      assert.equal(mockGoalUpdate.mock.callCount(), 0);
    });
  }
});
