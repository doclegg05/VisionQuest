/* eslint-disable @typescript-eslint/no-explicit-any -- mock scaffolding must accept many signatures */
import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { GOAL_STATUSES } from "@/lib/goals";

// ---------------------------------------------------------------------------
// applyGoalTransition — the ONE goal status transition path shared by
// PATCH /api/goals/[id] and the Sage `update_goal_status` write tool
// (2026-09-01 review F22 / VQ-R-011 and F23 / VQ-R-005).
//
// Effects under test: the Goal write, `goals:<studentId>` cache invalidation,
// level-set progression, and BHAG-completed XP. Chat-context invalidation is
// write-through in src/lib/db.ts (Goal is a watched model), so it is not
// asserted here.
// ---------------------------------------------------------------------------

const mockGoalUpdate = mock.fn() as any;
const mockInvalidatePrefix = mock.fn() as any;
const mockEnsureGoalLevelProgression = mock.fn(async () => 0) as any;
const mockUpdateProgression = mock.fn(async () => ({})) as any;
const mockRecordBhagCompleted = mock.fn() as any;

mock.module("@/lib/db", { namedExports: { prisma: { goal: { update: mockGoalUpdate } } } });
mock.module("@/lib/cache", { namedExports: { invalidatePrefix: mockInvalidatePrefix } });
mock.module("@/lib/goal-progression", {
  namedExports: { ensureGoalLevelProgression: mockEnsureGoalLevelProgression },
});
mock.module("@/lib/progression/service", { namedExports: { updateProgression: mockUpdateProgression } });
mock.module("@/lib/progression/engine", { namedExports: { recordBhagCompleted: mockRecordBhagCompleted } });
const mockRecordGoalConfirmationMemory = mock.fn(async () => "stored") as any;
mock.module("@/lib/sage/memory/operation-memory", {
  namedExports: { recordGoalConfirmationMemory: mockRecordGoalConfirmationMemory },
});
const mockTryLogAuditEvent = mock.fn(async () => ({ audited: true })) as any;
mock.module("@/lib/audit", { namedExports: { tryLogAuditEvent: mockTryLogAuditEvent } });

let helper: typeof import("./transition-goal-status");

before(async () => {
  helper = await import("./transition-goal-status");
});

const STUDENT = { kind: "student", id: "stu-1", role: "student" } as const;
const STAFF = { kind: "staff", id: "tch-1", role: "teacher" } as const;

type Snapshot = import("./transition-goal-status").GoalTransitionSnapshot;

function goal(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    id: "goal-1",
    studentId: "stu-1",
    level: "weekly",
    status: "active",
    sourceMessageId: null,
    confirmedAt: null,
    ...overrides,
  };
}

function resetAll() {
  mockGoalUpdate.mock.resetCalls();
  mockInvalidatePrefix.mock.resetCalls();
  mockEnsureGoalLevelProgression.mock.resetCalls();
  mockUpdateProgression.mock.resetCalls();
  mockRecordBhagCompleted.mock.resetCalls();
  mockRecordGoalConfirmationMemory.mock.resetCalls();
  mockTryLogAuditEvent.mock.resetCalls();
  mockUpdateProgression.mock.mockImplementation(async () => ({}));
  mockRecordGoalConfirmationMemory.mock.mockImplementation(async () => "stored");
  mockEnsureGoalLevelProgression.mock.mockImplementation(async () => 0);
  mockGoalUpdate.mock.mockImplementation(async ({ where, data }: any) => ({ ...goal(), id: where.id, ...data }));
}

describe("goalActorFor", () => {
  it("maps a student session to a student actor and staff roles to a staff actor", () => {
    assert.deepEqual(helper.goalActorFor({ id: "stu-1", role: "student" }), STUDENT);
    assert.deepEqual(helper.goalActorFor({ id: "tch-1", role: "teacher" }), STAFF);
    assert.deepEqual(helper.goalActorFor({ id: "adm-1", role: "admin" }), { kind: "staff", id: "adm-1", role: "admin" });
  });
});

