import { NextResponse } from "next/server";
import { badRequest, notFound, withTeacherAuth } from "@/lib/api-error";
import { assertStaffCanManageStudent } from "@/lib/classroom";
import { prisma } from "@/lib/db";
import { isGoalStatus } from "@/lib/goals";
import {
  applyGoalTransition,
  goalActorFor,
  type GoalTransitionFields,
  type GoalTransitionRequest,
} from "@/lib/goals/transition-goal-status";
import { recordGoalConfirmationMemory } from "@/lib/sage/memory/operation-memory";

type GoalPatchBody = Record<string, unknown>;

function contentField(body: GoalPatchBody, currentContent: string): Pick<GoalTransitionFields, "content"> {
  if (!("content" in body)) return {};
  const content = typeof body.content === "string" ? body.content.trim() : "";
  if (!content) throw badRequest("Goal content cannot be empty.");
  if (content.length > 500) throw badRequest("Goal content must be 500 characters or fewer.");
  return content !== currentContent ? { content } : {};
}

function transitionRequest(body: GoalPatchBody): GoalTransitionRequest {
  const confirm = "confirm" in body && body.confirm === true;
  if (!("status" in body)) return { confirm };
  const status = typeof body.status === "string" ? body.status.trim().toLowerCase() : "";
  if (!isGoalStatus(status)) throw badRequest("Invalid goal status.");
  return { to: status, confirm };
}

async function pathwayField(body: GoalPatchBody): Promise<Pick<GoalTransitionFields, "pathwayId">> {
  if (!("pathwayId" in body)) return {};
  if (body.pathwayId === null || body.pathwayId === "") return { pathwayId: null };
  if (typeof body.pathwayId !== "string") return {};
  const pathway = await prisma.pathway.findUnique({
    where: { id: body.pathwayId },
    select: { id: true, active: true },
  });
  if (!pathway) throw badRequest("Pathway not found.");
  if (!pathway.active) throw badRequest("Cannot assign an inactive pathway.");
  return { pathwayId: pathway.id };
}

export const PATCH = withTeacherAuth(async (
  session,
  req: Request,
  { params }: { params: Promise<{ id: string; goalId: string }> },
) => {
  const { id: identifier, goalId } = await params;
  const { id: studentId } = await assertStaffCanManageStudent(session, identifier);

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw badRequest("Invalid JSON body.");
  }

  const goal = await prisma.goal.findFirst({
    where: { id: goalId, studentId },
    select: { id: true, level: true, content: true, status: true, sourceMessageId: true, confirmedAt: true },
  });

  if (!goal) throw notFound("Goal not found for this student.");

  // Same validation order as before: content, then status, then pathway.
  const content = contentField(body, goal.content);
  const request = transitionRequest(body);
  const fields: GoalTransitionFields = {
    ...content,
    ...("reviewed" in body && body.reviewed === true ? { lastReviewedAt: new Date() } : {}),
    ...(await pathwayField(body)),
  };

  // Status moves and confirmation follow the one transition path (FS13), so a
  // staff move that accepts a Sage goal records who confirmed it, and a raw
  // status write cannot push a goal back to proposed. It also invalidates the
  // goals cache and records level progression and BHAG XP.
  const result = await applyGoalTransition({
    actor: goalActorFor(session),
    goal: {
      id: goal.id,
      studentId,
      level: goal.level,
      status: goal.status,
      sourceMessageId: goal.sourceMessageId,
      confirmedAt: goal.confirmedAt,
    },
    request,
    fields,
  });

  if (!result.ok) throw badRequest(result.message);
  if (!result.changed) {
    return NextResponse.json({ goal: { id: goal.id, level: goal.level, content: goal.content, status: goal.status } });
  }

  // Operation-sourced memory: a confirmation is the moment a proposal becomes
  // the student's real plan, and Sage was blind to it until now. Templated,
  // idempotent on the goal id, and fire-and-forget — a memory failure must
  // never fail the teacher's confirmation.
  if (result.confirmed) {
    void recordGoalConfirmationMemory({
      studentId,
      goalId: result.goal.id,
      level: result.goal.level,
      content: result.goal.content,
      at: result.goal.confirmedAt ?? undefined,
    });
  }

  return NextResponse.json({ goal: result.goal });
});
