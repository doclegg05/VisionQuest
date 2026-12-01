"use client";

import { LOCKED_ERROR_MESSAGE, useOrientationLocked } from "@/components/orientation/OrientationLockContext";

export default function StudentError({
  error: _error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // FS10: a locked student cannot open the dashboard; Help is the way out.
  const locked = useOrientationLocked();
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-6 text-center">
      <h2 className="font-display text-2xl text-[var(--ink-strong)]">Something went wrong</h2>
      <p className="mt-3 max-w-md text-sm text-[var(--ink-muted)]">
        {locked ? LOCKED_ERROR_MESSAGE : "We hit an unexpected error. You can try again, or head back to your dashboard."}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          onClick={reset}
          className="primary-button min-h-11 px-5 py-2.5 text-sm"
        >
          Try again
        </button>
        <a
          href={locked ? "/help" : "/dashboard"}
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--border)] px-5 py-2.5 text-sm font-semibold text-[var(--ink-strong)] transition-colors hover:bg-[var(--surface-muted)]"
        >
          {locked ? "Go to Help" : "Go to Dashboard"}
        </a>
      </div>
      {!locked && <a
        href="/help"
        className="mt-4 inline-flex min-h-11 items-center text-xs font-semibold text-[var(--ink-muted)] underline-offset-2 hover:text-[var(--ink-strong)] hover:underline"
      >
        Still stuck? Visit the Help page.
      </a>}
    </div>
  );
}
