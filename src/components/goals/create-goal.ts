import { GOAL_CONTENT_MAX_LENGTH, isGoalLevel, isGoalStatus, type GoalLevel } from "@/lib/goals";
import type { GoalRecord } from "./GoalsPageClient";

/** What a student reads when a goal does not save. The cause stays in `detail`. */
export const GOAL_SAVE_FAILED = "We couldn't save your goal. Check your internet, then try again.";
export const GOAL_TOO_LONG = "That's too long. Try a shorter answer.";

/** The level the empty Goals page's one field creates: the Big Vision, the page's top goal (FS8). */
export const FIRST_GOAL_LEVEL: GoalLevel = "bhag";

/**
 * A goal that did not save. `message` is the plain words above, safe to show.
 * `detail` holds the server's or browser's own error for a caller that logs
 * it; it is never shown, and it carries no student id.
 */
export class GoalSaveError extends Error {
  readonly reason: "too_long" | "failed";
  readonly detail: string;

  constructor(reason: "too_long" | "failed", detail: string) {
    super(reason === "too_long" ? GOAL_TOO_LONG : GOAL_SAVE_FAILED);
    this.name = "GoalSaveError";
    this.reason = reason;
    this.detail = detail;
  }
}

/** The route's length refusal (POST /api/goals), the only 400 that is the student's to fix. */
const TOO_LONG_REFUSAL = /characters or fewer/i;

/** The create route's reply, checked at the boundary: a goal record or null. */
function parseGoalRecord(payload: unknown): GoalRecord | null {
  if (typeof payload !== "object" || payload === null) return null;
  const goal = (payload as { goal?: unknown }).goal;
  if (typeof goal !== "object" || goal === null) return null;
  const { id, level, content, status, parentId, createdAt } = goal as Record<string, unknown>;
  if (typeof id !== "string" || typeof content !== "string" || typeof createdAt !== "string") return null;
  if (typeof level !== "string" || !isGoalLevel(level)) return null;
  if (typeof status !== "string" || !isGoalStatus(status)) return null;
  if (parentId !== null && typeof parentId !== "string") return null;
  return { id, level, content, status, parentId, createdAt };
}

function errorText(payload: unknown): string {
  const error = typeof payload === "object" && payload !== null ? (payload as { error?: unknown }).error : undefined;
  return typeof error === "string" ? error : "";
}

/**
 * The Goals page's one way to add a goal: POST /api/goals, which validates the
 * level, text and parent. Both the goal board and the empty page use it, and
 * both show only GoalSaveError's plain words.
 */
export async function createGoal(level: GoalLevel, content: string, parentId: string | null = null): Promise<GoalRecord> {
  if (content.trim().length > GOAL_CONTENT_MAX_LENGTH) {
    throw new GoalSaveError("too_long", `longer than ${GOAL_CONTENT_MAX_LENGTH} characters`);
  }
  let response: Response;
  try {
    response = await fetch("/api/goals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ level, content, status: "active", parentId }),
    });
  } catch (error) {
    throw new GoalSaveError("failed", error instanceof Error ? error.message : "network error");
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const serverError = errorText(payload);
    const reason = response.status === 400 && TOO_LONG_REFUSAL.test(serverError) ? "too_long" : "failed";
    throw new GoalSaveError(reason, `HTTP ${response.status}: ${serverError}`);
  }
  const goal = parseGoalRecord(payload);
  if (!goal) throw new GoalSaveError("failed", `HTTP ${response.status}: reply had no goal`);
  return goal;
}

/**
 * The empty page's save, once. Blank answers do nothing. A second tap while
 * the first save runs does nothing, and so does one after it succeeds, since
 * the page is about to move on; a failed save lets the student try again.
 * `inFlight` is a ref, so a tap that lands before React re-renders is caught.
 */
export async function submitFirstGoal(raw: string, inFlight: { current: boolean }): Promise<"saved" | "skipped"> {
  const content = raw.trim();
  if (!content || inFlight.current) return "skipped";
  inFlight.current = true;
  try {
    await createGoal(FIRST_GOAL_LEVEL, content);
  } catch (error) {
    inFlight.current = false;
    throw error;
  }
  return "saved";
}
