/* eslint-disable @typescript-eslint/no-explicit-any -- mock scaffolding must accept many signatures */
import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-32-chars-minimum-ok!!";

const mockFileFindFirst = mock.fn() as any;
const mockItemFindUnique = mock.fn() as any;
const mockGoalFindFirst = mock.fn() as any;
const mockGoalUpdate = mock.fn(async () => ({})) as any;
const mockTransaction = mock.fn(async () => []) as any;
const mockSavedJobUpsert = mock.fn(async () => ({})) as any;
const mockListingFindFirst = mock.fn() as any;
const mockSaveJobEnrollmentFindFirst = mock.fn(async () => ({ classId: "class-1" })) as any;
const mockRecordOperation = mock.fn(async () => undefined) as any;
// submit_form now routes through applyStudentOrientationCompletion (P1-1):
// the progress upsert is the write sentinel, and the signature guard reads
// formSubmission rows ("Dress Code Policy" is a sign-step form, so the
// default fixture has its signed submission on file).
const mockProgressUpsert = mock.fn(async () => ({})) as any;
const mockSubmissionFindMany = mock.fn(async () => [{ formId: "dress-code" }]) as any;
// book_appointment re-reads open slots through listBookableAdvisors and writes
// the appointment itself. The audience filter lives in src/lib/advising.ts and
// is covered by src/lib/advising.test.ts; here the stand-in only records which
// audience the tool asked for.
const mockListBookableAdvisors = mock.fn(async (_options?: unknown) => []) as any;
const mockAppointmentCreate = mock.fn(async () => ({ id: "appt-1" })) as any;

mock.module("@/lib/classroom", {
  namedExports: { assertStaffCanManageStudent: async (_session: unknown, id: string) => ({ id }) },
});

mock.module("@/lib/db", {
  namedExports: {
    prisma: {
      fileUpload: {
        get findFirst() {
          return mockFileFindFirst;
        },
        update: mock.fn(async () => ({})),
      },
      orientationItem: {
        get findUnique() {
          return mockItemFindUnique;
        },
      },
      orientationProgress: {
        get upsert() {
          return mockProgressUpsert;
        },
      },
      formSubmission: {
        get findMany() {
          return mockSubmissionFindMany;
        },
      },
      goal: {
        get findFirst() {
          return mockGoalFindFirst;
        },
        get update() {
          return mockGoalUpdate;
        },
      },
      jobListing: {
        get findFirst() {
          return mockListingFindFirst;
        },
      },
      studentClassEnrollment: {
        get findFirst() {
          return mockSaveJobEnrollmentFindFirst;
        },
      },
      studentSavedJob: {
        get upsert() {
          return mockSavedJobUpsert;
        },
      },
      appointment: {
        get create() {
          return mockAppointmentCreate;
        },
      },
      certification: { findFirst: mock.fn(async () => null) },
      certRequirement: { updateMany: mock.fn(async () => ({ count: 0 })) },
      get $transaction() {
        return mockTransaction;
      },
    },
  },
});

mock.module("@/lib/advising", {
  exports: {
    listBookableAdvisors: mockListBookableAdvisors,
    sendAppointmentConfirmation: async () => undefined,
    syncStudentAlerts: async () => undefined,
  },
});

mock.module("../operations", {
  namedExports: {
    operationIdFor: (slug: string, clock: Date) => `op-${clock.getTime()}-${slug}`,
    recordOperation: mockRecordOperation,
  },
});

// The executor now enforces a per-student per-tool rate limit before execute.
// Stub it to always allow so these confirmation tests don't hit the real
// RateLimitEntry store (prismaAdmin / DB). Rate-limit behavior is covered by
// rate-limit.test.ts and executor-rate-limit.test.ts.
mock.module("./rate-limit", {
  namedExports: {
    checkToolRateLimit: async () => ({
      allowed: true,
      remaining: 99,
      resetTime: Date.now() + 86_400_000,
      limit: 100,
      window: "day",
    }),
    rateLimitMessage: () => "rate limited",
  },
});

// The shared goal transition path (src/lib/goals/transition-goal-status.ts)
// invalidates the goals cache and records progression/XP. Stub those side
// effects so update_goal_status tests can assert them without a DB.
const mockInvalidatePrefix = mock.fn() as any;
const mockEnsureGoalLevelProgression = mock.fn(async () => 0) as any;
const mockUpdateProgression = mock.fn(async () => ({})) as any;

mock.module("@/lib/cache", {
  namedExports: {
    cached: async (...args: any[]) => {
      const fn = args.find((a) => typeof a === "function");
      return fn();
    },
    invalidate: () => undefined,
    invalidatePrefix: mockInvalidatePrefix,
    invalidateChatContext: () => undefined,
    invalidateAllChatContext: () => undefined,
  },
});
mock.module("@/lib/goal-progression", {
  namedExports: { ensureGoalLevelProgression: mockEnsureGoalLevelProgression },
});
mock.module("@/lib/progression/service", {
  namedExports: { updateProgression: mockUpdateProgression },
});
// A staff confirmation writes the teacher.goal.confirm audit row inside the
// transition module. The executor's own audit write is a no-op here.
const mockTryLogAuditEvent = mock.fn(async () => ({ audited: true })) as any;
mock.module("@/lib/audit", {
  namedExports: {
    tryLogAuditEvent: mockTryLogAuditEvent,
    logAuditEvent: async () => undefined,
    recordStudentView: async () => ({ recorded: false }),
  },
});
// A staff confirmation writes Sage's "teacher confirmed the goal" memory.
const mockRecordGoalConfirmationMemory = mock.fn(async () => "stored") as any;
mock.module("@/lib/sage/memory/operation-memory", {
  namedExports: { recordGoalConfirmationMemory: mockRecordGoalConfirmationMemory },
});

