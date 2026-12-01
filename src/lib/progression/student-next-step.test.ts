import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createInitialState } from "./engine";
import { readinessFromFacts } from "./fetch-readiness-data";
import {
  DISCOVERY_STALL_ASSISTANT_TURNS,
  nextStepFromFacts,
  nextStepShortLabel,
  resolveStudentNextStep,
  type StudentNextStepSignals,
} from "./student-next-step";

function makeSignals(
  overrides: Partial<StudentNextStepSignals> = {},
): StudentNextStepSignals {
  return {
    state: createInitialState(),
    orientationComplete: true,
    requiredOrientationStepsLeft: 0,
    bhagCompleted: false,
    hasCompletedDiscovery: false,
    goalCount: 0,
    monthlyGoalCount: 0,
    completedMilestoneCount: 0,
    savedJobCount: 0,
    applicationCount: 0,
    openAlertCount: 0,
    jobsReadyAlertCount: 0,
    openTaskCount: 0,
    sageProposedUnconfirmedGoalCount: 0,
    proposedGoalCount: 0,
    proposedGoalSection: null,
    discoveryAssistantTurnCount: 0,
    ...overrides,
  };
}

function stepStatus(
  result: ReturnType<typeof resolveStudentNextStep>,
  key: string,
) {
  return result.steps.find((step) => step.key === key)?.status;
}

test("incomplete orientation is the current target before anything else", () => {
  const result = resolveStudentNextStep(makeSignals({ orientationComplete: false }));

  assert.equal(result.currentStepKey, "orientation");
  assert.equal(stepStatus(result, "orientation"), "active");
  assert.equal(stepStatus(result, "discover"), "locked");
  assert.equal(result.actionLink, "/orientation");
});

test("orientation stays the current target even when later progress exists", () => {
  const result = resolveStudentNextStep(
    makeSignals({
      orientationComplete: false,
      hasCompletedDiscovery: true,
      goalCount: 2,
    }),
  );

  assert.equal(result.currentStepKey, "orientation");
  // Later steps keep their data-driven statuses, matching how existing
  // goals already render as complete while discovery is still active.
  assert.equal(stepStatus(result, "discover"), "complete");
  assert.equal(stepStatus(result, "goal"), "complete");
});

test("orientation renders as a completed step 0 in the 8-step strip", () => {
  const result = resolveStudentNextStep(makeSignals());

  assert.equal(result.steps.length, 8);
  assert.equal(result.steps[0]?.key, "orientation");
  assert.equal(result.steps[0]?.status, "complete");
});

test("new students start with career discovery", () => {
  const result = resolveStudentNextStep(makeSignals());

  assert.equal(result.currentStepKey, "discover");
  assert.equal(stepStatus(result, "discover"), "active");
  assert.equal(stepStatus(result, "goal"), "locked");
  assert.equal(result.actionLink, "/chat");
});

test("students with completed discovery and no goals move to goal setting", () => {
  const result = resolveStudentNextStep(
    makeSignals({ hasCompletedDiscovery: true }),
  );

  assert.equal(result.currentStepKey, "goal");
  assert.equal(stepStatus(result, "discover"), "complete");
  assert.equal(stepStatus(result, "goal"), "active");
  assert.equal(result.actionLink, "/goals");
});

test("existing goals are preserved even when discovery is not complete", () => {
  const result = resolveStudentNextStep(
    makeSignals({ goalCount: 1, monthlyGoalCount: 1 }),
  );

  assert.equal(result.currentStepKey, "discover");
  assert.equal(stepStatus(result, "discover"), "active");
  assert.equal(stepStatus(result, "goal"), "complete");
});

test("students with goals but no learning proof move to learning", () => {
  const result = resolveStudentNextStep(
    makeSignals({ hasCompletedDiscovery: true, goalCount: 2 }),
  );

  assert.equal(result.currentStepKey, "learn");
  assert.equal(stepStatus(result, "goal"), "complete");
  assert.equal(stepStatus(result, "learn"), "active");
  assert.equal(result.actionLink, "/learning");
});

