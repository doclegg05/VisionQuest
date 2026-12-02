export const GOAL_LEVELS = ["bhag", "monthly", "weekly", "daily", "task"] as const;
export type GoalLevel = (typeof GOAL_LEVELS)[number];

/** The longest goal text the create route accepts (POST /api/goals). */
export const GOAL_CONTENT_MAX_LENGTH = 500;

/** The create route's code for that refusal, so the Goals page reads a code, not English words. */
export const GOAL_CONTENT_TOO_LONG_CODE = "GOAL_CONTENT_TOO_LONG";

export const GOAL_LEVEL_META: Record<GoalLevel, { label: string; icon: string }> = {
  bhag: { label: "Big Vision", icon: "⭐" },
  monthly: { label: "Monthly Goal", icon: "📅" },
  weekly: { label: "Weekly Goal", icon: "📆" },
  daily: { label: "Daily Goal", icon: "☀️" },
  task: { label: "Action Task", icon: "✅" },
};

export const GOAL_STATUSES = [
  "proposed",
  "active",
  "in_progress",
  "confirmed",
  "blocked",
  "completed",
  "abandoned",
] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];

export const GOAL_PLANNING_STATUSES = [
  "active",
  "in_progress",
  "confirmed",
  "blocked",
  "completed",
] as const satisfies readonly GoalStatus[];

export const GOAL_STATUS_LABELS: Record<GoalStatus, string> = {
  proposed: "Proposed",
  active: "Active",
  in_progress: "In Progress",
  confirmed: "Confirmed",
  blocked: "Blocked",
  completed: "Completed",
  abandoned: "Abandoned",
};

export function isGoalLevel(value: string): value is GoalLevel {
  return GOAL_LEVELS.includes(value as GoalLevel);
}

export function isGoalStatus(value: string): value is GoalStatus {
  return GOAL_STATUSES.includes(value as GoalStatus);
}

export function goalCountsTowardPlan(status: string): status is (typeof GOAL_PLANNING_STATUSES)[number] {
  return GOAL_PLANNING_STATUSES.includes(status as (typeof GOAL_PLANNING_STATUSES)[number]);
}

export function goalLevelLabel(level: string): string {
  return isGoalLevel(level) ? GOAL_LEVEL_META[level].label : level.replace(/_/g, " ");
}

export function goalStatusLabel(status: string): string {
  return isGoalStatus(status) ? GOAL_STATUS_LABELS[status] : status;
}