let executeAgentTool: typeof import("./executor").executeAgentTool;
let createConfirmationToken: typeof import("./confirmation").createConfirmationToken;

before(async () => {
  ({ executeAgentTool } = await import("./executor"));
  ({ createConfirmationToken } = await import("./confirmation"));
});

function studentSession() {
  return { id: "stu-1", role: "student" } as any;
}

const SUBMIT_ARGS = { fileUploadId: "file-1", orientationItemId: "item-1" };

describe("write tools — confirmation enforcement", () => {
  beforeEach(() => {
    mockFileFindFirst.mock.resetCalls();
    mockItemFindUnique.mock.resetCalls();
    mockTransaction.mock.resetCalls();
    mockRecordOperation.mock.resetCalls();
    mockGoalFindFirst.mock.resetCalls();
    mockGoalUpdate.mock.resetCalls();
    mockProgressUpsert.mock.resetCalls();
    mockSubmissionFindMany.mock.resetCalls();
    mockFileFindFirst.mock.mockImplementation(async () => ({ id: "file-1", filename: "signed-form.pdf" }));
    mockItemFindUnique.mock.mockImplementation(async () => ({ id: "item-1", label: "Dress Code Policy" }));
    mockGoalFindFirst.mock.mockImplementation(async () => ({ id: "goal-1", content: "Finish CNA prep", status: "active" }));
    mockSubmissionFindMany.mock.mockImplementation(async () => [{ formId: "dress-code" }]);
  });

  it("unconfirmed submit_form returns a proposal card and writes NOTHING", async () => {
    const record = await executeAgentTool({
      session: studentSession(),
      conversationId: "conv-1",
      toolName: "submit_form",
      args: SUBMIT_ARGS,
    });

    assert.equal(record.result.status, "success");
    assert.equal(record.result.action?.action, "confirm_tool");
    assert.equal(mockProgressUpsert.mock.callCount(), 0); // no DB mutation
    // Proposal is ledgered
    assert.equal(mockRecordOperation.mock.calls[0].arguments[0].status, "proposed");
  });

  it("a model-forged 'confirmed' flag in args does not bypass the gate", async () => {
    const record = await executeAgentTool({
      session: studentSession(),
      conversationId: "conv-1",
      toolName: "submit_form",
      args: { ...SUBMIT_ARGS, confirmed: true, confirmedToken: "forged" } as any,
    });
    // Unknown args are stripped by schema validation OR ignored — either way
    // execution must not happen without a server-issued token.
    assert.equal(mockProgressUpsert.mock.callCount(), 0);
    assert.notEqual(record.result.summary.includes("Done"), true);
  });

  it("a valid token for the EXACT call executes it and ledgers executed", async () => {
    const token = createConfirmationToken(
      { toolName: "submit_form", args: SUBMIT_ARGS, sessionId: "stu-1", conversationId: "conv-1" },
      new Date(),
    );
    const record = await executeAgentTool({
      session: studentSession(),
      conversationId: "conv-1",
      toolName: "submit_form",
      args: SUBMIT_ARGS,
      confirmedToken: token,
    });

    assert.equal(record.result.status, "success");
    assert.match(record.result.summary, /Done/);
    assert.equal(mockProgressUpsert.mock.callCount(), 1);
    const statuses = mockRecordOperation.mock.calls.map((c: any) => c.arguments[0].status);
    assert.ok(statuses.includes("executed"));
  });

  it("submit_form against an unsigned sign-step item refuses completion (P0-1 via shared helper)", async () => {
    mockSubmissionFindMany.mock.mockImplementation(async () => []); // nothing signed
    const token = createConfirmationToken(
      { toolName: "submit_form", args: SUBMIT_ARGS, sessionId: "stu-1", conversationId: "conv-1" },
      new Date(),
    );
    const record = await executeAgentTool({
      session: studentSession(),
      conversationId: "conv-1",
      toolName: "submit_form",
      args: SUBMIT_ARGS,
      confirmedToken: token,
    });

    assert.equal(record.result.status, "success");
    assert.match(record.result.summary, /needs your signature/i);
    assert.equal(mockProgressUpsert.mock.callCount(), 0);
  });

  it("submit_form on an honor-system item reports pending instructor verification (P1-1)", async () => {
    mockItemFindUnique.mock.mockImplementation(async () => ({
      id: "item-1",
      label: "Complete TABE entry assessment",
    }));
    const token = createConfirmationToken(
      { toolName: "submit_form", args: SUBMIT_ARGS, sessionId: "stu-1", conversationId: "conv-1" },
      new Date(),
    );
    const record = await executeAgentTool({
      session: studentSession(),
      conversationId: "conv-1",
      toolName: "submit_form",
      args: SUBMIT_ARGS,
      confirmedToken: token,
    });

    assert.equal(record.result.status, "success");
    assert.match(record.result.summary, /instructor to verify/i);
    const upsert = mockProgressUpsert.mock.calls[0].arguments[0];
    assert.equal(upsert.update.completed, false);
    assert.equal(upsert.update.verificationStatus, "pending");
  });

  it("a token issued for different args is rejected — proposal again, no write", async () => {
    const token = createConfirmationToken(
      {
        toolName: "submit_form",
        args: { fileUploadId: "file-OTHER", orientationItemId: "item-1" },
        sessionId: "stu-1",
        conversationId: "conv-1",
      },
      new Date(),
    );
    const record = await executeAgentTool({
      session: studentSession(),
      conversationId: "conv-1",
      toolName: "submit_form",
      args: SUBMIT_ARGS,
      confirmedToken: token,
    });
    assert.equal(record.result.action?.action, "confirm_tool");
    assert.equal(mockTransaction.mock.callCount(), 0);
  });

  it("a token issued for another user is rejected", async () => {
    const token = createConfirmationToken(
      { toolName: "submit_form", args: SUBMIT_ARGS, sessionId: "stu-2", conversationId: "conv-1" },
      new Date(),
    );
    const record = await executeAgentTool({
      session: studentSession(),
      conversationId: "conv-1",
      toolName: "submit_form",
      args: SUBMIT_ARGS,
      confirmedToken: token,
    });
    assert.equal(record.result.action?.action, "confirm_tool");
    assert.equal(mockTransaction.mock.callCount(), 0);
  });
});

