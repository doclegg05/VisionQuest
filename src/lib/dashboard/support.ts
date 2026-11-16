import { prisma } from "@/lib/db";
import { countStudentVisibleAlertsByType } from "@/lib/student-alerts";
import { getStudentNextStep, type NextStepReads } from "@/lib/progression/student-next-step";
import type { StudentReadinessData } from "@/lib/progression/fetch-readiness-data";
import { once } from "./request-reads";

export interface OrientationItemSummary { id: string; label: string }

/** What the caller already has in this request. Each replaces the query of the same name. */
export interface SupportReads extends NextStepReads {
  nextOrientationItems?: () => Promise<OrientationItemSummary[]>;
}

/** The next three required orientation items the student has not completed. */
export async function readNextOrientationItems(studentId: string): Promise<OrientationItemSummary[]> {
  return prisma.orientationItem.findMany({ where: { required: true, OR: [
    { progress: { none: { studentId } } }, { progress: { some: { studentId, completed: false } } },
  ] }, orderBy: { sortOrder: "asc" }, take: 3, select: { id: true, label: true } });
}

async function readNextAppointment(studentId: string) {
  return prisma.appointment.findFirst({ where: { studentId, status: "scheduled", startsAt: { gte: new Date() } }, orderBy: [{ startsAt: "asc" }, { id: "asc" }], select: { id: true, title: true, startsAt: true, locationLabel: true } });
}

/**
 * The alert total is shown on the card and also decides the next step, which
 * asks about one alert type as well. All three come from one read of the
 * student's visible alerts, made here on every call: alerts are never cached.
 */
export async function readSupport(studentId: string, readiness?: StudentReadinessData, reads: SupportReads = {}) {
  const alerts = once(() => countStudentVisibleAlertsByType(studentId));
  const openAlertCount = reads.openAlertCount ?? (async () => (await alerts()).total);
  const jobsReadyAlertCount = reads.jobsReadyAlertCount ?? (async () => (await alerts()).byType.connect_weekly_jobs_ready);
  const [nextStep, alertCount, appointment, orientationItems] = await Promise.all([
    getStudentNextStep(studentId, readiness, { ...reads, openAlertCount, jobsReadyAlertCount }),
    openAlertCount(),
    readNextAppointment(studentId),
    reads.nextOrientationItems?.() ?? readNextOrientationItems(studentId),
  ]);
  return { nextStep, alertCount, appointment: appointment ? { ...appointment, startsAt: appointment.startsAt.toISOString() } : null, orientationItems, fetchedAt: new Date().toISOString() };
}
export type DashboardSupport = Awaited<ReturnType<typeof readSupport>>;
