import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { GOAL_PLANNING_STATUSES } from "@/lib/goals";
import {
  countStudentVisibleAlerts,
  countStudentVisibleAlertsOfType,
} from "@/lib/student-alerts";
import type { ProgressionState } from "./engine";
import {
  fetchStudentReadinessData,
  type PerStudentReadinessData,
} from "./fetch-readiness-data";

export type PathStepKey =
  | "orientation"
  | "discover"
  | "goal"
  | "learn"
  | "prove"
  | "prepare"
  | "apply"
  | "followUp";

export type PathStepStatus = "locked" | "available" | "active" | "complete" | "blocked";

/**
 * The Goals page section that holds a proposed goal: the Big Vision block for
 * a Big Vision (level "bhag"), the goal list ("My Goal Roadmap") for any other.
 */
export type GoalSection = "bigVision" | "roadmap";

export interface PathStep {
  key: PathStepKey;
  label: string;
  status: PathStepStatus;
  description: string;
  /**
   * Set on the current step only while it waits on the instructor (see
   * `StudentNextStepResult.waitingOnInstructor`): the Orientation step or the
   * Goal step, never both. Carried on the step too, so a card that is given
   * only the steps can still show the waiting state.
   */
  waitingOnInstructor?: true;
}

export interface StudentNextStepResult {
  currentStepKey: PathStepKey;
  title: string;
  description: string;
  whyItMatters: string;
  actionLabel: string;
  actionLink: string;
  steps: PathStep[];
  /**
   * True only when the current step's next move is the instructor's, not the
   * student's. Two cases, never at once: the Orientation step is current and
   * every orientation item is done or waiting on the instructor's check; or
   * the Goal step is current and every goal the student has is one Sage wrote
   * down. The card then shows a waiting state instead of a task.
   */
  waitingOnInstructor: boolean;
  /** In the waiting state, the Goals page section that holds the waiting goal; null otherwise. */
  waitingGoalSection: GoalSection | null;
}

export interface StudentNextStepSignals {
  state: Pick<
    ProgressionState,
    "certificationsEarned" | "portfolioItemCount" | "resumeCreated" | "platformsVisited"
  >;
  /**
   * Orientation is journey step 0. Complete follows the readiness engine's
   * all-items convention (2026-07-31 decision): the persisted progression
   * flag, or every orientation item done — not required-only. Callers also
   * treat an unseeded checklist (zero items) as complete so an empty table
   * never blocks the journey.
   */
  orientationComplete: boolean;
  /**
   * The student's orientation items: how many are completed, how many wait on
   * the instructor's check, and how many there are in all (every item, the
   * optional ones and the welcome video included, as `orientationComplete`
   * counts them).
   */
  orientationCounts: OrientationStepCounts;
  bhagCompleted: boolean;
  hasCompletedDiscovery: boolean;
  goalCount: number;
  monthlyGoalCount: number;
  completedMilestoneCount: number;
  savedJobCount: number;
  applicationCount: number;
  openAlertCount: number;
  /**
   * The subset of `openAlertCount` that is a `connect_weekly_jobs_ready` card
   * — written when the student texts Y back to the Monday jobs nudge (Match &
   * Connect Phase 5). It changes only WHERE the follow-up step points, never
   * whether the step is reached: the phase ladder above still decides that, so
   * a student who is still in orientation is not diverted to the job board.
   */
  jobsReadyAlertCount: number;
  openTaskCount: number;
  /**
   * Planning-status goals that are Sage proposals still awaiting instructor
   * confirmation (sourceMessageId set, never confirmed). When every planning
   * goal is one of these, the next-step surfaces "confirm with your instructor"
   * instead of silently advancing. Phase gating (hasGoals) is unchanged.
   */
  sageProposedUnconfirmedGoalCount: number;
  /**
   * Goals with status "proposed": the status a goal Sage writes down in chat
   * is saved with, before an instructor checks it. They do not count as
   * goals for the path's locks (hasGoals), but a student whose only goals are
   * these has done the Goal step's part and is waiting on the instructor.
   */
  proposedGoalCount: number;
  /** Where the proposed goals sit on the Goals page (goalCountsFromGroups); null with none. */
  proposedGoalSection: GoalSection | null;
  /**
   * Assistant turns across the student's discovery-stage conversations.
   * Used only to surface an "ask your instructor to review" nudge when discovery
   * never completes despite a long-running conversation.
   */
  discoveryAssistantTurnCount: number;
}