test("students with proof and resume move to job search", () => {
  const state = createInitialState();
  state.certificationsEarned = 1;
  state.portfolioItemCount = 1;
  state.resumeCreated = true;

  const result = resolveStudentNextStep(
    makeSignals({
      state,
      hasCompletedDiscovery: true,
      goalCount: 2,
      completedMilestoneCount: 1,
    }),
  );

  assert.equal(result.currentStepKey, "apply");
  assert.equal(stepStatus(result, "prepare"), "complete");
  assert.equal(stepStatus(result, "apply"), "active");
  assert.equal(result.actionLink, "/career");
});

test("goals that are all unconfirmed Sage proposals surface coach confirmation as the current action", () => {
  const result = resolveStudentNextStep(
    makeSignals({
      hasCompletedDiscovery: true,
      goalCount: 2,
      sageProposedUnconfirmedGoalCount: 2,
    }),
  );

  assert.equal(result.currentStepKey, "goal");
  assert.equal(result.title, "Confirm this goal with your instructor");
  assert.doesNotMatch(`${result.title} ${result.whyItMatters}`, /coach/i);
  assert.equal(result.actionLink, "/goals");
  assert.equal(stepStatus(result, "goal"), "active");
  // Phase gating is unchanged: learn stays unlocked, just not the current action.
  assert.equal(stepStatus(result, "learn"), "available");
});

test("a single confirmed or student-created goal keeps the normal learn progression", () => {
  const result = resolveStudentNextStep(
    makeSignals({
      hasCompletedDiscovery: true,
      goalCount: 2,
      sageProposedUnconfirmedGoalCount: 1,
    }),
  );

  assert.equal(result.currentStepKey, "learn");
  assert.equal(stepStatus(result, "goal"), "complete");
  assert.equal(stepStatus(result, "learn"), "active");
});

test("unconfirmed Sage proposals do not stall students who already show learning progress", () => {
  const result = resolveStudentNextStep(
    makeSignals({
      hasCompletedDiscovery: true,
      goalCount: 2,
      sageProposedUnconfirmedGoalCount: 2,
      completedMilestoneCount: 1,
    }),
  );

  assert.equal(result.currentStepKey, "prove");
  assert.equal(stepStatus(result, "goal"), "complete");
});

function stepDescription(
  result: ReturnType<typeof resolveStudentNextStep>,
  key: string,
) {
  return result.steps.find((step) => step.key === key)?.description;
}

test("a goal Sage wrote down reads as waiting for the instructor, not as a goal still to set", () => {
  // Sage saves a goal set in chat with status "proposed", which the planning
  // count leaves out. Before FS1 this student was still told to set a goal.
  const result = resolveStudentNextStep(
    makeSignals({ hasCompletedDiscovery: true, proposedGoalCount: 1 }),
  );

  assert.equal(result.currentStepKey, "goal");
  assert.equal(result.title, "Your instructor will check your goal");
  assert.equal(stepStatus(result, "goal"), "active");
  assert.equal(stepDescription(result, "goal"), "Your instructor will check your goal");
  // No button asks the student to write another goal.
  assert.doesNotMatch(result.actionLabel, /set|write|add|new/i);
  assert.doesNotMatch(result.description, /set your|choose a/i);
  // The steps before Goal are unchanged, and the path's locks hold: a goal
  // the instructor has not checked does not open Learn.
  assert.equal(stepStatus(result, "orientation"), "complete");
  assert.equal(stepStatus(result, "discover"), "complete");
  assert.equal(stepStatus(result, "learn"), "locked");
});

test("the waiting state says there is nothing else to do and links to the goal list", () => {
  const result = resolveStudentNextStep(
    makeSignals({ hasCompletedDiscovery: true, proposedGoalCount: 1 }),
  );

  assert.equal(result.waitingOnInstructor, true);
  assert.equal(
    result.description,
    "Sage wrote down your goal. Your instructor will look at it and talk with you about it. You don't need to do anything else now.",
  );
  assert.equal(result.whyItMatters, "Your instructor helps make sure your goal fits the job you want.");
  assert.equal(result.actionLabel, "See My Goal");
  assert.equal(result.actionLink, "/goals#goal-roadmap");
  // The step itself carries the flag, so a card given only the steps (the
  // compact card on Goals, Learning, Career and Portfolio) can show it too.
  assert.equal(result.steps.find((step) => step.key === "goal")?.waitingOnInstructor, true);
});

