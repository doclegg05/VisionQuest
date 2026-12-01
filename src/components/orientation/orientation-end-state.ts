/**
 * How orientation ends for the student once the wizard has no steps left to
 * show (FS7). The waiting rule itself lives in one place,
 * src/lib/progression/orientation-waiting.ts, which the server's next step
 * reads too; this module only counts the wizard's item list for it.
 */
import { ORIENTATION_PENDING_STATUS, orientationWaitsForInstructor } from "@/lib/progression/orientation-waiting";

export type OrientationEndState = "complete" | "waitingOnInstructor" | "studentStepsLeft";

/** The fields of an orientation item the end state reads (OrientationItem in OrientationWizard.tsx). */
export interface EndStateItem {
  id: string;
  completed: boolean;
  verificationStatus: string | null;
  required: boolean;
}

/** What this visit finished before the item list is read again. */
export interface FinishedThisVisit {
  completedIds?: ReadonlySet<string>;
  pendingIds?: ReadonlySet<string>;
}

/**
 * The approval rule (src/lib/orientation-approval.ts, findIncompleteRequired):
 * every REQUIRED item has a completed row. Optional
 * items do not count, and a pending claim is not completed. With no required
 * items the route finds nothing missing, so this is true.
 */
export function requiredItemsComplete(items: readonly EndStateItem[], finished: FinishedThisVisit = {}): boolean {
  return items.every((item) => !item.required || item.completed || Boolean(finished.completedIds?.has(item.id)));
}

/**
 * Required items still the student's this visit: not completed and not sent
 * for the instructor's check (the approval rule's "steps left").
 */
export function requiredStepsLeft(items: readonly EndStateItem[], finished: FinishedThisVisit = {}): number {
  return items.filter((item) => {
    if (!item.required || item.completed || finished.completedIds?.has(item.id)) return false;
    return item.verificationStatus !== ORIENTATION_PENDING_STATUS && !finished.pendingIds?.has(item.id);
  }).length;
}

/**
 * Complete when orientation is already approved, or when the approval rule
 * holds now (requiredItemsComplete); an optional
 * item may still be pending or untouched. Otherwise waiting on the
 * instructor by the shared rule, or the student still has a step.
 */
export function orientationEndState(
  items: readonly EndStateItem[],
  finished: FinishedThisVisit = {},
  savedComplete = false,
): OrientationEndState {
  if (savedComplete || requiredItemsComplete(items, finished)) return "complete";
  return orientationWaitsForInstructor(false, requiredStepsLeft(items, finished)) ? "waitingOnInstructor" : "studentStepsLeft";
}

/**
 * The window event OrientationWelcomeVideo sends once the video's completion
 * is saved, so the wizard beside it decides its ending from the fact, not
 * from the item list it read when the page opened.
 */
export const WELCOME_VIDEO_COMPLETED_EVENT = "vq:orientation-welcome-video-completed";
