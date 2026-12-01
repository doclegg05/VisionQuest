/**
 * POST — an instructor approves a student's orientation (FS10).
 *
 * withTeacherAuth admits teachers and admins only, so a coordinator cannot
 * call it. In order:
 *   1. the id must be a record id;
 *   2. the caller must manage the student, and a teacher must also teach a
 *      class the student is actively enrolled in;
 *   3. every required orientation item must be complete, or nothing is written;
 *   4. the approval row is written from the caller's own database context, or
 *      the one already there is read (a second call changes nothing);
 *   5. the orientation milestone is awarded if it never was;
 *   6. a new approval gets an audit row (ids and the actor's role only);
 *   7. the student's cached session is dropped so the approval reaches them;
 *   8. the alert sync runs before the answer, as on other staff writes.
 * The request body is never read: no time, source or approver comes from it.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { syncStudentAlerts } from "@/lib/advising";
import { forbidden, withTeacherAuth } from "@/lib/api-error";
import { invalidateSessionCache } from "@/lib/auth";
import { tryLogAuditEvent } from "@/lib/audit";
import { assertStaffCanManageStudent } from "@/lib/classroom";
import {
  awardOrientationMilestone,
  createOrReadApproval,
  isActivelyTaughtBy,
  notReadyMessage,
  readOrientationReadiness,
} from "@/lib/orientation-approval";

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
    throw forbidden("You can approve orientation only for a student in a class you teach.");
  }

  const readiness = await readOrientationReadiness(studentId);
  if (readiness.missingRequired > 0) {
    return NextResponse.json({ error: notReadyMessage(readiness) }, { status: 409 });
  }

  const { approval, created } = await createOrReadApproval(studentId, session.id);
  await awardOrientationMilestone(studentId);

  if (created) {
    // The approval has committed, so a failed audit write is logged and does
    // not undo it or fail the answer (tryLogAuditEvent).
    await tryLogAuditEvent({
      actorId: session.id,
      actorRole: session.role,
      action: "teacher.orientation.approve",
      targetType: "student",
      targetId: studentId,
      summary: "Approved the student's orientation.",
    });
  }

  invalidateSessionCache(studentId);
  // A staff write awaits the sync, so the instructor's queue is fresh on the next fetch.
  await syncStudentAlerts(studentId);

  return NextResponse.json({
    success: true,
    data: {
      approval: { approvedAt: approval.approvedAt.toISOString(), source: approval.source },
      alreadyApproved: !created,
    },
  });
});
