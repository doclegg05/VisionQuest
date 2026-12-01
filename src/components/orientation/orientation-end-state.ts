/**
 * How orientation ends for the student once the wizard has no steps left to
 * show (FS7). The waiting rule itself lives in one place,
 * src/lib/progression/orientation-waiting.ts, which the server's next step
 * reads too; this module only counts the wizard's item list for it.
 */
import {
  ORIENTATION_PENDING_STATUS,
  orientationWaitsForInstructor,
  type OrientationStepCounts,
} from "@/lib/progression/orientation-waiting";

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
 * Counts EVERY item, the welcome video included (the wizard's own steps
 * leave the video out; it has its own player on the page). A claim sent this
 * visit counts as pending, an item finished this visit as completed.
 */
export function countOrientationItems(
  items: readonly EndStateItem[],
  finished: FinishedThisVisit = {},
): OrientationStepCounts {
  return items.reduce<OrientationStepCounts>((counts, item) => {
    if (item.completed || finished.completedIds?.has(item.id)) return { ...counts, completed: counts.completed + 1 };
    if (item.verificationStatus === ORIENTATION_PENDING_STATUS || finished.pendingIds?.has(item.id)) {
      return { ...counts, pending: counts.pending + 1 };
    }
    return counts;
  }, { completed: 0, pending: 0, total: items.length });
}

/**
 * The completion route's rule (src/app/api/orientation/complete/route.ts,
 * findIncompleteRequired): every REQUIRED item has a completed row. Optional
 * items do not count, and a pending claim is not completed. With no required
 * items the route finds nothing missing, so this is true.
 */
export function requiredItemsComplete(items: readonly EndStateItem[], finished: FinishedThisVisit = {}): boolean {
  return items.every((item) => !item.required || item.completed || Boolean(finished.completedIds?.has(item.id)));
}

/**
 * Complete when orientation is already saved as complete, or when the
 * completion route would save it now (requiredItemsComplete); an optional
 * item may still be pending or untouched. Otherwise waiting on the
 * instructor by the shared rule, or the student still has a step.
 */
export function orientationEndState(
  items: readonly EndStateItem[],
  finished: FinishedThisVisit = {},
  savedComplete = false,
): OrientationEndState {
  const counts = countOrientationItems(items, finished);
  if (savedComplete || requiredItemsComplete(items, finished)) return "complete";
  return orientationWaitsForInstructor(false, counts) ? "waitingOnInstructor" : "studentStepsLeft";
}

/**
 * The window event OrientationWelcomeVideo sends once the video's completion
 * is saved, so the wizard beside it decides its ending from the fact, not
 * from the item list it read when the page opened.
 */
export const WELCOME_VIDEO_COMPLETED_EVENT = "vq:orientation-welcome-video-completed";