/**
 * Assistant turns in discovery-stage conversations after which an incomplete
 * discovery is treated as stalled and the student is nudged to ask their
 * instructor for a manual review.
 */
export const DISCOVERY_STALL_ASSISTANT_TURNS = 10;

export interface OrientationStepCounts {
  completed: number;
  pending: number;
  total: number;
}

/**
 * What the instructor does with a goal Sage wrote down or an orientation
 * step the student finished. One constant, so every waiting title and step
 * text uses the same verb (the owner may change "check" to "look over" later).
 */
const INSTRUCTOR_REVIEW = "Your instructor will check";

/**
 * True when the student has done every orientation item they can and the
 * rest wait on the instructor's check: orientation is not complete, at least
 * one item is pending, and every item is completed or pending. Pure. The
 * orientation wizard applies the same rule to its item list
 * (`orientationEndState` in OrientationWizard.tsx; it cannot import this
 * module, which reads the database).
 */
export function orientationWaitsForInstructor(orientationComplete: boolean, counts: OrientationStepCounts): boolean {
  return !orientationComplete && counts.pending > 0 && counts.completed + counts.pending >= counts.total;
}

/** The orientation waiting state's words. */
const ORIENTATION_WAITING_COPY: WaitingCopy = {
  title: `${INSTRUCTOR_REVIEW} your orientation`,
  description: `You did your part. ${INSTRUCTOR_REVIEW} the steps you finished. You don't need to do anything else now.`,
  whyItMatters: "When your instructor is done, the rest of your path opens.",
  actionLabel: "See Orientation",
};

/** Each section's anchor on the Goals page (ids in GoalsPageClient). */
const GOAL_SECTION_LINKS: Record<GoalSection, string> = {
  bigVision: "/goals#big-vision",
  roadmap: "/goals#goal-roadmap",
};

interface WaitingCopy {
  title: string;
  description: string;
  whyItMatters: string;
  actionLabel: string;
}

/** The waiting state's words, singular or plural from the proposed-goal count. */
function waitingOnInstructorCopy(proposedGoalCount: number): WaitingCopy {
  const one = proposedGoalCount === 1;
  const goals = one ? "goal" : "goals";
  const them = one ? "it" : "them";
  return {
    title: `${INSTRUCTOR_REVIEW} your ${goals}`,
    description:
      `Sage wrote down your ${goals}. Your instructor will look at ${them} and talk with you about ${them}. ` +
      "You don't need to do anything else now.",
    whyItMatters: `Your instructor helps make sure your ${goals} ${one ? "fits" : "fit"} the job you want.`,
    actionLabel: one ? "See My Goal" : "See My Goals",
  };
}

const DISCOVERY_STALL_NUDGE =
  "Been chatting for a while? Ask your instructor to review your discovery and mark it complete.";

function buildStep(
  key: PathStepKey,
  label: string,
  status: PathStepStatus,
  description: string,
): PathStep {
  return { key, label, status, description };
}