describe("write tools — staff-assisted target binding", () => {
  beforeEach(() => {
    mockFileFindFirst.mock.resetCalls();
    mockTransaction.mock.resetCalls();
    mockRecordOperation.mock.resetCalls();
    mockProgressUpsert.mock.resetCalls();
    mockSubmissionFindMany.mock.resetCalls();
    mockFileFindFirst.mock.mockImplementation(async () => ({ id: "file-1", filename: "signed-form.pdf" }));
    mockItemFindUnique.mock.mockImplementation(async () => ({ id: "item-1", label: "Dress Code Policy" }));
    mockSubmissionFindMany.mock.mockImplementation(async () => [{ formId: "dress-code" }]);
  });

  it("a token bound to targetStudentId cannot confirm without it — proposal again, no write", async () => {
    const token = createConfirmationToken(
      {
        toolName: "submit_form",
        args: SUBMIT_ARGS,
        sessionId: "teach-1",
        conversationId: "conv-1",
        targetStudentId: "stu-2",
      },
      new Date(),
    );
    const record = await executeAgentTool({
      session: { id: "teach-1", role: "teacher" } as any,
      conversationId: "conv-1",
      toolName: "submit_form",
      args: SUBMIT_ARGS,
      // targetStudentId deliberately omitted — token must not verify
      confirmedToken: token,
    });
    assert.equal(record.result.action?.action, "confirm_tool");
    assert.equal(mockProgressUpsert.mock.callCount(), 0);
  });

  it("teacher round-trip with targetStudentId executes against the TARGET student", async () => {
    const token = createConfirmationToken(
      {
        toolName: "submit_form",
        args: SUBMIT_ARGS,
        sessionId: "teach-1",
        conversationId: "conv-1",
        targetStudentId: "stu-2",
      },
      new Date(),
    );
    const record = await executeAgentTool({
      session: { id: "teach-1", role: "teacher" } as any,
      conversationId: "conv-1",
      toolName: "submit_form",
      args: SUBMIT_ARGS,
      targetStudentId: "stu-2",
      confirmedToken: token,
    });

    assert.equal(record.result.status, "success");
    assert.match(record.result.summary, /Done/);
    assert.equal(mockProgressUpsert.mock.callCount(), 1);
    // Ownership lookup must be scoped to the target student, not the teacher.
    const fileWhere = mockFileFindFirst.mock.calls[0].arguments[0].where;
    assert.equal(fileWhere.studentId, "stu-2");
    // The progress write lands on the target student too.
    const progressWhere = mockProgressUpsert.mock.calls[0].arguments[0].where;
    assert.equal(progressWhere.studentId_itemId.studentId, "stu-2");
  });

  it("a token bound to one target cannot confirm for a different target", async () => {
    const token = createConfirmationToken(
      {
        toolName: "submit_form",
        args: SUBMIT_ARGS,
        sessionId: "teach-1",
        conversationId: "conv-1",
        targetStudentId: "stu-2",
      },
      new Date(),
    );
    const record = await executeAgentTool({
      session: { id: "teach-1", role: "teacher" } as any,
      conversationId: "conv-1",
      toolName: "submit_form",
      args: SUBMIT_ARGS,
      targetStudentId: "stu-OTHER",
      confirmedToken: token,
    });
    assert.equal(record.result.action?.action, "confirm_tool");
    assert.equal(mockProgressUpsert.mock.callCount(), 0);
  });

  // Note: a STUDENT supplying targetStudentId to /api/chat/tool-confirm is
  // rejected with 400 at the route itself (isStaffRole guard in
  // src/app/api/chat/tool-confirm/route.ts) before any verification runs.

  it("teacher on-behalf-of execution ledgers the TARGET student, not just the teacher", async () => {
    const token = createConfirmationToken(
      {
        toolName: "submit_form",
        args: SUBMIT_ARGS,
        sessionId: "teach-1",
        conversationId: "conv-1",
        targetStudentId: "stu-2",
      },
      new Date(),
    );
    await executeAgentTool({
      session: { id: "teach-1", role: "teacher" } as any,
      conversationId: "conv-1",
      toolName: "submit_form",
      args: SUBMIT_ARGS,
      targetStudentId: "stu-2",
      confirmedToken: token,
    });

    const executed = mockRecordOperation.mock.calls
      .map((c: any) => c.arguments[0])
      .find((op: any) => op.status === "executed");
    assert.ok(executed, "expected an executed ledger entry");
    assert.equal(executed.actorType, "teacher");
    assert.equal(executed.actorId, "teach-1");
    assert.equal(executed.targetStudentId, "stu-2");
  });

  it("an unconfirmed teacher proposal also carries the target student", async () => {
    await executeAgentTool({
      session: { id: "teach-1", role: "teacher" } as any,
      conversationId: "conv-1",
      toolName: "submit_form",
      args: SUBMIT_ARGS,
      targetStudentId: "stu-2",
    });

    const proposed = mockRecordOperation.mock.calls
      .map((c: any) => c.arguments[0])
      .find((op: any) => op.status === "proposed");
    assert.ok(proposed, "expected a proposed ledger entry");
    assert.equal(proposed.targetStudentId, "stu-2");
  });

  it("student self-service execution carries their own id as the target", async () => {
    const token = createConfirmationToken(
      { toolName: "submit_form", args: SUBMIT_ARGS, sessionId: "stu-1", conversationId: "conv-1" },
      new Date(),
    );
    await executeAgentTool({
      session: studentSession(),
      conversationId: "conv-1",
      toolName: "submit_form",
      args: SUBMIT_ARGS,
      confirmedToken: token,
    });

    const executed = mockRecordOperation.mock.calls
      .map((c: any) => c.arguments[0])
      .find((op: any) => op.status === "executed");
    assert.ok(executed, "expected an executed ledger entry");
    assert.equal(executed.targetStudentId, "stu-1");
  });
});

