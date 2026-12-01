import Link from "next/link";
import GoalsPageClient from "@/components/goals/GoalsPageClient";
import StudentPathwayPlan from "@/components/goals/StudentPathwayPlan";
import PageIntro from "@/components/ui/PageIntro";
import { MountainProgressLazy } from "@/components/ui/MountainProgressLazy";
import { getStudentGoalPlanData } from "@/lib/goal-plan-data";
import { fetchStudentReadinessData } from "@/lib/progression/fetch-readiness-data";
import { getStudentNextStep } from "@/lib/progression/student-next-step";
import { PathToEmployment } from "@/components/progression/PathToEmployment";
import { requireOrientationApproval } from "@/lib/orientation-gate-guard";

export default async function GoalsPage() {
  const session = await requireOrientationApproval();

  // One readiness fetch, shared with the next-step engine (still parallel).
  const readinessPromise = fetchStudentReadinessData(session.id);
  const [{ goals: initialGoals, goalPlans: initialGoalPlans }, { state, readiness }, nextStep] = await Promise.all([
    getStudentGoalPlanData(session.id),
    readinessPromise,
    getStudentNextStep(session.id, readinessPromise),
  ]);

  return (
    <div className="page-shell space-y-6">
      <PathToEmployment
        currentStepKey={nextStep.currentStepKey}
        title={nextStep.title}
        description={nextStep.description}
        whyItMatters={nextStep.whyItMatters}
        actionLabel={nextStep.actionLabel}
        actionLink={nextStep.actionLink}
        steps={nextStep.steps}
        variant="compact"
      />
      <div className="surface-section mb-4 overflow-hidden p-0">
        <MountainProgressLazy
          readinessScore={readiness.score}
          readinessBreakdown={readiness.breakdown}
          level={state.level}
        />
      </div>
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
      <GoalsPageClient initialGoals={initialGoals} initialGoalPlans={initialGoalPlans} />
      <StudentPathwayPlan goals={initialGoals} />
    </div>
  );
}