test("a proposed Big Vision sends the student to the Big Vision block", () => {
  const result = resolveStudentNextStep(
    makeSignals({ hasCompletedDiscovery: true, proposedGoalCount: 1, proposedGoalSection: "bigVision" }),
  );

  assert.equal(result.waitingGoalSection, "bigVision");
  assert.equal(result.actionLink, "/goals#big-vision");
});

test("a proposed goal in the goal list sends the student to the goal list", () => {
  const result = resolveStudentNextStep(
    makeSignals({ hasCompletedDiscovery: true, proposedGoalCount: 1, proposedGoalSection: "roadmap" }),
  );

  assert.equal(result.waitingGoalSection, "roadmap");
  assert.equal(result.actionLink, "/goals#goal-roadmap");
});

test("only the waiting state names a goal section", () => {
  const result = resolveStudentNextStep(
    makeSignals({ proposedGoalCount: 1, proposedGoalSection: "bigVision" }),
  );
  assert.equal(result.currentStepKey, "discover");
  assert.equal(result.waitingGoalSection, null);
});

test("more than one proposed goal is named in the plural", () => {
  const result = resolveStudentNextStep(
    makeSignals({ hasCompletedDiscovery: true, proposedGoalCount: 3 }),
  );

  assert.equal(result.title, "Your instructor will check your goals");
  assert.equal(stepDescription(result, "goal"), "Your instructor will check your goals");
  assert.equal(
    result.description,
    "Sage wrote down your goals. Your instructor will look at them and talk with you about them. You don't need to do anything else now.",
  );
  assert.equal(result.whyItMatters, "Your instructor helps make sure your goals fit the job you want.");
  assert.equal(result.actionLabel, "See My Goals");
});

test("no state but the waiting one carries the waiting flag", () => {
  // FS10: "not complete" with no required step left now waits on the
  // approval, so these states leave the student steps of their own.
  const stepsLeft = 3;
  const states = [
    makeSignals({ orientationComplete: false, requiredOrientationStepsLeft: stepsLeft }),
    makeSignals(),
    makeSignals({ hasCompletedDiscovery: true }),
    makeSignals({ hasCompletedDiscovery: true, goalCount: 2 }),
    makeSignals({ hasCompletedDiscovery: true, goalCount: 2, sageProposedUnconfirmedGoalCount: 2 }),
    // Proposed goals before discovery is done: Discover is still the step.
    makeSignals({ proposedGoalCount: 1 }),
    // Discovery done but orientation not: Orientation is still the step.
    makeSignals({ orientationComplete: false, requiredOrientationStepsLeft: stepsLeft, hasCompletedDiscovery: true, proposedGoalCount: 1 }),
  ];
  for (const signals of states) {
    const result = resolveStudentNextStep(signals);
    assert.equal(result.waitingOnInstructor, false, result.title);
    assert.equal(result.waitingGoalSection, null, result.title);
    assert.ok(!result.actionLink.includes("#"), `${result.title}: ${result.actionLink}`);
    assert.ok(result.steps.every((step) => !step.waitingOnInstructor), result.title);
  }
});

test("a proposed goal changes nothing while orientation is still the step", () => {
  const signals = makeSignals({ orientationComplete: false, hasCompletedDiscovery: true });
  const withProposed = resolveStudentNextStep({ ...signals, proposedGoalCount: 1, proposedGoalSection: "bigVision" });
  const without = resolveStudentNextStep(signals);

  // Every field, steps included, is what it was before proposed goals counted.
  assert.deepEqual(withProposed, without);
  assert.equal(withProposed.currentStepKey, "orientation");
  assert.equal(withProposed.actionLink, "/orientation");
});

test("no goals at the Goal step still asks the student to set one", () => {
  const result = resolveStudentNextStep(
    makeSignals({ hasCompletedDiscovery: true, proposedGoalCount: 0 }),
  );

  assert.equal(result.currentStepKey, "goal");
  assert.equal(result.title, "Set and confirm your goals");
  assert.equal(result.actionLabel, "Set My Goals");
  assert.equal(stepDescription(result, "goal"), "Set career focus");
  assert.equal(stepStatus(result, "learn"), "locked");
});

