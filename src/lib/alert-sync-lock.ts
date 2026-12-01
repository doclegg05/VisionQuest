/**
 * The per-student lock every multi-row writer of one student's alert-sync
 * rows takes first (review findings DB2).
 *
 * An alert sync, and the goal-stale detector for each student, is one
 * transaction that keeps every StudentAlert row it writes locked until
 * commit. Two such writers for one student that take those row locks in
 * different orders deadlock (40P01). Each takes this advisory lock first, so
 * the second waits for the first instead.
 */
import type { Prisma } from "@prisma/client";

import { ADVISORY_LOCK_CLASS } from "./nudges/sms-policy-shared";

/**
 * How long a writer waits for the student's alert-sync lock before giving
 * up. A waiting writer holds one of the app pool's connections, so the wait
 * must be short; the work it skips is repeated by the next sync or the daily
 * sweep.
 */
export const ALERT_SYNC_LOCK_TIMEOUT_MS = 3_000;

type RawClient = Pick<Prisma.TransactionClient, "$executeRaw">;

/**
 * Bound the wait, then take the student's lock (class 3, two-key form, so it
 * cannot meet the memory lock's one-key form or the nudge classes). Postgres
 * releases the lock at COMMIT or ROLLBACK. `lock_timeout` is set with
 * `is_local = true`, so it lasts for the rest of this transaction: a row lock
 * the writer waits on for longer than the timeout also ends the transaction
 * with 55P03, which callers treat the same way.
 */
export async function takeAlertSyncLock(tx: RawClient, studentId: string): Promise<void> {
  await tx.$executeRaw`SELECT set_config('lock_timeout', ${`${ALERT_SYNC_LOCK_TIMEOUT_MS}ms`}, true)`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADVISORY_LOCK_CLASS.alertSync}::int, hashtext(${studentId}))`;
}

/** True for Postgres's lock_timeout cancellation (55P03), however Prisma wrapped it. */
export function isLockTimeout(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if ("meta" in error && typeof error.meta === "object" && error.meta !== null) {
    if ("code" in error.meta && error.meta.code === "55P03") return true;
  }
  return /\b55P03\b|due to lock timeout/.test(error.message);
}
