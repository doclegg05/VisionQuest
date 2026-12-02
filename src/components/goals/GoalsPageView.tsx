import Link from "next/link";
import type { ReactNode } from "react";
import GoalsPageClient from "@/components/goals/GoalsPageClient";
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
}

/** This page's path, so the next-step card does not link back to it. */
const GOALS_PATH = "/goals";

/** A goal the student removed is gone from the page, so it does not count. */
export function hasGoalOnPage(goals: ReadonlyArray<Pick<StudentGoalPlanGoal, "status">>): boolean {
  return goals.some((goal) => goal.status !== "abandoned");
}

/**
 * The Goals page's layout, apart from its data fetching (src/app/(student)/goals/page.tsx).
 * With no goal yet it is one question and one button (FS8); the mountain,
 * the next-step card and the roadmap appear once a goal exists.
 */
export function GoalsPageView({ goals, goalPlans, nextStep, mountain }: GoalsPageViewProps) {
  if (!hasGoalOnPage(goals)) {
    return (
      <div className="page-shell">
        <GoalsEmptyState />
      </div>
    );
  }

  return (
    <div className="page-shell space-y-6">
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
      <GoalsPageClient initialGoals={goals} initialGoalPlans={goalPlans} />
      <StudentPathwayPlan goals={goals} />
    </div>
  );
}
