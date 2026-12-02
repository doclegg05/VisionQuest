import type { GoalLevel } from "@/lib/goals";
import type { GoalRecord } from "./GoalsPageClient";

/**
 * The Goals page's one way to add a goal: POST /api/goals, which validates
 * the level, text and parent. Both the goal board and the empty page use it.
 */
export async function createGoal(level: GoalLevel, content: string, parentId: string | null = null): Promise<GoalRecord> {
  const response = await fetch("/api/goals", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ level, content, status: "active", parentId }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.goal) {
    throw new Error(payload?.error || "Could not create the goal.");
  }
  return payload.goal as GoalRecord;
}
