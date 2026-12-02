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

import { tryLogAuditEvent } from "@/lib/audit";
import { invalidatePrefix } from "@/lib/cache";
import { prisma } from "@/lib/db";
import { ensureGoalLevelProgression } from "@/lib/goal-progression";
import { GOAL_STATUS_LABELS, goalCountsTowardPlan, isGoalLevel, isGoalStatus, type GoalStatus } from "@/lib/goals";
import { errorForLog } from "@/lib/log-error";
import { studentLogKey } from "@/lib/log-keys";
import { logger } from "@/lib/logger";
import { recordBhagCompleted } from "@/lib/progression/engine";
import { updateProgression } from "@/lib/progression/service";
import { recordGoalConfirmationMemory } from "@/lib/sage/memory/operation-memory";

export type GoalActor =
  | { readonly kind: "student"; readonly id: string; readonly role: string }
  | { readonly kind: "staff"; readonly id: string; readonly role: string };

/** Who is acting, derived from the session role. Staff = teacher or admin. */
export function goalActorFor(session: { id: string; role: string }): GoalActor {
  const kind = session.role === "teacher" || session.role === "admin" ? "staff" : "student";
  return { kind, id: session.id, role: session.role };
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
 * they dismissed (or move a legacy row such as `paused`), and lets staff move
 * a proposed goal straight into a counting status. For a Sage goal nobody
 * has confirmed, moving into a counting status:
 * - by a student, from a STORED status that does not count (abandoned, or a
 *   legacy value), returns it to `proposed`, so it waits for the instructor
 *   again instead of counting;
 * - by staff, IS the instructor accepting it, so it records who confirmed it
 *   and when, like the confirm branch does.
 */
function awaitingInstructorRule(
  actor: GoalActor,
  goal: GoalTransitionSnapshot,
  to: GoalTransitionTarget,
): GoalStatusChange {
  if (!awaitsInstructor(goal) || !goalCountsTowardPlan(to)) return { to, confirms: false };
  if (actor.kind === "staff") return { to, confirms: true };
  return goalCountsTowardPlan(goal.status) ? { to, confirms: false } : { to: "proposed", confirms: false };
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

  // A stored value outside the lifecycle (legacy rows such as `paused`) reads
  // as `active` for the matrix, and may always be repaired to `active` itself,
  // so the goal is never stuck. The FS13 rule above still decides whether
  // that repair confirms the goal or sends it back to the instructor.
  const from: GoalStatus = isGoalStatus(goal.status) ? goal.status : "active";
  const repair = !isGoalStatus(goal.status) && to === "active";
  if (!repair && !GOAL_TRANSITIONS[actor.kind][from].includes(to)) {
    return matrixRefusal(goal, from, to);
  }
  return { ok: true, change: awaitingInstructorRule(actor, goal, to) };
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
 * Sage's "teacher confirmed the goal" memory (operation-memory.ts): the
 * moment a proposal became the student's real plan. Fire-and-forget and
 * idempotent per goal; a failed write never fails the confirmation.
 */
function rememberStaffConfirmation(studentId: string, goal: GoalRow): void {
  recordGoalConfirmationMemory({
    studentId,
    goalId: goal.id,
    level: goal.level,
    content: goal.content,
    at: goal.confirmedAt ?? undefined,
  }).catch((error: unknown) => {
    logger.error("goal confirmation memory failed (non-fatal)", { error: errorForLog(error) });
  });
}

/**
 * The audit row for a staff confirmation, whichever door the instructor used
 * (the staff route, Sage's tool). Who, which student, which goal and the
 * status it ended in; no goal text. Nothing reads this action yet; it is the
 * record a confirmation report would be built from. A failed write is logged
 * without the student id and does not fail the confirmation.
 */
function auditStaffConfirmation(actor: GoalActor, studentId: string, goal: GoalRow): Promise<unknown> {
  return tryLogAuditEvent({
    actorId: actor.id,
    actorRole: actor.role,
    action: "teacher.goal.confirm",
    targetType: "goal",
    targetId: goal.id,
    summary: "Confirmed a goal.",
    metadata: { studentId, status: goal.status },
  });
}

/**
 * Level-set progression and BHAG-completed XP, owed after the write. Both
 * pay once only (awardEvent's source key; the engine's `bhagCompleted`
 * flag), so running them on every write is safe, and it is what pays an
 * award a failure skipped on the next write.
 */
async function progressionAfterWrite(studentId: string, updated: GoalRow): Promise<void> {
  if (goalCountsTowardPlan(updated.status) && isGoalLevel(updated.level)) {
    await ensureGoalLevelProgression(studentId, [updated.level]);
  }
  if (updated.level === "bhag" && updated.status === "completed") {
    await updateProgression(studentId, recordBhagCompleted);
  }
}

/**
 * The write is committed by now, so a progression failure must not report
 * the change as failed: the person would retry a change that already
 * happened. Log it with a stable alert key (no student id, no message) and
 * let the next write pay what was skipped.
 */
async function settleProgression(studentId: string, updated: GoalRow): Promise<void> {
  try {
    await progressionAfterWrite(studentId, updated);
  } catch (error: unknown) {
    logger.error("goal progression after write failed", {
      alert: "goal_progression_after_write_failed",
      student: studentLogKey(studentId),
      error: errorForLog(error),
    });
  }
}

/**
 * Decide, then write the goal and run every side effect the status change
 * owes: goals cache invalidation, the staff confirmation record (memory and
 * audit row), level-set progression for statuses that count toward the plan,
 * and BHAG-completed XP. Nothing after the write can turn it into a failure.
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

  const confirmed = decision.change?.confirms === true;
  if (confirmed && actor.kind === "staff") {
    rememberStaffConfirmation(goal.studentId, updated);
    await auditStaffConfirmation(actor, goal.studentId, updated);
  }

  await settleProgression(goal.studentId, updated);
  return { ok: true, changed: true, goal: updated, confirmed };
}
