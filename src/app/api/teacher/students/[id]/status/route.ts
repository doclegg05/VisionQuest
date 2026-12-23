import { NextResponse } from "next/server";
import { z } from "zod";
import { withTeacherAuth } from "@/lib/api-error";
import { assertStaffCanManageStudent } from "@/lib/classroom";
import { prisma } from "@/lib/db";
import { invalidateSessionCache } from "@/lib/auth";
import { logAuditEvent } from "@/lib/audit";
import { generateStudentArchive } from "@/lib/student-archive";
import { ArchiveTooLargeError } from "@/lib/student-archive-error";
import { errorForLog } from "@/lib/log-error";
import { logger } from "@/lib/logger";
import { studentLogKey } from "@/lib/log-keys";
import { parseBody } from "@/lib/schemas";

const statusSchema = z.object({
  isActive: z.boolean({ error: "isActive must be a boolean" }),
});

/**
 * Makes the archive for a student who was just turned off. The account stays
 * off when this fails, so the reason comes back as a sentence for staff, or
 * undefined when the archive was made.
 */
async function archiveProblem(studentId: string, actorId: string): Promise<string | undefined> {
  try {
    await generateStudentArchive(studentId, actorId);
    return undefined;
  } catch (error) {
    logger.error("Auto-archive on deactivation failed", {
      student: studentLogKey(studentId),
      error: errorForLog(error),
    });
    if (error instanceof ArchiveTooLargeError) return `${error.message} Tell your program admin.`;
    return "Press Archive Student Records to try again.";
  }
}

// PATCH — toggle a student's active status
export const PATCH = withTeacherAuth(async (
  session,
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) => {
  const { id: identifier } = await params;
  const { isActive } = await parseBody(req, statusSchema);

  const student = await assertStaffCanManageStudent(session, identifier);
  const id = student.id;
  if (student.role !== "student") {
    return NextResponse.json({ error: "Cannot change status of staff accounts" }, { status: 403 });
  }

  // Increment sessionVersion on deactivation to force logout
  await prisma.student.update({
    where: { id },
    data: {
      isActive,
      ...(isActive === false ? { sessionVersion: { increment: 1 } } : {}),
    },
  });

  invalidateSessionCache(id);

  await logAuditEvent({
    actorId: session.id,
    actorRole: session.role,
    action: isActive ? "teacher.student.reactivate" : "teacher.student.deactivate",
    targetType: "student",
    targetId: id,
    summary: `${isActive ? "Reactivated" : "Deactivated"} the student.`,
  });

  // The answer waits for the archive, so staff see it when none was made.
  const archiveError = isActive ? undefined : await archiveProblem(id, session.id);

  return NextResponse.json({ ok: true, isActive, archiveError });
});