export function resolveStudentNextStep(signals: StudentNextStepSignals): StudentNextStepResult {
  const hasGoals =
    signals.goalCount > 0 ||
    signals.monthlyGoalCount > 0 ||
    signals.bhagCompleted;
  const hasLearningProgress =
    signals.completedMilestoneCount > 0 ||
    signals.state.certificationsEarned > 0;
  const hasPortfolioItems = signals.state.portfolioItemCount > 0;
  const hasResume = signals.state.resumeCreated;
  const hasAppliedOrSaved =
    signals.savedJobCount > 0 ||
    signals.applicationCount > 0;
  const hasOpenTasksOrAlerts =
    signals.openAlertCount > 0 ||
    signals.openTaskCount > 0;

  // Every planning goal is an unconfirmed Sage proposal — the student has a
  // plan on paper, but no instructor has confirmed any of it yet. Keep the
  // phase unlocked (hasGoals stays true) but make confirmation the current
  // action instead of silently advancing past it.
  const goalsAwaitConfirmationOnly =
    !signals.bhagCompleted &&
    signals.goalCount > 0 &&
    signals.sageProposedUnconfirmedGoalCount >= signals.goalCount;
  const interceptForGoalConfirmation =
    signals.hasCompletedDiscovery && hasGoals && goalsAwaitConfirmationOnly && !hasLearningProgress;
  // The Goal step is the active step and every goal the student has is one
  // Sage wrote down. The goal is written; the next move is the instructor's.
  const goalWaitsForInstructor =
    signals.orientationComplete && signals.hasCompletedDiscovery && !hasGoals && signals.proposedGoalCount > 0;
  // The Orientation step is the active step and nothing on it is the
  // student's to do: every item is done or waiting on the instructor.
  const orientationWaiting = orientationWaitsForInstructor(signals.orientationComplete, signals.orientationCounts);
  // The waiting words, built once and read by the card and by the Goal step.
  const waitingCopy = goalWaitsForInstructor ? waitingOnInstructorCopy(signals.proposedGoalCount) : null;
  // Which Goals page section holds the waiting goal. A count with no section
  // (a caller that did not read one) falls back to the goal list.
  const waitingGoalSection: GoalSection | null = goalWaitsForInstructor
    ? signals.proposedGoalSection ?? "roadmap"
    : null;

  const orientationStatus: PathStepStatus = signals.orientationComplete ? "complete" : "active";
  const discoverStatus: PathStepStatus = signals.hasCompletedDiscovery
    ? "complete"
    : signals.orientationComplete
      ? "active"
      : "locked";
  const goalStatus: PathStepStatus = hasGoals
    ? interceptForGoalConfirmation
      ? "active"
      : "complete"
    : signals.hasCompletedDiscovery
      ? "active"
      : "locked";
  const learnStatus: PathStepStatus = hasLearningProgress
    ? "complete"
    : hasGoals
      ? interceptForGoalConfirmation
        ? "available"
        : "active"
      : "locked";
  const proveStatus: PathStepStatus = hasPortfolioItems
    ? "complete"
    : hasLearningProgress
      ? "active"
      : "locked";
  const prepareStatus: PathStepStatus = hasResume
    ? "complete"
    : hasPortfolioItems
      ? "active"
      : "locked";
  const applyStatus: PathStepStatus = hasAppliedOrSaved
    ? "complete"
    : hasResume
      ? "active"
      : "locked";
  const followUpStatus: PathStepStatus = hasOpenTasksOrAlerts
    ? "blocked"
    : hasAppliedOrSaved
      ? "complete"
      : "locked";

  let currentStepKey: PathStepKey = "discover";
  let title = "Talk to Sage about your career interests";
  let description = "Chat with Sage to explore your strengths, interests, and matching career paths.";
  let whyItMatters =
    "Knowing your target career field helps you focus your study on jobs that fit you.";
  let actionLabel = "Chat with Sage";
  let actionLink = "/chat";

  if (orientationWaiting) {
    currentStepKey = "orientation";
    ({ title, description, whyItMatters, actionLabel } = ORIENTATION_WAITING_COPY);
    actionLink = "/orientation";
  } else if (!signals.orientationComplete) {
    currentStepKey = "orientation";
    title = "Finish your orientation checklist";
    description = "Complete each item on your orientation checklist. It gets you set up for the program.";
    whyItMatters =
      "Orientation covers the basics you need before career work starts. Finish it to open the rest of your path.";
    actionLabel = "Go to Orientation";
    actionLink = "/orientation";
  } else if (!signals.hasCompletedDiscovery) {
    currentStepKey = "discover";
    if (signals.discoveryAssistantTurnCount >= DISCOVERY_STALL_ASSISTANT_TURNS) {
      // The discovery conversation has run long without completing —
      // usually the automatic extractor never fired. Keep chatting as the
      // primary action, but tell the student an instructor can unblock them.
      description = `${description} ${DISCOVERY_STALL_NUDGE}`;
    }
  } else if (interceptForGoalConfirmation) {
    currentStepKey = "goal";
    title = "Confirm this goal with your instructor";
    description =
      "Sage suggested your current goals. Ask your instructor to look them over and confirm they fit your plan.";
    whyItMatters =
      "A quick check-in makes your plan official. It keeps you and your instructor working toward the same target.";
    actionLabel = "Review My Goals";
    actionLink = "/goals";
  } else if (waitingCopy) {
    currentStepKey = "goal";
    ({ title, description, whyItMatters, actionLabel } = waitingCopy);
    actionLink = GOAL_SECTION_LINKS[waitingGoalSection ?? "roadmap"];
  } else if (!hasGoals) {
    currentStepKey = "goal";
    title = "Set and confirm your goals";
    description = "Set your long-term career direction and choose a monthly focus.";
    whyItMatters =
      "A clear goal connects your weekly work to the kind of job you want.";
    actionLabel = "Set My Goals";
    actionLink = "/goals";
  } else if (!hasLearningProgress) {
    currentStepKey = "learn";
    title = "Complete your next learning milestone";
    description = "Work on the weekly goals, platform tasks, or certification steps tied to your plan.";
    whyItMatters =
      "Consistent practice builds the skills and credentials employers look for.";
    actionLabel = "View My Learning";
    actionLink = "/learning";
  } else if (!hasPortfolioItems) {
    currentStepKey = "prove";
    title = "Add proof of what you can do";
    description = "Add a certificate, project, work sample, or training milestone. It goes in your portfolio.";
    whyItMatters =
      "Employers value concrete proof of skills. Your portfolio turns progress into evidence.";
    actionLabel = "Add Proof";
    actionLink = "/portfolio";
  } else if (!hasResume) {
    currentStepKey = "prepare";
    title = "Create or upload your resume";
    description = "Use the Resume Builder to create a clear, job-ready resume.";
    whyItMatters =
      "A polished resume helps you move from training into real applications.";
    actionLabel = "Open Resume Builder";
    actionLink = "/portfolio";
  } else if (!hasAppliedOrSaved) {
    currentStepKey = "apply";
    title = "Save your first job opportunity";
    description = "Browse jobs, matches, and hiring events in the Career Hub.";
    whyItMatters =
      "Saving target jobs helps you plan ahead. You can tailor your resume, cover letter, and interview prep.";
    actionLabel = "Explore Career Hub";
    actionLink = "/career";
  } else {
    currentStepKey = "followUp";
    if (signals.jobsReadyAlertCount > 0) {
      // The student asked for these by text. Sending them to the advising page
      // instead would answer "show me the jobs" with a list of appointments.
      title = "See the new jobs near you";
      description = "You asked to see this week's new jobs. They are in the Career Hub.";
      whyItMatters = "New jobs come and go fast. Looking early gives you a better shot.";
      actionLabel = "See My Jobs";
      actionLink = "/career";
    } else if (hasOpenTasksOrAlerts) {
      title = "Resolve advising items and follow-up tasks";
      description = "Check your appointments, open alerts, and tasks from your instructor.";
      whyItMatters =
        "Following up removes barriers before they slow down your job search.";
      actionLabel = "View Advising";
      actionLink = "/appointments";
    } else {
      title = "Keep your applications moving";
      description = "Keep checking saved jobs, updating application status, and preparing for interviews.";
      whyItMatters =
        "Staying current with applications and follow-up keeps your job search active.";
      actionLabel = "Go to Career Hub";
      actionLink = "/career";
    }
  }

  const steps: PathStep[] = [
    orientationWaiting
      ? { ...buildStep("orientation", "Orientation", orientationStatus, ORIENTATION_WAITING_COPY.title), waitingOnInstructor: true }
      : buildStep("orientation", "Orientation", orientationStatus, "Finish program basics"),
    buildStep("discover", "Discover", discoverStatus, "Explore career paths"),
    waitingCopy
      ? { ...buildStep("goal", "Goal", goalStatus, waitingCopy.title), waitingOnInstructor: true }
      : buildStep("goal", "Goal", goalStatus, "Set career focus"),
    buildStep("learn", "Learn", learnStatus, "Build skills"),
    buildStep("prove", "Prove", proveStatus, "Collect proof"),
    buildStep("prepare", "Prepare", prepareStatus, "Ready your resume"),
    buildStep("apply", "Apply", applyStatus, "Track opportunities"),
    buildStep("followUp", "Follow Up", followUpStatus, "Handle next steps"),
  ];

  return {
    currentStepKey,
    title,
    description,
    whyItMatters,
    actionLabel,
    actionLink,
    steps,
    waitingOnInstructor: orientationWaiting || goalWaitsForInstructor,
    waitingGoalSection,
  };
}

