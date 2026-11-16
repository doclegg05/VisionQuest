import assert from "node:assert/strict";
import { before, describe, it, mock } from "node:test";

// The dashboard reads a student's goals once and derives five facts from the
// rows. getStudentNextStep and fetchStudentReadinessData ask the database the
// same five questions with five queries, for their other callers. The two must
// agree, so this test answers those five queries from the same rows, by
// applying each where clause, and compares.

interface GoalRow { level: string; status: string; sourceMessageId: string | null; confirmedAt: Date | null }
type Filter = string | { in?: readonly string[]; not?: null } | null | undefined;
type Where = { studentId: string; level?: Filter; status?: Filter; sourceMessageId?: Filter; confirmedAt?: Filter };

let rows: GoalRow[] = [];

function fits(value: string | Date | null, filter: Filter): boolean {
  if (filter === undefined) return true;
  if (filter === null) return value === null;
  if (typeof filter === "string") return value === filter;
  if (filter.in) return typeof value === "string" && filter.in.includes(value);
  if ("not" in filter) return value !== null;
  throw new Error("goal store: a filter this test does not model");
}

function matching(where: Where): GoalRow[] {
  for (const key of Object.keys(where)) {
    if (!["studentId", "level", "status", "sourceMessageId", "confirmedAt"].includes(key)) {
      throw new Error(`goal store: unsupported where key "${key}"`);
    }
  }
  return rows.filter((row) =>
    fits(row.level, where.level) && fits(row.status, where.status) &&
    fits(row.sourceMessageId, where.sourceMessageId) && fits(row.confirmedAt, where.confirmedAt));
}

mock.module("@/lib/db", {
  exports: {
    prisma: {
      goal: {
        count: async ({ where }: { where: Where }) => matching(where).length,
        findFirst: async ({ where }: { where: Where }) => matching(where).map(() => ({ id: "goal" }))[0] ?? null,
        findMany: async ({ where }: { where: Where }) => matching(where),
      },
      progression: { findUnique: async () => null },
      orientationProgress: { count: async () => 0 },
      orientationItem: { count: async () => 0 },
      certification: { count: async () => 0 },
      portfolioItem: { count: async () => 0 },
      resumeData: { findUnique: async () => null },
      publicCredentialPage: { findUnique: async () => null },
      careerDiscovery: { findUnique: async () => null },
      message: { count: async () => 0 },
      studentSavedJob: { count: async () => 0 },
      application: { count: async () => 0 },
      studentAlert: { count: async () => 0 },
      studentTask: { count: async () => 0 },
    },
  },
});

let goalFacts: typeof import("./goal-facts");
let readGoalSignals: typeof import("@/lib/progression/student-next-step").readGoalSignals;
let fetchStudentReadinessData: typeof import("@/lib/progression/fetch-readiness-data").fetchStudentReadinessData;

before(async () => {
  goalFacts = await import("./goal-facts");
  ({ readGoalSignals } = await import("@/lib/progression/student-next-step"));
  ({ fetchStudentReadinessData } = await import("@/lib/progression/fetch-readiness-data"));
});

const LEVELS = ["bhag", "monthly", "weekly", "task", "daily"];
const STATUSES = ["proposed", "active", "in_progress", "confirmed", "blocked", "completed", "abandoned"];
const CONFIRMED_AT = new Date("2026-10-01T00:00:00Z");

/** Every level and status, proposed by Sage or not, confirmed or not: 140 rows. */
function everyKindOfGoal(): GoalRow[] {
  return LEVELS.flatMap((level) => STATUSES.flatMap((status) => [
    { level, status, sourceMessageId: null, confirmedAt: null },
    { level, status, sourceMessageId: null, confirmedAt: CONFIRMED_AT },
    { level, status, sourceMessageId: "msg-1", confirmedAt: null },
    { level, status, sourceMessageId: "msg-1", confirmedAt: CONFIRMED_AT },
  ]));
}

async function fromFiveQueries() {
  const signals = await readGoalSignals("stu-1", {});
  const readiness = await fetchStudentReadinessData("stu-1");
  return { ...signals, bhagCompleted: readiness.bhagCompleted };
}

describe("summarizeGoals", () => {
  it("agrees with the five queries over every kind of goal", async () => {
    rows = everyKindOfGoal();

    assert.deepEqual(goalFacts.summarizeGoals(rows), await fromFiveQueries());
  });

  it("agrees for each row on its own, so two wrong counts cannot cancel out", async () => {
    for (const row of everyKindOfGoal()) {
      rows = [row];
      assert.deepEqual(goalFacts.summarizeGoals(rows), await fromFiveQueries(), JSON.stringify(row));
    }
  });

  it("counts nothing for a student with no goals", () => {
    assert.deepEqual(goalFacts.summarizeGoals([]), {
      goalCount: 0, monthlyGoalCount: 0, sageProposedUnconfirmedGoalCount: 0, completedMilestoneCount: 0, bhagCompleted: false,
    });
  });

  it("reads the student's goals with one query", async () => {
    rows = everyKindOfGoal();

    assert.deepEqual(await goalFacts.readGoalFacts("stu-1"), goalFacts.summarizeGoals(rows));
  });
});
