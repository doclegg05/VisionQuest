"use client";

import Link from "next/link";
import { ConsentSection } from "@/components/settings/ConsentSection";
import { OnwardLink, useHeadingFocus } from "./WizardEndScreens";

interface CompletedForm {
  title: string;
  type: "signed" | "acknowledged" | "read";
}

interface WizardCompletionProps {
  completedForms: CompletedForm[];
  /**
   * False when orientation was already approved before this visit:
   * the student is coming back to the page, so it says so plainly, with no
   * celebration, points or consent choice.
   */
  celebrate?: boolean;
  /**
   * False when an optional item is not completed. Orientation is ready for
   * approval once every REQUIRED item is (the approval rule), so an optional step
   * can still be untouched or with the instructor.
   */
  everyItemDone?: boolean;
  /** Optional steps still waiting on the instructor's check. */
  stillWaitingCount?: number;
  focusOnMount?: boolean;
  /**
   * FS10: the instructor has not approved orientation yet, so home and the
   * rest of VisionQuest are closed. No "Go to Home".
   */
  locked?: boolean;
  /** The session says an instructor approved orientation; only then does the done screen say so. */
  approved?: boolean;
}

/**
 * Where a student's signed forms live. Signing saves a signature that the
 * instructor sees with the form on Student Detail; no student page opens a
 * signed copy (the Documents page lists only uploaded files).
 */
const SIGNED_FORMS_NOTE = "Your instructor has your signed forms. Ask them if you need a copy.";

/**
 * FS10: finishing the steps awards nothing. The instructor's approval awards
 * the milestone and its points, so this screen says what happens next.
 */
const APPROVAL_NEXT = "Your instructor will check your orientation.";

/** FS10: what the approval opens, said while the student waits for it. */
const LOCKED_NEXT = "When they approve it, the rest of VisionQuest opens.";

/** FS10: under the consent choice while locked; nothing else in the app is open yet. */
const LOCKED_LEAVE = "You can log out now. Come back after your instructor approves it.";

const HOME_LINK_CLASS = "primary-button mt-6 inline-flex min-h-11 items-center justify-center px-8 py-3 text-sm";

function StillWaitingNote({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <p className="mt-3 text-sm text-[var(--ink-muted)]">
      {`Your instructor will still check ${count} optional ${count === 1 ? "step" : "steps"}.`}
    </p>
  );
}

export default function WizardCompletion({
  completedForms,
  celebrate = true,
  everyItemDone = true,
  stillWaitingCount = 0,
  focusOnMount = false,
  locked = false,
  approved = false,
}: WizardCompletionProps) {
  const headingRef = useHeadingFocus(focusOnMount);

  if (!celebrate) {
    return (
      <div className="mx-auto max-w-xl text-center">
        <h2 ref={headingRef} tabIndex={-1} className="font-display text-2xl text-[var(--ink-strong)] focus:outline-none">
          Your orientation is done
        </h2>
        {approved && <p className="mt-2 text-sm text-[var(--ink-muted)]">Your instructor approved your orientation.</p>}
        <ul className="mx-auto mt-4 max-w-md space-y-1.5 text-left">
          {completedForms.map((form) => (
            <li key={form.title} className="flex items-center gap-2 text-sm text-[var(--ink-strong)]">
              <span aria-hidden="true" className="shrink-0">✓</span><span className="truncate">{form.title}</span>
            </li>
          ))}
        </ul>
        <StillWaitingNote count={stillWaitingCount} />
        <p className="mt-3 text-sm text-[var(--ink-muted)]">{SIGNED_FORMS_NOTE}</p>
        {!locked && <Link href="/dashboard" className={HOME_LINK_CLASS}>Go to Home</Link>}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl text-center">
      <div className="text-5xl mb-4" aria-hidden="true">🎉</div>
      <h2 ref={headingRef} tabIndex={-1} className="font-display text-2xl text-success focus:outline-none">
        You finished your part
      </h2>
      <p className="mt-2 text-sm text-[var(--ink-muted)]">
        {`${everyItemDone ? "You finished every step." : "You finished every step you need."} ${APPROVAL_NEXT}${locked ? ` ${LOCKED_NEXT}` : ""}`}
      </p>
      <StillWaitingNote count={stillWaitingCount} />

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

      {locked && <p className="mt-4 text-sm text-[var(--ink-muted)]">{LOCKED_LEAVE}</p>}
      <OnwardLink locked={locked} />
    </div>
  );
}
