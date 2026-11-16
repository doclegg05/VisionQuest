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
 *   dashboard-global:<name>   src/lib/dashboard/global-rows.ts
 */
import { invalidatePrefix } from "@/lib/cache";

/** Rows that are the same for every student and role (orientation items, certification templates). */
export const GLOBAL_ROWS_PREFIX = "dashboard-global:";

/** Drops every cached global row. Called when an orientation item or a certification template is written. */
export function invalidateGlobalRows(): void {
  invalidatePrefix(GLOBAL_ROWS_PREFIX);
}
