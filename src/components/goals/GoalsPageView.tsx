import Link from "next/link";
import type { ReactNode } from "react";
import { GoalsBoard } from "@/components/goals/GoalsBoard";
import { SavedGoalNotice } from "@/components/goals/SavedGoalNotice";
import StudentPathwayPlan from "@/components/goals/StudentPathwayPlan";
import { GoalsEmptyState } from "@/components/goals/GoalsEmptyState";
import PageIntro from "@/components/ui/PageIntro";
import { PathToEmployment, type PathToEmploymentProps } from "@/components/progression/PathToEmployment";
import type { GoalPlanEntry } from "@/lib/goal-resource-links";
import type { StudentGoalPlanGoal } from "@/lib/goal-plan-data";

export interface GoalsPageViewProps {
  goals: StudentGoalPlanGoal[];
  goalPlans: GoalPlanEntry[];
  /** The next-step card's content, shown compact at the top of the page. */
  nextStep: Omit<PathToEmploymentProps, "variant" | "currentPath">;
  /** The readiness mountain. A slot, so the page passes the lazy client copy. */
  mountain: ReactNode;
  /** True on the visit right after the first save (/goals?saved=1): shows the saved notice. */
  justSaved: boolean;
  /** The request's clock (read in page.tsx), for the notice's recency check. */
  now: number;
}

/** The saved notice shows only for a Big Vision saved this recently, so an old bookmarked flag says nothing. */
const SAVED_NOTICE_WINDOW_MS = 15 * 60 * 1000;

/** createdAt comes from the database clock, which may run a little ahead of the app server's. */
const CLOCK_SKEW_ALLOWANCE_MS = 60 * 1000;

/** This page's path, so the next-step card does not link back to it. */
const GOALS_PATH = "/goals";

/** The newest Big Vision still on the page, if it was saved within the notice's window. */
function justSavedBigVision(goals: ReadonlyArray<StudentGoalPlanGoal>, now: number): StudentGoalPlanGoal | undefined {
  const latest = goals.filter((goal) => goal.level === "bhag" && goal.status !== "abandoned").at(-1);
  if (!latest) return undefined;
  const age = now - Date.parse(latest.createdAt);
  return age >= -CLOCK_SKEW_ALLOWANCE_MS && age <= SAVED_NOTICE_WINDOW_MS ? latest : undefined;
}

/** A goal the student removed is gone from the page, so it does not count. */
export function hasGoalOnPage(goals: ReadonlyArray<Pick<StudentGoalPlanGoal, "status">>): boolean {
  return goals.some((goal) => goal.status !== "abandoned");
}

/**
 * The Goals page's layout, apart from its data fetching (src/app/(student)/goals/page.tsx).
 * With no goal yet it is one question and one button (FS8); the mountain,
 * the next-step card and the roadmap appear once a goal exists.
 */
export function GoalsPageView({ goals, goalPlans, nextStep, mountain, justSaved, now }: GoalsPageViewProps) {
  if (!hasGoalOnPage(goals)) {
    return (
      <div className="page-shell">
        <GoalsEmptyState />
      </div>
    );
  }

  const savedVision = justSaved ? justSavedBigVision(goals, now) : undefined;

  return (
    <div className="page-shell space-y-6">
      {savedVision ? <SavedGoalNotice content={savedVision.content} /> : null}
      <PathToEmployment {...nextStep} variant="compact" currentPath={GOALS_PATH} />
      <div className="surface-section mb-4 overflow-hidden p-0">{mountain}</div>
      <PageIntro
        eyebrow="Goal map"
        title="My Goals"
        description="Your goals and the steps to reach them. Talk to Sage when you want help."
        actions={(
          <Link href="/chat" className="primary-button px-5 py-3 text-sm">
            Talk to Sage
          </Link>
        )}
      />
      <GoalsBoard goals={goals} goalPlans={goalPlans} />
      <StudentPathwayPlan goals={goals} />
    </div>
  );
}