/**
 * The short "next up" label for the current step. Derived from the same
 * StudentNextStepResult the Current Target card renders, so a surface that
 * shows a next hint (the dashboard readiness card) can never disagree with
 * the journey strip. This is the ONE next-action engine — do not add a
 * second heuristic (e.g. lowest readiness dimension) beside it.
 */
export function nextStepShortLabel(result: StudentNextStepResult): string | null {
  return result.steps.find((step) => step.key === result.currentStepKey)?.label ?? null;
}

/** Every fact the next step reads besides readiness, already counted. */
export interface NextStepFacts {
  careerDiscoveryComplete: boolean;
  goalCount: number;
  monthlyGoalCount: number;
  sageProposedUnconfirmedGoalCount: number;
  proposedGoalCount: number;
  proposedGoalSection: GoalSection | null;
  discoveryAssistantTurnCount: number;
  completedMilestoneCount: number;
  savedJobCount: number;
  applicationCount: number;
  openAlertCount: number;
  jobsReadyAlertCount: number;
  openTaskCount: number;
}

/** One row of the grouped goal read: how many goals share a level and a status. */
export interface GoalGroupRow {
  level: string;
  status: string;
  _count: { _all: number };
}

/** The goal counts the next step needs, from the grouped read. */
export interface GoalCounts {
  goalCount: number;
  monthlyGoalCount: number;
  proposedGoalCount: number;
  /**
   * Where the proposed goals sit on the Goals page: "bigVision" when any is a
   * Big Vision (it is first on the page), "roadmap" for any other level, null
   * with none.
   */
  proposedGoalSection: GoalSection | null;
}

