import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { type ProgressionState } from "./engine";
import { type ReadinessResult } from "./readiness-score";
import { buildReadinessSnapshot } from "@/lib/teacher/readiness-snapshot";

export interface StudentReadinessData {
  state: ProgressionState;
  readiness: ReadinessResult;
  orientationProgress: { completed: number; total: number };
  bhagCompleted: boolean;
}

/**
 * One student's readiness, read on its own (not batched), plus how many of
 * their orientation items wait on the instructor: claimed done by the
 * student, not yet checked. The next step reads it to tell a student who has
 * nothing left to do that the instructor's check is next (FS7). It sits
 * beside `orientationProgress`, not inside it, so nothing that hands that
 * object on (Sage's snapshot and context bundle) sees a new field.
 */
export interface PerStudentReadinessData extends StudentReadinessData {
  orientationPendingCount: number;
}

/** One row of the grouped orientation read: how many of a student's items share a completed flag and a check status. */
export interface OrientationGroupRow {
  completed: boolean;
  verificationStatus: string | null;
  _count: { _all: number };
}

/** The two orientation counts, from the grouped read. */
export interface OrientationCounts {
  /** Items with a completed row: the count `orientationProgress.count({ completed: true })` gave. */
  completedCount: number;
  /** Items not completed whose claim waits on the instructor (`verificationStatus` "pending"). */
  pendingCount: number;
}

/** The check status a student's claim has while it waits on the instructor (OrientationProgress.verificationStatus). */
export const ORIENTATION_PENDING_STATUS = "pending";

/**
 * Splits the grouped orientation read into the completed and pending counts.
 * Pure. A completed row counts as completed whatever its check status, so the
 * completed count is exactly the old `count({ completed: true })`. Pending is
 * not-completed with the pending status; every other status ("declined",
 * null, or one this code does not know) counts as neither.
 */
export function orientationCountsFromGroups(rows: readonly OrientationGroupRow[]): OrientationCounts {
  return rows.reduce<OrientationCounts>((counts, row) => {
    const n = row._count._all;
    if (row.completed) return { ...counts, completedCount: counts.completedCount + n };
    if (row.verificationStatus === ORIENTATION_PENDING_STATUS) return { ...counts, pendingCount: counts.pendingCount + n };
    return counts;
  }, { completedCount: 0, pendingCount: 0 });
}

/**
 * No `hasProgressionRecord` here on purpose. The Progression row is created as
 * a side effect of the daily check-in that GET /api/progression awards on every
 * student page mount, so its existence describes the app's own behaviour, not
 * the student's. Routing that once read it now reads a recorded fact instead —
 * see src/lib/progression/welcome-routing.ts.
 */

/** The facts readiness is computed from, already read. */
export interface ReadinessFacts {
  progressionState: string | null;
  orientationCompletedCount: number;
  orientationPendingCount: number;
  orientationTotalCount: number;
  bhagCompleted: boolean;
  certificationsEarned: number;
  portfolioItemCount: number;
  hasResume: boolean;
  portfolioShared: boolean;
}

/**
 * The per-student readiness reads, as Prisma arguments, so a caller that runs
 * them on another client (the student dashboard reads them inside one
 * transaction) asks exactly what `fetchStudentReadinessData` asks. The
 * orientation item total is global and takes no arguments.
 */
export function readinessQueries(studentId: string) {
  return {
    progression: { where: { studentId }, select: { state: true } },
    // One read for the completed and pending orientation counts
    // (orientationCountsFromGroups). Every row of the student's, so the split
    // can tell completed from waiting on the instructor.
    orientationGroups: {
      by: ["completed", "verificationStatus"],
      where: { studentId },
      _count: { _all: true },
    },
    bhagGoal: { where: { studentId, level: "bhag", status: "completed" }, select: { id: true } },
    certificationsEarned: { where: { studentId, status: "completed" } },
    portfolioItemCount: { where: { studentId } },
    resume: { where: { studentId }, select: { id: true } },
    publicPage: { where: { studentId }, select: { isPublic: true } },
  } satisfies {
    progression: Prisma.ProgressionFindUniqueArgs;
    orientationGroups: Prisma.OrientationProgressGroupByArgs;
    bhagGoal: Prisma.GoalFindFirstArgs;
    certificationsEarned: Prisma.CertificationCountArgs;
    portfolioItemCount: Prisma.PortfolioItemCountArgs;
    resume: Prisma.ResumeDataFindUniqueArgs;
    publicPage: Prisma.PublicCredentialPageFindUniqueArgs;
  };
}

/** Readiness from facts already read. Pure. */
export function readinessFromFacts(facts: ReadinessFacts): PerStudentReadinessData {
  const snapshot = buildReadinessSnapshot(facts);
  return {
    state: snapshot.state,
    readiness: snapshot.readiness,
    orientationProgress: snapshot.orientationProgress,
    bhagCompleted: facts.bhagCompleted,
    orientationPendingCount: facts.orientationPendingCount,
  };
}

