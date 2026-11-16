import { prisma } from "@/lib/db";
import { getCertificationProgress } from "@/lib/certifications";
import { CERTIFICATIONS } from "@/lib/spokes/certifications";
import { readReadyToWorkTemplates } from "./global-rows";

export interface OutcomeSummary { label: string; value: string; detail: string; href: string }
export interface DashboardOverview { outcomes: OutcomeSummary[]; fetchedAt: string }
export interface DashboardActivity {
  statuses: { status: string; count: number }[];
  completions: { date: string; count: number }[];
  unknownCompletionDates: number;
  fetchedAt: string;
}

/** Rows the caller already reads in this request, handed in so they are not read twice. */
export interface OverviewReads {
  resume?: () => Promise<{ id: string } | null>;
  applicationCount?: () => Promise<number>;
  /** The overview's slow records, already read. Replaces every query but the application count. */
  facts?: () => Promise<OverviewFacts>;
}

/**
 * What the overview says, apart from the application count: counts and
 * statuses only, derived from the student's rows. It holds no row and no
 * text a person wrote, so it is small and safe to keep between requests.
 */
export interface OverviewFacts {
  learningCount: number;
  completedCount: number;
  verifiedCount: number;
  unverifiedCount: number;
  linkedGoals: number;
  templatesConfigured: boolean;
  requirementsDone: number;
  requirementsTotal: number;
  /** The class's rule for Ready-to-Work, when the student is enrolled and it is recorded. */
  applicability: string | null;
  awaitingReview: number;
  readyStatus: string | null;
  readyVerification: string | null;
  hasResume: boolean;
  educationPlanStatus: string | null;
  /** At least one of the student's own rows was there. False for a new student, and for a read that saw nothing. */
  hasStudentRecords: boolean;
}

/** Read-only: no certification ensure/recompute, progression awards, or visit inference. */
export async function readOverviewFacts(studentId: string, reads: OverviewReads = {}): Promise<OverviewFacts> {
  const [certs, templates, enrollment, resume, educationPlan, linkedGoals] = await Promise.all([
    prisma.certification.findMany({ where: { studentId }, include: { requirements: true } }),
    readReadyToWorkTemplates(),
    prisma.studentClassEnrollment.findFirst({ where: { studentId, status: "active" }, orderBy: [{ enrolledAt: "desc" }, { id: "asc" }],
      select: { class: { select: { requirements: { where: { itemType: "certification", itemId: "ready-to-work" }, select: { status: true } } } } } }),
    reads.resume?.() ?? prisma.resumeData.findUnique({ where: { studentId }, select: { id: true } }),
    prisma.formSubmission.findFirst({ where: { studentId, formId: "education-career-plan" }, orderBy: { createdAt: "desc" }, select: { status: true } }),
    prisma.goal.count({ where: { studentId, confirmedAt: { not: null }, status: { notIn: ["abandoned", "proposed"] }, pathway: { active: true } } }),
  ]);
  const approved = new Set(CERTIFICATIONS.map((c) => c.id));
  const learning = certs.filter((c) => approved.has(c.certType));
  const completed = learning.filter((c) => c.status === "completed");
  const ready = certs.find((c) => c.certType === "ready-to-work");
  const progress = getCertificationProgress(templates, ready?.requirements ?? []);
  return {
    learningCount: learning.length,
    completedCount: completed.length,
    verifiedCount: completed.filter((c) => c.verificationStatus === "verified").length,
    unverifiedCount: completed.filter((c) => c.verificationStatus === null).length,
    linkedGoals,
    templatesConfigured: templates.length > 0,
    requirementsDone: progress.done,
    requirementsTotal: progress.total,
    applicability: enrollment?.class.requirements[0]?.status ?? null,
    awaitingReview: ready?.requirements.filter((r) => r.completed && !r.verifiedBy && templates.some((t) => t.id === r.templateId && t.needsVerify)).length ?? 0,
    readyStatus: ready?.status ?? null,
    readyVerification: ready?.verificationStatus ?? null,
    hasResume: resume !== null,
    educationPlanStatus: educationPlan?.status ?? null,
    hasStudentRecords: certs.length > 0 || enrollment !== null || resume !== null || educationPlan !== null || linkedGoals > 0,
  };
}

