import { orientationApprovalRequired, type Session } from "./api-error";
import { isOrientationLocked } from "./orientation-gate";
import { ORIENTATION_STEP_FORM_IDS } from "./orientation-step-resources";

/**
 * FS10: the form routes (download, upload, sign) are open while orientation
 * waits on an instructor, but only for the forms an orientation step names.
 * One rule for all three. Staff and approved students are not limited here.
 * Throws the same refusal the gate gives, so the client shows the same words.
 */
export function assertFormOpenDuringOrientation(session: Session, formId: string): void {
  if (isOrientationLocked(session) && !ORIENTATION_STEP_FORM_IDS.has(formId)) {
    throw orientationApprovalRequired();
  }
}
