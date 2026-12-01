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
 * Complete when every item is completed; waiting on the instructor by the
 * shared rule; otherwise the student still has a step. The wizard does not
 * know the saved completion flag, so it asks the rule as if orientation were
 * not yet complete.
 */
export function orientationEndState(
  items: readonly EndStateItem[],
  finished: FinishedThisVisit = {},
): OrientationEndState {
  const counts = countOrientationItems(items, finished);
  if (counts.completed >= counts.total) return "complete";
  return orientationWaitsForInstructor(false, counts) ? "waitingOnInstructor" : "studentStepsLeft";
}
