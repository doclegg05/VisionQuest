/**
 * When a student's orientation waits on the instructor (FS7). One rule, read
 * by the server's next step (student-next-step.ts) and by the client
 * orientation wizard (src/components/orientation/orientation-end-state.ts).
 * Pure, and imports nothing, so a client component can import it without
 * pulling in the database.
 */

/** The check status a student's claim has while it waits on the instructor (OrientationProgress.verificationStatus). */
export const ORIENTATION_PENDING_STATUS = "pending";

/** A student's orientation items, counted. */
export interface OrientationStepCounts {
  /** Items completed. */
  completed: number;
  /** Items not completed whose claim waits on the instructor's check. */
  pending: number;
  /** Every item, the optional ones and the welcome video included. */
  total: number;
}

/**
 * True when the student has done every orientation item they can and the
 * rest is the instructor's: orientation is not complete (not yet approved,
 * FS10), there is at least one item, and every item is completed or pending.
 * With nothing pending, what waits is the instructor's approval.
 */
export function orientationWaitsForInstructor(orientationComplete: boolean, counts: OrientationStepCounts): boolean {
  return !orientationComplete && counts.total > 0 && counts.completed + counts.pending >= counts.total;
}
