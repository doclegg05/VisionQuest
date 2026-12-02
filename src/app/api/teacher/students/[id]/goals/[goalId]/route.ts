import { NextResponse } from "next/server";
import { z } from "zod";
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
import { parseBody } from "@/lib/schemas";

/**
 * Exactly the fields this route reads. Content and status keep the messages
 * of the hand checks this schema replaced; the other three get plain ones.
 */
const goalPatchSchema = z.object(
  {
    content: z.string({ error: "Goal content cannot be empty." }).optional(),
    status: z.string({ error: "Invalid goal status." }).optional(),
    confirm: z.boolean({ error: "Confirm must be true or false." }).optional(),
    reviewed: z.boolean({ error: "Reviewed must be true or false." }).optional(),
    pathwayId: z.string({ error: "Choose a pathway from the list." }).nullable().optional(),
  },
  { error: "Invalid JSON body." },
);

type GoalPatchBody = z.infer<typeof goalPatchSchema>;

function contentField(body: GoalPatchBody, currentContent: string): Pick<GoalTransitionFields, "content"> {
  if (body.content === undefined) return {};
  const content = body.content.trim();
  if (!content) throw badRequest("Goal content cannot be empty.");
  if (content.length > 500) throw badRequest("Goal content must be 500 characters or fewer.");
  return content !== currentContent ? { content } : {};
}

function transitionRequest(body: GoalPatchBody): GoalTransitionRequest {
  const confirm = body.confirm === true;
  if (body.status === undefined) return { confirm };
  const status = body.status.trim().toLowerCase();
  if (!isGoalStatus(status)) throw badRequest("Invalid goal status.");
  return { to: status, confirm };
}

async function pathwayField(body: GoalPatchBody): Promise<Pick<GoalTransitionFields, "pathwayId">> {
  if (body.pathwayId === undefined) return {};
  if (body.pathwayId === null || body.pathwayId === "") return { pathwayId: null };
  const pathway = await prisma.pathway.findUnique({
    where: { id: body.pathwayId },
    select: { id: true, active: true },
  });
  if (!pathway) throw badRequest("Pathway not found.");
  if (!pathway.active) throw badRequest("Cannot assign an inactive pathway.");
  return { pathwayId: pathway.id };
}

/**
 * Field validation for one request: content, then status, then the pathway
 * lookup. The transition's own refusals (confirming from a status that
 * cannot be confirmed, a move the table does not allow, a move back to
 * proposed) come after all three, inside applyGoalTransition.
 */
async function goalPatchInput(body: GoalPatchBody, currentContent: string) {
  const content = contentField(body, currentContent);
  const request = transitionRequest(body);
  const fields: GoalTransitionFields = {
    ...content,
    ...(body.reviewed === true ? { lastReviewedAt: new Date() } : {}),
    ...(await pathwayField(body)),
  };
  return { request, fields };
}

export const PATCH = withTeacherAuth(async (
  session,
  req: Request,
  { params }: { params: Promise<{ id: string; goalId: string }> },
) => {
  const { id: identifier, goalId } = await params;
  const { id: studentId } = await assertStaffCanManageStudent(session, identifier);
  const body = await parseBody(req, goalPatchSchema);

  const goal = await prisma.goal.findFirst({
    where: { id: goalId, studentId },
    select: { id: true, level: true, content: true, status: true, sourceMessageId: true, confirmedAt: true },
  });
  if (!goal) throw notFound("Goal not found for this student.");

  // Status moves and confirmation follow the one transition path (FS13): a
  // staff move that accepts a Sage goal records who confirmed it, a raw status
  // write cannot push a goal back to proposed, and the confirmation memory and
  // audit row, cache invalidation, progression and BHAG XP all happen there.
  const { request, fields } = await goalPatchInput(body, goal.content);
  const result = await applyGoalTransition({
    actor: goalActorFor(session),
    goal: { ...goal, studentId },
    request,
    fields,
  });

  if (!result.ok) throw badRequest(result.message);
  if (!result.changed) {
    return NextResponse.json({ goal: { id: goal.id, level: goal.level, content: goal.content, status: goal.status } });
  }
  return NextResponse.json({ goal: result.goal });
});
