"use client";

/**
 * The wizard's last screens when it has no steps left to show (FS7): the
 * student did their part and waits on the instructor, or only the welcome
 * video is left. Which one shows is the wizard's ending (./wizard-ending.ts).
 * The completion screen is WizardCompletion.
 *
 * FS10: while the instructor has not approved orientation, home is closed, so
 * these screens point to Help instead of home.
 */
import { useEffect, useRef } from "react";
import Link from "next/link";
import { Clock } from "@phosphor-icons/react";
import { HELP_WHO_TO_ASK_HREF } from "@/components/help/help-anchors";

/** The welcome video's section on the orientation page (OrientationWelcomeVideo); it takes focus. */
export const WELCOME_VIDEO_SECTION_ID = "orientation-welcome-video";

/**
 * Moves focus to an end screen's heading when the screen replaces the step the
 * student just finished: the button they tapped is gone, and without this a
 * screen reader hears nothing. Not on a page that opens on an end screen.
 */
export function useHeadingFocus(focusOnMount: boolean) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusOnMount) headingRef.current?.focus();
  }, [focusOnMount]);
  return headingRef;
}

const HEADING_CLASS = "font-display text-2xl text-[var(--ink-strong)] focus:outline-none";
const PRIMARY_LINK_CLASS = "primary-button mt-6 inline-flex min-h-11 items-center justify-center px-8 py-3 text-sm";

/**
 * Home for an approved student. For one still waiting (FS10), home is closed,
 * so the way on is Help's instructor section: who to ask.
 */
export function OnwardLink({ locked }: { locked: boolean }) {
  return locked ? (
    <Link href={HELP_WHO_TO_ASK_HREF} className={PRIMARY_LINK_CLASS}>Who to ask</Link>
  ) : (
    <Link href="/dashboard" className={PRIMARY_LINK_CLASS}>Go to Home</Link>
  );
}

/** The waiting screens' mark: a clock, drawn, not an emoji. */
function WaitingMark() {
  return <Clock size={48} weight="duotone" aria-hidden="true" className="mx-auto mb-4 text-[var(--ink-muted)]" />;
}

interface WizardAwaitingApprovalProps {
  focusOnMount?: boolean;
}

/**
 * FS10: the student finished every required step on an earlier visit and the
 * instructor has not approved orientation yet. No celebration again, no
 * consent choice again, and no way home, which is still closed.
 */
export function WizardAwaitingApproval({ focusOnMount = false }: WizardAwaitingApprovalProps) {
  const headingRef = useHeadingFocus(focusOnMount);
  return (
    <div className="mx-auto max-w-xl py-10 text-center">
      <WaitingMark />
      <h2 ref={headingRef} tabIndex={-1} className={HEADING_CLASS}>
        Your instructor is checking your orientation
      </h2>
      <p className="mt-3 text-base text-[var(--ink-muted)]">
        Your work is saved. When your instructor approves it, the rest of VisionQuest opens. If they need you to fix
        something, you will see it here.
      </p>
      <OnwardLink locked />
    </div>
  );
}

interface WizardWatchVideoProps {
  /** Other steps wait on the instructor's check. */
  othersWaiting: boolean;
  focusOnMount?: boolean;
}

/**
 * The last screen when the wizard's steps are done but the welcome video is
 * not: the student still has one step, so this must not say they did their
 * part. The video plays above the wizard on the same page.
 */
export function WizardWatchVideo({ othersWaiting, focusOnMount = false }: WizardWatchVideoProps) {
  const headingRef = useHeadingFocus(focusOnMount);
  return (
    <div className="mx-auto max-w-xl py-10 text-center">
      <h2 ref={headingRef} tabIndex={-1} className={HEADING_CLASS}>One more step</h2>
      <p className="mt-3 text-base text-[var(--ink-muted)]">
        {othersWaiting
          ? "Watch the welcome video above. It is your last step. Then your instructor will check your other steps."
          : "Watch the welcome video above. It is your last step."}
      </p>
      <a
        href={`#${WELCOME_VIDEO_SECTION_ID}`}
        onClick={() => document.getElementById(WELCOME_VIDEO_SECTION_ID)?.focus()}
        className="primary-button mt-6 inline-flex min-h-11 items-center justify-center px-8 py-3 text-sm"
      >
        Go to the video
      </a>
    </div>
  );
}

interface WizardAwaitingInstructorProps {
  /** The steps the student sent that the instructor still has to check. */
  pendingItems: readonly { id: string; label: string }[];
  focusOnMount?: boolean;
  /** FS10: orientation is not approved yet, so the way on is Help, not home. */
  locked?: boolean;
}

/**
 * The last screen when the student has done every step they can and only the
 * instructor's checks are left. A step the instructor sends back comes back
 * to this page as a step to redo (deriveSteps in OrientationWizard.tsx).
 */
export function WizardAwaitingInstructor({ pendingItems, focusOnMount = false, locked = false }: WizardAwaitingInstructorProps) {
  const headingRef = useHeadingFocus(focusOnMount);
  const count = pendingItems.length;
  return (
    <div className="mx-auto max-w-xl py-10 text-center">
      <WaitingMark />
      <h2 ref={headingRef} tabIndex={-1} className={HEADING_CLASS}>
        You did your part
      </h2>
      <p className="mt-3 text-base text-[var(--ink-muted)]">
        {`Your instructor will check ${count} ${count === 1 ? "step" : "steps"}. Your work is saved.`}
      </p>
      <div className="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-4 text-left">
        <p className="mb-2 text-xs font-bold uppercase tracking-widest text-[var(--ink-muted)]">
          Waiting on your instructor
        </p>
        <ul className="space-y-1.5">
          {pendingItems.map((item) => (
            <li key={item.id} className="flex items-center gap-2 text-sm text-[var(--ink-strong)]">
              <Clock size={16} weight="bold" aria-hidden="true" className="shrink-0" />
              <span className="truncate">{item.label}</span>
              <span className="ml-auto shrink-0 text-xs text-[var(--ink-muted)]">Sent to your instructor</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-4 text-sm text-[var(--ink-muted)]">
        You can leave now. If your instructor needs you to fix something, you will see it here.
      </p>
      {locked && (
        <p className="mt-2 text-sm text-[var(--ink-muted)]">
          When your instructor approves your orientation, the rest of VisionQuest opens.
        </p>
      )}
      <OnwardLink locked={locked} />
    </div>
  );
}
