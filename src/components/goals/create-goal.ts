import { GOAL_CONTENT_MAX_LENGTH, GOAL_CONTENT_TOO_LONG_CODE, isGoalLevel, isGoalStatus, type GoalLevel } from "@/lib/goals";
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

/** Where the empty page goes after the first save. The flag shows the saved notice once (saved-flag.ts). */
export const FIRST_GOAL_SAVED_PATH = "/goals?saved=1";

/** What a client log may carry about an error: its name, never its message (which can hold a server's text). */
function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "Unknown error";
}

/** A goal route's reply, checked at the boundary: the goal record, or null. */
export function parseGoalRecord(payload: unknown): GoalRecord | null {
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

function errorField(payload: unknown, field: "error" | "code"): string {
  const value = typeof payload === "object" && payload !== null ? (payload as Record<string, unknown>)[field] : undefined;
  return typeof value === "string" ? value : "";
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
    // The length refusal is the only one that is the student's to fix; it carries its own code.
    const reason = errorField(payload, "code") === GOAL_CONTENT_TOO_LONG_CODE ? "too_long" : "failed";
    throw new GoalSaveError(reason, `HTTP ${response.status}: ${errorField(payload, "error")}`);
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

/**
 * The board's add: the goal is saved by createGoal, then its plan is read.
 * The plan read is its own step: when only it fails, the goal still counts as
 * saved, so the student is never told a saved goal failed (and adds it twice).
 */
export async function createGoalWithPlan(
  level: GoalLevel,
  content: string,
  parentId: string | null,
  loadPlan: (goal: GoalRecord) => Promise<void>,
): Promise<{ goal: GoalRecord; planLoaded: boolean }> {
  const goal = await createGoal(level, content, parentId);
  const planLoaded = await loadPlan(goal).then(
    () => true,
    (error: unknown) => {
      // The student needs no message: the goal saved, and the plan loads on the next visit.
      // Recorded like other client failures here (GoalReceipt): the error's name only.
      console.error("Goal plan read failed after save:", errorName(error));
      return false;
    },
  );
  return { goal, planLoaded };
}

interface FirstGoalSave {
  raw: string;
  inFlight: { current: boolean };
  /** Celebrations bookkeeping; a failure here never turns a saved goal into an error. */
  checkProgression: () => Promise<void>;
  /** router.replace in the app: Back then skips the empty form. */
  navigate: (href: string) => void;
}

/**
 * The empty page's whole save: submitFirstGoal, then the progression check,
 * then one navigation to FIRST_GOAL_SAVED_PATH. The empty page is never on
 * that address when it saves (saved-flag.ts clears it on arrival), so this
 * never navigates to the address it is on. If the navigation itself throws,
 * the guard is reset so the student is not left on "Saving…".
 */
export async function saveFirstGoalAndOpenBoard({ raw, inFlight, checkProgression, navigate }: FirstGoalSave): Promise<"saved" | "skipped"> {
  if ((await submitFirstGoal(raw, inFlight)) === "skipped") return "skipped";
  // checkProgression handles its own failures (ProgressionProvider); this only
  // makes sure a surprise rejection cannot report a saved goal as failed.
  await checkProgression().catch((error: unknown) => {
    console.error("Progression check failed after first goal save:", errorName(error));
  });
  try {
    navigate(FIRST_GOAL_SAVED_PATH);
  } catch (error) {
    inFlight.current = false;
    throw error;
  }
  return "saved";
}
