/**
 * The per-student lock every multi-row writer of one student's alert-sync
 * rows takes first (review findings DB2). See src/lib/advising-sync.ts.
 */

/**
 * How long a writer waits for the student's alert-sync lock before giving
 * up. A waiting writer holds one of the app pool's connections, so the wait
 * must be short; the work it skips is repeated by the next sync or the daily
 * sweep.
 */
export const ALERT_SYNC_LOCK_TIMEOUT_MS = 3_000;
