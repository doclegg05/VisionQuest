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
import { prisma } from "@/lib/db";
import { recordOrientationComplete, repairOrientationComplete } from "@/lib/progression/engine";
import { awardEvent } from "@/lib/progression/events";
import { getProgression, updateProgression } from "@/lib/progression/service";
import { ORIENTATION_PENDING_STATUS } from "@/lib/progression/orientation-waiting";

/** The points the milestone carries. recordOrientationComplete adds the same 75 to the saved state. */
export const ORIENTATION_COMPLETE_XP = 75;

/** Where a student stands against the approval rule: every REQUIRED item has a completed row. */
export interface OrientationReadiness {
  /** Required items with no completed row, pending ones included. */
  readonly missingRequired: number;
  /** Of those, the ones the student sent for the instructor's check. */
  readonly waitingForCheck: number;
}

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

function stepCount(count: number): string {
  return `${count} ${count === 1 ? "step" : "steps"}`;
}

/** Why an approval cannot happen yet, with the counts, in plain words for the instructor. */
export function notReadyMessage({ missingRequired, waitingForCheck }: OrientationReadiness): string {
  const notDone = missingRequired - waitingForCheck;
  const parts = ["Orientation is not ready to approve."];
  if (waitingForCheck > 0) {
    parts.push(`${stepCount(waitingForCheck)} still ${waitingForCheck === 1 ? "needs" : "need"} your check.`);
  }
  if (notDone > 0) parts.push(`The student still has ${stepCount(notDone)} to finish.`);
  return parts.join(" ");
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

const APPROVAL_SELECT = { approvedAt: true, source: true, approvedById: true } as const;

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

/**
 * Awards the orientation milestone once, after the approval row exists, so a
 * failure leaves a row without the flag and a repeat call finishes the job.
 * The event row is the once-only key (sourceId is the student, as it always
 * was). When the event already exists but the saved state lost the flag, the
 * flag and achievement are set again without the points.
 */
export async function awardOrientationMilestone(studentId: string): Promise<void> {
  const awarded = await awardEvent({
    studentId,
    eventType: "orientation_complete",
    sourceType: "orientation",
    sourceId: studentId,
    xp: ORIENTATION_COMPLETE_XP,
    mutate: (state) => {
      if (!state.orientationComplete) recordOrientationComplete(state);
    },
    rethrowOnFailure: true,
  });
  if (!awarded) {
    const { state } = await getProgression(studentId);
    if (!state.orientationComplete) await updateProgression(studentId, repairOrientationComplete);
  }
  invalidatePrefix(`progression:${studentId}`);
  invalidatePrefix(`goals:${studentId}`);
}
