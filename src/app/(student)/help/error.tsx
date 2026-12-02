"use client";

/**
 * Help's own error page. Help is the way out of every other error page, so
 * when Help itself fails it offers no "Go to Help": only the crisis line and
 * a way to try again. Plain, with nothing to load.
 */
export default function HelpError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
      <div role="alert" className="space-y-2">
        <h1 className="text-lg font-semibold text-[var(--ink-strong)]">Help could not load</h1>
        <p className="max-w-sm text-sm text-[var(--ink-strong)]">If you need help right now, call or text 988.</p>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <a
          href="tel:988"
          className="inline-flex min-h-11 items-center justify-center rounded-full border border-[var(--border)] px-5 py-2 text-sm font-semibold text-[var(--ink-strong)]"
        >
          Call 988
        </a>
        <a
          href="sms:988"
          className="inline-flex min-h-11 items-center justify-center rounded-full border border-[var(--border)] px-5 py-2 text-sm font-semibold text-[var(--ink-strong)]"
        >
          Text 988
        </a>
        <button
          type="button"
          onClick={reset}
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-[var(--accent-strong)] px-5 py-2 text-sm font-semibold text-[var(--on-accent)]"
        >
          Try again
        </button>
      </div>
    </div>
  );
}
