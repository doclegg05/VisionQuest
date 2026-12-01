import assert from "node:assert/strict";
import { before, describe, it, mock } from "node:test";
import { createInitialState } from "./engine";
import type { StudentReadinessData } from "./fetch-readiness-data";

// The next step's goal facts come from ONE grouped read: the planning count,
// the monthly count and the proposed count. Every other read answers "none",
// so the result is decided by the goal rows below.
const goalCalls: { operation: string; args: unknown }[] = [];
const GOAL_GROUPS = [
  { level: "bhag", status: "active", _count: { _all: 1 } },
  { level: "monthly", status: "in_progress", _count: { _all: 2 } },
  { level: "monthly", status: "completed", _count: { _all: 1 } },
  { level: "weekly", status: "proposed", _count: { _all: 3 } },
  { level: "monthly", status: "proposed", _count: { _all: 1 } },
];

mock.module("@/lib/db", {
  namedExports: {
    prisma: {
      careerDiscovery: { findUnique: async () => ({ status: "complete" }) },
      goal: {
        count: async (args: unknown) => {
          goalCalls.push({ operation: "count", args });
          return 0;
        },
        groupBy: async (args: unknown) => {
          goalCalls.push({ operation: "groupBy", args });
          return GOAL_GROUPS;
        },
      },
      message: { count: async () => 0 },
      studentSavedJob: { count: async () => 0 },
      application: { count: async () => 0 },
      studentTask: { count: async () => 0 },
    },
  },
});

mock.module("@/lib/student-alerts", {
  namedExports: {
    countStudentVisibleAlerts: async () => 0,
    countStudentVisibleAlertsOfType: async () => 0,
  },
});

mock.module("./fetch-readiness-data", {
  namedExports: {
    fetchStudentReadinessData: async () => {
      throw new Error("readiness is preloaded in this test");
    },
  },
});

let nextStep: typeof import("./student-next-step");

before(async () => {
  nextStep = await import("./student-next-step");
});

function readiness(): StudentReadinessData {
  const part = (label: string) => ({ score: 0, max: 0, label });
  return {
    state: { ...createInitialState(), orientationComplete: true },
    readiness: {
      score: 0,
      breakdown: {
        orientation: part("Orientation"),
        goalPlanning: part("Goal planning"),
        bhagAchieved: part("Big goal"),
        certifications: part("Certifications"),
        portfolio: part("Portfolio"),
        consistency: part("Consistency"),
      },
    },
    orientationProgress: { completed: 0, total: 0 },
    bhagCompleted: false,
  };
}

describe("the next step's goal counts", () => {
  it("splits one grouped read into the planning, monthly and proposed counts", () => {
    assert.deepEqual(nextStep.goalCountsFromGroups(GOAL_GROUPS), {
      goalCount: 4,
      monthlyGoalCount: 3,
      proposedGoalCount: 4,
    });
  });

  it("counts nothing from an empty read", () => {
    assert.deepEqual(nextStep.goalCountsFromGroups([]), { goalCount: 0, monthlyGoalCount: 0, proposedGoalCount: 0 });
  });

  it("ignores a status that is neither planning nor proposed", () => {
    const rows = [
      { level: "monthly", status: "abandoned", _count: { _all: 5 } },
      { level: "monthly", status: "something-new", _count: { _all: 2 } },
      { level: "monthly", status: "active", _count: { _all: 1 } },
    ];
    assert.deepEqual(nextStep.goalCountsFromGroups(rows), { goalCount: 1, monthlyGoalCount: 1, proposedGoalCount: 0 });
  });

  it("counts a planning goal at an unexpected level as planning but not monthly", () => {
    const rows = [
      { level: "quarterly", status: "active", _count: { _all: 2 } },
      { level: "quarterly", status: "proposed", _count: { _all: 1 } },
    ];
    assert.deepEqual(nextStep.goalCountsFromGroups(rows), { goalCount: 2, monthlyGoalCount: 0, proposedGoalCount: 1 });
  });

  it("reads the planning statuses plus proposed, for this student only, grouped by level and status", () => {
    const query = nextStep.nextStepQueries("student-1").goalGroups;
    assert.deepEqual(query.by, ["level", "status"]);
    assert.deepEqual(query.where, {
      studentId: "student-1",
      status: { in: ["active", "in_progress", "confirmed", "blocked", "completed", "proposed"] },
    });
  });

  it("getStudentNextStep asks for the planning and proposed counts in one query", async () => {
    goalCalls.length = 0;
    const result = await nextStep.getStudentNextStep("student-1", readiness());

    const groupBys = goalCalls.filter((call) => call.operation === "groupBy");
    assert.equal(groupBys.length, 1);
    // The two goal counts left are the confirmation intercept and the
    // completed milestones, neither of which the grouped read can answer.
    assert.equal(goalCalls.filter((call) => call.operation === "count").length, 2);
    // Planning goals exist, so the proposed goals do not take the Goal step.
    assert.equal(result.currentStepKey, "learn");
  });
});
