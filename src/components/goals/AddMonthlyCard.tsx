"use client";

import { useState } from "react";

interface AddMonthlyCardProps {
  /** Adds the monthly goal through the board's create path. */
  onCreate: (content: string) => void;
}

/** The dashed card at the end of the roadmap that adds a monthly goal. */
export function AddMonthlyCard({ onCreate }: AddMonthlyCardProps) {
  const [addingMonthly, setAddingMonthly] = useState(false);
  const [addingMonthlyContent, setAddingMonthlyContent] = useState("");

  return (
    <article className="rounded-2xl border-2 border-dashed border-[var(--border)] bg-[var(--surface-muted)] p-6 min-h-[220px] flex flex-col justify-center items-center text-center">
      {addingMonthly ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onCreate(addingMonthlyContent);
            setAddingMonthly(false);
            setAddingMonthlyContent("");
          }}
          className="w-full space-y-3"
        >
          <label htmlFor="new-monthly-goal" className="block text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            Create Monthly Focus
          </label>
          <textarea
            id="new-monthly-goal"
            rows={3}
            placeholder="What milestone do you want to hit this month?"
            value={addingMonthlyContent}
            onChange={(e) => setAddingMonthlyContent(e.target.value)}
            className="textarea-field resize-none p-3 text-sm focus:outline-none"
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <button type="submit" className="primary-button min-h-11 px-4 py-2 text-xs" disabled={!addingMonthlyContent.trim()}>
              Create Card
            </button>
            <button
              type="button"
              onClick={() => setAddingMonthly(false)}
              className="inline-flex min-h-11 items-center rounded-full border border-[var(--border)] px-4 py-2 text-xs text-[var(--ink-muted)]"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div>
          <span className="text-3xl mb-2 block">📅</span>
          <h3 className="font-display text-lg text-[var(--ink-strong)] mb-1">Focus on a New Month</h3>
          <p className="text-xs text-[var(--ink-muted)] max-w-xs mb-4">
            Create a new monthly goal card to map out your weekly plans and checklist tasks.
          </p>
          <button
            type="button"
            onClick={() => setAddingMonthly(true)}
            className="min-h-11 rounded-full border border-[var(--border-strong)] bg-[var(--surface-raised)] px-4 py-2 text-sm font-semibold text-[var(--ink-strong)] transition hover:-translate-y-0.5 hover:bg-[var(--surface-raised)]"
          >
            Add Monthly Goal Card
          </button>
        </div>
      )}
    </article>
  );
}
