"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { WarningCircle } from "@phosphor-icons/react";
import AskSageLink from "@/components/sage/AskSageLink";
import { useProgression } from "@/components/progression/ProgressionProvider";
import { GOAL_CONTENT_MAX_LENGTH } from "@/lib/goals";
import { FIRST_GOAL_SAVED_PATH, GOAL_SAVE_FAILED, GoalSaveError, saveFirstGoalAndOpenBoard } from "./create-goal";
import { clearSavedFlagFromAddress } from "./saved-flag";

const NOT_SURE_PROMPT = "Help me figure out what job I want. Ask me what I like and what I'm good at.";

/**
 * A new student's Goals page: one question, one field, one button (FS8).
 * The answer is saved as the Big Vision, the page's top goal; the mountain
 * and the roadmap appear once it exists.
 */
export function GoalsEmptyState() {
  const router = useRouter();
  const { checkProgression } = useProgression();
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<GoalSaveError | null>(null);

  // A stale saved flag (a bookmark, or Back after removing the last goal) is
  // cleared on arrival, so the save below never navigates to the address it is on.
  useEffect(() => {
    clearSavedFlagFromAddress();
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const result = await saveFirstGoalAndOpenBoard({
        raw: content,
        inFlight,
        checkProgression,
        // Replace, so Back does not return to the empty form.
        navigate: (href) => router.replace(href),
      });
      // A blank answer: nothing is saving. A repeat tap: the first save still is.
      if (result === "skipped" && !inFlight.current) setSaving(false);
    } catch (caught) {
      if (!(caught instanceof GoalSaveError)) {
        // The goal saved but the router could not move: load the board directly.
        window.location.assign(FIRST_GOAL_SAVED_PATH);
        return;
      }
      setError(caught);
      setSaving(false);
      inputRef.current?.focus();
    }
  }

  const tooLong = error?.reason === "too_long";

  return (
    <section className="surface-section p-6">
      <h1 className="font-display text-2xl text-[var(--ink-strong)]">My Goals</h1>
      <p className="mt-1 text-sm text-[var(--ink-muted)]">Start with the job you want. You can change it later.</p>
      <form onSubmit={handleSubmit} className="mt-4 flex max-w-md flex-col gap-2">
        <label htmlFor={inputId} className="text-base font-semibold text-[var(--ink-strong)]">
          What job do you want most?
        </label>
        <p id={hintId} className="text-sm text-[var(--ink-muted)]">
          For example: welder, nurse aide, or truck driver.
        </p>
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          value={content}
          onChange={(event) => setContent(event.target.value)}
          maxLength={GOAL_CONTENT_MAX_LENGTH}
          aria-describedby={error ? `${hintId} ${errorId}` : hintId}
          aria-invalid={tooLong ? true : undefined}
          className="field min-h-11 px-4 py-2 text-base"
        />
        {/* Always mounted, so a screen reader announces the words when they change. */}
        <p id={errorId} role="alert" className="flex items-center gap-1.5 text-sm font-semibold text-[var(--ink-strong)]">
          {error ? (
            <>
              <WarningCircle size={18} weight="fill" aria-hidden="true" className="shrink-0" />
              {error.message || GOAL_SAVE_FAILED}
            </>
          ) : null}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="primary-button min-h-11 px-5 py-3 text-sm" disabled={saving || !content.trim()}>
            {saving ? "Saving…" : "Save my goal"}
          </button>
          <AskSageLink variant="subtle" label="Not sure yet? Ask Sage" prompt={NOT_SURE_PROMPT} />
        </div>
      </form>
    </section>
  );
}
