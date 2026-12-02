"use client";

import { useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useProgression } from "@/components/progression/ProgressionProvider";
import { createGoal } from "./create-goal";

/**
 * A new student's Goals page: one question, one field, one button (FS8).
 * The answer is saved as the Big Vision, the page's top goal; the mountain
 * and the roadmap appear once it exists.
 */
export function GoalsEmptyState() {
  const router = useRouter();
  const { checkProgression } = useProgression();
  const inputId = useId();
  const errorId = useId();
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = content.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    setError(null);
    try {
      await createGoal("bhag", trimmed);
      await checkProgression();
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save your goal.");
      setSaving(false);
    }
  }

  return (
    <section className="surface-section p-6">
      <h1 className="font-display text-2xl text-[var(--ink-strong)]">My Goals</h1>
      <p className="mt-1 text-sm text-[var(--ink-muted)]">Write it in your own words. You can change it later.</p>
      <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3">
        <label htmlFor={inputId} className="text-base font-semibold text-[var(--ink-strong)]">
          What job do you want most?
        </label>
        <input
          id={inputId}
          type="text"
          value={content}
          onChange={(event) => setContent(event.target.value)}
          placeholder="For example: welder"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="min-h-11 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-raised)] px-3 py-2 text-base text-[var(--ink-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
        />
        {error ? (
          <p id={errorId} role="alert" className="text-sm font-semibold text-[var(--urgency-critical-text)]">
            {error}
          </p>
        ) : null}
        <button type="submit" className="primary-button min-h-11 self-start px-5 py-3 text-sm" disabled={saving || !content.trim()}>
          {saving ? "Saving…" : "Save my goal"}
        </button>
      </form>
    </section>
  );
}