export async function fetchStudentReadinessData(studentId: string): Promise<PerStudentReadinessData> {
  const q = readinessQueries(studentId);
  const [progression, orientationGroups, orientationTotalCount, bhagGoal, certificationsEarned, portfolioItemCount, resume, publicPage] =
    await Promise.all([
      prisma.progression.findUnique(q.progression),
      prisma.orientationProgress.groupBy(q.orientationGroups),
      prisma.orientationItem.count(),
      prisma.goal.findFirst(q.bhagGoal),
      prisma.certification.count(q.certificationsEarned),
      prisma.portfolioItem.count(q.portfolioItemCount),
      prisma.resumeData.findUnique(q.resume),
      prisma.publicCredentialPage.findUnique(q.publicPage),
    ]);
  const orientation = orientationCountsFromGroups(orientationGroups);
  return readinessFromFacts({
    progressionState: progression?.state ?? null,
    orientationCompletedCount: orientation.completedCount,
    orientationPendingCount: orientation.pendingCount,
    orientationTotalCount,
    bhagCompleted: Boolean(bhagGoal),
    certificationsEarned,
    portfolioItemCount,
    hasResume: Boolean(resume),
    portfolioShared: Boolean(publicPage?.isPublic),
  });
}

/**
 * Batched sibling of `fetchStudentReadinessData`, for a surface that renders
 * many students at once (Ticket D1: the teacher roster, the class-progress
 * panel, the academic KPI report). One query per fact table, each scoped with
 * `studentId: { in: ids }` — never one query per student — so the query count
 * stays constant as the page or class grows, unlike the per-student version
 * this wraps the same reconciliation logic around.
 *
 * Returns the SAME reconciled score `fetchStudentReadinessData` would compute
 * for each id, one at a time, given the current database state — this is not
 * a second mapping, just a batched way to reach the one mapping every surface
 * now uses (`reconciledReadiness` / `buildReadinessSnapshot`).
 */
export async function fetchReadinessDataForStudents(
  ids: string[],
): Promise<Map<string, StudentReadinessData>> {
  if (ids.length === 0) return new Map();

  const [
    progressions,
    orientationDoneCounts,
    orientationTotalCount,
    bhagGoals,
    certificationCounts,
    portfolioItemCounts,
    resumeRows,
    sharedPages,
  ] = await Promise.all([
    prisma.progression.findMany({
      where: { studentId: { in: ids } },
      select: { studentId: true, state: true },
    }),
    prisma.orientationProgress.groupBy({
      by: ["studentId"],
      where: { studentId: { in: ids }, completed: true },
      _count: true,
    }),
    prisma.orientationItem.count(),
    prisma.goal.findMany({
      where: { studentId: { in: ids }, level: "bhag", status: "completed" },
      select: { studentId: true },
      distinct: ["studentId"],
    }),
    prisma.certification.groupBy({
      by: ["studentId"],
      where: { studentId: { in: ids }, status: "completed" },
      _count: true,
    }),
    prisma.portfolioItem.groupBy({
      by: ["studentId"],
      where: { studentId: { in: ids } },
      _count: true,
    }),
    prisma.resumeData.findMany({
      where: { studentId: { in: ids } },
      select: { studentId: true },
    }),
    prisma.publicCredentialPage.findMany({
      where: { studentId: { in: ids }, isPublic: true },
      select: { studentId: true },
    }),
  ]);

  const progressionByStudent = new Map(progressions.map((row) => [row.studentId, row.state]));
  const orientationDoneByStudent = new Map(
    orientationDoneCounts.map((row) => [row.studentId, row._count]),
  );
  const bhagCompletedIds = new Set(bhagGoals.map((row) => row.studentId));
  const certificationsByStudent = new Map(
    certificationCounts.map((row) => [row.studentId, row._count]),
  );
  const portfolioItemsByStudent = new Map(
    portfolioItemCounts.map((row) => [row.studentId, row._count]),
  );
  const hasResumeIds = new Set(resumeRows.map((row) => row.studentId));
  const portfolioSharedIds = new Set(sharedPages.map((row) => row.studentId));

  const result = new Map<string, StudentReadinessData>();
  for (const studentId of ids) {
    const bhagCompleted = bhagCompletedIds.has(studentId);
    const snapshot = buildReadinessSnapshot({
      progressionState: progressionByStudent.get(studentId) ?? null,
      orientationCompletedCount: orientationDoneByStudent.get(studentId) ?? 0,
      orientationTotalCount,
      bhagCompleted,
      certificationsEarned: certificationsByStudent.get(studentId) ?? 0,
      portfolioItemCount: portfolioItemsByStudent.get(studentId) ?? 0,
      hasResume: hasResumeIds.has(studentId),
      portfolioShared: portfolioSharedIds.has(studentId),
    });

    result.set(studentId, {
      state: snapshot.state,
      readiness: snapshot.readiness,
      orientationProgress: snapshot.orientationProgress,
      bhagCompleted,
    });
  }

  return result;
}
