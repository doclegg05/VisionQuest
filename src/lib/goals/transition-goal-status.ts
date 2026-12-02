/**
 * The one goal status transition path.
 *
 * Every writer of Goal.status on a student's behalf calls
 * applyGoalTransition(): PATCH /api/goals/[id], the staff route
 * PATCH /api/teacher/students/[id]/goals/[goalId] (FS13) and the Sage
 * `update_goal_status` write tool. That way the write, the
 * `goals:<studentId>` cache invalidation, level-set
 * progression, and BHAG-completed XP can never drift apart again
 * (2026-09-01 review F22 / VQ-R-011). Chat-context cache invalidation is
 * write-through in src/lib/db.ts (Goal is a watched model) and needs no call
 * here.
 *
 * It is also where the proposed-goal guard lives (F23 / VQ-R-005): the
 * transition matrix below decides which status moves each actor may make, so
 * a student can no longer complete a Sage-proposed goal, or its proposed
 * weekly and task children, through either caller.
 *
 * Callers load the goal with an ownership-scoped query (`where: { id,
 * studentId }`) and pass the snapshot. This module never widens that scope;
 * every side effect keys on `goal.studentId`, not the actor.
 */

import { invalidatePrefix } from "@/lib/cache";
import { prisma } from "@/lib/db";
import { ensureGoalLevelProgression } from "@/lib/goal-progression";
import { GOAL_STATUS_LABELS, goalCountsTowardPlan, isGoalLevel, isGoalStatus, type GoalStatus } from "@/lib/goals";
import { recordBhagCompleted } from "@/lib/progression/engine";
import { updateProgression } from "@/lib/progression/service";

export type GoalActor =
  | { readonly kind: "student"; readonly id: string }
  | { readonly kind: "staff"; readonly id: string };

/** Who is acting, derived from the session role. Staff = teacher or admin. */
export function goalActorFor(session: { id: string; role: string }): GoalActor {
  const kind = session.role === "teacher" || session.role === "admin" ? "staff" : "student";
  return { kind, id: session.id };
}

export interface GoalTransitionSnapshot {
  readonly id: string;
  readonly studentId: string;
  readonly level: string;
  readonly status: string;
  readonly sourceMessageId: string | null;
  /** Set when staff (or the student, for a goal they wrote) confirmed it. */
  readonly confirmedAt: Date | null;
}

export interface GoalTransitionRequest {
  /** Requested status. Omit when only `confirm` or non-status fields change. */
  readonly to?: GoalStatus;
  /** Explicit confirmation (the `confirm: true` body field). */
  readonly confirm?: boolean;
}

/** Non-status fields written in the same update as the transition. */
export interface GoalTransitionFields {
  readonly content?: string;
  readonly lastReviewedAt?: Date;
  /** Staff route only: an already validated pathway id, or null to clear it. */
  readonly pathwayId?: string | null;
}

export interface GoalTransitionRefusal {
  readonly ok: false;
  /** `forbidden` is a 403 on the route; `invalid` is a 400. */
  readonly kind: "forbidden" | "invalid";
  /** Plain-language reason, safe to show to the student. */
  readonly message: string;
}

export interface GoalStatusChange {
  readonly to: GoalStatus;
  readonly confirms: boolean;
}

export type GoalTransitionDecision =
  | { readonly ok: true; readonly change: GoalStatusChange | null }
  | GoalTransitionRefusal;

type GoalRow = Awaited<ReturnType<typeof prisma.goal.update>>;

export type GoalTransitionResult =
  | {
      readonly ok: true;
      readonly changed: true;
      readonly goal: GoalRow;
      /** True when this write recorded a confirmation (confirmedAt and confirmedBy). */
      readonly confirmed: boolean;
    }
  | { readonly ok: true; readonly changed: false }
  | GoalTransitionRefusal;

const CONFIRMABLE_FROM: ReadonlyArray<string> = ["proposed", "active", "in_progress"];