describe("applyGoalTransition — effects (F22)", () => {
  beforeEach(resetAll);

  it("writes the status, invalidates the goals cache, and records level progression", async () => {
    const result = await helper.applyGoalTransition({ actor: STUDENT, goal: goal(), request: { to: "completed" } });

    assert.equal(result.ok, true);
    assert.equal(result.ok && result.changed, true);
    assert.equal(mockGoalUpdate.mock.callCount(), 1);
    const call = mockGoalUpdate.mock.calls[0].arguments[0];
    assert.deepEqual(call.where, { id: "goal-1" });
    assert.equal(call.data.status, "completed");
    assert.deepEqual(mockInvalidatePrefix.mock.calls.map((c: any) => c.arguments[0]), ["goals:stu-1"]);
    assert.equal(mockEnsureGoalLevelProgression.mock.callCount(), 1);
    assert.deepEqual(mockEnsureGoalLevelProgression.mock.calls[0].arguments, ["stu-1", ["weekly"]]);
    assert.equal(mockUpdateProgression.mock.callCount(), 0, "non-BHAG completion awards no BHAG XP");
  });

  it("awards BHAG XP through updateProgression when a BHAG is completed", async () => {
    const bhag = goal({ level: "bhag", status: "confirmed" });
    mockGoalUpdate.mock.mockImplementation(async ({ data }: any) => ({ ...bhag, ...data }));

    const result = await helper.applyGoalTransition({ actor: STUDENT, goal: bhag, request: { to: "completed" } });

    assert.equal(result.ok, true);
    assert.equal(mockUpdateProgression.mock.callCount(), 1);
    assert.equal(mockUpdateProgression.mock.calls[0].arguments[0], "stu-1");
    // The mutate handed to updateProgression is the BHAG-completed engine step.
    const mutate = mockUpdateProgression.mock.calls[0].arguments[1];
    const stateStub = {};
    mutate(stateStub);
    assert.equal(mockRecordBhagCompleted.mock.callCount(), 1);
    assert.equal(mockRecordBhagCompleted.mock.calls[0].arguments[0], stateStub);
  });

  it("skips level progression when the new status does not count toward the plan", async () => {
    await helper.applyGoalTransition({ actor: STUDENT, goal: goal(), request: { to: "abandoned" } });

    assert.equal(mockGoalUpdate.mock.callCount(), 1);
    assert.equal(mockInvalidatePrefix.mock.callCount(), 1);
    assert.equal(mockEnsureGoalLevelProgression.mock.callCount(), 0);
  });

  it("writes nothing when the requested status is already the current one", async () => {
    const result = await helper.applyGoalTransition({ actor: STUDENT, goal: goal(), request: { to: "active" } });

    assert.deepEqual(result, { ok: true, changed: false });
    assert.equal(mockGoalUpdate.mock.callCount(), 0);
    assert.equal(mockInvalidatePrefix.mock.callCount(), 0);
    assert.equal(mockEnsureGoalLevelProgression.mock.callCount(), 0);
  });

  it("merges non-status fields into the same write", async () => {
    const reviewedAt = new Date("2026-09-01T12:00:00Z");
    await helper.applyGoalTransition({
      actor: STUDENT,
      goal: goal(),
      request: {},
      fields: { content: "New wording", lastReviewedAt: reviewedAt },
    });

    assert.equal(mockGoalUpdate.mock.callCount(), 1);
    const data = mockGoalUpdate.mock.calls[0].arguments[0].data;
    assert.equal(data.content, "New wording");
    assert.equal(data.lastReviewedAt, reviewedAt);
    assert.equal(data.status, undefined);
    assert.equal(mockInvalidatePrefix.mock.callCount(), 1);
  });

  it("uses the goal's studentId, not the actor's, for cache and progression side effects", async () => {
    await helper.applyGoalTransition({
      actor: STAFF,
      goal: goal({ studentId: "stu-2", status: "confirmed" }),
      request: { to: "completed" },
    });

    assert.deepEqual(mockInvalidatePrefix.mock.calls[0].arguments, ["goals:stu-2"]);
    assert.equal(mockEnsureGoalLevelProgression.mock.calls[0].arguments[0], "stu-2");
  });
});

