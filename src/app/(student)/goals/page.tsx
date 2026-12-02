import { GoalsPageView } from "@/components/goals/GoalsPageView";
import { MountainProgressLazy } from "@/components/ui/MountainProgressLazy";
import { getSession } from "@/lib/auth";
import { getStudentGoalPlanData } from "@/lib/goal-plan-data";
import { fetchStudentReadinessData } from "@/lib/progression/fetch-readiness-data";
import { getStudentNextStep } from "@/lib/progression/student-next-step";

export default async function GoalsPage() {
  const session = await getSession();
  if (!session) return null;

  // One readiness fetch, shared with the next-step engine (still parallel).
  const readinessPromise = fetchStudentReadinessData(session.id);
  const [{ goals: initialGoals, goalPlans: initialGoalPlans }, { state, readiness }, nextStep] = await Promise.all([
    getStudentGoalPlanData(session.id),
    readinessPromise,
    getStudentNextStep(session.id, readinessPromise),
  ]);

  return (
    <GoalsPageView
      goals={initialGoals}
      goalPlans={initialGoalPlans}
      nextStep={{
        currentStepKey: nextStep.currentStepKey,
        title: nextStep.title,
        description: nextStep.description,
        whyItMatters: nextStep.whyItMatters,
        actionLabel: nextStep.actionLabel,
        actionLink: nextStep.actionLink,
        steps: nextStep.steps,
      }}
      mountain={(
        <MountainProgressLazy
          readinessScore={readiness.score}
          readinessBreakdown={readiness.breakdown}
          level={state.level}
        />
      )}
    />
  );
}