/**
 * A status the matrix may move a goal TO. `proposed` is entered by
 * src/lib/sage/propose-goal.ts and by awaitingInstructorRule below (never as
 * a requested target), and `confirmed` only by the confirm branch of
 * decideGoalTransition, so neither is representable as a matrix target.
 */
export type GoalTransitionTarget = Exclude<GoalStatus, "proposed" | "confirmed">;

export type GoalTransitionTable = Readonly<Record<GoalStatus, ReadonlyArray<GoalTransitionTarget>>>;

/**
 * Transition matrix (F23 / VQ-R-005). Row = the goal's current status;
 * entries = statuses the actor may move it to. Confirmation is decided above
 * the matrix because it depends on who wrote the goal (Sage-proposed needs
 * staff; self-written may be confirmed by the student).
 *
 *   from \ to      active  in_progress  blocked  completed  abandoned
 *   proposed       staff   staff        staff    staff      both
 *   active         -       both         both     both       both
 *   in_progress    both    -            both     both       both
 *   confirmed      both    both         both     both       both
 *   blocked        both    both         -        both       both
 *   completed      both    both         both     -          both
 *   abandoned      both    both         both     both       -
 *
 * A student may only DISMISS a proposed goal (or confirm it when they wrote
 * it themselves). Activating or completing it is staff work, and that covers
 * the proposed weekly and task children the goals page renders toggles for.
 */
const STUDENT_TRANSITIONS: GoalTransitionTable = {
  proposed: ["abandoned"],
  active: ["in_progress", "blocked", "completed", "abandoned"],
  in_progress: ["active", "blocked", "completed", "abandoned"],
  confirmed: ["active", "in_progress", "blocked", "completed", "abandoned"],
  blocked: ["active", "in_progress", "completed", "abandoned"],
  completed: ["active", "in_progress", "blocked", "abandoned"],
  abandoned: ["active", "in_progress", "blocked", "completed"],
};

const STAFF_TRANSITIONS: GoalTransitionTable = {
  ...STUDENT_TRANSITIONS,
  proposed: ["active", "in_progress", "blocked", "completed", "abandoned"],
};

export const GOAL_TRANSITIONS: Readonly<Record<GoalActor["kind"], GoalTransitionTable>> = {
  student: STUDENT_TRANSITIONS,
  staff: STAFF_TRANSITIONS,
};

function statusWord(status: GoalStatus): string {
  return GOAL_STATUS_LABELS[status].toLowerCase();
}

function matrixRefusal(goal: GoalTransitionSnapshot, from: GoalStatus, to: GoalTransitionTarget): GoalTransitionRefusal {
  if (from === "proposed") {
    return goal.sourceMessageId
      ? refuse(
          "forbidden",
          `Sage suggested this goal and your instructor has not confirmed it yet. Ask them to confirm it before you mark it ${statusWord(to)}, or dismiss it if it is not right.`,
        )
      : refuse("forbidden", `Confirm this goal first, then you can mark it ${statusWord(to)}.`);
  }
  return refuse("forbidden", `This goal cannot move from ${statusWord(from)} to ${statusWord(to)}.`);
}

function refuse(kind: GoalTransitionRefusal["kind"], message: string): GoalTransitionRefusal {
  return { ok: false, kind, message };
}

/** Sage wrote it down and nobody has confirmed it yet. */
function awaitsInstructor(goal: GoalTransitionSnapshot): boolean {
  return goal.sourceMessageId !== null && !goal.confirmedAt;
}

/**
 * FS13: a goal Sage wrote down cannot count toward the plan until an
 * instructor has confirmed it. The matrix lets a student bring back a goal
 * they dismissed, and lets staff move a proposed goal straight into a
 * counting status. For a Sage goal nobody has confirmed:
 * - a student's revive returns it to `proposed`, so it waits for the
 *   instructor again instead of counting;
 * - a staff move into a counting status IS the instructor accepting it, so it
 *   records who confirmed it and when, like the confirm branch does.
 */