test("the confirmation intercept still holds when a proposed goal also exists", () => {
  const result = resolveStudentNextStep(
    makeSignals({
      hasCompletedDiscovery: true,
      goalCount: 2,
      sageProposedUnconfirmedGoalCount: 2,
      proposedGoalCount: 1,
    }),
  );

  assert.equal(result.currentStepKey, "goal");
  assert.equal(result.title, "Confirm this goal with your instructor");
  assert.equal(stepStatus(result, "goal"), "active");
  assert.equal(stepStatus(result, "learn"), "available");
  assert.equal(result.waitingOnInstructor, false);
});

test("a long discovery conversation surfaces the coach-review nudge without changing the step", () => {
  const result = resolveStudentNextStep(
    makeSignals({
      discoveryAssistantTurnCount: DISCOVERY_STALL_ASSISTANT_TURNS,
    }),
  );

  assert.equal(result.currentStepKey, "discover");
  assert.equal(result.actionLink, "/chat");
  assert.match(result.description, /Ask your instructor to review your discovery/);
  assert.doesNotMatch(result.description, /coach/i);
});

test("a short discovery conversation does not show the coach-review nudge", () => {
  const result = resolveStudentNextStep(
    makeSignals({
      discoveryAssistantTurnCount: DISCOVERY_STALL_ASSISTANT_TURNS - 1,
    }),
  );

  assert.equal(result.currentStepKey, "discover");
  assert.doesNotMatch(result.description, /review your discovery/);
});

test("nextStepShortLabel names the current step from the same result", () => {
  const orientation = resolveStudentNextStep(makeSignals({ orientationComplete: false }));
  assert.equal(nextStepShortLabel(orientation), "Orientation");

  const learn = resolveStudentNextStep(
    makeSignals({ hasCompletedDiscovery: true, goalCount: 2 }),
  );
  assert.equal(learn.currentStepKey, "learn");
  assert.equal(nextStepShortLabel(learn), "Learn");
});

