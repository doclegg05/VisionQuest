/**
 * FS10: an instructor's approval of a student's orientation, and the rule
 * that decides when one may be given.
 *
 * The approval is a row in OrientationApproval. The app role may insert it
 * and read it, never change or remove it, and the database sets its time
 * (migration 20261202120000). Approving is the only thing that awards the
 * orientation milestone: the Onboarded achievement, its points and
 * `orientationComplete` in the student's saved progression.
 */
import { Prisma, type OrientationApprovalSource } from "@prisma/client";
import { invalidatePrefix } from "@/lib/cache";
import { prisma, prismaAdmin } from "@/lib/db";
import { logAuditEvent } from "@/lib/audit";
import { addOrientationMilestone, repairOrientationComplete } from "@/lib/progression/engine";
import { awardEvent } from "@/lib/progression/events";
import { getProgression, updateProgression } from "@/lib/progression/service";
import { ORIENTATION_PENDING_STATUS } from "@/lib/progression/orientation-waiting";
import type { OrientationReadiness } from "@/lib/orientation-approval-rule";

export { notReadyMessage, type OrientationReadiness } from "@/lib/orientation-approval-rule";
// Seeds and the demo approve fixture students through these (slice C).
export {
  approveOrientationForFixture,
  removeOrientationApprovalForFixture,
  type FixtureApprovalClient,
  type FixtureApprovalSource,
} from "@/lib/orientation-approval-fixture";

/** The points the milestone carries. addOrientationMilestone adds the same 75 to the saved state. */
export const ORIENTATION_COMPLETE_XP = 75;

export interface OrientationApprovalRecord {
  readonly approvedAt: Date;
  readonly source: OrientationApprovalSource;
  readonly approvedById: string | null;
}

/**
 * The required items this student has not completed. A step waiting on the
 * instructor's check is `completed: false`, so it counts as missing.
 */
export async function findIncompleteRequired(studentId: string): Promise<string[]> {
  const [requiredItems, completedRows] = await Promise.all([
    prisma.orientationItem.findMany({ where: { required: true }, select: { id: true } }),
    prisma.orientationProgress.findMany({ where: { studentId, completed: true }, select: { itemId: true } }),
  ]);
  const completedIds = new Set(completedRows.map((row) => row.itemId));
  return requiredItems.filter((item) => !completedIds.has(item.id)).map((item) => item.id);
}

/** The approval rule's answer, with how many missing steps wait on the instructor. */
export async function readOrientationReadiness(studentId: string): Promise<OrientationReadiness> {
  const missing = await findIncompleteRequired(studentId);
  if (missing.length === 0) return { missingRequired: 0, waitingForCheck: 0 };
  const waitingForCheck = await prisma.orientationProgress.count({
    where: { studentId, itemId: { in: missing }, verificationStatus: ORIENTATION_PENDING_STATUS },
  });
  return { missingRequired: missing.length, waitingForCheck };
}

/** True when the student has an active enrollment in a class this teacher instructs. */
export async function isActivelyTaughtBy(studentId: string, teacherId: string): Promise<boolean> {
  const enrollment = await prisma.studentClassEnrollment.findFirst({
    where: {
      studentId,
      status: "active",
      archivedAt: null,
      class: { archivedAt: null, instructors: { some: { instructorId: teacherId } } },
    },
    select: { id: true },
  });
  return enrollment !== null;
}

export const NOT_YOUR_STUDENT = "You can approve orientation only for a student in a class you teach.";
const STAFF_ONLY = "Only the student's instructor or an admin can approve orientation.";

/**
 * Whether this staff session may approve the student's orientation, by the
 * approve route's rule: an admin always, a teacher only for a student actively
 * enrolled in a class they teach, nobody else. With the reason when not.
 */
export async function orientationApprovalAccess(
  session: { id: string; role: string },
  studentId: string,
): Promise<{ canApprove: boolean; cannotApproveReason: string | null }> {
  if (session.role === "admin") return { canApprove: true, cannotApproveReason: null };
  if (session.role !== "teacher") return { canApprove: false, cannotApproveReason: STAFF_ONLY };
  if (await isActivelyTaughtBy(studentId, session.id)) return { canApprove: true, cannotApproveReason: null };
  return { canApprove: false, cannotApproveReason: NOT_YOUR_STUDENT };
}

const APPROVAL_SELECT = { approvedAt: true, source: true, approvedById: true } as const;

/** The student's approval, or null. */
export function readApproval(studentId: string): Promise<OrientationApprovalRecord | null> {
  return prisma.orientationApproval.findUnique({ where: { studentId }, select: APPROVAL_SELECT });
}

/** The answer when the row is saved but its audit row or milestone is not. */
export const APPROVAL_NOT_FINISHED =
  "The approval is saved, but the student's progress did not update. Try again to finish it.";

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/**
 * Writes the instructor's approval, or reads the one already there. The app
 * role has no UPDATE right on the table, so this never upserts: it inserts,
 * and a unique conflict means an approval exists, which is returned as it is.
 * No time is passed; the database sets it.
 */