function awaitingInstructorRule(
  actor: GoalActor,
  goal: GoalTransitionSnapshot,
  from: GoalStatus,
  to: GoalTransitionTarget,
): GoalStatusChange {
  if (!awaitsInstructor(goal) || !goalCountsTowardPlan(to)) return { to, confirms: false };
  if (actor.kind === "staff") return { to, confirms: true };
  return from === "abandoned" ? { to: "proposed", confirms: false } : { to, confirms: false };
}

/**
 * Pure policy: may `actor` move `goal` as requested? No I/O, so both callers
 * can refuse before any confirmation round-trip.
 */
export function decideGoalTransition(
  actor: GoalActor,
  goal: GoalTransitionSnapshot,
  request: GoalTransitionRequest,
): GoalTransitionDecision {
  const to = request.to === goal.status ? undefined : request.to;
  const confirming = request.confirm === true || to === "confirmed";

  if (confirming) {
    // Product rule (docs/PRODUCT_DECISIONS.md): AI may not finalize a student
    // goal — Sage-proposed goals (sourceMessageId set) require STAFF
    // confirmation. Students may still confirm goals they created themselves.
    if (actor.kind === "student" && goal.sourceMessageId) {
      return refuse("forbidden", "Sage suggested this goal — ask your instructor to confirm it.");
    }
    const from = to && to !== "confirmed" ? to : goal.status;
    if (!CONFIRMABLE_FROM.includes(from)) {
      return refuse("invalid", `Cannot confirm a goal with status '${from}'.`);
    }
    return { ok: true, change: { to: "confirmed", confirms: true } };
  }

  if (to === undefined) return { ok: true, change: null };
  if (to === "proposed") {
    return refuse("invalid", "A goal cannot be moved back to proposed.");
  }

  // A stored value outside the lifecycle (legacy rows) reads as `active` so
  // the goal can still be repaired instead of being stuck.
  const from: GoalStatus = isGoalStatus(goal.status) ? goal.status : "active";
  if (!GOAL_TRANSITIONS[actor.kind][from].includes(to)) {
    return matrixRefusal(goal, from, to);
  }
  return { ok: true, change: awaitingInstructorRule(actor, goal, from, to) };
}

function statusData(actor: GoalActor, change: GoalStatusChange | null) {
  if (!change) return {};
  if (change.confirms) {
    return { status: change.to, confirmedAt: new Date(), confirmedBy: actor.id };
  }
  return { status: change.to };
}

function fieldData(fields: GoalTransitionFields | undefined) {
  return {
    ...(fields?.content !== undefined ? { content: fields.content } : {}),
    ...(fields?.lastReviewedAt !== undefined ? { lastReviewedAt: fields.lastReviewedAt } : {}),
    ...(fields?.pathwayId !== undefined ? { pathwayId: fields.pathwayId } : {}),
  };
}

export interface ApplyGoalTransitionInput {
  readonly actor: GoalActor;
  readonly goal: GoalTransitionSnapshot;
  readonly request: GoalTransitionRequest;
  readonly fields?: GoalTransitionFields;
}

/**
 * Decide, then write the goal and run every side effect the status change
 * owes: goals cache invalidation, level-set progression for statuses that
 * count toward the plan, and BHAG-completed XP.
 */
export async function applyGoalTransition({
  actor,
  goal,
  request,
  fields,
}: ApplyGoalTransitionInput): Promise<GoalTransitionResult> {
  const decision = decideGoalTransition(actor, goal, request);
  if (!decision.ok) return decision;

  const data = { ...fieldData(fields), ...statusData(actor, decision.change) };
  if (Object.keys(data).length === 0) return { ok: true, changed: false };

  const updated = await prisma.goal.update({ where: { id: goal.id }, data });

  invalidatePrefix(`goals:${goal.studentId}`);

  if (goalCountsTowardPlan(updated.status) && isGoalLevel(updated.level)) {
    await ensureGoalLevelProgression(goal.studentId, [updated.level]);
  }

  // When a BHAG is marked completed, award XP and check tier unlocks.
  if (updated.level === "bhag" && updated.status === "completed") {
    await updateProgression(goal.studentId, recordBhagCompleted);
  }

  return { ok: true, changed: true, goal: updated, confirmed: decision.change?.confirms === true };
}