describe("ledger attribution — tools that act on no student", () => {
  const CONFIG_ARGS = { key: "ai_provider", value: "local" };

  beforeEach(() => {
    mockRecordOperation.mock.resetCalls();
  });

  it("a staff chat's student target does not smear onto set_system_config's proposal", async () => {
    // The executor threads one conversation-level target onto every call in
    // the turn; a system-scope write must not claim that student was acted on.
    await executeAgentTool({
      session: { id: "admin-1", role: "admin" } as any,
      conversationId: "conv-1",
      toolName: "set_system_config",
      args: CONFIG_ARGS,
      targetStudentId: "stu-2",
    });

    const proposed = mockRecordOperation.mock.calls
      .map((c: any) => c.arguments[0])
      .find((op: any) => op.status === "proposed");
    assert.ok(proposed, "expected a proposed ledger entry");
    assert.equal(proposed.targetStudentId, null);
  });

  it("nor onto its post-confirmation ledger rows", async () => {
    const token = createConfirmationToken(
      {
        toolName: "set_system_config",
        args: CONFIG_ARGS,
        sessionId: "admin-1",
        conversationId: "conv-1",
        targetStudentId: "stu-2",
      },
      new Date(),
    );
    await executeAgentTool({
      session: { id: "admin-1", role: "admin" } as any,
      conversationId: "conv-1",
      toolName: "set_system_config",
      args: CONFIG_ARGS,
      targetStudentId: "stu-2",
      confirmedToken: token,
    });

    // The confirmed call ledgers executed (or failed, if the underlying
    // config write can't run under these mocks) — either way the attribution
    // rule is the same: no student target on a system-scope operation.
    const post = mockRecordOperation.mock.calls
      .map((c: any) => c.arguments[0])
      .filter((op: any) => op.status !== "proposed");
    assert.ok(post.length >= 1, "expected a post-confirmation ledger entry");
    for (const op of post) assert.equal(op.targetStudentId, null);
  });
});