/** The Big Vision's level (GOAL_LEVELS in src/lib/goals.ts). */
const BIG_VISION_LEVEL = "bhag";

const PLANNING_STATUS_SET: ReadonlySet<string> = new Set(GOAL_PLANNING_STATUSES);

/**
 * Splits the grouped goal read into its three counts. Pure. `goalCount` is the
 * planning-status count `nextStepQueries(...).goalCount` asks for, so the two
 * always agree; `monthlyGoalCount` is its monthly part; `proposedGoalCount`
 * is the goals Sage wrote down that no instructor has checked yet.
 */
export function goalCountsFromGroups(rows: readonly GoalGroupRow[]): GoalCounts {
  return rows.reduce<GoalCounts>((counts, row) => {
    const n = row._count._all;
    if (row.status === "proposed") {
      const section: GoalSection =
        row.level === BIG_VISION_LEVEL || counts.proposedGoalSection === "bigVision" ? "bigVision" : "roadmap";
      return { ...counts, proposedGoalCount: counts.proposedGoalCount + n, proposedGoalSection: section };
    }
    if (!PLANNING_STATUS_SET.has(row.status)) return counts;
    return {
      ...counts,
      goalCount: counts.goalCount + n,
      monthlyGoalCount: counts.monthlyGoalCount + (row.level === "monthly" ? n : 0),
    };
  }, { goalCount: 0, monthlyGoalCount: 0, proposedGoalCount: 0, proposedGoalSection: null });
}

/**
 * The next step's reads, as Prisma arguments. One definition, so a caller
 * that runs them on another client (the student dashboard reads them inside
 * one transaction) asks exactly what `getStudentNextStep` asks. Alert counts
 * are not here: every student read of StudentAlert goes through
 * src/lib/student-alerts.ts.
 */
