/**
 * POST: an instructor approves a student's orientation (FS10).
 *
 * withTeacherAuth admits teachers and admins only, so a coordinator cannot
 * call it. In order:
 *   1. the id must be a record id;
 *   2. the caller must manage the student, and a teacher must also teach a
 *      class the student is actively enrolled in;
 *   3. every required orientation item must be complete, or nothing is
 *      written, unless an approval already exists (then this call finishes it);
 *   4. the approval row is written from the caller's own database context, or
 *      the one already there is read (a second call writes no second row);
 *   5. the student's cached session is dropped, since the row is what it reads;
 *   6. the approval's audit row is written (ids and the approver's role only),
 *      or written now if an earlier attempt failed before it;
 *   7. the orientation milestone is awarded if it never was, and the saved
 *      state is read back: if the milestone did not save, the answer says so
 *      and a repeat call finishes it;
 *   8. the alert sync runs before the answer, as on other staff writes; if it
 *      fails, the committed approval still answers success and the failure is
 *      logged.
 * The request body is never read: no time, source or approver comes from it.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { syncStudentAlerts } from "@/lib/advising";
import { forbidden, withTeacherAuth } from "@/lib/api-error";
import { invalidateSessionCache } from "@/lib/auth";
import { errorForLog } from "@/lib/log-error";
import { logger } from "@/lib/logger";
import { assertStaffCanManageStudent } from "@/lib/classroom";
import {
  APPROVAL_NOT_FINISHED,
  awardOrientationMilestone,
  createOrReadApproval,
  ensureApprovalAudit,
  isActivelyTaughtBy,
  notReadyMessage,
  NOT_YOUR_STUDENT,
  readApproval,
  readOrientationReadiness,
  recordApprovalFinish,
} from "@/lib/orientation-approval";
import { sendNotification } from "@/lib/notifications";
import { ORIENTATION_APPROVED_NOTIFICATION } from "@/lib/orientation-gate";

const paramsSchema = z.object({ id: z.string().cuid() });

export const POST = withTeacherAuth(async (
  session,
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) => {
  const parsed = paramsSchema.safeParse(await params);
  if (!parsed.success) {
    return NextResponse.json({ error: "That student link is not valid." }, { status: 400 });
  }

  const studentId = (await assertStaffCanManageStudent(session, parsed.data.id)).id;
  if (session.role !== "admin" && !(await isActivelyTaughtBy(studentId, session.id))) {
    throw forbidden(NOT_YOUR_STUDENT);
  }

  const readiness = await readOrientationReadiness(studentId);
  if (readiness.missingRequired > 0 && !(await readApproval(studentId))) {
    return NextResponse.json({ error: notReadyMessage(readiness) }, { status: 409 });
  }

  const { approval, created } = await createOrReadApproval(studentId, session.id);
  invalidateSessionCache(studentId);

  let finishedNow: boolean;
  try {
    await ensureApprovalAudit(studentId, approval, created, session);
    finishedNow = await awardOrientationMilestone(studentId);
  } catch (error: unknown) {
    // The row is committed; the audit row or the milestone is not. The screen
    // offers to finish it, and a repeat call does.
    logger.error("Orientation approval saved but not finished", {
      alert: "orientation_approval_unfinished",
      actorId: session.id,
      error: errorForLog(error),
    });
    return NextResponse.json({ error: APPROVAL_NOT_FINISHED }, { status: 500 });
  }

  try {
    await recordApprovalFinish(studentId, approval, finishedNow, session);
  } catch (error: unknown) {
    // The milestone is saved, so the approval is finished. A retry would find
    // nothing to finish and write nothing, so the failure is logged here.
    logger.error("Orientation approval finished but its finish audit row failed", {
      alert: "orientation_approval_finish_audit_failed",
      actorId: session.id,
      error: errorForLog(error),
    });
  }

  if (created || finishedNow) {
    try {
      // FS10: tell the student they are let in, in the app only, once the
      // approval is committed and finished. A repeat call that finished nothing
      // sends nothing. A failed send does not undo or fail the approval.
      const { type, title } = ORIENTATION_APPROVED_NOTIFICATION;
      await sendNotification(studentId, { type, title });
    } catch (error: unknown) {
      logger.error("Orientation approval finished but the student's notification failed", {
        alert: "orientation_approval_notify_failed",
        actorId: session.id,
        error: errorForLog(error),
      });
    }
  }

  try {
    // A staff write awaits the sync, so the instructor's queue is fresh on the next fetch.
    await syncStudentAlerts(studentId);
  } catch (error: unknown) {
    // The approval is done. A failed sync only leaves the queue stale until
    // its next run, so it must not turn the answer into "not approved".
    logger.error("Alert sync failed after an orientation approval", {
      alert: "orientation_approval_sync_failed",
      actorId: session.id,
      error: errorForLog(error),
    });
  }

  return NextResponse.json({
    success: true,
    data: {
      approval: { approvedAt: approval.approvedAt.toISOString(), source: approval.source },
      alreadyApproved: !created,
    },
  });
});
