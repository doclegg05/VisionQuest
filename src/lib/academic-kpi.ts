// Pathway-to-placement attribution ("did the pathway we suggested lead to a
// job?") lives in the sibling module src/lib/pathway-outcomes.ts, not here:
// it joins SpokesRecord to Application rather than walking the per-student
// rows this module takes, and its consumer is a report script, not the class
// KPI page.

import { goalCountsTowardPlan } from "./goals";
import { reconciledReadiness } from "./progression/readiness-consumers";

// ---------------------------------------------------------------------------
// Input shape — matches what the API route fetches from Prisma
// ---------------------------------------------------------------------------

export interface KpiStudentRow {
  id: string;
  createdAt: Date;
  conversations: { createdAt: Date }[];
  goals: {
    id: string;
    level: string;
    status: string;
    confirmedAt: Date | null;
    createdAt: Date;
    resourceLinks: {
      id: string;
      linkType: string;
      status: string;
      createdAt: Date;
      updatedAt: Date;
    }[];
  }[];
  progressionState: string | null;
  certifications: { status: string; startedAt: Date; completedAt: Date | null }[];
  portfolioItems: { id: string }[];
  resumeData: { id: string } | null;
  publicCredentialPage: { isPublic: boolean } | null;
  /** Completed orientation rows only — the query filters on `completed: true`. */
  orientationProgress: { itemId: string }[];
}

// ---------------------------------------------------------------------------
// Output shapes
// ---------------------------------------------------------------------------

export interface GoalAdoptionKpis {
  totalStudents: number;
  withBhag: number;
  withBhagPct: number;
  withMonthlyGoal: number;
  withMonthlyGoalPct: number;
  withWeeklyGoal: number;
  withWeeklyGoalPct: number;
  totalActiveGoals: number;
  goalsWithLinkedResources: number;
  goalsWithResourcesPct: number;
}

export interface ResourcePipelineKpis {
  totalAssignedLinks: number;
  linksWithActivity: number;
  linksWithActivityPct: number;
  linksCompleted: number;
  linksCompletedPct: number;
  studentsWithAnyActivity: number;
  studentsWithAnyActivityPct: number;
}

export interface TimeToMilestoneKpis {
  medianDaysToFirstGoal: number | null;
  avgDaysToFirstGoal: number | null;
  medianDaysGoalToResource: number | null;
  avgDaysGoalToResource: number | null;
  medianDaysResourceToActivity: number | null;
  avgDaysResourceToActivity: number | null;
}

export interface ReadinessDistributionKpis {
  distribution: { bucket: string; count: number }[];
  medianScore: number | null;
  avgScore: number | null;
  studentsAbove50: number;
  studentsAbove50Pct: number;
  studentsAbove75: number;
  studentsAbove75Pct: number;
}

export interface AcademicFunnelStep {
  label: string;
  value: number;
  pct: number;
}