const APPLICABILITY_WORDS: Record<string, string> = { required: "yes", optional: "optional", not_applicable: "no" };

/** The four outcome summaries, from the slow records and the live application count. */
export function overviewFrom(facts: OverviewFacts, applications: number, now = new Date()): DashboardOverview {
  const applicability = facts.applicability
    ? (APPLICABILITY_WORDS[facts.applicability] ?? facts.applicability.replaceAll("_", " "))
    : "not recorded";
  return { fetchedAt: now.toISOString(), outcomes: [
    { label: "Learning", value: `${facts.learningCount} certifications recorded`, detail: `${facts.completedCount} completed · ${facts.verifiedCount} verified · ${facts.unverifiedCount} completed with no verification record. ${facts.linkedGoals} confirmed goals linked to active pathways.`, href: "/learning" },
    { label: "Ready-to-Work", value: facts.templatesConfigured ? `${facts.requirementsDone} of ${facts.requirementsTotal} requirements satisfied` : "Requirements not configured", detail: `Required for your class: ${applicability}. ${facts.awaitingReview} awaiting instructor review. Completion: ${facts.readyStatus?.replaceAll("_", " ") ?? "not started"}; verification: ${facts.readyVerification?.replaceAll("_", " ") ?? "not recorded"}.`, href: "/learning" },
    { label: "Employment", value: `${applications} applications recorded`, detail: facts.hasResume ? "Resume preparation is on file. Applications do not establish employment or placement." : "No resume preparation on file yet. Start in your portfolio.", href: "/career" },
    { label: "Education", value: facts.educationPlanStatus !== null ? "Education & career plan on file" : "No education plan on file", detail: facts.educationPlanStatus !== null ? `Plan status: ${facts.educationPlanStatus}. This is a planning record, not evidence of postsecondary enrollment or completion.` : "Record your education goals in the existing planning workflow. No separate education-goal classification is recorded.", href: "/goals" },
  ] };
}

/** The overview for one student. Every record is read here unless the caller hands it in. */
export async function readOverview(studentId: string, reads: OverviewReads = {}): Promise<DashboardOverview> {
  const [facts, applications] = await Promise.all([
    reads.facts?.() ?? readOverviewFacts(studentId, reads),
    reads.applicationCount?.() ?? prisma.application.count({ where: { studentId } }),
  ]);
  return overviewFrom(facts, applications);
}

/** Current completed tasks by recorded UTC completion date; not an immutable event history. */
export function summarizeActivity(tasks: { status: string; completedAt: Date | null }[], now = new Date()): DashboardActivity {
  const days = Array.from({ length: 30 }, (_, index) => {
    const date = new Date(now); date.setUTCDate(date.getUTCDate() - 29 + index);
    return { date: date.toISOString().slice(0, 10), count: 0 };
  });
  const statuses = new Map<string, number>([["open", 0], ["in_progress", 0], ["completed", 0]]);
  let unknownCompletionDates = 0;
  for (const task of tasks) {
    statuses.set(task.status, (statuses.get(task.status) ?? 0) + 1);
    if (task.status !== "completed") continue;
    if (!task.completedAt) { unknownCompletionDates++; continue; }
    const day = days.find((d) => d.date === task.completedAt!.toISOString().slice(0, 10));
    if (day) day.count++;
  }
  return { statuses: [...statuses].map(([status, count]) => ({ status, count })), completions: days, unknownCompletionDates, fetchedAt: now.toISOString() };
}
export async function readActivity(studentId: string): Promise<DashboardActivity> {
  const tasks = await prisma.studentTask.findMany({ where: { studentId }, select: { status: true, completedAt: true } });
  return summarizeActivity(tasks);
}
