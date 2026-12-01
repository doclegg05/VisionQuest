/**
 * When a student's orientation waits on the instructor (FS7). One rule, read
 * by the server's next step (student-next-step.ts) and by the client
 * orientation wizard (src/components/orientation/orientation-end-state.ts).
 * Pure, and imports nothing, so a client component can import it without
 * pulling in the database.
 */

/** The check status a student's claim has while it waits on the instructor (OrientationProgress.verificationStatus). */
export const ORIENTATION_PENDING_STATUS = "pending";

/**
 * True when the rest of orientation is the instructor's (FS10, the approval
 * rule): it is not approved, and no required step is left for the student,
 * each being completed or sent for the instructor's check. Optional steps do
 * not count. With no required steps at all, the student waits on the
 * approval too.
 */
export function orientationWaitsForInstructor(approved: boolean, requiredStepsLeft: number): boolean {
  return !approved && requiredStepsLeft === 0;
}