export interface AcademicKpiPayload {
  generatedAt: string;
  goalAdoption: GoalAdoptionKpis;
  resourcePipeline: ResourcePipelineKpis;
  timeToMilestone: TimeToMilestoneKpis;
  readinessDistribution: ReadinessDistributionKpis;
  academicFunnel: AcademicFunnelStep[];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function daysBetween(earlier: Date, later: Date): number {
  return (later.getTime() - earlier.getTime()) / 86_400_000;
}

function pct(numerator: number, denominator: number): number {
  if (denominator === 0) return 0;
  return Math.round((numerator / denominator) * 100);
}

function round1(value: number | null): number | null {
  if (value === null) return null;
  return Math.round(value * 10) / 10;
}

const LINK_ACTIVITY_STATUSES = new Set(["in_progress", "completed"]);

// ---------------------------------------------------------------------------
// Main computation
// ---------------------------------------------------------------------------

export function computeAcademicKpis(
  students: KpiStudentRow[],
  now: Date,
  // Count of ALL orientation items (the repo-wide readiness denominator).
  // Required on purpose: a defaulted 0 silently zeroes orientation scores.
  orientationTotal: number,
): AcademicKpiPayload {
  const total = students.length;

  // --- Goal adoption accumulators ---
  let withBhag = 0;
  let withMonthly = 0;
  let withWeekly = 0;
  let totalActiveGoals = 0;
  let goalsWithLinkedResources = 0;

  // --- Resource pipeline accumulators ---
  let totalAssignedLinks = 0;
  let linksWithActivity = 0;
  let linksCompleted = 0;
  let studentsWithAnyActivity = 0;

  // --- Time-to-milestone arrays ---
  const daysToFirstGoal: number[] = [];
  const daysGoalToResource: number[] = [];
  const daysResourceToActivity: number[] = [];

  // --- Readiness scores ---
  const readinessScores: number[] = [];

  // --- Funnel counters ---
  let funnelConversation = 0;
  let funnelConfirmedBhag = 0;
  let funnelMonthly = 0;
  let funnelAssignedResource = 0;
  let funnelResourceActivity = 0;
  let funnelCertProgress = 0;
  let funnelReadiness50 = 0;

  for (const student of students) {
    const activeGoals = student.goals.filter((g) => goalCountsTowardPlan(g.status));

    // Goal adoption
    const hasBhag = activeGoals.some((g) => g.level === "bhag");
    const hasMonthly = activeGoals.some((g) => g.level === "monthly");
    const hasWeekly = activeGoals.some((g) => g.level === "weekly");
    if (hasBhag) withBhag++;
    if (hasMonthly) withMonthly++;
    if (hasWeekly) withWeekly++;
    totalActiveGoals += activeGoals.length;

    // Per-goal: linked resources + time-to-milestone
    let studentHasActivity = false;
    let studentHasAssignedLink = false;

    // Time to first goal
    if (activeGoals.length > 0) {
      const earliestGoal = activeGoals.reduce(
        (min, g) => (g.createdAt < min ? g.createdAt : min),
        activeGoals[0].createdAt,
      );
      const delta = daysBetween(student.createdAt, earliestGoal);
      if (delta >= 0) daysToFirstGoal.push(delta);
    }

    for (const goal of activeGoals) {
      const assignedLinks = goal.resourceLinks.filter((l) => l.linkType === "assigned");
      if (assignedLinks.length > 0) {
        goalsWithLinkedResources++;
      }

      for (const link of assignedLinks) {
        totalAssignedLinks++;
        studentHasAssignedLink = true;

        const hasActivity = LINK_ACTIVITY_STATUSES.has(link.status);
        if (hasActivity) {
          linksWithActivity++;
          studentHasActivity = true;

          // Time from resource assignment to the most recent link update —
          // a proxy for activity recency, not the first recorded activity.
          const activityDelta = daysBetween(link.createdAt, link.updatedAt);
          if (activityDelta >= 0) daysResourceToActivity.push(activityDelta);
        }
        if (link.status === "completed") {
          linksCompleted++;
        }

        // Time from goal creation to resource assignment
        const assignDelta = daysBetween(goal.createdAt, link.createdAt);
        if (assignDelta >= 0) daysGoalToResource.push(assignDelta);
      }
    }

    if (studentHasActivity) studentsWithAnyActivity++;

    // Ticket D1 (2026-09-07): the readiness score is the reconciled mapping
    // every surface now uses (readiness-consumers.ts) — live rows win over
    // the stored progression state. Unlike the roster and class-progress
    // panel, this route's own query (src/app/api/teacher/reports/academic-kpi/route.ts)
    // already fetches certifications, portfolioItems, resumeData and
    // publicCredentialPage in the same single findMany as everything else on
    // `KpiStudentRow`, so no batched loader or extra query is needed here —
    // the live facts were already in hand. `orientationTotal` is
    // prisma.orientationItem.count(): ALL items (2026-07-31 decision).
    const studentBhagCompleted = student.goals.some((g) => g.level === "bhag" && g.status === "completed");
    const readiness = reconciledReadiness({
      progressionState: student.progressionState,
      bhagCompleted: studentBhagCompleted,
      orientationCompletedCount: student.orientationProgress.length,
      orientationTotalCount: orientationTotal,
      certificationsEarned: student.certifications.filter((c) => c.status === "completed").length,
      portfolioItemCount: student.portfolioItems.length,
      hasResume: !!student.resumeData,
      portfolioShared: !!student.publicCredentialPage?.isPublic,
    });
    readinessScores.push(readiness.score);

    // Funnel
    if (student.conversations.length > 0) funnelConversation++;
    // Confirmation survives a later status change. A goal can also be
    // completed without ever being confirmed, so completion alone is insufficient.
    if (activeGoals.some((g) => g.level === "bhag" && (g.status === "confirmed" || g.confirmedAt))) {
      funnelConfirmedBhag++;
    }
    if (hasMonthly) funnelMonthly++;
    if (studentHasAssignedLink) funnelAssignedResource++;
    if (studentHasActivity) funnelResourceActivity++;
    if (
      student.certifications.some(
        (c) => c.status === "in_progress" || c.status === "completed",
      )
    ) {
      funnelCertProgress++;
    }
    if (readiness.score >= 50) funnelReadiness50++;
  }

  // --- Readiness distribution ---
  const buckets = [
    { bucket: "0-24", count: 0 },
    { bucket: "25-49", count: 0 },
    { bucket: "50-74", count: 0 },
    { bucket: "75-99", count: 0 },
    { bucket: "100", count: 0 },
  ];
  for (const score of readinessScores) {
    if (score >= 100) buckets[4].count++;
    else if (score >= 75) buckets[3].count++;
    else if (score >= 50) buckets[2].count++;
    else if (score >= 25) buckets[1].count++;
    else buckets[0].count++;
  }

  const studentsAbove50 = readinessScores.filter((s) => s >= 50).length;
  const studentsAbove75 = readinessScores.filter((s) => s >= 75).length;

  return {
    generatedAt: now.toISOString(),
    goalAdoption: {
      totalStudents: total,
      withBhag,
      withBhagPct: pct(withBhag, total),
      withMonthlyGoal: withMonthly,
      withMonthlyGoalPct: pct(withMonthly, total),
      withWeeklyGoal: withWeekly,
      withWeeklyGoalPct: pct(withWeekly, total),
      totalActiveGoals,
      goalsWithLinkedResources,
      goalsWithResourcesPct: pct(goalsWithLinkedResources, totalActiveGoals),
    },
    resourcePipeline: {
      totalAssignedLinks,
      linksWithActivity,
      linksWithActivityPct: pct(linksWithActivity, totalAssignedLinks),
      linksCompleted,
      linksCompletedPct: pct(linksCompleted, totalAssignedLinks),
      studentsWithAnyActivity,
      studentsWithAnyActivityPct: pct(studentsWithAnyActivity, total),
    },
    timeToMilestone: {
      medianDaysToFirstGoal: round1(median(daysToFirstGoal)),
      avgDaysToFirstGoal: round1(average(daysToFirstGoal)),
      medianDaysGoalToResource: round1(median(daysGoalToResource)),
      avgDaysGoalToResource: round1(average(daysGoalToResource)),
      medianDaysResourceToActivity: round1(median(daysResourceToActivity)),
      avgDaysResourceToActivity: round1(average(daysResourceToActivity)),
    },
    readinessDistribution: {
      distribution: buckets,
      medianScore: round1(median(readinessScores)),
      avgScore: round1(average(readinessScores)),
      studentsAbove50,
      studentsAbove50Pct: pct(studentsAbove50, total),
      studentsAbove75,
      studentsAbove75Pct: pct(studentsAbove75, total),
    },
    academicFunnel: [
      { label: "Enrolled", value: total, pct: 100 },
      { label: "First Sage conversation", value: funnelConversation, pct: pct(funnelConversation, total) },
      { label: "Confirmed BHAG", value: funnelConfirmedBhag, pct: pct(funnelConfirmedBhag, total) },
      { label: "Active monthly plan", value: funnelMonthly, pct: pct(funnelMonthly, total) },
      { label: "Assigned resource", value: funnelAssignedResource, pct: pct(funnelAssignedResource, total) },
      { label: "Resource activity", value: funnelResourceActivity, pct: pct(funnelResourceActivity, total) },
      { label: "Certification progress", value: funnelCertProgress, pct: pct(funnelCertProgress, total) },
      { label: "Readiness \u2265 50", value: funnelReadiness50, pct: pct(funnelReadiness50, total) },
    ],
  };
}
