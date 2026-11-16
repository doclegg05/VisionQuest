/**
 * Clearing the dashboard's process caches when a write makes them stale.
 *
 * This module imports only the cache, never the database client, on purpose:
 * src/lib/chat-context-write-through.ts calls it from inside the Prisma
 * extension in src/lib/db.ts, and the modules that fill these caches import
 * `prisma` from there. Keeping the clearing side free of that import keeps
 * the two from forming a cycle.
 *
 * One entry per cache the dashboard keeps beyond a request:
 *   dashboard-global:<name>                 src/lib/dashboard/global-rows.ts
 *   dashboard-student:<studentId>:signals   src/lib/dashboard/student-signals.ts
 *   dashboard-student:<studentId>:overview  src/lib/dashboard/student-signals.ts
 *
 * A student's keys carry the student id before the name, so one prefix drops
 * everything kept for that student and nothing kept for anyone else. (Student
 * ids are fixed-length cuids, and the id is closed with ":", so one id is
 * never a prefix of another's key.)
 */
import { invalidatePrefix } from "@/lib/cache";

/** Rows that are the same for every student and role (orientation items, certification templates). */
export const GLOBAL_ROWS_PREFIX = "dashboard-global:";
const STUDENT_DASHBOARD_PREFIX = "dashboard-student:";

export type StudentDashboardEntry = "signals" | "overview";

/** The cache key of one student's entry. The only place these keys are built. */
export function studentDashboardKey(studentId: string, entry: StudentDashboardEntry): string {
  return `${STUDENT_DASHBOARD_PREFIX}${studentId}:${entry}`;
}

/** Drops every cached global row. Called when an orientation item or a certification template is written. */
export function invalidateGlobalRows(): void {
  invalidatePrefix(GLOBAL_ROWS_PREFIX);
}

/** Drops what the dashboard keeps for one student. Called when a row their readiness or next step reads is written. */
export function invalidateStudentDashboard(studentId: string): void {
  invalidatePrefix(`${STUDENT_DASHBOARD_PREFIX}${studentId}:`);
}

/** Drops what the dashboard keeps for every student: a write whose student cannot be told, or a global row. */
export function invalidateAllStudentDashboards(): void {
  invalidatePrefix(STUDENT_DASHBOARD_PREFIX);
}
