import { GoalsPageView } from "@/components/goals/GoalsPageView";
import { MountainProgressLazy } from "@/components/ui/MountainProgressLazy";
import { getSession } from "@/lib/auth";
import { getStudentGoalPlanData } from "@/lib/goal-plan-data";
import { fetchStudentReadinessData } from "@/lib/progression/fetch-readiness-data";
import { getStudentNextStep } from "@/lib/progression/student-next-step";

interface GoalsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The flag the empty page's save adds (FIRST_GOAL_SAVED_PATH), read once per visit. */
const SAVED_FLAG = "1";

export default async function GoalsPage({ searchParams }: GoalsPageProps) {
  const session = await getSession();
  if (!session) return null;
  // Read once, during this render. A server component renders once per request
  // and never re-renders on the client, so this is the request's time; the saved
  // notice compares the Big Vision's createdAt to it. The purity rule targets
  // components that re-render, which this one does not.
  // eslint-disable-next-line react-hooks/purity -- one render per request (see above)
  const now = Date.now();

  // One readiness fetch, shared with the next-step engine (still parallel).
  const readinessPromise = fetchStudentReadinessData(session.id);
  const [{ goals: initialGoals, goalPlans: initialGoalPlans }, { state, readiness }, nextStep, params] = await Promise.all([
    getStudentGoalPlanData(session.id),
    readinessPromise,
    getStudentNextStep(session.id, readinessPromise),
    searchParams,
  ]);

  return (
    <GoalsPageView
      goals={initialGoals}
      goalPlans={initialGoalPlans}
      justSaved={params.saved === SAVED_FLAG}
      now={now}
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
