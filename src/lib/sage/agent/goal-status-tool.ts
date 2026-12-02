/**
 * Helpers for the Sage `update_goal_status` write tool (write-tools.ts):
 * the tool's status vocabulary, the goal read, and the words a person sees
 * on the confirm card and in the result. The rules themselves live in
 * src/lib/goals/transition-goal-status.ts.
 */

import { prisma } from "@/lib/db";
import type { GoalStatus } from "@/lib/goals";
import type { GoalStatusChange, GoalTransitionResult } from "@/lib/goals/transition-goal-status";

export const GOAL_STATUS_TRANSITIONS = ["active", "paused", "completed"] as const;
type ToolGoalStatus = (typeof GOAL_STATUS_TRANSITIONS)[number];

/**
 * Tool vocabulary → stored lifecycle status. "paused" has no lifecycle status
 * of its own (GOAL_STATUSES in @/lib/goals); "blocked" is the closest, and it
 * keeps the goal out of the plan count the same way the old raw write did not.
 */
const TOOL_GOAL_STATUS: Record<ToolGoalStatus, GoalStatus> = {
  active: "active",
  paused: "blocked",
  completed: "completed",
};

export function toolGoalStatus(value: string): GoalStatus | null {
  const match = GOAL_STATUS_TRANSITIONS.find((word) => word === value);
  return match ? TOOL_GOAL_STATUS[match] : null;
}

/** The goal the tool acts on, scoped to its student. */
export function loadToolGoal(goalId: string, studentId: string) {
  return prisma.goal.findFirst({
    where: { id: goalId, studentId },
    select: {
      id: true,
      studentId: true,
      level: true,
      content: true,
      status: true,
      sourceMessageId: true,
      confirmedAt: true,
    },
  });
}

export interface GoalStatusCard {
  readonly summary: string;
  readonly label: string;
}

/** What the confirm card says before anything is written. */
export function goalStatusCard(goalContent: string, status: string, change: GoalStatusChange): GoalStatusCard {
  // Every card names the goal, so one click can only confirm what it shows.
  const goalText = goalContent.slice(0, 80);
  if (change.to === "proposed") {
    return {
      summary: `Bring back the goal "${goalText}"? Your instructor will check it before it counts.`,
      label: "Bring it back",
    };
  }
  if (change.confirms) {
    return { summary: `Confirm the goal "${goalText}" and mark it ${status}?`, label: `Confirm and mark ${status}` };
  }
  return { summary: `Mark the goal "${goalText}" as ${status}?`, label: `Mark ${status}` };
}

type WrittenResult = Extract<GoalTransitionResult, { ok: true }>;

/**
 * What the person reads after the write. A student reads it on the card, so
 * it names no tool or id field (see Known Issues on confirm-gated tools).
 */
export function goalStatusOutcome(goalId: string, status: string, to: GoalStatus, result: WrittenResult) {
  const stored = result.changed ? result.goal.status : to;
  if (stored === "proposed") {
    return {
      summary: "Your goal is back on your list. Your instructor will check it before it counts.",
      data: { goalId, status: stored },
    };
  }
  if (result.changed && result.confirmed) {
    return { summary: `Goal confirmed and marked ${status}.`, data: { goalId, status: stored, confirmed: true } };
  }
  return { summary: `Goal updated to ${to}.`, data: { goalId, status: stored } };
}
