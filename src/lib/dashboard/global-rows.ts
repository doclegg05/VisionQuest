/**
 * Rows that are the same for every student and every role, read once for all.
 *
 * `OrientationItem` and `CertTemplate` are program configuration. Their read
 * policies are `FOR SELECT TO vq_app USING (true)`
 * (prisma/migrations/00000000000000_baseline/migration.sql, "orientation_item_read"
 * and "cert_template_read"; no later migration changes either), so the rows a
 * query returns do not depend on who asks, and one copy may serve everyone.
 * A table whose policy reads the session must not be added here: its rows
 * differ by role, and this cache is not keyed by one.
 *
 * An empty answer is never kept (`cachedWhen`): an unseeded table or a read
 * that went wrong must not tell every student "no orientation items" for ten
 * minutes. A write to either table through the app client clears these at
 * once (`invalidateGlobalRows` in ./invalidation.ts, called from
 * src/lib/chat-context-write-through.ts); the TTL bounds a write that does
 * not go through it.
 */
import { prisma } from "@/lib/db";
import { cachedWhen } from "./cached-when";
import { GLOBAL_ROWS_PREFIX } from "./invalidation";

const GLOBAL_ROWS_TTL_SECONDS = 600;

async function countOrientationItems() {
  return prisma.orientationItem.count();
}

async function findReadyToWorkTemplates() {
  return prisma.certTemplate.findMany({ where: { certType: "ready-to-work" } });
}

/** How many orientation items the program has: the total a student's orientation progress is out of. */
export function readOrientationItemCount(): Promise<number> {
  return cachedWhen(
    `${GLOBAL_ROWS_PREFIX}orientation-item-count`,
    GLOBAL_ROWS_TTL_SECONDS,
    countOrientationItems,
    (count) => count > 0,
  );
}

/** The requirement templates of the Ready-to-Work certification. */
export function readReadyToWorkTemplates() {
  return cachedWhen(
    `${GLOBAL_ROWS_PREFIX}cert-templates:ready-to-work`,
    GLOBAL_ROWS_TTL_SECONDS,
    findReadyToWorkTemplates,
    (templates) => templates.length > 0,
  );
}
