import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { createInitialState } from "./engine";
import { makePreloadedReadiness } from "@/lib/student-alerts.test-support";

// A caller that already holds a count hands it to getStudentNextStep, which
// then must not query for it again. Every query is recorded by where clause,
// so a count that was read anyway shows up here.

const queries: string[] = [];
const counted = (name: string, value: number) => async () => { queries.push(name); return value; };

mock.module("@/lib/db", {
  exports: {
    prisma: {
      careerDiscovery: { findUnique: async () => { queries.push("careerDiscovery"); return { status: "complete" }; } },
      goal: {
        count: async ({ where }: { where: { level?: unknown; sourceMessageId?: unknown } }) => {
          const name = where.sourceMessageId ? "goal.sageProposed" : where.level === "monthly" ? "goal.monthly" : where.level ? "goal.milestones" : "goal.planning";
          queries.push(name);
          return name === "goal.planning" ? 99 : 0;
        },
      },
      message: { count: counted("message", 0) },
      studentSavedJob: { count: counted("studentSavedJob", 0) },
      application: { count: counted("application", 99) },
      studentAlert: { count: async ({ where }: { where: { type: { in: string[] } } }) => { queries.push(where.type.in.length === 1 ? "alert.jobsReady" : "alert.visible"); return 99; } },
      studentTask: { count: counted("studentTask", 0) },
    },
  },
});

let getStudentNextStep: typeof import("./student-next-step").getStudentNextStep;
before(async () => { ({ getStudentNextStep } = await import("./student-next-step")); });
beforeEach(() => { queries.length = 0; });

describe("getStudentNextStep with reads the caller already has", () => {
  it("issues every query itself when it is handed none", async () => {
    await getStudentNextStep("stu-1", makePreloadedReadiness());

    assert.deepEqual([...queries].sort(), [
      "alert.jobsReady", "alert.visible", "application", "careerDiscovery", "goal.milestones", "goal.monthly",
      "goal.planning", "goal.sageProposed", "message", "studentSavedJob", "studentTask",
    ]);
  });

  it("does not count again what the caller hands it", async () => {
    await getStudentNextStep("stu-1", makePreloadedReadiness(), {
      goalCount: async () => 0,
      applicationCount: async () => 0,
      openAlertCount: async () => 0,
    });

    assert.deepEqual([...queries].sort(), [
      "alert.jobsReady", "careerDiscovery", "goal.milestones", "goal.monthly", "goal.sageProposed",
      "message", "studentSavedJob", "studentTask",
    ]);
  });

  it("decides from the caller's values, not from a second read", async () => {
    // Orientation done and discovery complete, so the goal count decides the step.
    const readiness = { ...makePreloadedReadiness(), state: { ...createInitialState(), orientationComplete: true } };
    // The database says 99 goals, 99 applications and 99 alerts. The caller says none.
    const handed = await getStudentNextStep("stu-1", readiness, {
      goalCount: async () => 0,
      applicationCount: async () => 0,
      openAlertCount: async () => 0,
    });
    const read = await getStudentNextStep("stu-1", readiness);

    assert.equal(handed.currentStepKey, "goal");
    assert.equal(read.currentStepKey, "learn");
  });

  it("asks the caller only when it reaches that count, and only once", async () => {
    let asked = 0;
    await getStudentNextStep("stu-1", makePreloadedReadiness(), { openAlertCount: async () => { asked += 1; return 0; } });

    assert.equal(asked, 1);
  });
});
