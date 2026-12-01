import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import {
  hasConfiguredSecurityQuestionSet,
  SECURITY_QUESTIONS,
  validateSecurityQuestionAnswers,
} from "@/lib/security-questions";
import { hashSecurityAnswers } from "@/lib/security-question-auth";
import { logAuditEvent } from "@/lib/audit";
import { isStaffRole, withAuth } from "@/lib/api-error";
import { assertNotDemoAccount } from "@/lib/demo/guards";
import { OPEN_DURING_ORIENTATION } from "@/lib/orientation-gate";

export const GET = withAuth(async (session) => {
  if (isStaffRole(session.role)) {
    return Response.json(
      { error: "Security question recovery is only available for student accounts." },
      { status: 403 },
    );
  }
  const student = await prisma.student.findUnique({
    where: { id: session.id },
    select: {
      securityQuestionAnswers: {
        orderBy: { questionKey: "asc" },
        select: { questionKey: true },
      },
    },
  });

  const configured = hasConfiguredSecurityQuestionSet(
    student?.securityQuestionAnswers.map((item) => item.questionKey) ?? []
  );

  return Response.json({
    configured,
    questions: SECURITY_QUESTIONS,
  });
}, OPEN_DURING_ORIENTATION);

export const POST = withAuth(async (session, req: NextRequest) => {
  // First, ahead of the staff check: a demo visitor gets the demo wording, and
  // does no work before it.
  assertNotDemoAccount(session);

  if (isStaffRole(session.role)) {
    return Response.json(
      { error: "Security question recovery is only available for student accounts." },
      { status: 403 },
    );
  }

  const rl = await rateLimit(`security-questions:${session.id}`, 5, 15 * 60 * 1000);
  if (!rl.success) {
    return Response.json({ error: "Too many attempts. Please try again later." }, { status: 429 });
  }

  const body = await req.json();
  const securityQuestionsResult = validateSecurityQuestionAnswers(body.securityQuestions);

  if (securityQuestionsResult.error) {
    return Response.json({ error: securityQuestionsResult.error }, { status: 400 });
  }

  // Hashed before the transaction opens: the hashes wait their turn in the
  // hash queue, and a transaction must not hold a connection while they do.
  const hashedAnswers = await hashSecurityAnswers(securityQuestionsResult.answers);

  await prisma.$transaction(async (tx) => {
    await tx.securityQuestionAnswer.deleteMany({
      where: { studentId: session.id },
    });

    await tx.securityQuestionAnswer.createMany({
      data: hashedAnswers.map((item) => ({
        studentId: session.id,
        questionKey: item.questionKey,
        answerHash: item.answerHash,
      })),
    });
  });

  await logAuditEvent({
    actorId: session.id,
    actorRole: session.role,
    action: "settings.security_questions_saved",
    targetType: "student",
    targetId: session.id,
    summary: "Student saved classroom recovery questions.",
  });

  return Response.json({ success: true });
}, OPEN_DURING_ORIENTATION);