// Charter contract: the student journey has exactly ONE next-action engine.
// Dashboard support is shared by SSR and polling and renders the canonical
// result directly, never the retired DashboardClient heuristic.
test("dashboard renders StudentNextStepResult, not a second engine", () => {
  const testDir = dirname(fileURLToPath(import.meta.url));
  const dashboardSource = readFileSync(
    join(testDir, "../../app/(student)/dashboard/page.tsx"),
    "utf8",
  );

  assert.ok(
    !dashboardSource.includes("findNextGap"),
    "dashboard must not run an independent next-gap engine (findNextGap)",
  );
  const supportSource = readFileSync(join(testDir, "../dashboard/support.ts"), "utf8");
  const clientSource = readFileSync(join(testDir, "../../app/(student)/dashboard/DashboardClient.tsx"), "utf8");
  // The page reads through loadStudentDashboard, whose advising region is
  // built by nextStepFromFacts; getStudentNextStep, which every other
  // surface calls, builds through the same function.
  const loaderSource = readFileSync(join(testDir, "../dashboard/student-dashboard.ts"), "utf8");
  const engineSource = readFileSync(join(testDir, "student-next-step.ts"), "utf8");
  assert.ok(dashboardSource.includes("loadStudentDashboard(session)"));
  assert.ok(loaderSource.includes("nextStepFromFacts(readinessData, {"));
  assert.ok(supportSource.includes("nextStep, alertCount,"));
  assert.ok(/export async function getStudentNextStep[\s\S]*return nextStepFromFacts\(readinessData, \{/.test(engineSource));
  assert.ok(/export function nextStepFromFacts[\s\S]*return resolveStudentNextStep\(\{/.test(engineSource));
  assert.ok(clientSource.includes("<PathToEmployment {...support.data.nextStep}"));
  assert.ok(!clientSource.includes("findNextGap") && !clientSource.includes("const nextStep ="));
});

test("open advising work blocks the follow-up step after applications start", () => {
  const state = createInitialState();
  state.certificationsEarned = 1;
  state.portfolioItemCount = 1;
  state.resumeCreated = true;

  const result = resolveStudentNextStep(
    makeSignals({
      state,
      hasCompletedDiscovery: true,
      goalCount: 2,
      completedMilestoneCount: 1,
      savedJobCount: 1,
      openTaskCount: 1,
    }),
  );

  assert.equal(result.currentStepKey, "followUp");
  assert.equal(stepStatus(result, "apply"), "complete");
  assert.equal(stepStatus(result, "followUp"), "blocked");
  assert.equal(result.actionLink, "/appointments");
});

test("a jobs-ready nudge answered by text sends the student to Career, not Advising", () => {
  // Match & Connect Phase 5: replying Y to the Monday jobs text writes a
  // student-visible `connect_weekly_jobs_ready` alert. Routing it to
  // /appointments alongside instructor follow-ups would answer "show me the
  // jobs" with an appointments page.
  const state = createInitialState();
  state.certificationsEarned = 1;
  state.portfolioItemCount = 1;
  state.resumeCreated = true;

  const result = resolveStudentNextStep(
    makeSignals({
      state,
      hasCompletedDiscovery: true,
      goalCount: 2,
      completedMilestoneCount: 1,
      savedJobCount: 1,
      openAlertCount: 1,
      jobsReadyAlertCount: 1,
    }),
  );

  assert.equal(result.currentStepKey, "followUp");
  assert.equal(stepStatus(result, "followUp"), "blocked");
  assert.equal(result.actionLink, "/career");
  assert.match(result.title, /jobs/i);
});

test("an instructor follow-up still wins the link when there is no jobs nudge", () => {
  const state = createInitialState();
  state.certificationsEarned = 1;
  state.portfolioItemCount = 1;
  state.resumeCreated = true;

  const result = resolveStudentNextStep(
    makeSignals({
      state,
      hasCompletedDiscovery: true,
      goalCount: 2,
      completedMilestoneCount: 1,
      savedJobCount: 1,
      openAlertCount: 1,
      openTaskCount: 1,
      jobsReadyAlertCount: 0,
    }),
  );

  assert.equal(result.actionLink, "/appointments");
});

// FS7: when every orientation item is done or waiting on the instructor, the
// Orientation step waits on the instructor, with FS1's waiting state. Each
// neighbouring state is pinned, and in each the flag on the result and the
// flag on the step agree, on one step at most.
function waitingSteps(result: ReturnType<typeof resolveStudentNextStep>) {
  return result.steps.filter((step) => step.waitingOnInstructor).map((step) => step.key);
}

function assertFlagsAgree(result: ReturnType<typeof resolveStudentNextStep>) {
  const flagged = waitingSteps(result);
  assert.ok(flagged.length <= 1, `at most one step waits, got ${flagged.join(", ")}`);
  assert.equal(result.waitingOnInstructor, flagged.length === 1);
  if (flagged.length === 1) assert.equal(flagged[0], result.currentStepKey);
}

const ORIENTATION_WAITING_TITLE = "Your instructor will check your orientation";

test("orientation: items the student can still do keep the ordinary orientation step", () => {
  const result = resolveStudentNextStep(makeSignals({
    orientationComplete: false,
    requiredOrientationStepsLeft: 5,
  }));
  assert.equal(result.currentStepKey, "orientation");
  assert.equal(result.title, "Finish your orientation checklist");
  assert.equal(result.waitingOnInstructor, false);
  assertFlagsAgree(result);
});

test("orientation: one required step left beside pending ones is still the student's to do", () => {
  const result = resolveStudentNextStep(makeSignals({
    orientationComplete: false,
    requiredOrientationStepsLeft: 1,
  }));
  assert.equal(result.currentStepKey, "orientation");
  assert.equal(result.title, "Finish your orientation checklist");
  assert.equal(result.waitingOnInstructor, false);
  assertFlagsAgree(result);
});

test("orientation: every required step done or pending waits on the instructor", () => {
  const result = resolveStudentNextStep(makeSignals({
    orientationComplete: false,
    requiredOrientationStepsLeft: 0,
  }));
  assert.equal(result.currentStepKey, "orientation");
  assert.equal(result.waitingOnInstructor, true);
  assert.equal(result.title, ORIENTATION_WAITING_TITLE);
  assert.equal(
    result.description,
    "You did your part, and your work is saved. Your instructor will check your orientation and approve it. You don't need to do anything else now.",
  );
  assert.equal(result.whyItMatters, "When your instructor is done, you can start your next step: talking with Sage about jobs you like.");
  assert.equal(result.actionLabel, "See your orientation");
  assert.equal(result.actionLink, "/orientation");
  assert.equal(result.waitingGoalSection, null);
  const step = result.steps.find((s) => s.key === "orientation");
  assert.equal(step?.waitingOnInstructor, true);
  assert.equal(step?.description, ORIENTATION_WAITING_TITLE);
  assert.equal(step?.status, "active");
  assert.equal(nextStepShortLabel(result), "Orientation");
  assertFlagsAgree(result);
});

test("orientation: every required step pending and none completed also waits", () => {
  const result = resolveStudentNextStep(makeSignals({
    orientationComplete: false,
    requiredOrientationStepsLeft: 0,
  }));
  assert.equal(result.waitingOnInstructor, true);
  assertFlagsAgree(result);
});

test("orientation: once approved it does not wait", () => {
  const result = resolveStudentNextStep(makeSignals({
    orientationComplete: true,
    requiredOrientationStepsLeft: 0,
  }));
  assert.equal(result.currentStepKey, "discover");
  assert.equal(result.waitingOnInstructor, false);
  assertFlagsAgree(result);
});

test("orientation: a complete orientation never waits, even with items still pending", () => {
  // The flag is set at approval (FS10); an optional item can still sit
  // pending after that.
  const result = resolveStudentNextStep(makeSignals({
    orientationComplete: true,
    requiredOrientationStepsLeft: 0,
  }));
  assert.equal(result.currentStepKey, "discover");
  assert.equal(result.waitingOnInstructor, false);
  assert.equal(result.steps.find((s) => s.key === "orientation")?.waitingOnInstructor, undefined);
  assertFlagsAgree(result);
});

test("orientation: FS1's goal waiting state is unchanged and only the Goal step carries the flag", () => {
  const result = resolveStudentNextStep(makeSignals({
    orientationComplete: true,
    requiredOrientationStepsLeft: 0,
    hasCompletedDiscovery: true,
    proposedGoalCount: 1,
    proposedGoalSection: "roadmap",
  }));
  assert.equal(result.currentStepKey, "goal");
  assert.equal(result.waitingOnInstructor, true);
  assert.equal(result.title, "Your instructor will check your goal");
  assert.equal(result.actionLabel, "See My Goal");
  assert.equal(result.actionLink, "/goals#goal-roadmap");
  assert.equal(result.waitingGoalSection, "roadmap");
  assert.deepEqual(waitingSteps(result), ["goal"]);
  assertFlagsAgree(result);
});

test("orientation: the waiting state reaches the next step from the readiness read", () => {
  const readinessData = readinessFromFacts({
    progressionState: null,
    orientationCompletedCount: 6,
    orientationAwaitingCheckCount: 2,
    orientationTotalCount: 8,
    bhagCompleted: false,
    certificationsEarned: 0,
    portfolioItemCount: 0,
    hasResume: false,
    portfolioShared: false,
  });
  const result = nextStepFromFacts(readinessData, {
    careerDiscoveryComplete: false, goalCount: 0, monthlyGoalCount: 0, sageProposedUnconfirmedGoalCount: 0,
    proposedGoalCount: 0, proposedGoalSection: null, discoveryAssistantTurnCount: 0, completedMilestoneCount: 0,
    savedJobCount: 0, applicationCount: 0, openAlertCount: 0, jobsReadyAlertCount: 0, openTaskCount: 0,
    requiredOrientationStepsLeft: 0,
  });
  assert.equal(result.currentStepKey, "orientation");
  assert.equal(result.waitingOnInstructor, true);
  assert.equal(result.title, ORIENTATION_WAITING_TITLE);
  assertFlagsAgree(result);
});

// FS10: home, the wizard and the instructor's queue share the approval rule.
// With every required step done and only an optional item pending, the
// student is told the instructor is next.
test("every required step done and only an optional item pending reads as waiting on the instructor", () => {
  const readinessData = readinessFromFacts({
    progressionState: null,
    orientationCompletedCount: 7,
    orientationAwaitingCheckCount: 1,
    orientationTotalCount: 8,
    bhagCompleted: false,
    certificationsEarned: 0,
    portfolioItemCount: 0,
    hasResume: false,
    portfolioShared: false,
  });
  const result = nextStepFromFacts(readinessData, {
    careerDiscoveryComplete: false, goalCount: 0, monthlyGoalCount: 0, sageProposedUnconfirmedGoalCount: 0,
    proposedGoalCount: 0, proposedGoalSection: null, discoveryAssistantTurnCount: 0, completedMilestoneCount: 0,
    savedJobCount: 0, applicationCount: 0, openAlertCount: 0, jobsReadyAlertCount: 0, openTaskCount: 0,
    requiredOrientationStepsLeft: 0,
  });
  assert.equal(result.currentStepKey, "orientation");
  assert.equal(result.waitingOnInstructor, true);
  assert.equal(result.title, ORIENTATION_WAITING_TITLE);
});

// FS10: through the readiness read the home page uses. buildReadinessSnapshot
// no longer counts "every item done" as complete; only the approval does.
const FACTS = {
  careerDiscoveryComplete: false, goalCount: 0, monthlyGoalCount: 0, sageProposedUnconfirmedGoalCount: 0,
  proposedGoalCount: 0, proposedGoalSection: null, discoveryAssistantTurnCount: 0, completedMilestoneCount: 0,
  savedJobCount: 0, applicationCount: 0, openAlertCount: 0, jobsReadyAlertCount: 0, openTaskCount: 0,
} as const;
const readiness = (overrides: Partial<Parameters<typeof readinessFromFacts>[0]> = {}) =>
  readinessFromFacts({
    progressionState: null, orientationCompletedCount: 8, orientationAwaitingCheckCount: 0, orientationTotalCount: 8,
    bhagCompleted: false, certificationsEarned: 0, portfolioItemCount: 0, hasResume: false, portfolioShared: false,
    ...overrides,
  });

test("every item done and no approval is not complete in the readiness read", () => {
  assert.equal(readiness().state.orientationComplete, false);
});

test("every item done and no approval waits on the instructor, through the readiness read", () => {
  const result = nextStepFromFacts(readiness(), { ...FACTS, requiredOrientationStepsLeft: 0 });
  assert.equal(result.currentStepKey, "orientation");
  assert.equal(result.waitingOnInstructor, true);
  assert.equal(result.title, ORIENTATION_WAITING_TITLE);
});

test("an optional step untouched and no required step left waits too, not Finish your checklist", () => {
  const result = nextStepFromFacts(readiness({ orientationCompletedCount: 7 }), { ...FACTS, requiredOrientationStepsLeft: 0 });
  assert.equal(result.waitingOnInstructor, true);
  assert.notEqual(result.title, "Finish your orientation checklist");
});

test("a required step left is the student's to finish, through the readiness read", () => {
  const result = nextStepFromFacts(readiness({ orientationCompletedCount: 6 }), { ...FACTS, requiredOrientationStepsLeft: 2 });
  assert.equal(result.title, "Finish your orientation checklist");
  assert.equal(result.waitingOnInstructor, false);
});

test("an approved student moves on, through the readiness read", () => {
  const approved = readiness({ progressionState: JSON.stringify({ orientationComplete: true }) });
  assert.equal(approved.state.orientationComplete, true);
  const result = nextStepFromFacts(approved, { ...FACTS, requiredOrientationStepsLeft: 0 });
  assert.equal(result.currentStepKey, "discover");
});

test("a program with no orientation items still waits on the approval", () => {
  const empty = readiness({ orientationCompletedCount: 0, orientationTotalCount: 0 });
  const result = nextStepFromFacts(empty, { ...FACTS, requiredOrientationStepsLeft: 0 });
  assert.equal(result.currentStepKey, "orientation");
  assert.equal(result.waitingOnInstructor, true);
});
