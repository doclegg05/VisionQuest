/**
 * The wizard's last screens when it has no steps left to show (FS7): the
 * student did their part and waits on the instructor, or only the welcome
 * video is left. Which one shows is orientationEndState's call
 * (./orientation-end-state.ts). The completion screen is WizardCompletion.
 */
import Link from "next/link";

/** The welcome video's heading on the orientation page (OrientationWelcomeVideo). */
const WELCOME_VIDEO_ANCHOR = "#orientation-welcome-title";

/**
 * The last screen when the wizard's steps are done but the welcome video is
 * not: the student still has one step, so this must not say they did their
 * part (FS7). The video plays above the wizard on the same page.
 */
export function WizardWatchVideo() {
  return (
    <div className="mx-auto max-w-xl py-10 text-center">
      <h2 className="font-display text-2xl text-[var(--ink-strong)]">One more step</h2>
      <p className="mt-3 text-base text-[var(--ink-muted)]">
        Watch the welcome video at the top of this page. Then this part of your orientation is done.
      </p>
      <a href={WELCOME_VIDEO_ANCHOR} className="primary-button mt-6 inline-flex min-h-11 items-center justify-center px-8 py-3 text-sm">
        Go to the video
      </a>
    </div>
  );
}

interface WizardAwaitingInstructorProps {
  /** The steps the student sent that the instructor still has to check. */
  pendingItems: readonly { id: string; label: string }[];
}

/**
 * The last screen when the student has done every step they can and only the
 * instructor's checks are left (FS7). It says what happens next and offers
 * one way home; before FS7 it ended on "Almost there!" with no way out.
 */
export function WizardAwaitingInstructor({ pendingItems }: WizardAwaitingInstructorProps) {
  const count = pendingItems.length;
  return (
    <div className="mx-auto max-w-xl py-10 text-center">
      <div className="mb-4 text-5xl" aria-hidden="true">⏳</div>
      <h2 className="font-display text-2xl text-[var(--ink-strong)]">
        You did your part
      </h2>
      <p className="mt-3 text-base text-[var(--ink-muted)]">
        {`Your instructor needs to check ${count} ${count === 1 ? "step" : "steps"}. When they do, your orientation is done.`}
      </p>
      <div className="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-4 text-left">
        <p className="mb-2 text-xs font-bold uppercase tracking-widest text-[var(--ink-muted)]">
          Waiting on your instructor
        </p>
        <ul className="space-y-1.5">
          {pendingItems.map((item) => (
            <li key={item.id} className="flex items-center gap-2 text-sm text-[var(--ink-strong)]">
              <span aria-hidden="true">✓</span>
              <span className="truncate">{item.label}</span>
              <span className="ml-auto shrink-0 text-xs text-[var(--ink-muted)]">sent</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-4 text-sm text-[var(--ink-muted)]">
        You do not need to wait here. You can come back to this page from the menu.
      </p>
      <Link href="/dashboard" className="primary-button mt-6 inline-flex min-h-11 items-center justify-center px-8 py-3 text-sm">
        Go to Home
      </Link>
    </div>
  );
}
