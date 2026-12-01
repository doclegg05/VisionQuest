import Link from "next/link";
import { ChatCircle, CalendarDots, ArrowClockwise, ArrowRight, Lock, Signpost, Lifebuoy, Phone, ChatText } from "@phosphor-icons/react/dist/ssr";
import PageIntro from "@/components/ui/PageIntro";
import AskSageLink from "@/components/sage/AskSageLink";
import { TOUR_AGAIN_HREF } from "@/app/(student)/welcome/tour-again";
import { CRISIS_RESOURCE_BLOCK, CRISIS_RESOURCE_BLOCK_ES } from "@/lib/chat/crisis-resource-blocks";
import { instructorSentence } from "@/lib/help-instructors";

export interface HelpViewProps {
  /** FS10: orientation waits on an instructor, so Advising and Sage are closed. */
  locked: boolean;
  /** The student's current instructors' names; empty when there are none. */
  instructorNames: readonly string[];
}

const ICON_TILE =
  "grid h-10 w-10 flex-shrink-0 place-items-center rounded-2xl bg-[var(--surface-raised)] text-[var(--ink-strong)]";
const PILL =
  "inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-4 py-2 text-sm font-semibold text-[var(--ink-strong)] hover:bg-[var(--surface-interactive)]";
const PILL_LINK = `mt-3 ${PILL}`;

/**
 * The one guaranteed human exit in the app. Sage is the designed help
 * channel everywhere else, but when Sage itself is down, or closed while
 * orientation waits on an instructor (FS10), this page has to work on its
 * own: plain language, no invented contacts, only links to surfaces that
 * really exist.
 *
 * The crisis lines sit first for every student, because with Sage closed
 * nothing else in the app shows them.
 */
export function HelpView({ locked, instructorNames }: HelpViewProps) {
  return (
    <div className="page-shell">
      <PageIntro
        eyebrow="Get Help"
        title="Get Help"
        description="Something not working? Here is what to do next."
      />

      <section className="surface-section p-5" aria-labelledby="help-crisis">
        <div className="flex items-start gap-3">
          <span aria-hidden="true" className={ICON_TILE}>
            <Lifebuoy size={20} weight="bold" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="help-crisis" className="font-display text-xl text-[var(--ink-strong)]">Need help right now?</h2>
            <p className="mt-2 text-sm leading-6 text-[var(--ink-strong)]">{CRISIS_RESOURCE_BLOCK.trim()}</p>
            <p lang="es" className="mt-3 text-sm leading-6 text-[var(--ink-strong)]">{CRISIS_RESOURCE_BLOCK_ES.trim()}</p>
            <div className="mt-3 flex flex-wrap gap-3">
              <a href="tel:988" className={PILL}>
                <Phone aria-hidden="true" size={16} weight="bold" />
                Call 988
              </a>
              <a href="sms:988" className={PILL}>
                <ChatText aria-hidden="true" size={16} weight="bold" />
                Text 988
              </a>
            </div>
          </div>
        </div>
      </section>

      <div className="surface-section p-5">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-2xl bg-[var(--surface-raised)] text-[var(--ink-strong)]"
          >
            <ArrowClockwise size={20} weight="bold" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-xl text-[var(--ink-strong)]">Something won&apos;t load</h2>
            <p className="mt-2 text-sm leading-6 text-[var(--ink-muted)]">
              Refresh the page first. If it still will not load, tell your teacher.
            </p>
          </div>
        </div>
      </div>

      <div className="surface-section p-5">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-2xl bg-[var(--surface-raised)] text-[var(--ink-strong)]"
          >
            <Signpost size={20} weight="bold" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-xl text-[var(--ink-strong)]">Not sure where things are?</h2>
            <p className="mt-2 text-sm leading-6 text-[var(--ink-muted)]">
              The tour shows what VisionQuest is for and where to find each part.
            </p>
            <Link
              href={TOUR_AGAIN_HREF}
              prefetch={false}
              className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-4 py-2 text-sm font-semibold text-[var(--ink-strong)] hover:bg-[var(--surface-interactive)]"
            >
              Take the tour again
              <ArrowRight aria-hidden="true" size={16} weight="bold" />
            </Link>
          </div>
        </div>
      </div>

      <section className="surface-section p-5" aria-labelledby="help-instructor">
        <div className="flex items-start gap-3">
          <span aria-hidden="true" className={ICON_TILE}>
            <CalendarDots size={20} weight="bold" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="help-instructor" className="font-display text-xl text-[var(--ink-strong)]">Talk to your instructor</h2>
            <p className="mt-2 text-sm leading-6 text-[var(--ink-muted)]">{instructorSentence(instructorNames)}</p>
            {!locked && (
              <Link href="/appointments" prefetch={false} className={PILL_LINK}>
                Book a time on Advising →
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Sage is closed while orientation waits on an instructor. */}
      {!locked && (
        <div className="surface-section p-5">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-2xl bg-[var(--surface-raised)] text-[var(--ink-strong)]"
            >
              <ChatCircle size={20} weight="bold" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-xl text-[var(--ink-strong)]">What Sage Can Help With</h2>
              <p className="mt-2 text-sm leading-6 text-[var(--ink-muted)]">
                Sage can help with goals, forms, and certificates. Sage can also help you plan next steps.
              </p>
              <div className="mt-3">
                <AskSageLink
                  prompt="I have a question and I'm not sure where to start."
                  label="Talk to Sage"
                  variant="subtle"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="surface-section p-5">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-2xl bg-[var(--surface-raised)] text-[var(--ink-strong)]"
          >
            <Lock size={20} weight="bold" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-xl text-[var(--ink-strong)]">Can&apos;t log in?</h2>
            <p className="mt-2 text-sm leading-6 text-[var(--ink-muted)]">
              Use the link below to reset your password. You can also ask your teacher for help in class.
            </p>
            <Link
              href="/forgot-password"
              prefetch={false}
              className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-4 py-2 text-sm font-semibold text-[var(--ink-strong)] hover:bg-[var(--surface-interactive)]"
            >
              Reset your password →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