describe("applyGoalTransition — confirmation rules", () => {
  beforeEach(resetAll);

  it("refuses a student confirming a Sage-proposed goal (existing 403 wording preserved)", async () => {
    const result = await helper.applyGoalTransition({
      actor: STUDENT,
      goal: goal({ status: "proposed", sourceMessageId: "msg-1" }),
      request: { confirm: true },
    });

    assert.deepEqual(result, {
      ok: false,
      kind: "forbidden",
      message: "Sage suggested this goal — ask your instructor to confirm it.",
    });
    assert.equal(mockGoalUpdate.mock.callCount(), 0);
  });

  it("treats status: 'confirmed' as a confirmation request", async () => {
    const result = await helper.applyGoalTransition({
      actor: STUDENT,
      goal: goal({ status: "proposed", sourceMessageId: "msg-1" }),
      request: { to: "confirmed" },
    });

    assert.equal(result.ok, false);
    assert.equal(!result.ok && result.kind, "forbidden");
    assert.equal(mockGoalUpdate.mock.callCount(), 0);
  });

  it("lets a student confirm a goal they created themselves and stamps confirmedBy", async () => {
    const result = await helper.applyGoalTransition({ actor: STUDENT, goal: goal({ status: "active" }), request: { confirm: true } });

    assert.equal(result.ok, true);
    const data = mockGoalUpdate.mock.calls[0].arguments[0].data;
    assert.equal(data.status, "confirmed");
    assert.equal(data.confirmedBy, "stu-1");
    assert.ok(data.confirmedAt instanceof Date);
  });

  it("lets staff confirm a Sage-proposed goal and stamps the staff id", async () => {
    const result = await helper.applyGoalTransition({
      actor: STAFF,
      goal: goal({ status: "proposed", sourceMessageId: "msg-1" }),
      request: { confirm: true },
    });

    assert.equal(result.ok, true);
    const data = mockGoalUpdate.mock.calls[0].arguments[0].data;
    assert.equal(data.status, "confirmed");
    assert.equal(data.confirmedBy, "tch-1");
  });

  it("refuses confirmation from a status that is not confirmable", async () => {
    const result = await helper.applyGoalTransition({ actor: STAFF, goal: goal({ status: "completed" }), request: { confirm: true } });

    assert.deepEqual(result, { ok: false, kind: "invalid", message: "Cannot confirm a goal with status 'completed'." });
    assert.equal(mockGoalUpdate.mock.callCount(), 0);
  });
});

describe("decideGoalTransition — transition matrix (F23 / VQ-R-005)", () => {
  const sageProposed = () => goal({ status: "proposed", sourceMessageId: "msg-1" });
  const selfProposed = () => goal({ status: "proposed", sourceMessageId: null });

  it("publishes one row per lifecycle status for each actor, and no row targets proposed or confirmed", () => {
    for (const actor of ["student", "staff"] as const) {
      const table = helper.GOAL_TRANSITIONS[actor];
      assert.deepEqual(Object.keys(table).sort(), [...GOAL_STATUSES].sort(), `${actor} rows`);
      for (const [from, targets] of Object.entries(table)) {
        assert.ok(!targets.includes("proposed" as never), `${actor} ${from} must not target proposed`);
        assert.ok(!targets.includes("confirmed" as never), `${actor} ${from} must not target confirmed (confirm branch owns it)`);
        assert.ok(!targets.includes(from as never), `${actor} ${from} must not list itself`);
      }
    }
  });

  it("student may only dismiss a Sage-proposed goal; every other exit is refused in plain language", () => {
    for (const to of ["active", "in_progress", "blocked", "completed"] as const) {
      const decision = helper.decideGoalTransition(STUDENT, sageProposed(), { to });
      assert.equal(decision.ok, false, `proposed -> ${to} must be refused`);
      if (decision.ok) continue;
      assert.equal(decision.kind, "forbidden");
      assert.match(decision.message, /instructor/);
      assert.doesNotMatch(decision.message, /—/, "no em dash in new student-facing copy");
    }
    assert.deepEqual(helper.decideGoalTransition(STUDENT, sageProposed(), { to: "abandoned" }), {
      ok: true,
      change: { to: "abandoned", confirms: false },
    });
  });

  it("student must confirm a self-written proposed goal before completing it", () => {
    const refused = helper.decideGoalTransition(STUDENT, selfProposed(), { to: "completed" });
    assert.equal(refused.ok, false);
    if (!refused.ok) {
      assert.equal(refused.kind, "forbidden");
      assert.match(refused.message, /[Cc]onfirm this goal first/);
    }
    assert.deepEqual(helper.decideGoalTransition(STUDENT, selfProposed(), { to: "confirmed" }), {
      ok: true,
      change: { to: "confirmed", confirms: true },
    });
  });

  it("student may complete a Sage goal once staff confirmed it", () => {
    const confirmedSageGoal = goal({ status: "confirmed", sourceMessageId: "msg-1" });
    assert.deepEqual(helper.decideGoalTransition(STUDENT, confirmedSageGoal, { to: "completed" }), {
      ok: true,
      change: { to: "completed", confirms: false },
    });
  });

  it("nothing moves back to proposed, for either actor", () => {
    for (const actor of [STUDENT, STAFF]) {
      const decision = helper.decideGoalTransition(actor, goal({ status: "active" }), { to: "proposed" });
      assert.equal(decision.ok, false);
      if (!decision.ok) assert.equal(decision.kind, "invalid");
    }
  });

  it("staff may move a Sage-proposed goal anywhere the matrix allows, and that move confirms it (FS13)", () => {
    assert.deepEqual(helper.decideGoalTransition(STAFF, sageProposed(), { to: "completed" }), {
      ok: true,
      change: { to: "completed", confirms: true },
    });
    assert.deepEqual(helper.decideGoalTransition(STAFF, sageProposed(), { to: "active" }), {
      ok: true,
      change: { to: "active", confirms: true },
    });
  });

  it("a stored status outside the lifecycle (legacy 'paused') is treated as active so it can be repaired", () => {
    assert.deepEqual(helper.decideGoalTransition(STUDENT, goal({ status: "paused" }), { to: "completed" }), {
      ok: true,
      change: { to: "completed", confirms: false },
    });
  });
});