export function nextStepQueries(studentId: string) {
  // Planning statuses that can still be awaiting instructor confirmation —
  // "confirmed" and "completed" goals are settled by definition.
  const unconfirmablePlanningStatuses = GOAL_PLANNING_STATUSES.filter(
    (status) => status !== "confirmed" && status !== "completed",
  );
  return {
    careerDiscovery: { where: { studentId }, select: { status: true } },
    goalCount: { where: { studentId, status: { in: [...GOAL_PLANNING_STATUSES] } } },
    // One read for the planning, monthly and proposed counts (goalCountsFromGroups).
    goalGroups: {
      by: ["level", "status"],
      where: { studentId, status: { in: [...GOAL_PLANNING_STATUSES, "proposed"] } },
      _count: { _all: true },
    },
    sageProposedUnconfirmedGoalCount: {
      where: { studentId, status: { in: unconfirmablePlanningStatuses }, sourceMessageId: { not: null }, confirmedAt: null },
    },
    discoveryAssistantTurnCount: { where: { studentId, role: "assistant", conversation: { stage: "discovery" } } },
    completedMilestoneCount: { where: { studentId, level: { in: ["weekly", "task", "daily"] }, status: "completed" } },
    savedJobCount: { where: { studentId } },
    applicationCount: { where: { studentId } },
    openTaskCount: { where: { studentId, status: { in: ["open", "in_progress"] } } },
  } satisfies {
    careerDiscovery: Prisma.CareerDiscoveryFindUniqueArgs;
    goalCount: Prisma.GoalCountArgs;
    goalGroups: Prisma.GoalGroupByArgs;
    sageProposedUnconfirmedGoalCount: Prisma.GoalCountArgs;
    discoveryAssistantTurnCount: Prisma.MessageCountArgs;
    completedMilestoneCount: Prisma.GoalCountArgs;
    savedJobCount: Prisma.StudentSavedJobCountArgs;
    applicationCount: Prisma.ApplicationCountArgs;
    openTaskCount: Prisma.StudentTaskCountArgs;
  };
}

/** The next step from facts already read. Pure. */
export function nextStepFromFacts(readinessData: PerStudentReadinessData, facts: NextStepFacts): StudentNextStepResult {
  const { state, bhagCompleted, orientationProgress } = readinessData;
  // Journey step 0. buildReadinessSnapshot already resolved the all-items
  // convention into state.orientationComplete (persisted flag OR every
  // orientation item complete); an unseeded checklist never blocks.
  const orientationComplete = state.orientationComplete || readinessData.orientationProgress.total === 0;
  const { careerDiscoveryComplete, ...counts } = facts;
  return resolveStudentNextStep({
    state,
    orientationComplete,
    orientationCounts: {
      completed: orientationProgress.completed,
      pending: readinessData.orientationPendingCount,
      total: orientationProgress.total,
    },
    bhagCompleted,
    hasCompletedDiscovery: careerDiscoveryComplete,
    ...counts,
  });
}

export async function getStudentNextStep(
  studentId: string,
  /**
   * Readiness data the caller already fetched (or is fetching) for its own
   * render — passing it avoids a duplicate 8-query readiness fetch.
   */
  preloadedReadinessData?: PerStudentReadinessData | Promise<PerStudentReadinessData>,
): Promise<StudentNextStepResult> {
  const q = nextStepQueries(studentId);
  // Run ALL queries in parallel, including readiness data if not preloaded.
  const [
    readinessData, careerDiscovery, goalGroups, sageProposedUnconfirmedGoalCount,
    discoveryAssistantTurnCount, completedMilestoneCount, savedJobCount, applicationCount,
    openAlertCount, jobsReadyAlertCount, openTaskCount,
  ] = await Promise.all([
    preloadedReadinessData ?? fetchStudentReadinessData(studentId),
    prisma.careerDiscovery.findUnique(q.careerDiscovery),
    prisma.goal.groupBy(q.goalGroups),
    prisma.goal.count(q.sageProposedUnconfirmedGoalCount),
    prisma.message.count(q.discoveryAssistantTurnCount),
    prisma.goal.count(q.completedMilestoneCount),
    prisma.studentSavedJob.count(q.savedJobCount),
    prisma.application.count(q.applicationCount),
    countStudentVisibleAlerts(studentId),
    countStudentVisibleAlertsOfType(studentId, "connect_weekly_jobs_ready"),
    prisma.studentTask.count(q.openTaskCount),
  ]);
  return nextStepFromFacts(readinessData, {
    careerDiscoveryComplete: careerDiscovery?.status === "complete",
    ...goalCountsFromGroups(goalGroups), sageProposedUnconfirmedGoalCount, discoveryAssistantTurnCount,
    completedMilestoneCount, savedJobCount, applicationCount, openAlertCount, jobsReadyAlertCount, openTaskCount,
  });
}