describe("save_job — class scoping", () => {
  beforeEach(() => {
    mockListingFindFirst.mock.resetCalls();
    mockSaveJobEnrollmentFindFirst.mock.resetCalls();
    mockSavedJobUpsert.mock.resetCalls();
    mockSaveJobEnrollmentFindFirst.mock.mockImplementation(async () => ({ classId: "class-1" }));
    mockListingFindFirst.mock.mockImplementation(async () => ({
      id: "job-1",
      title: "CNA",
      company: "Beckley ARH",
    }));
  });

  it("looks the job up scoped to the student's own class board", async () => {
    await executeAgentTool({
      session: { id: "stu-1", role: "student" } as any,
      conversationId: "conv-1",
      toolName: "save_job",
      args: { jobListingId: "job-1" },
    });

    const where = mockListingFindFirst.mock.calls[0].arguments[0].where;
    assert.equal(where.id, "job-1");
    assert.deepEqual(where.classConfig, { classId: "class-1" });
  });

  it("refuses to save another cohort's job listing with the same not_your_class_board code as the HTTP route (S4)", async () => {
    // The id is real, but it lives on a different class's board (or the
    // program-wide browse pool) — same ambiguity POST /api/jobs/save has,
    // so this tool now gives the same plain-language message rather than
    // the bare "not found" a student can't act on.
    mockListingFindFirst.mock.mockImplementation(async () => null);

    const record = await executeAgentTool({
      session: { id: "stu-1", role: "student" } as any,
      conversationId: "conv-1",
      toolName: "save_job",
      args: { jobListingId: "other-class-job" },
    });

    assert.equal(record.result.status, "error");
    assert.match(record.result.summary, /class's board/i);
    assert.equal(mockSavedJobUpsert.mock.callCount(), 0);
  });

  it("refuses when the student has no active enrollment", async () => {
    mockSaveJobEnrollmentFindFirst.mock.mockImplementation(async () => null);

    const record = await executeAgentTool({
      session: { id: "stu-1", role: "student" } as any,
      conversationId: "conv-1",
      toolName: "save_job",
      args: { jobListingId: "job-1" },
    });

    assert.equal(record.result.status, "error");
    assert.equal(mockListingFindFirst.mock.callCount(), 0);
    assert.equal(mockSavedJobUpsert.mock.callCount(), 0);
  });
});

describe("write tools — role gating at the executor", () => {
  it("rejects a teacher calling the student-only save_job", async () => {
    const record = await executeAgentTool({
      session: { id: "teach-1", role: "teacher" } as any,
      conversationId: "conv-1",
      toolName: "save_job",
      args: { jobListingId: "job-1" },
    });
    assert.equal(record.result.status, "error");
    assert.match(record.result.summary, /permission/i);
    assert.equal(mockSavedJobUpsert.mock.callCount(), 0);
  });

  it("rejects unknown tools outright", async () => {
    const record = await executeAgentTool({
      session: studentSession(),
      conversationId: "conv-1",
      toolName: "drop_all_tables",
      args: {},
    });
    assert.equal(record.result.status, "error");
  });
});

describe("write tools — injection resistance", () => {
  beforeEach(() => {
    // Reset the counters this suite asserts on — earlier suites run
    // successful executions that would otherwise leak into the counts.
    mockProgressUpsert.mock.resetCalls();
    mockGoalUpdate.mock.resetCalls();
    mockFileFindFirst.mock.resetCalls();
  });

  it("goal status outside the allowed transitions is rejected", async () => {
    const token = createConfirmationToken(
      { toolName: "update_goal_status", args: { goalId: "goal-1", status: "archived" }, sessionId: "stu-1", conversationId: "conv-1" },
      new Date(),
    );
    const record = await executeAgentTool({
      session: studentSession(),
      conversationId: "conv-1",
      toolName: "update_goal_status",
      args: { goalId: "goal-1", status: "archived" },
      confirmedToken: token,
    });
    assert.equal(record.result.status, "error");
    assert.equal(mockGoalUpdate.mock.callCount(), 0);
  });

  it("cross-student file references fail ownership checks", async () => {
    mockFileFindFirst.mock.mockImplementation(async () => null); // not this student's file
    const record = await executeAgentTool({
      session: studentSession(),
      conversationId: "conv-1",
      toolName: "submit_form",
      args: { fileUploadId: "someone-elses-file", orientationItemId: "item-1" },
    });
    assert.equal(record.result.status, "error");
    assert.equal(mockProgressUpsert.mock.callCount(), 0);
  });
});

describe("update_goal_status — shared transition path (F22 / VQ-R-011)", () => {
  // The tool file has no import of @/lib/cache, @/lib/goal-progression, or
  // @/lib/progression/service. The only way these effects can fire from a
  // tool call is through src/lib/goals/transition-goal-status.ts, so observing
  // them proves the tool goes through the shared helper the HTTP route uses.
  function goalRow(overrides: Record<string, unknown> = {}) {
    return {
      id: "goal-1",
      studentId: "stu-1",
      level: "weekly",
      content: "Finish CNA prep",
      status: "active",
      sourceMessageId: null,
      ...overrides,
    };
  }

  function confirmedCall(args: Record<string, unknown>, session: any, targetStudentId?: string) {
    const token = createConfirmationToken(
      { toolName: "update_goal_status", args, sessionId: session.id, conversationId: "conv-1", targetStudentId },
      new Date(),
    );
    return executeAgentTool({
      session,
      conversationId: "conv-1",
      toolName: "update_goal_status",
      args,
      targetStudentId,
      confirmedToken: token,
    });
  }

  beforeEach(() => {
    mockGoalFindFirst.mock.resetCalls();
    mockGoalUpdate.mock.resetCalls();
    mockRecordOperation.mock.resetCalls();
    mockInvalidatePrefix.mock.resetCalls();
    mockEnsureGoalLevelProgression.mock.resetCalls();
    mockUpdateProgression.mock.resetCalls();
    mockGoalFindFirst.mock.mockImplementation(async () => goalRow());
    mockGoalUpdate.mock.mockImplementation(async ({ where, data }: any) => ({ ...goalRow(), id: where.id, ...data }));
  });

  it("a confirmed status change invalidates the goals cache and records level progression", async () => {
    const record = await confirmedCall({ goalId: "goal-1", status: "completed" }, studentSession());

    assert.equal(record.result.status, "success");
    assert.equal(mockGoalUpdate.mock.callCount(), 1);
    assert.equal(mockGoalUpdate.mock.calls[0].arguments[0].data.status, "completed");
    assert.deepEqual(mockInvalidatePrefix.mock.calls.map((c: any) => c.arguments[0]), ["goals:stu-1"]);
    assert.deepEqual(mockEnsureGoalLevelProgression.mock.calls[0].arguments, ["stu-1", ["weekly"]]);
    assert.equal(mockUpdateProgression.mock.callCount(), 0, "weekly goal completion awards no BHAG XP");
    const ledger = mockRecordOperation.mock.calls.at(-1).arguments[0];
    assert.equal(ledger.status, "executed");
  });

  it("completing a BHAG through the tool awards BHAG XP like the HTTP route", async () => {
    const bhag = goalRow({ level: "bhag", status: "confirmed" });
    mockGoalFindFirst.mock.mockImplementation(async () => bhag);
    mockGoalUpdate.mock.mockImplementation(async ({ data }: any) => ({ ...bhag, ...data }));

    const record = await confirmedCall({ goalId: "goal-1", status: "completed" }, studentSession());

    assert.equal(record.result.status, "success");
    assert.equal(mockUpdateProgression.mock.callCount(), 1);
    assert.equal(mockUpdateProgression.mock.calls[0].arguments[0], "stu-1");
    assert.deepEqual(mockEnsureGoalLevelProgression.mock.calls[0].arguments, ["stu-1", ["bhag"]]);
  });

  it("'paused' is stored as the lifecycle status 'blocked', never as an unknown status", async () => {
    const record = await confirmedCall({ goalId: "goal-1", status: "paused" }, studentSession());

    assert.equal(record.result.status, "success");
    assert.equal(mockGoalUpdate.mock.calls[0].arguments[0].data.status, "blocked");
    assert.deepEqual(mockInvalidatePrefix.mock.calls.map((c: any) => c.arguments[0]), ["goals:stu-1"]);
  });

  it("staff acting on a target student writes and progresses the TARGET's goal", async () => {
    mockGoalFindFirst.mock.mockImplementation(async () => goalRow({ studentId: "stu-2", status: "confirmed" }));

    const record = await confirmedCall(
      { goalId: "goal-1", status: "completed" },
      { id: "teach-1", role: "teacher" } as any,
      "stu-2",
    );

    assert.equal(record.result.status, "success");
    assert.equal(mockGoalFindFirst.mock.calls[0].arguments[0].where.studentId, "stu-2");
    assert.deepEqual(mockInvalidatePrefix.mock.calls.map((c: any) => c.arguments[0]), ["goals:stu-2"]);
    assert.equal(mockEnsureGoalLevelProgression.mock.calls[0].arguments[0], "stu-2");
  });
});

describe("update_goal_status — proposed-goal guard (F23 / VQ-R-005)", () => {
  function sageProposed(overrides: Record<string, unknown> = {}) {
    return {
      id: "goal-1",
      studentId: "stu-1",
      level: "weekly",
      content: "Earn the OSHA-10 card",
      status: "proposed",
      sourceMessageId: "msg-1",
      ...overrides,
    };
  }

  beforeEach(() => {
    mockGoalFindFirst.mock.resetCalls();
    mockGoalUpdate.mock.resetCalls();
    mockRecordOperation.mock.resetCalls();
    mockInvalidatePrefix.mock.resetCalls();
    mockEnsureGoalLevelProgression.mock.resetCalls();
    mockGoalFindFirst.mock.mockImplementation(async () => sageProposed());
    mockGoalUpdate.mock.mockImplementation(async ({ where, data }: any) => ({ ...sageProposed(), id: where.id, ...data }));
  });

  for (const status of ["completed", "active"]) {
    it(`a student asking Sage to mark a proposed goal '${status}' gets a plain refusal, no confirm card, no write`, async () => {
      const record = await executeAgentTool({
        session: studentSession(),
        conversationId: "conv-1",
        toolName: "update_goal_status",
        args: { goalId: "goal-1", status },
      });

      assert.equal(record.result.status, "error");
      assert.match(record.result.summary, /instructor/);
      assert.equal(record.result.action, undefined, "no confirmation card for a change the server refuses");
      assert.equal(mockGoalUpdate.mock.callCount(), 0);
      assert.equal(mockRecordOperation.mock.callCount(), 0, "nothing proposed to the ledger");
    });
  }

  it("a teacher acting on the student may complete the proposed goal (staff matrix), with effects", async () => {
    mockGoalFindFirst.mock.mockImplementation(async () => sageProposed({ studentId: "stu-2" }));
    const args = { goalId: "goal-1", status: "completed" };
    const token = createConfirmationToken(
      { toolName: "update_goal_status", args, sessionId: "teach-1", conversationId: "conv-1", targetStudentId: "stu-2" },
      new Date(),
    );

    const record = await executeAgentTool({
      session: { id: "teach-1", role: "teacher" } as any,
      conversationId: "conv-1",
      toolName: "update_goal_status",
      args,
      targetStudentId: "stu-2",
      confirmedToken: token,
    });

    assert.equal(record.result.status, "success");
    assert.equal(mockGoalUpdate.mock.calls[0].arguments[0].data.status, "completed");
    assert.equal(mockGoalUpdate.mock.calls[0].arguments[0].data.confirmedBy, "teach-1", "the teacher's move confirms it (FS13)");
    assert.deepEqual(mockInvalidatePrefix.mock.calls.map((c: any) => c.arguments[0]), ["goals:stu-2"]);
  });

  it("a teacher's confirming move through the tool writes the confirmation memory once (FS13)", async () => {
    mockRecordGoalConfirmationMemory.mock.resetCalls();
    mockGoalFindFirst.mock.mockImplementation(async () => sageProposed({ studentId: "stu-2", confirmedAt: null }));
    const args = { goalId: "goal-1", status: "active" };
    const token = createConfirmationToken(
      { toolName: "update_goal_status", args, sessionId: "teach-1", conversationId: "conv-1", targetStudentId: "stu-2" },
      new Date(),
    );

    const record = await executeAgentTool({
      session: { id: "teach-1", role: "teacher" } as any,
      conversationId: "conv-1",
      toolName: "update_goal_status",
      args,
      targetStudentId: "stu-2",
      confirmedToken: token,
    });

    assert.equal(record.result.status, "success", JSON.stringify(record.result));
    assert.equal(mockRecordGoalConfirmationMemory.mock.callCount(), 1);
    const params = mockRecordGoalConfirmationMemory.mock.calls[0].arguments[0];
    assert.equal(params.studentId, "stu-2");
    assert.equal(params.goalId, "goal-1");
  });

  it("a student moving a legacy 'paused' Sage goal to completed sends it back to the instructor (FS13)", async () => {
    const paused = sageProposed({ status: "paused", confirmedAt: null });
    mockGoalFindFirst.mock.mockImplementation(async () => paused);
    mockGoalUpdate.mock.mockImplementation(async ({ where, data }: any) => ({ ...paused, id: where.id, ...data }));
    const args = { goalId: "goal-1", status: "completed" };
    const token = createConfirmationToken(
      { toolName: "update_goal_status", args, sessionId: "stu-1", conversationId: "conv-1" },
      new Date(),
    );

    const record = await executeAgentTool({
      session: studentSession(),
      conversationId: "conv-1",
      toolName: "update_goal_status",
      args,
      confirmedToken: token,
    });

    assert.equal(record.result.status, "success");
    assert.equal(mockGoalUpdate.mock.calls[0].arguments[0].data.status, "proposed");
  });

  it("an instructor's confirming move says so on the card and in the summary, and the data records it (FS13)", async () => {
    mockGoalFindFirst.mock.mockImplementation(async () => sageProposed({ studentId: "stu-2", confirmedAt: null }));
    const args = { goalId: "goal-1", status: "active" };
    const teacher = { id: "teach-1", role: "teacher" } as any;

    const card = await executeAgentTool({
      session: teacher,
      conversationId: "conv-1",
      toolName: "update_goal_status",
      args,
      targetStudentId: "stu-2",
    });
    assert.equal(card.result.summary, 'Confirm the goal "Earn the OSHA-10 card" and mark it active?');
    assert.equal((card.result as any).action.label, "Confirm and mark active");

    const token = createConfirmationToken(
      { toolName: "update_goal_status", args, sessionId: "teach-1", conversationId: "conv-1", targetStudentId: "stu-2" },
      new Date(),
    );
    const record = await executeAgentTool({
      session: teacher,
      conversationId: "conv-1",
      toolName: "update_goal_status",
      args,
      targetStudentId: "stu-2",
      confirmedToken: token,
    });
    assert.equal(record.result.summary, "Goal confirmed and marked active.");
    assert.deepEqual(record.result.data, { goalId: "goal-1", status: "active", confirmed: true });
  });

  it("the confirming card names the goal, cut to 80 characters like the other cards", async () => {
    const long = "x".repeat(120);
    mockGoalFindFirst.mock.mockImplementation(async () => sageProposed({ studentId: "stu-2", content: long, confirmedAt: null }));
    const card = await executeAgentTool({
      session: { id: "teach-1", role: "teacher" } as any,
      conversationId: "conv-1",
      toolName: "update_goal_status",
      args: { goalId: "goal-1", status: "completed" },
      targetStudentId: "stu-2",
    });
    assert.equal(card.result.summary, `Confirm the goal "${"x".repeat(80)}" and mark it completed?`);
  });

  it("an instructor's confirmation through the tool writes the teacher.goal.confirm audit row (FS13)", async () => {
    mockTryLogAuditEvent.mock.resetCalls();
    mockGoalFindFirst.mock.mockImplementation(async () => sageProposed({ studentId: "stu-2", confirmedAt: null }));
    const args = { goalId: "goal-1", status: "active" };
    const token = createConfirmationToken(
      { toolName: "update_goal_status", args, sessionId: "teach-1", conversationId: "conv-1", targetStudentId: "stu-2" },
      new Date(),
    );
    await executeAgentTool({
      session: { id: "teach-1", role: "teacher" } as any,
      conversationId: "conv-1",
      toolName: "update_goal_status",
      args,
      targetStudentId: "stu-2",
      confirmedToken: token,
    });

    assert.equal(mockTryLogAuditEvent.mock.callCount(), 1);
    const input = mockTryLogAuditEvent.mock.calls[0].arguments[0];
    assert.equal(input.actorId, "teach-1");
    assert.equal(input.action, "teacher.goal.confirm");
    assert.equal(input.targetId, "goal-1");
    assert.deepEqual(input.metadata, { studentId: "stu-2", status: "active" });
    assert.doesNotMatch(JSON.stringify(input), /OSHA-10/);
  });

  it("a progression failure after the write still reports success and ledgers the operation as executed (FS13)", async () => {
    mockRecordOperation.mock.resetCalls();
    mockEnsureGoalLevelProgression.mock.mockImplementationOnce(async () => {
      throw new Error("progression down");
    });
    mockGoalFindFirst.mock.mockImplementation(async () => sageProposed({ studentId: "stu-2", confirmedAt: null }));
    const args = { goalId: "goal-1", status: "active" };
    const token = createConfirmationToken(
      { toolName: "update_goal_status", args, sessionId: "teach-1", conversationId: "conv-1", targetStudentId: "stu-2" },
      new Date(),
    );
    const record = await executeAgentTool({
      session: { id: "teach-1", role: "teacher" } as any,
      conversationId: "conv-1",
      toolName: "update_goal_status",
      args,
      targetStudentId: "stu-2",
      confirmedToken: token,
    });

    assert.equal(record.result.status, "success");
    assert.equal(record.result.summary, "Goal confirmed and marked active.");
    const statuses = mockRecordOperation.mock.calls.map((c: any) => c.arguments[0].status);
    assert.ok(statuses.includes("executed"), `ledger statuses: ${statuses.join(",")}`);
    assert.ok(!statuses.includes("failed"));
  });

  it("an instructor's move that confirms nothing keeps the plain wording", async () => {
    mockGoalFindFirst.mock.mockImplementation(async () =>
      sageProposed({ studentId: "stu-2", status: "active", confirmedAt: new Date("2026-11-20T10:00:00Z") }),
    );
    const card = await executeAgentTool({
      session: { id: "teach-1", role: "teacher" } as any,
      conversationId: "conv-1",
      toolName: "update_goal_status",
      args: { goalId: "goal-1", status: "completed" },
      targetStudentId: "stu-2",
    });
    assert.match(card.result.summary, /^Mark the goal ".*" as completed\?$/);
  });

  it("the tool's name, description and parameters are unchanged", async () => {
    const { WRITE_TOOLS } = await import("./write-tools");
    const tool = WRITE_TOOLS.find((t) => t.name === "update_goal_status");
    assert.ok(tool);
    assert.equal(
      tool.description,
      "Update the status of one of the student's goals (active, paused, or completed). Requires user confirmation.",
    );
    assert.deepEqual(tool.parameters, {
      type: "object",
      properties: {
        goalId: { type: "string", description: "The goal's id." },
        status: { type: "string", enum: ["active", "paused", "completed"], description: "The new status." },
      },
      required: ["goalId", "status"],
    });
  });

  it("a student's revive writes no confirmation memory and earns no goal XP (FS13)", async () => {
    mockRecordGoalConfirmationMemory.mock.resetCalls();
    mockEnsureGoalLevelProgression.mock.resetCalls();
    mockUpdateProgression.mock.resetCalls();
    const dismissed = sageProposed({ status: "abandoned", confirmedAt: null, level: "bhag" });
    mockGoalFindFirst.mock.mockImplementation(async () => dismissed);
    mockGoalUpdate.mock.mockImplementation(async ({ where, data }: any) => ({ ...dismissed, id: where.id, ...data }));
    const args = { goalId: "goal-1", status: "completed" };
    const token = createConfirmationToken(
      { toolName: "update_goal_status", args, sessionId: "stu-1", conversationId: "conv-1" },
      new Date(),
    );

    await executeAgentTool({
      session: studentSession(),
      conversationId: "conv-1",
      toolName: "update_goal_status",
      args,
      confirmedToken: token,
    });

    assert.equal(mockGoalUpdate.mock.calls[0].arguments[0].data.status, "proposed");
    assert.equal(mockRecordGoalConfirmationMemory.mock.callCount(), 0);
    assert.equal(mockEnsureGoalLevelProgression.mock.callCount(), 0, "no goal-level XP while it waits");
    assert.equal(mockUpdateProgression.mock.callCount(), 0, "no BHAG-completed XP while it waits");
  });

  it("loads confirmedAt so the shared rule can tell who confirmed the goal (FS13)", async () => {
    await executeAgentTool({
      session: studentSession(),
      conversationId: "conv-1",
      toolName: "update_goal_status",
      args: { goalId: "goal-1", status: "active" },
    });
    assert.equal(mockGoalFindFirst.mock.calls[0].arguments[0].select.confirmedAt, true);
  });

  it("a student bringing back a dismissed Sage goal sees it go back to the instructor, in plain words (FS13)", async () => {
    const dismissed = sageProposed({ status: "abandoned", confirmedAt: null });
    mockGoalFindFirst.mock.mockImplementation(async () => dismissed);
    mockGoalUpdate.mock.mockImplementation(async ({ where, data }: any) => ({ ...dismissed, id: where.id, ...data }));
    const args = { goalId: "goal-1", status: "active" };

    const card = await executeAgentTool({
      session: studentSession(),
      conversationId: "conv-1",
      toolName: "update_goal_status",
      args,
    });
    assert.match(JSON.stringify(card.result), /Your instructor will check it before it counts/);

    const token = createConfirmationToken(
      { toolName: "update_goal_status", args, sessionId: "stu-1", conversationId: "conv-1" },
      new Date(),
    );
    const record = await executeAgentTool({
      session: studentSession(),
      conversationId: "conv-1",
      toolName: "update_goal_status",
      args,
      confirmedToken: token,
    });

    assert.equal(record.result.status, "success");
    assert.equal(mockGoalUpdate.mock.calls[0].arguments[0].data.status, "proposed");
    assert.equal(
      record.result.summary,
      "Your goal is back on your list. Your instructor will check it before it counts.",
    );
    assert.doesNotMatch(record.result.summary, /update_goal_status|goalId/);
  });
});

describe("book_appointment, by booking audience (cohort demo)", () => {
  const SLOT = {
    startsAt: "2026-10-20T14:00:00.000Z",
    endsAt: "2026-10-20T14:30:00.000Z",
    locationType: "virtual",
    locationLabel: "Zoom",
    meetingUrl: null,
  };
  const REAL_ADVISOR = { advisorId: "adv-real", advisorName: "Ms. Legg", slots: [SLOT] };
  const DEMO_ADVISOR = { advisorId: "adv-demo", advisorName: "Demo Instructor", slots: [SLOT] };

  function demoStudentSession() {
    return { id: "stu-demo", role: "student", demoAccount: "student" } as any;
  }

  function audienceOf(options: unknown): string | undefined {
    return (options as { audience?: string } | undefined)?.audience;
  }

  async function bookAs(session: any, advisorId: string, confirmedToken?: string) {
    return executeAgentTool({
      session,
      conversationId: "conv-1",
      toolName: "book_appointment",
      args: { advisorId, startsAt: SLOT.startsAt },
      confirmedToken,
    });
  }

  beforeEach(() => {
    mockListBookableAdvisors.mock.resetCalls();
    mockAppointmentCreate.mock.resetCalls();
    mockRecordOperation.mock.resetCalls();
    // The demo audience is offered the demo instructor; everyone else the
    // real advisor.
    mockListBookableAdvisors.mock.mockImplementation(async (options: unknown) =>
      audienceOf(options) === "demo" ? [DEMO_ADVISOR] : [REAL_ADVISOR],
    );
  });

  it("proposes the demo instructor's slot to a demo student, reading the demo audience", async () => {
    const record = await bookAs(demoStudentSession(), DEMO_ADVISOR.advisorId);

    assert.equal(record.result.status, "success");
    assert.equal(record.result.action?.action, "confirm_tool");
    assert.match(record.result.summary, /Demo Instructor/);
    assert.equal(audienceOf(mockListBookableAdvisors.mock.calls[0].arguments[0]), "demo");
    assert.equal(mockAppointmentCreate.mock.callCount(), 0);
  });

  it("refuses a demo student booking a real advisor's slot as no longer available", async () => {
    const record = await bookAs(demoStudentSession(), REAL_ADVISOR.advisorId);

    assert.equal(record.result.status, "error");
    assert.equal(record.result.summary, "That time slot is no longer available.");
    assert.equal(record.result.action, undefined, "no confirmation card for a slot the server refuses");
    assert.equal(mockAppointmentCreate.mock.callCount(), 0);
  });

  it("refuses a real student booking the demo instructor's slot as no longer available", async () => {
    const record = await bookAs(studentSession(), DEMO_ADVISOR.advisorId);

    assert.equal(record.result.status, "error");
    assert.equal(record.result.summary, "That time slot is no longer available.");
    assert.equal(audienceOf(mockListBookableAdvisors.mock.calls[0].arguments[0]), "standard");
    assert.equal(mockAppointmentCreate.mock.callCount(), 0);
  });

  it("books the demo instructor for a demo student once confirmed", async () => {
    const args = { advisorId: DEMO_ADVISOR.advisorId, startsAt: SLOT.startsAt };
    const token = createConfirmationToken(
      { toolName: "book_appointment", args, sessionId: "stu-demo", conversationId: "conv-1" },
      new Date(),
    );

    const record = await bookAs(demoStudentSession(), DEMO_ADVISOR.advisorId, token);

    assert.equal(record.result.status, "success");
    assert.equal(mockAppointmentCreate.mock.callCount(), 1);
    const { data } = mockAppointmentCreate.mock.calls[0].arguments[0];
    assert.equal(data.studentId, "stu-demo");
    assert.equal(data.advisorId, DEMO_ADVISOR.advisorId);
  });
});