describe("applyGoalTransition — proposed-goal guard writes nothing (F23)", () => {
  beforeEach(resetAll);

  it("a refused student transition never reaches prisma or the side effects", async () => {
    const result = await helper.applyGoalTransition({
      actor: STUDENT,
      goal: goal({ level: "task", status: "proposed", sourceMessageId: "msg-1" }),
      request: { to: "completed" },
    });

    assert.equal(result.ok, false);
    assert.equal(mockGoalUpdate.mock.callCount(), 0);
    assert.equal(mockInvalidatePrefix.mock.callCount(), 0);
    assert.equal(mockEnsureGoalLevelProgression.mock.callCount(), 0);
    assert.equal(mockUpdateProgression.mock.callCount(), 0);
  });
});

// ---------------------------------------------------------------------------
// FS13: a goal Sage wrote down cannot count toward the plan until an
// instructor has confirmed it. Two paths around that rule:
//   A. a student dismisses a Sage-proposed goal, then brings it back;
//   B. staff move a Sage-proposed goal into a counting status without
//      confirming it, so nothing records that an instructor accepted it.
// ---------------------------------------------------------------------------

describe("FS13 A: a student reviving a dismissed Sage goal", () => {
  beforeEach(resetAll);

  const dismissedSageGoal = (overrides: Partial<Snapshot> = {}) =>
    goal({ status: "abandoned", sourceMessageId: "msg-1", confirmedAt: null, ...overrides });

  it("returns a never-confirmed Sage goal to proposed instead of a counting status", async () => {
    for (const to of ["active", "in_progress", "blocked", "completed"] as const) {
      resetAll();
      const result = await helper.applyGoalTransition({
        actor: STUDENT,
        goal: dismissedSageGoal(),
        request: { to },
      });
      assert.equal(result.ok, true, `abandoned -> ${to} should not dead-end the student`);
      assert.equal(mockGoalUpdate.mock.callCount(), 1);
      const { data } = mockGoalUpdate.mock.calls[0].arguments[0];
      assert.equal(data.status, "proposed", `abandoned -> ${to} must wait for the instructor again`);
      assert.equal(data.confirmedAt, undefined, "a student revive records no confirmation");
      assert.equal(data.confirmedBy, undefined);
      assert.equal(mockEnsureGoalLevelProgression.mock.callCount(), 0, "proposed does not count toward the plan");
      assert.equal(mockUpdateProgression.mock.callCount(), 0, "no BHAG XP for an unconfirmed goal");
    }
  });

  it("the Sage tool path (decide first) sees the same proposed outcome", () => {
    assert.deepEqual(helper.decideGoalTransition(STUDENT, dismissedSageGoal(), { to: "active" }), {
      ok: true,
      change: { to: "proposed", confirms: false },
    });
  });

  it("keeps today's revive for a Sage goal an instructor confirmed before it was dismissed", () => {
    const confirmedThenDismissed = dismissedSageGoal({ confirmedAt: new Date("2026-11-20T10:00:00Z") });
    assert.deepEqual(helper.decideGoalTransition(STUDENT, confirmedThenDismissed, { to: "active" }), {
      ok: true,
      change: { to: "active", confirms: false },
    });
  });

  it("keeps today's revive for a goal the student wrote themselves", () => {
    const selfWritten = dismissedSageGoal({ sourceMessageId: null });
    assert.deepEqual(helper.decideGoalTransition(STUDENT, selfWritten, { to: "active" }), {
      ok: true,
      change: { to: "active", confirms: false },
    });
  });
});

