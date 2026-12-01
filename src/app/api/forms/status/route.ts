import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withAuth, forbidden, isStaffRole, type Session } from "@/lib/api-error";
import { assertStaffCanManageStudent } from "@/lib/classroom";
import { recordStudentView } from "@/lib/audit";
import { OPEN_DURING_ORIENTATION } from "@/lib/orientation-gate";

async function resolveTargetStudentId(session: Session, requestedStudentId?: string | null) {
  const targetStudentId = requestedStudentId?.trim() || session.id;
  if (targetStudentId === session.id) return session.id;
  if (!isStaffRole(session.role)) throw forbidden();
  // The guard also accepts a login username. Use the database id it returns
  // for the view row and the data read, never the raw requested value.
  const student = await assertStaffCanManageStudent(session, targetStudentId);
  return student.id;
}

export const GET = withAuth(async (session, req: Request) => {
  const { searchParams } = new URL(req.url);
  const targetStudentId = await resolveTargetStudentId(session, searchParams.get("studentId"));

  if (targetStudentId !== session.id) {
    // A staff read of another student's forms: write the view row.
    await recordStudentView({
      actorId: session.id,
      actorRole: session.role,
      targetStudentId,
      surface: "forms",
    });
  }

  const submissions = await prisma.formSubmission.findMany({
    where: { studentId: targetStudentId },
    select: {
      id: true,
      formId: true,
      fileId: true,
      status: true,
      reviewedAt: true,
      notes: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ submissions });
}, OPEN_DURING_ORIENTATION);
