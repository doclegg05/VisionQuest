import "server-only";
import type { StudentAlert } from "@prisma/client";
import { alertSeverityRank } from "@/lib/alert-severity";
import { prisma } from "@/lib/db";

type StaffAlert = Pick<StudentAlert, "type" | "severity" | "title" | "summary" | "detectedAt">;

/** Only for a student already resolved in the caller's managed roster.
 * Severity is text, so neither alphabetical order nor sorting the newest
 * eight in memory protects an older critical alert. Rank before LIMIT and
 * keep the same eight-row bound on what leaves the database.
 */
export async function loadStaffAlerts(studentId: string): Promise<StaffAlert[]> {
  // Start the lazy Prisma query here, while the staff request's RLS context is active.
  const alerts = await prisma.$queryRaw<StaffAlert[]>`
    SELECT type, severity, title, summary, "detectedAt"
    FROM "visionquest"."StudentAlert"
    WHERE "studentId" = ${studentId} AND status = 'open'
    ORDER BY CASE severity
      WHEN 'critical' THEN ${alertSeverityRank("critical")}::int
      WHEN 'high' THEN ${alertSeverityRank("high")}::int
      WHEN 'medium' THEN ${alertSeverityRank("medium")}::int
      ELSE ${alertSeverityRank("low")}::int
    END DESC, "detectedAt" DESC, id ASC
    LIMIT 8
  `;
  return alerts;
}
