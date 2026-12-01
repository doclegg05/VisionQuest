"use client";

import { useEffect } from "react";
import { LOCKED_ERROR_MESSAGE, useOrientationLocked } from "@/components/orientation/OrientationLockContext";

interface SegmentErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
  title: string;
  message: string;
  backHref?: string;
  backLabel?: string;
}

/**
 * FS10: a locked student cannot open the dashboard, and if this is the
 * Orientation page failing, a link there sends them straight back here, so
 * Help is the way out.
 */
function segmentErrorExit(locked: boolean, message: string, backHref: string, backLabel: string) {
  return locked
    ? { locked, shownMessage: LOCKED_ERROR_MESSAGE, exitHref: "/help", exitLabel: "Go to Help" }
    : { locked, shownMessage: message, exitHref: backHref, exitLabel: backLabel };
}

/**
 * Shared per-segment error boundary UI. Each student route segment exports a
 * thin `error.tsx` that renders this with feature-specific copy, so a failure
 * in one feature shows a recoverable, screen-reader-announced message instead
 * of a generic dead-end. Plain language for a low-literacy audience.
 */
export function SegmentError({
  error,
  reset,
  title,
  message,
  backHref = "/dashboard",
  backLabel = "Go to dashboard",
}: SegmentErrorProps) {
  useEffect(() => {
    console.error(`[segment error] ${title}:`, error);
  }, [error, title]);
  const exit = segmentErrorExit(useOrientationLocked(), message, backHref, backLabel);
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--surface-raised)]">
        <span aria-hidden="true" className="text-2xl">⚠️</span>
      </div>
      <div role="alert" className="space-y-1">
        <h1 className="text-lg font-semibold text-[var(--ink-strong)]">{title}</h1>
        <p className="max-w-sm text-sm text-[var(--ink-muted)]">{exit.shownMessage}</p>
      </div>
      <div className="flex gap-3">
        <button
          onClick={reset}
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-[var(--accent-strong)] px-5 py-2 text-sm font-semibold text-[var(--on-accent)] transition-opacity hover:opacity-90"
        >
          Try again
        </button>
        <a
          href={exit.exitHref}
          className="inline-flex min-h-11 items-center justify-center rounded-full border border-[var(--border)] px-5 py-2 text-sm font-semibold text-[var(--ink-strong)] transition-colors hover:bg-[var(--surface-raised)]"
        >
          {exit.exitLabel}
        </a>
      </div>
      {/* Shared across every student segment: a page that failed to load is
          a dead end on its own — give it a way to the Help page too. */}
      {!exit.locked && (
        <a
          href="/help"
          className="inline-flex min-h-11 items-center text-xs font-semibold text-[var(--ink-muted)] underline-offset-2 hover:text-[var(--ink-strong)] hover:underline"
        >
          Still stuck? Visit the Help page.
        </a>
      )}
    </div>
  );
}
