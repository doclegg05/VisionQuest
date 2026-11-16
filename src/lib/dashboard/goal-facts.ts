/**
 * The five goal facts the dashboard needs, from one read of the student's
 * goals.
 *
 * `getStudentNextStep` and `fetchStudentReadinessData` ask the database five
 * questions about one student's goals with five queries. The dashboard asks
 * all five on every render, so it reads the rows once (four small columns)
 * and counts here. The definitions are theirs: the planning statuses come
 * from src/lib/goals.ts and the other two sets from student-next-step.ts, and
 * goal-facts.test.ts checks these counts against the five queries over every
 * kind of goal.
 */
import { prisma } from "@/lib/db";
import { goalCountsTowardPlan } from "@/lib/goals";
import {
  MILESTONE_GOAL_LEVELS,
  UNCONFIRMED_PLANNING_STATUSES,
  type GoalSignals,
} from "@/lib/progression/student-next-step";

export interface GoalFactRow {
  level: string;
  status: string;
  sourceMessageId: string | null;
  confirmedAt: Date | null;
}

export interface GoalFacts extends GoalSignals {
  /** A completed BHAG goal exists: what the readiness score reads. */
  bhagCompleted: boolean;
}

export function summarizeGoals(rows: readonly GoalFactRow[]): GoalFacts {
  const count = (matches: (row: GoalFactRow) => boolean) => rows.filter(matches).length;
  return {
    goalCount: count((row) => goalCountsTowardPlan(row.status)),
    monthlyGoalCount: count((row) => row.level === "monthly" && goalCountsTowardPlan(row.status)),
    sageProposedUnconfirmedGoalCount: count((row) =>
      UNCONFIRMED_PLANNING_STATUSES.includes(row.status) && row.sourceMessageId !== null && row.confirmedAt === null),
    completedMilestoneCount: count((row) => MILESTONE_GOAL_LEVELS.includes(row.level) && row.status === "completed"),
    bhagCompleted: rows.some((row) => row.level === "bhag" && row.status === "completed"),
  };
}

export async function readGoalFacts(studentId: string): Promise<GoalFacts> {
  const rows = await prisma.goal.findMany({
    where: { studentId },
    select: { level: true, status: true, sourceMessageId: true, confirmedAt: true },
  });
  return summarizeGoals(rows);
}
