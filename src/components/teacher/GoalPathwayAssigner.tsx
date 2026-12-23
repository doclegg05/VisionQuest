"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import type { GoalData } from "./student-detail/types";
import { LoadFailed } from "@/components/ui/LoadFailed";
import { goalLevelLabel, goalStatusLabel } from "@/lib/goals";

interface PathwaySuggestion {
  pathwayId: string;
  label: string;
  score: number;
  reason: string;
}

interface PathwayOption {
  id: string;
  label: string;
}

interface SuggestionsResponse {
  goalId: string;
  currentPathwayId: string | null;
  suggestions: PathwaySuggestion[];
  allPathways: PathwayOption[];
}

/** What came back for one goal. `suggestions` is null when they did not load. */
interface LoadedSuggestions {
  goalId: string;
  suggestions: SuggestionsResponse | null;
}

interface GoalPathwayAssignerProps {
  studentId: string;
  goals: GoalData[];
  onGoalAction: (goalId: string, action: { pathwayId?: string | null }) => Promise<void>;
}

// Goals that should have a pathway assigned
const PATHWAY_ELIGIBLE_STATUSES = ["confirmed", "active", "in_progress"];
const PATHWAY_ELIGIBLE_LEVELS = ["bhag", "long_term", "monthly"];

export default function GoalPathwayAssigner({
  studentId,
  goals,
  onGoalAction,
}: GoalPathwayAssignerProps) {
  const eligibleGoals = goals.filter(
    (g) =>
      PATHWAY_ELIGIBLE_STATUSES.includes(g.status) &&
      PATHWAY_ELIGIBLE_LEVELS.includes(g.level),
  );

  const unmatchedGoals = eligibleGoals.filter((g) => !g.pathwayId);
  const matchedGoals = eligibleGoals.filter((g) => g.pathwayId);

  const [expandedGoalId, setExpandedGoalId] = useState<string | null>(null);
  /** Shown only under the goal it names, so one goal's suggestions are never assigned to another. */
  const [loaded, setLoaded] = useState<LoadedSuggestions | null>(null);
  /** The number of the newest request. An older one that ends late changes nothing. */
  const newestRequest = useRef(0);
  const [assigning, setAssigning] = useState(false);

  const loadSuggestions = useCallback(async (goalId: string) => {
    const mine = ++newestRequest.current;
    let suggestions: SuggestionsResponse | null = null;
    try {
      const res = await fetch(
        `/api/teacher/students/${studentId}/goals/${goalId}/pathway-suggestions`,
      );
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      suggestions = await res.json();
    } catch (err) {
      console.error("Failed to load pathway suggestions:", err instanceof Error ? err.message : "Unknown error");
    }
    if (mine === newestRequest.current) setLoaded({ goalId, suggestions });
  }, [studentId]);

  const [prevExpandedGoalId, setPrevExpandedGoalId] = useState(expandedGoalId);
  if (prevExpandedGoalId !== expandedGoalId) {
    setPrevExpandedGoalId(expandedGoalId);
    if (!expandedGoalId) {
      setLoaded(null);
    }
  }

  const loadSuggestionsRef = useRef(loadSuggestions);
  useEffect(() => {
    loadSuggestionsRef.current = loadSuggestions;
  });

  useEffect(() => {
    if (expandedGoalId) {
      void loadSuggestionsRef.current(expandedGoalId);
    }
  }, [expandedGoalId, loadSuggestions]);

  async function assignPathway(goalId: string, pathwayId: string | null) {
    setAssigning(true);
    try {
      await onGoalAction(goalId, { pathwayId });
      setExpandedGoalId(null);
    } finally {
      setAssigning(false);
    }
  }

  if (eligibleGoals.length === 0) return null;

  return (
    <div id="pathway-assignment" className="theme-card rounded-xl p-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-sm font-semibold text-[var(--ink-strong)]">Pathway Assignment</h3>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Assign approved pathways to student goals. Unmatched goals need instructor review.
          </p>
        </div>
        {unmatchedGoals.length > 0 && (
          <span className="rounded-full bg-[var(--badge-warning-bg)] px-3 py-1 text-xs font-semibold text-[var(--badge-warning-text)]">
            {unmatchedGoals.length} unmatched
          </span>
        )}
      </div>

      <div className="mt-4 space-y-2">
        {/* Unmatched goals first */}
        {unmatchedGoals.map((goal) => (
          <div
            key={goal.id}
            className="rounded-lg border border-[var(--border-strong)] bg-[var(--urgency-high-bg)] p-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-[var(--ink-strong)]">{goal.content}</p>
                <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
                  {goalLevelLabel(goal.level)} &middot; Status: {goalStatusLabel(goal.status)}
                  {" \u2022 "}No pathway assigned
                </p>
              </div>
              <button
                onClick={() => setExpandedGoalId(expandedGoalId === goal.id ? null : goal.id)}
                className="min-h-11 shrink-0 rounded-lg px-3 py-2 text-sm font-medium text-[var(--badge-info-text)] hover:bg-[var(--badge-info-bg)]"
              >
                {expandedGoalId === goal.id ? "Close" : "Assign"}
              </button>
            </div>

            {expandedGoalId === goal.id && (
              <PathwaySuggestionPanel
                loading={loaded?.goalId !== goal.id}
                suggestions={loaded?.suggestions ?? null}
                onRetry={() => loadSuggestions(goal.id)}
                assigning={assigning}
                onAssign={(pathwayId) => assignPathway(goal.id, pathwayId)}
              />
            )}
          </div>
        ))}

        {/* Already matched goals */}
        {matchedGoals.map((goal) => (
          <div
            key={goal.id}
            className="theme-card-subtle rounded-lg bg-[var(--surface-soft)]/50 p-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-[var(--ink-strong)]">{goal.content}</p>
                <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
                  {goalLevelLabel(goal.level)} &middot; Status: {goalStatusLabel(goal.status)}
                  {goal.pathway && (
                    <span className="ml-1.5 inline-flex items-center rounded-full border border-[var(--badge-success-bg)] bg-[var(--badge-success-bg)] px-2 py-0.5 text-sm text-[var(--badge-success-text)]">
                      Pathway: {goal.pathway.label}
                    </span>
                  )}
                </p>
              </div>
              <button
                onClick={() => setExpandedGoalId(expandedGoalId === goal.id ? null : goal.id)}
                className="min-h-11 shrink-0 rounded-lg px-3 py-2 text-sm text-[var(--ink-muted)] hover:bg-[var(--surface-interactive)] hover:text-[var(--ink-strong)]"
              >
                {expandedGoalId === goal.id ? "Close" : "Change"}
              </button>
            </div>

            {expandedGoalId === goal.id && (
              <PathwaySuggestionPanel
                loading={loaded?.goalId !== goal.id}
                suggestions={loaded?.suggestions ?? null}
                onRetry={() => loadSuggestions(goal.id)}
                assigning={assigning}
                onAssign={(pathwayId) => assignPathway(goal.id, pathwayId)}
                onClear={() => assignPathway(goal.id, null)}
                currentPathwayId={goal.pathwayId}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function PathwaySuggestionPanel({
  loading,
  suggestions,
  onRetry,
  assigning,
  onAssign,
  onClear,
  currentPathwayId,
}: {
  loading: boolean;
  /** Null when they did not load. */
  suggestions: SuggestionsResponse | null;
  onRetry: () => Promise<void>;
  assigning: boolean;
  onAssign: (pathwayId: string) => void;
  onClear?: () => void;
  currentPathwayId?: string | null;
}) {
  const [showAll, setShowAll] = useState(false);

  if (loading) {
    return <p className="mt-3 text-sm text-[var(--ink-muted)]">Loading pathway suggestions...</p>;
  }

  if (!suggestions) {
    return (
      <div className="mt-3">
        <LoadFailed message="We could not load the pathway suggestions." onRetry={onRetry} />
      </div>
    );
  }

  return (
    <div className="mt-3 space-y-2">
      {suggestions.suggestions.length > 0 && (
        <div>
          <p className="text-xs font-medium text-[var(--ink-muted)] mb-1.5">Suggested pathways</p>
          <div className="space-y-1.5">
            {suggestions.suggestions.map((s) => (
              <div
                key={s.pathwayId}
                className="flex items-center justify-between rounded-lg border border-[var(--border-strong)] bg-[var(--badge-success-bg)] px-3 py-2"
              >
                <div>
                  <p className="text-sm font-medium text-[var(--ink-strong)]">{s.label}</p>
                  <p className="text-xs text-[var(--ink-muted)]">{s.reason} &middot; {Math.round(s.score * 100)}% match</p>
                </div>
                <button
                  onClick={() => onAssign(s.pathwayId)}
                  disabled={assigning || s.pathwayId === currentPathwayId}
                  className="min-h-11 rounded-lg px-3 py-2 text-sm font-medium text-[var(--badge-success-text)] hover:bg-[var(--badge-success-bg)] disabled:opacity-40"
                >
                  {s.pathwayId === currentPathwayId ? "Current" : "Assign"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {!showAll && suggestions.allPathways.length > suggestions.suggestions.length && (
        <button
          onClick={() => setShowAll(true)}
          className="min-h-11 rounded-lg px-3 py-2 text-sm font-medium text-[var(--badge-info-text)] hover:bg-[var(--badge-info-bg)]"
        >
          Show all {suggestions.allPathways.length} pathways
        </button>
      )}

      {showAll && (
        <div>
          <p className="text-xs font-medium text-[var(--ink-muted)] mb-1.5">All pathways</p>
          <div className="space-y-1">
            {suggestions.allPathways
              .filter((p) => !suggestions.suggestions.some((s) => s.pathwayId === p.id))
              .map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between theme-card-subtle rounded-lg px-3 py-2"
                >
                  <p className="text-sm text-[var(--ink-strong)]">{p.label}</p>
                  <button
                    onClick={() => onAssign(p.id)}
                    disabled={assigning || p.id === currentPathwayId}
                    className="min-h-11 rounded-lg px-3 py-2 text-sm font-medium text-[var(--badge-info-text)] hover:bg-[var(--badge-info-bg)] disabled:opacity-40"
                  >
                    {p.id === currentPathwayId ? "Current" : "Assign"}
                  </button>
                </div>
              ))}
          </div>
        </div>
      )}

      {currentPathwayId && onClear && (
        <button
          onClick={onClear}
          disabled={assigning}
          className="min-h-11 rounded-lg px-3 py-2 text-sm font-medium text-[var(--badge-error-text)] hover:bg-[var(--badge-error-bg)] disabled:opacity-40"
        >
          Remove pathway assignment
        </button>
      )}

      {suggestions.suggestions.length === 0 && suggestions.allPathways.length === 0 && (
        <p className="text-sm text-[var(--ink-muted)]">
          No pathways exist yet. Create pathways in Program Setup &gt; Learning &gt; Pathways.
        </p>
      )}
    </div>
  );
}
