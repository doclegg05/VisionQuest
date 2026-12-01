"use client";

import Link from "next/link";
import { ConsentSection } from "@/components/settings/ConsentSection";
import { useHeadingFocus } from "./WizardEndScreens";

interface CompletedForm {
  title: string;
  type: "signed" | "acknowledged" | "read";
}

interface WizardCompletionProps {
  completedForms: CompletedForm[];
  /**
   * False when orientation was already saved as complete before this visit:
   * the student is coming back to the page, so it says so plainly, with no
   * celebration, points or consent choice.
   */
  celebrate?: boolean;
  focusOnMount?: boolean;
}

/**
 * Where a student's signed forms live. Signing saves a signature that the
 * instructor sees with the form on Student Detail; no student page opens a
 * signed copy (the Documents page lists only uploaded files).
 */
const SIGNED_FORMS_NOTE = "Your instructor can see each form you signed. You can open this page again from your menu.";

const HOME_LINK_CLASS = "primary-button mt-6 inline-flex min-h-11 items-center justify-center px-8 py-3 text-sm";

export default function WizardCompletion({ completedForms, celebrate = true, focusOnMount = false }: WizardCompletionProps) {
  const headingRef = useHeadingFocus(focusOnMount);

  if (!celebrate) {
    return (
      <div className="mx-auto max-w-xl text-center">
        <h2 ref={headingRef} tabIndex={-1} className="font-display text-2xl text-[var(--ink-strong)] focus:outline-none">
          Your orientation is done
        </h2>
        <p className="mt-3 text-sm text-[var(--ink-muted)]">{SIGNED_FORMS_NOTE}</p>
        <Link href="/dashboard" className={HOME_LINK_CLASS}>Go to Home</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl text-center">
      <div className="text-5xl mb-4" aria-hidden="true">🎉</div>
      <h2 ref={headingRef} tabIndex={-1} className="font-display text-2xl text-success focus:outline-none">
        Orientation Complete!
      </h2>
      <p className="mt-2 text-sm text-[var(--ink-muted)]">
        You signed all your documents and earned{" "}
        <span className="font-bold text-warning">75 XP</span>
      </p>

      <div className="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-5 text-left">
        <p className="text-xs font-bold uppercase tracking-widest text-[var(--ink-muted)] mb-3">
          Documents Completed
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {completedForms.map((form) => (
            <div key={form.title} className="flex items-center gap-2 text-sm text-success">
              <span className="text-success">✓</span>
              <span className="truncate">{form.title}</span>
            </div>
          ))}
        </div>
      </div>

      <p className="mt-4 text-xs text-[var(--ink-muted)]">{SIGNED_FORMS_NOTE}</p>

      <div className="mt-6 text-left">
        <p className="mb-2 text-xs font-bold uppercase tracking-widest text-[var(--ink-muted)]">
          One choice before you go
        </p>
        <ConsentSection />
      </div>

      <Link href="/dashboard" className={HOME_LINK_CLASS}>Go to Home</Link>
    </div>
  );
}
