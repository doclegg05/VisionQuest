"use client";

import { useRouter } from "next/navigation";
import GoalsPageClient from "./GoalsPageClient";
import type { GoalRecord } from "./GoalsPageClient";
import type { GoalPlanEntry } from "@/lib/goal-resource-links";

interface GoalsBoardProps {
  goals: GoalRecord[];
  goalPlans: GoalPlanEntry[];
}

/**
 * The goal board inside the app router. A committed removal reloads the
 * page's server data, so removing the last goal shows the empty page and the
 * next-step card stops naming a goal that is gone (FS8 review A6).
 */
export function GoalsBoard({ goals, goalPlans }: GoalsBoardProps) {
  const router = useRouter();
  return (
    <GoalsPageClient initialGoals={goals} initialGoalPlans={goalPlans} onRemovalCommitted={() => router.refresh()} />
  );
}
