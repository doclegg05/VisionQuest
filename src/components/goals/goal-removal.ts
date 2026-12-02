import type { ConfirmOptions } from "@/components/ui/useConfirm";
import type { GoalRecord } from "./GoalsPageClient";

/**
 * Removal relies on Undo, except where the impact is larger: the Big Vision,
 * and any goal with steps under it, ask first (B-32). The server does not
 * cascade: steps stay on the board (under "Other Tasks & Steps" when their
 * parent was a monthly or weekly goal), so the copy says they stay.
 */
export function removalConfirmation(
  target: Pick<GoalRecord, "id" | "level">,
  activeGoals: ReadonlyArray<Pick<GoalRecord, "parentId">>,
): ConfirmOptions | null {
  const stepCount = activeGoals.filter((g) => g.parentId === target.id).length;
  if (stepCount > 0) {
    return {
      title: target.level === "bhag" ? "Remove your Big Vision?" : "Remove this goal?",
      message:
        stepCount === 1
          ? "The step under it stays on your board."
          : `The ${stepCount} steps under it stay on your board.`,
      confirmLabel: "Remove",
    };
  }
  if (target.level === "bhag") {
    return {
      title: "Remove your Big Vision?",
      message: "You can write a new one any time.",
      confirmLabel: "Remove",
    };
  }
  return null;
}

/** Sends a removal once its undo window closes. `keepalive` lets it finish if the tab closes first. */
export async function sendGoalRemoval(goalId: string): Promise<GoalRecord> {
  const response = await fetch(`/api/goals/${goalId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "abandoned" }),
    keepalive: true,
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.goal) {
    throw new Error(payload?.error || "Could not remove the goal.");
  }
  return payload.goal as GoalRecord;
}

/**
 * Whether the Big Vision block shows. Not while every goal is one Sage wrote
 * down (the student waits on the instructor, FS1 review), and not once the last
 * goal is removed: the page then reloads into the empty state (FS8 review A6).
 */
export function showsBigVisionBlock(activeGoals: ReadonlyArray<Pick<GoalRecord, "level" | "status">>): boolean {
  return activeGoals.some((g) => g.level === "bhag" || g.status !== "proposed");
}

/** Saves a removal, then hands back the saved goal, then lets the page reload. Throws before either on failure. */
export async function commitGoalRemoval(
  goalId: string,
  hooks: { onRemoved: (goal: GoalRecord) => void; onCommitted: () => void | Promise<void> },
): Promise<void> {
  const updatedGoal = await sendGoalRemoval(goalId);
  hooks.onRemoved(updatedGoal);
  await hooks.onCommitted();
}
