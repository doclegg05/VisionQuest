import Link from "next/link";
import type { ReactNode } from "react";
import GoalsPageClient from "@/components/goals/GoalsPageClient";
import StudentPathwayPlan from "@/components/goals/StudentPathwayPlan";
import PageIntro from "@/components/ui/PageIntro";
import { PathToEmployment, type PathToEmploymentProps } from "@/components/progression/PathToEmployment";
import type { GoalPlanEntry } from "@/lib/goal-resource-links";
import type { StudentGoalPlanGoal } from "@/lib/goal-plan-data";

export interface GoalsPageViewProps {
  goals: StudentGoalPlanGoal[];
  goalPlans: GoalPlanEntry[];
  /** The next-step card's content, shown compact at the top of the page. */
  nextStep: Omit<PathToEmploymentProps, "variant">;
  /** The readiness mountain. A slot, so the page passes the lazy client copy. */
  mountain: ReactNode;
}

/** The Goals page's layout, apart from its data fetching (src/app/(student)/goals/page.tsx). */
export function GoalsPageView({ goals, goalPlans, nextStep, mountain }: GoalsPageViewProps) {
  return (
    <div className="page-shell space-y-6">
      <PathToEmployment {...nextStep} variant="compact" />
      <div className="surface-section mb-4 overflow-hidden p-0">{mountain}</div>
      <PageIntro
        eyebrow="Goal map"
        title="My Goals"
        description="Build your goal ladder here, then use Sage whenever you want coaching help refining it."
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
