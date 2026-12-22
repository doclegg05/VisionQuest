"use client";

import { useState } from "react";

interface LoadFailedProps {
  /** What did not load, as one sentence: "We could not load your chats." */
  message: string;
  /** Loads it again. Return the promise, so "Trying again..." stays up until there is an answer. */
  onRetry: () => void | Promise<void>;
}

/**
 * Shown in place of something that did not load. An empty list or a blank form
 * there reads as "there is nothing", and a blank form that can be saved
 * replaces what is stored.
 */
export function LoadFailed({ message, onRetry }: LoadFailedProps) {
  const [trying, setTrying] = useState(false);

  async function retry() {
    if (trying) return;
    setTrying(true);
    try {
      await onRetry();
    } finally {
      setTrying(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 rounded-xl bg-[var(--badge-error-bg)] px-4 py-2 text-sm text-[var(--badge-error-text)]">
      {/* The text changes on each try, so a screen reader says a second failure too. */}
      <p role="alert" className="py-1">
        {trying ? "Trying again..." : message}
      </p>
      {/* Not `disabled`: that would drop keyboard focus in the middle of a try. */}
      <button
        type="button"
        onClick={retry}
        aria-disabled={trying}
        className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4 aria-disabled:opacity-60"
      >
        Try Again
      </button>
    </div>
  );
}
