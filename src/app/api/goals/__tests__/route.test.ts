import assert from "node:assert/strict";
import { before, describe, it, mock } from "node:test";
import { mockRequest, mockStudentSession } from "@/lib/test-helpers";
import { GOAL_CONTENT_MAX_LENGTH, GOAL_CONTENT_TOO_LONG_CODE } from "@/lib/goals";

// ---------------------------------------------------------------------------
// POST /api/goals: the too-long refusal carries its own code (FS8 round 3,
// item 9), and the Goals page reads that code, not the English message.
// The registry middleware is mocked as a passthrough that answers an
// ApiError the way the real one does ({ error, code } with its status).
// ---------------------------------------------------------------------------

const studentSession = mockStudentSession();
const mockGoalCreate = mock.fn(async () => ({}));

mock.module("@/lib/registry/middleware", {
  namedExports: {
    withRegistry:
      (_toolId: string, handler: (session: unknown, req: Request, ctx: unknown, tool: unknown) => Promise<Response>) =>
      async (req: Request, ctx: unknown) => {
        try {
          return await handler(studentSession, req, ctx, { id: "goals.create" });
        } catch (err) {
          const { statusCode, message, code } = err as { statusCode: number; message: string; code?: string };
          return Response.json({ error: message, code }, { status: statusCode });
        }
      },
  },
});
mock.module("@/lib/db", { namedExports: { prisma: { goal: { create: mockGoalCreate, findFirst: async () => null } } } });
mock.module("@/lib/cache", { namedExports: { cached: async () => [], invalidatePrefix: () => {} } });
mock.module("@/lib/goal-progression", { namedExports: { ensureGoalLevelProgression: async () => {} } });

let route: typeof import("../route");
let createGoalModule: typeof import("@/components/goals/create-goal");

before(async () => {
  route = await import("../route");
  createGoalModule = await import("@/components/goals/create-goal");
});

function post(content: string): Promise<Response> {
  return route.POST(
    mockRequest("/api/goals", { method: "POST", body: { level: "bhag", content, status: "active" } }),
    { params: Promise.resolve({}) },
  );
}

describe("POST /api/goals too-long refusal (FS8 round 3, item 9)", () => {
  it("keeps its status and message, and adds its own code", async () => {
    const response = await post("a".repeat(GOAL_CONTENT_MAX_LENGTH + 1));
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
      error: `Goal content must be ${GOAL_CONTENT_MAX_LENGTH} characters or fewer.`,
      code: GOAL_CONTENT_TOO_LONG_CODE,
    });
    assert.equal(mockGoalCreate.mock.callCount(), 0);
  });

  it("is read by the Goals page as too long, from the route's real answer", async () => {
    const answer = await post("a".repeat(GOAL_CONTENT_MAX_LENGTH + 1));
    mock.method(globalThis, "fetch", async () => answer);
    // Under the limit on the client, so the server's answer decides.
    const error = await createGoalModule.createGoal("bhag", "welder").catch((caught: unknown) => caught);
    mock.restoreAll();
    assert.ok(error instanceof createGoalModule.GoalSaveError);
    assert.equal(error.reason, "too_long");
  });

  it("does not read the English words: the same message without the code is a failed save", async () => {
    mock.method(globalThis, "fetch", async () =>
      Response.json({ error: `Goal content must be ${GOAL_CONTENT_MAX_LENGTH} characters or fewer.`, code: "BAD_REQUEST" }, { status: 400 }),
    );
    const error = await createGoalModule.createGoal("bhag", "welder").catch((caught: unknown) => caught);
    mock.restoreAll();
    assert.ok(error instanceof createGoalModule.GoalSaveError);
    assert.equal(error.reason, "failed");
  });
});