export async function createOrReadApproval(
  studentId: string,
  approverId: string,
): Promise<{ approval: OrientationApprovalRecord; created: boolean }> {
  try {
    const approval = await prisma.orientationApproval.create({
      data: { studentId, approvedById: approverId, source: "instructor" },
      select: APPROVAL_SELECT,
    });
    return { approval, created: true };
  } catch (error: unknown) {
    if (!isUniqueViolation(error)) throw error;
    const existing = await prisma.orientationApproval.findUnique({
      where: { studentId },
      select: APPROVAL_SELECT,
    });
    if (!existing) throw error;
    return { approval: existing, created: false };
  }
}

/** What an approval's audit row is filed under. */
export const APPROVE_AUDIT_ACTION = "teacher.orientation.approve";

/**
 * Every instructor approval has its audit row (ids and the approver's role
 * only). A new approval writes it straight after the row and before the award;
 * a repeat call writes it if an earlier attempt failed between the two. The
 * audit table lives on the admin client, so it cannot share the row's
 * transaction. Throws if the write fails, so the caller answers a failure and
 * the next attempt tries again.
 */
export async function ensureApprovalAudit(
  studentId: string,
  approval: OrientationApprovalRecord,
  created: boolean,
  caller: { id: string; role: string },
): Promise<void> {
  if (approval.source !== "instructor" || !approval.approvedById) return;
  if (!created) {
    const existing = await prismaAdmin.auditLog.findFirst({
      where: { action: APPROVE_AUDIT_ACTION, targetType: "student", targetId: studentId },
      select: { id: true },
    });
    if (existing) return;
  }
  await logAuditEvent({
    actorId: approval.approvedById,
    // The approver's role is known only when the approver is the caller.
    actorRole: approval.approvedById === caller.id ? caller.role : null,
    action: APPROVE_AUDIT_ACTION,
    targetType: "student",
    targetId: studentId,
    summary: "Approved the student's orientation.",
  });
}

/** The milestone was not saved; the approval row stands and a repeat call finishes it. */
export class OrientationMilestoneNotSavedError extends Error {
  constructor() {
    super("The orientation milestone was not saved.");
    this.name = "OrientationMilestoneNotSavedError";
  }
}

const MILESTONE_EVENT = {
  eventType: "orientation_complete",
  sourceType: "orientation",
} as const;

/**
 * Awards the orientation milestone once, after the approval row exists, so a
 * failure leaves a row without the flag and a repeat call finishes the job.
 * The event row is the once-only key (sourceId is the student, as it always
 * was). When the event is new, its mutate adds the points and sets the flag
 * unconditionally. When the event already exists but the saved state lost the
 * flag, the flag and achievement are set again without the points.
 *
 * Then the saved state is read back. updateProgression can give up after its
 * retries without throwing, so a state still without the flag means the award
 * did not land: a new event is removed again (so the next attempt awards in
 * full) and OrientationMilestoneNotSavedError is thrown.
 *
 * Returns true when this call saved the milestone, false when it was already
 * saved.
 */
export async function awardOrientationMilestone(studentId: string): Promise<boolean> {
  const awarded = await awardEvent({
    studentId,
    ...MILESTONE_EVENT,
    sourceId: studentId,
    xp: ORIENTATION_COMPLETE_XP,
    mutate: addOrientationMilestone,
    rethrowOnFailure: true,
  });
  let repaired = false;
  if (!awarded) {
    const { state } = await getProgression(studentId);
    if (!state.orientationComplete) {
      await updateProgression(studentId, repairOrientationComplete);
      repaired = true;
    }
  }
  const { state } = await getProgression(studentId);
  if (!state.orientationComplete) {
    if (awarded) {
      await prisma.progressionEvent.deleteMany({ where: { studentId, ...MILESTONE_EVENT, sourceId: studentId } });
    }
    throw new OrientationMilestoneNotSavedError();
  }
  invalidatePrefix(`progression:${studentId}`);
  invalidatePrefix(`goals:${studentId}`);
  return awarded || repaired;
}

/** What the row naming who finished someone else's approval is filed under. */
export const FINISH_AUDIT_ACTION = "teacher.orientation.approval_finish";

/**
 * When a call finishes an approval it did not make (another instructor's, or
 * a backfill, demo or seed row with no approver), a second audit row names who
 * finished it: ids and the finisher's role only. Nothing is written when the
 * call made the approval or the milestone was already saved.
 */
export async function recordApprovalFinish(
  studentId: string,
  approval: OrientationApprovalRecord,
  finishedNow: boolean,
  caller: { id: string; role: string },
): Promise<void> {
  if (!finishedNow || approval.approvedById === caller.id) return;
  await logAuditEvent({
    actorId: caller.id,
    actorRole: caller.role,
    action: FINISH_AUDIT_ACTION,
    targetType: "student",
    targetId: studentId,
    summary: "Finished an orientation approval that someone else made.",
  });
}