describe("FS13 B: staff moving a Sage-proposed goal into a counting status", () => {
  beforeEach(resetAll);

  for (const to of ["active", "in_progress", "blocked", "completed"] as const) {
    it(`records who confirmed it and when on proposed -> ${to}`, async () => {
      const before = Date.now();
      const result = await helper.applyGoalTransition({
        actor: STAFF,
        goal: goal({ status: "proposed", sourceMessageId: "msg-1", confirmedAt: null }),
        request: { to },
      });
      assert.equal(result.ok, true);
      const { data } = mockGoalUpdate.mock.calls[0].arguments[0];
      assert.equal(data.status, to, "staff keep the status they chose");
      assert.equal(data.confirmedBy, STAFF.id);
      assert.ok(data.confirmedAt instanceof Date, "confirmedAt is stamped");
      assert.ok(data.confirmedAt.getTime() >= before);
    });
  }

  it("records the confirmation when staff revive a never-confirmed dismissed Sage goal", async () => {
    await helper.applyGoalTransition({
      actor: STAFF,
      goal: goal({ status: "abandoned", sourceMessageId: "msg-1", confirmedAt: null }),
      request: { to: "active" },
    });
    const { data } = mockGoalUpdate.mock.calls[0].arguments[0];
    assert.equal(data.status, "active");
    assert.equal(data.confirmedBy, STAFF.id);
  });

  it("records no confirmation when staff dismiss a Sage-proposed goal", async () => {
    await helper.applyGoalTransition({
      actor: STAFF,
      goal: goal({ status: "proposed", sourceMessageId: "msg-1", confirmedAt: null }),
      request: { to: "abandoned" },
    });
    const { data } = mockGoalUpdate.mock.calls[0].arguments[0];
    assert.deepEqual(data, { status: "abandoned" });
  });

  it("does not overwrite an earlier confirmation or stamp a self-written goal", async () => {
    const earlier = new Date("2026-11-20T10:00:00Z");
    await helper.applyGoalTransition({
      actor: STAFF,
      goal: goal({ status: "abandoned", sourceMessageId: "msg-1", confirmedAt: earlier }),
      request: { to: "active" },
    });
    assert.deepEqual(mockGoalUpdate.mock.calls[0].arguments[0].data, { status: "active" });

    resetAll();
    await helper.applyGoalTransition({
      actor: STAFF,
      goal: goal({ status: "abandoned", sourceMessageId: null, confirmedAt: null }),
      request: { to: "active" },
    });
    assert.deepEqual(mockGoalUpdate.mock.calls[0].arguments[0].data, { status: "active" });
  });
});

// ---------------------------------------------------------------------------
// FS13 review round: legacy statuses, the confirmation memory, BHAG XP.
// ---------------------------------------------------------------------------

