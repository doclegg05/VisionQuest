import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { mockRequest, mockTeacherSession } from "@/lib/test-helpers";

// ---------------------------------------------------------------------------
// PATCH /api/teacher/students/[id]/goals/[goalId], the staff goal route.
//
// FS13: a goal Sage wrote down cannot count toward the plan until an
// instructor has confirmed it, and a staff move that accepts such a goal must
// record who confirmed it and when. The rule lives in
// src/lib/goals/transition-goal-status.ts, which this file does NOT mock.
// The classroom predicate (assertStaffCanManageStudent) is real too; only
// @/lib/db and the side-effect modules are mocked.
//
// The calls the teacher screen sends today (GoalsPlanTab.tsx: `confirm`,
// `reviewed`; GoalPathwayAssigner.tsx: `pathwayId`) are pinned below so the
// route behaves exactly as before for them.
// ---------------------------------------------------------------------------

const teacherSession = mockTeacherSession();

type UpdateArgs = { where: { id: string }; data: Record<string, unknown> };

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

function apiError(statusCode: number, message: string): Error & { statusCode: number } {
  const err = new Error(message) as Error & { statusCode: number };
  err.name = "ApiError";
  err.statusCode = statusCode;
  return err;
}

function toResponse(err: unknown): Response {
  if (err && typeof err === "object" && "statusCode" in err) {
    const statusCode = Number((err as { statusCode: number }).statusCode);
    const message = err instanceof Error ? err.message : "Request failed";
    return Response.json({ error: message }, { status: statusCode });
  }
  throw err;
}

// The auth wrapper is replaced by a passthrough that hands the handler a
// teacher session and turns ApiErrors into responses, like withErrorHandler.
mock.module("@/lib/api-error", {
  namedExports: {
    badRequest: (msg: string) => apiError(400, msg),
    notFound: (msg = "Not found") => apiError(404, msg),
    forbidden: (msg = "Forbidden") => apiError(403, msg),
    withTeacherAuth:
      <Args extends unknown[]>(handler: (sessionArg: typeof teacherSession, ...args: Args) => Promise<Response>) =>
      async (...args: Args) => {
        try {
          return await handler(teacherSession, ...args);
        } catch (err) {
          return toResponse(err);
        }
      },
  },
});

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
mock.module("@/lib/progression/engine", { namedExports: { recordBhagCompleted: () => ({}) } });
mock.module("@/lib/sage/memory/operation-memory", {
  namedExports: { recordGoalConfirmationMemory: mockRecordGoalConfirmationMemory },
});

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

function useGoal(overrides: Record<string, unknown> = {}) {
  current = goalRow(overrides);
  mockGoalFindFirst.mock.mockImplementation(async (args) => selected(current, args));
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
  ]) {
    fn.mock.resetCalls();
  }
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
