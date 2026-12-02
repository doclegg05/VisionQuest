"use client";

import { GOAL_RECEIPT_TEXT, NOTHING_TO_DO_NOW } from "@/lib/progression/goal-review";

interface ProposedGoalNoteProps {
  /** The goal's id, so Undo can return focus to this note's Remove. */
  goalId: string;
  /** The goal's own words, so two notes' Remove buttons have different names. */
  goalContent: string;
  onRemove: () => void;
}

/**
 * Under a goal Sage wrote down: who acts next, that the student need not do
 * anything, and the one quiet way to remove it. What the student may do with
 * the goal is unchanged; this only says it once, in one place (FS8 review).
 */
export function ProposedGoalNote({ goalId, goalContent, onRemove }: ProposedGoalNoteProps) {
  return (
    <div data-goal-id={goalId} className="mt-2 callout text-sm text-[var(--ink-strong)]">
      <p className="font-semibold">{GOAL_RECEIPT_TEXT}</p>
      <p className="mt-1">{NOTHING_TO_DO_NOW}</p>
      <p className="mt-1 flex flex-wrap items-center gap-x-1.5">
        <span>Not the right goal?</span>
        {/* The name starts with the visible words, so voice control users can say them (label in name). */}
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove this goal: ${goalContent}`}
          className="inline-flex min-h-11 items-center font-semibold text-[var(--ink-strong)] underline underline-offset-2 hover:text-brand-deep"
        >
          Remove this goal
        </button>
      </p>
    </div>
  );
}
