/**
 * The daily goal-stale scan behind POST /api/internal/goal-stale-detection.
 * Opens a goal_stale StudentAlert for each stale goal (level-aware rule from
 * stale-goal-rules.ts) and resolves open ones whose goals are no longer stale.
 */
import { writeDetectedAlert } from "@/lib/alert-hold";
import { isLockTimeout, takeAlertSyncLock } from "@/lib/alert-sync-lock";
import { prismaAdmin as prisma } from "@/lib/db";
import { errorForLog } from "@/lib/log-error";
import { logger } from "@/lib/logger";
import { buildGoalStaleAlert, TERMINAL_GOAL_STATUSES, type GoalStaleAlert } from "@/lib/stale-goal-rules";

// Each student's alerts are one transaction under that student's alert-sync
// lock (src/lib/alert-sync-lock.ts), so the run cannot deadlock with an alert
// sync for the same student, which owns goal_stale too. The limit covers the
// bounded lock wait plus the student's few writes. The pg_cron job waits 120 s
// for the whole run (20261015120000_add_stall_detector_cron).
const STUDENT_TRANSACTION_OPTIONS = { timeout: 15_000, maxWait: 10_000 };
// Students written at once. Different students take different locks and
// rows, so they cannot deadlock each other; four keeps well inside the admin
// pool of ten.
const STUDENT_CONCURRENCY = 4;

type StaleGoalAlert = GoalStaleAlert & { studentId: string };

async function findStaleGoalAlerts(now: Date): Promise<{ scanned: number; stale: StaleGoalAlert[] }> {
  const goals = await prisma.goal.findMany({
    where: { status: { notIn: [...TERMINAL_GOAL_STATUSES] } },
    select: {
      id: true,
      studentId: true,
      level: true,
      status: true,
      updatedAt: true,
      lastReviewedAt: true,
    },
  });

  const stale = goals.flatMap((goal) => {
    const alert = buildGoalStaleAlert(goal, now);
    return alert ? [{ ...alert, studentId: goal.studentId }] : [];
  });
  return { scanned: goals.length, stale };
}

/** Students with an open goal_stale alert, whether or not a goal of theirs is still stale. */
async function studentsWithOpenStaleAlerts(): Promise<string[]> {
  const rows = await prisma.studentAlert.findMany({
    where: { type: "goal_stale", status: "open" },
    select: { studentId: true },
    distinct: ["studentId"],
  });
  return rows.map((row) => row.studentId);
}

/**
 * One student's goal_stale alerts in one transaction, under the student's
 * alert-sync lock: upsert the stale goals' alerts and resolve the student's
 * open ones whose goals are no longer stale. Returns how many are new.
 */
async function syncStudentGoalStaleAlerts(
  studentId: string,
  stale: StaleGoalAlert[],
  staleGoalIds: ReadonlySet<string>,
  now: Date,
): Promise<number> {
  return prisma.$transaction(async (tx) => {
    await takeAlertSyncLock(tx, studentId);
    const found = stale.length === 0
      ? []
      : await tx.studentAlert.findMany({
          where: { alertKey: { in: stale.map((alert) => alert.alertKey) } },
          select: { alertKey: true, status: true, snoozedUntil: true },
        });
    const existing = new Map(found.map((a) => [a.alertKey, a]));
    for (const alert of stale) {
      await writeDetectedAlert(tx, existing.get(alert.alertKey), alert, now);
    }

    // Resolve only "open" alerts, so snoozed and dismissed ones keep their state.
    const openStaleAlerts = await tx.studentAlert.findMany({
      where: { studentId, type: "goal_stale", status: "open" },
      select: { id: true, sourceId: true },
    });
    const toResolve = openStaleAlerts
      .filter((a) => a.sourceId && !staleGoalIds.has(a.sourceId))
      .map((a) => a.id);
    if (toResolve.length > 0) {
      await tx.studentAlert.updateMany({
        where: { id: { in: toResolve } },
        data: { status: "resolved", resolvedAt: now },
      });
    }
    return stale.filter((alert) => !existing.has(alert.alertKey)).length;
  }, STUDENT_TRANSACTION_OPTIONS);
}

/**
 * Runs `work` for every item, at most `limit` at a time. When one item
 * throws, no worker takes a new item; the call waits for the items already
 * running, logs every failure (two workers can fail in the same window),
 * then rethrows the first, so nothing is still writing when the caller
 * reports it. The log carries the error only, never the item.
 */
async function forEachLimited<T>(items: readonly T[], limit: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  let stopped = false;
  const worker = async () => {
    while (!stopped && next < items.length) {
      const item = items[next];
      next += 1;
      try {
        await work(item);
      } catch (error) {
        stopped = true;
        throw error;
      }
    }
  };
  const settled = await Promise.allSettled(Array.from({ length: Math.min(limit, items.length) }, worker));
  const failures = settled.filter((result): result is PromiseRejectedResult => result.status === "rejected");
  for (const failure of failures) {
    logger.error("Goal-stale detection failed for one student", { error: errorForLog(failure.reason) });
  }
  if (failures.length > 0) throw failures[0].reason;
}

/**
 * Upserts the stale goals' alerts and resolves the rest, one student per
 * transaction. A student whose alert-sync lock stays busy past the timeout is
 * skipped and counted; tomorrow's run or the student's next sync covers them.
 * Any other failure stops the run: no new student is started, the ones
 * already running finish, and the error is rethrown. Students already
 * written stay written.
 */
async function syncGoalStaleAlerts(
  stale: StaleGoalAlert[],
  now: Date,
): Promise<{ newAlerts: number; skippedStudents: number }> {
  const staleGoalIds = new Set(stale.map((alert) => alert.sourceId));
  const byStudent = new Map<string, StaleGoalAlert[]>();
  for (const alert of stale) byStudent.set(alert.studentId, [...(byStudent.get(alert.studentId) ?? []), alert]);
  const students = [...new Set([...byStudent.keys(), ...(await studentsWithOpenStaleAlerts())])];

  let newAlerts = 0;
  let skippedStudents = 0;
  await forEachLimited(students, STUDENT_CONCURRENCY, async (studentId) => {
    try {
      // Await first, then add: `x += await y` reads x before the await, so
      // concurrent workers would overwrite each other's counts.
      const added = await syncStudentGoalStaleAlerts(studentId, byStudent.get(studentId) ?? [], staleGoalIds, now);
      newAlerts += added;
    } catch (error) {
      if (!isLockTimeout(error)) throw error;
      skippedStudents += 1;
    }
  });
  return { newAlerts, skippedStudents };
}

export interface GoalStaleSummary {
  scanned: number;
  newAlerts: number;
  /** Students whose alerts this run skipped because their alert-sync lock was busy. */
  skippedStudents: number;
}

/** Scans every non-terminal goal and syncs its goal_stale alert. */
export async function runGoalStaleDetection(now: Date): Promise<GoalStaleSummary> {
  const { scanned, stale } = await findStaleGoalAlerts(now);
  const { newAlerts, skippedStudents } = await syncGoalStaleAlerts(stale, now);
  return { scanned, newAlerts, skippedStudents };
}