describe("FS13: a stored status outside the lifecycle (legacy 'paused')", () => {
  beforeEach(resetAll);

  const pausedSageGoal = (overrides: Partial<Snapshot> = {}) =>
    goal({ status: "paused", sourceMessageId: "msg-1", confirmedAt: null, ...overrides });

  it("a student's move of a never-confirmed Sage goal into a counting status returns it to proposed", async () => {
    for (const to of ["active", "in_progress", "blocked", "completed"] as const) {
      resetAll();
      const result = await helper.applyGoalTransition({
        actor: STUDENT,
        goal: pausedSageGoal({ level: "bhag" }),
        request: { to },
      });
      assert.equal(result.ok, true, `paused -> ${to}`);
      assert.equal(mockGoalUpdate.mock.calls[0].arguments[0].data.status, "proposed", `paused -> ${to}`);
      assert.equal(mockEnsureGoalLevelProgression.mock.callCount(), 0, "no goal-level XP");
      assert.equal(mockUpdateProgression.mock.callCount(), 0, "no BHAG XP");
    }
  });

  it("staff may repair it to active, and that confirms a never-confirmed Sage goal", () => {
    assert.deepEqual(helper.decideGoalTransition(STAFF, pausedSageGoal(), { to: "active" }), {
      ok: true,
      change: { to: "active", confirms: true },
    });
    assert.deepEqual(helper.decideGoalTransition(STAFF, pausedSageGoal({ sourceMessageId: null }), { to: "active" }), {
      ok: true,
      change: { to: "active", confirms: false },
    });
  });

  it("a student may repair their own goal to active", () => {
    assert.deepEqual(
      helper.decideGoalTransition(STUDENT, pausedSageGoal({ sourceMessageId: null }), { to: "active" }),
      { ok: true, change: { to: "active", confirms: false } },
    );
  });
});

describe("FS13: the confirmation memory lives in the transition", () => {
  beforeEach(resetAll);

  const sageProposed = () => goal({ status: "proposed", sourceMessageId: "msg-1", confirmedAt: null });

  it("a staff confirming move writes it once, with the goal's student and id", async () => {
    await helper.applyGoalTransition({ actor: STAFF, goal: sageProposed(), request: { to: "active" } });
    assert.equal(mockRecordGoalConfirmationMemory.mock.callCount(), 1);
    const params = mockRecordGoalConfirmationMemory.mock.calls[0].arguments[0];
    assert.equal(params.studentId, "stu-1");
    assert.equal(params.goalId, "goal-1");
    assert.equal(params.level, "weekly");
  });

  it("an explicit staff confirm writes it", async () => {
    await helper.applyGoalTransition({ actor: STAFF, goal: sageProposed(), request: { confirm: true } });
    assert.equal(mockRecordGoalConfirmationMemory.mock.callCount(), 1);
  });

  it("a student confirming their own goal, or any non-confirming move, writes nothing", async () => {
    await helper.applyGoalTransition({
      actor: STUDENT,
      goal: goal({ status: "proposed", sourceMessageId: null }),
      request: { confirm: true },
    });
    await helper.applyGoalTransition({ actor: STAFF, goal: sageProposed(), request: { to: "abandoned" } });
    assert.equal(mockRecordGoalConfirmationMemory.mock.callCount(), 0);
  });

  it("is written, with the audit row, even when progression throws after the write", async () => {
    mockEnsureGoalLevelProgression.mock.mockImplementation(async () => {
      throw new Error("progression down");
    });
    const result = await helper.applyGoalTransition({ actor: STAFF, goal: sageProposed(), request: { confirm: true } });
    assert.equal(result.ok, true);
    assert.equal(mockGoalUpdate.mock.callCount(), 1);
    assert.equal(mockRecordGoalConfirmationMemory.mock.callCount(), 1);
    assert.equal(mockTryLogAuditEvent.mock.callCount(), 1);
  });

  it("writes the teacher.goal.confirm audit row for a staff confirmation, with no goal text", async () => {
    for (const request of [{ confirm: true }, { to: "active" as const }]) {
      resetAll();
      await helper.applyGoalTransition({ actor: STAFF, goal: sageProposed(), request });
      assert.equal(mockTryLogAuditEvent.mock.callCount(), 1);
      const input = mockTryLogAuditEvent.mock.calls[0].arguments[0];
      assert.deepEqual(input, {
        actorId: "tch-1",
        actorRole: "teacher",
        action: "teacher.goal.confirm",
        targetType: "goal",
        targetId: "goal-1",
        summary: "Confirmed a goal.",
        metadata: { studentId: "stu-1", status: request.to ?? "confirmed" },
      });
    }
  });

  it("writes no audit row for a student's own confirm or a non-confirming staff move", async () => {
    await helper.applyGoalTransition({
      actor: STUDENT,
      goal: goal({ status: "proposed", sourceMessageId: null }),
      request: { confirm: true },
    });
    await helper.applyGoalTransition({ actor: STAFF, goal: sageProposed(), request: { to: "abandoned" } });
    assert.equal(mockTryLogAuditEvent.mock.callCount(), 0);
  });

  it("a failed memory write does not fail the request", async () => {
    mockRecordGoalConfirmationMemory.mock.mockImplementation(async () => {
      throw new Error("memory down");
    });
    const result = await helper.applyGoalTransition({ actor: STAFF, goal: sageProposed(), request: { confirm: true } });
    assert.equal(result.ok, true);
    await new Promise((resolve) => setImmediate(resolve));
  });
});

describe("FS13: BHAG XP on any write that leaves a Big Vision completed", () => {
  beforeEach(resetAll);

  it("reviewing an already completed BHAG asks for the BHAG award (the engine pays it once only)", async () => {
    const bhag = goal({ level: "bhag", status: "completed" });
    mockGoalUpdate.mock.mockImplementation(async ({ data }: any) => ({ ...bhag, ...data }));

    await helper.applyGoalTransition({
      actor: STAFF,
      goal: bhag,
      request: {},
      fields: { lastReviewedAt: new Date() },
    });

    assert.equal(mockGoalUpdate.mock.callCount(), 1);
    assert.equal(mockUpdateProgression.mock.callCount(), 1);
  });

  it("editing a completed BHAG's words asks for the award once", async () => {
    const bhag = goal({ level: "bhag", status: "completed" });
    mockGoalUpdate.mock.mockImplementation(async ({ data }: any) => ({ ...bhag, ...data }));
    await helper.applyGoalTransition({ actor: STAFF, goal: bhag, request: { to: "completed" }, fields: { content: "New words" } });
    assert.equal(mockGoalUpdate.mock.callCount(), 1);
    assert.equal(mockUpdateProgression.mock.callCount(), 1);
  });
});

describe("FS13: a progression failure after the write", () => {
  beforeEach(resetAll);

  it("returns success with the changed goal and logs a keyed alert without the student id or the message", async () => {
    mockEnsureGoalLevelProgression.mock.mockImplementation(async () => {
      throw new Error("secret detail stu-1");
    });
    const logged: string[] = [];
    const originalError = console.error;
    const originalLog = console.log;
    console.error = (...args: unknown[]) => void logged.push(args.map(String).join(" "));
    console.log = (...args: unknown[]) => void logged.push(args.map(String).join(" "));
    let result;
    try {
      result = await helper.applyGoalTransition({ actor: STUDENT, goal: goal({ status: "active" }), request: { to: "completed" } });
    } finally {
      console.error = originalError;
      console.log = originalLog;
    }

    assert.equal(result.ok, true);
    assert.equal(result.ok && result.changed && result.goal.status, "completed");
    const line = logged.find((entry) => entry.includes("goal_progression_after_write_failed"));
    assert.ok(line, "the alert key is logged");
    assert.doesNotMatch(line, /stu-1/, "no raw student id");
    assert.doesNotMatch(line, /secret detail/, "no error message");
  });

  it("the Big Vision XP skipped by the failure is paid on the next write, exactly once", async () => {
    const bhag = goal({ level: "bhag", status: "confirmed" });
    let stored: Record<string, unknown> = { ...bhag };
    mockGoalUpdate.mock.mockImplementation(async ({ data }: any) => {
      stored = { ...stored, ...data };
      return stored;
    });
    mockEnsureGoalLevelProgression.mock.mockImplementationOnce(async () => {
      throw new Error("progression down");
    });

    await helper.applyGoalTransition({ actor: STUDENT, goal: bhag, request: { to: "completed" } });
    assert.equal(mockUpdateProgression.mock.callCount(), 0, "skipped by the failure");

    await helper.applyGoalTransition({
      actor: STUDENT,
      goal: { ...bhag, status: "completed" },
      request: {},
      fields: { lastReviewedAt: new Date() },
    });
    assert.equal(mockUpdateProgression.mock.callCount(), 1, "paid on the next write");
    mockUpdateProgression.mock.calls[0].arguments[1]({});
    assert.equal(mockRecordBhagCompleted.mock.callCount(), 1, "the award is the BHAG-completed engine step");
  });
});
