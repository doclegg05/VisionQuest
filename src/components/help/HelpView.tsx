import Link from "next/link";
import type { ReactNode } from "react";
import {
  ArrowClockwise,
  ArrowRight,
  CalendarDots,
  ChatCircle,
  ChatText,
  Lifebuoy,
  Lock,
  Phone,
  Signpost,
} from "@phosphor-icons/react/dist/ssr";
import PageIntro from "@/components/ui/PageIntro";
import AskSageLink from "@/components/sage/AskSageLink";
import { TOUR_AGAIN_HREF } from "@/app/(student)/welcome/tour-again";
import { CRISIS_RESOURCE_BLOCK, CRISIS_RESOURCE_BLOCK_ES } from "@/lib/chat/crisis-resource-blocks";
import { instructorSentence } from "@/lib/help-instructors";
import { HELP_INSTRUCTOR_SECTION_ID } from "./help-anchors";

export interface HelpViewProps {
  /** FS10: orientation waits on an instructor, so Advising and Sage are closed. */
  locked: boolean;
  /** The student's current instructors' names; empty when there are none. */
  instructorNames: readonly string[];
}

const PILL =
  "inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-4 py-2 text-sm font-semibold text-[var(--ink-strong)] hover:bg-[var(--surface-interactive)]";
const BODY = "mt-2 text-sm leading-6 text-[var(--ink-muted)]";
const HEADING = "font-display text-xl text-[var(--ink-strong)]";

interface HelpCardProps {
  icon: ReactNode;
  heading: string;
  /** Set on a card a link elsewhere points at. */
  id?: string;
  children: ReactNode;
}

/** One Help card: an icon tile, a heading, and what to do. */
function HelpCard({ icon, heading, id, children }: HelpCardProps) {
  const headingId = id ? `${id}-heading` : undefined;
  return (
    <section id={id} aria-labelledby={headingId} className="surface-section scroll-mt-24 p-5">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-2xl bg-[var(--surface-raised)] text-[var(--ink-strong)]"
        >
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={headingId} className={HEADING}>{heading}</h2>
          {children}
        </div>
      </div>
    </section>
  );
}

/**
 * The 988 lines in English and Spanish, each with its own buttons. First on
 * the page for every student: while Sage is closed, nothing else in the app
 * shows them.
 */
function CrisisCard() {
  return (
    <HelpCard id="help-crisis" icon={<Lifebuoy size={20} weight="bold" />} heading="Need help right now?">
      <p className="mt-2 text-sm leading-6 text-[var(--ink-strong)]">{CRISIS_RESOURCE_BLOCK.trim()}</p>
      <div className="mt-3 flex flex-wrap gap-3">
        <a href="tel:988" className={PILL}><Phone aria-hidden="true" size={16} weight="bold" />Call 988</a>
        <a href="sms:988" className={PILL}><ChatText aria-hidden="true" size={16} weight="bold" />Text 988</a>
      </div>
      <p lang="es" className="mt-4 text-sm leading-6 text-[var(--ink-strong)]">{CRISIS_RESOURCE_BLOCK_ES.trim()}</p>
      <div lang="es" className="mt-3 flex flex-wrap gap-3">
        <a href="tel:988" className={PILL}><Phone aria-hidden="true" size={16} weight="bold" />Llamar al 988</a>
        <a href="sms:988?body=AYUDA" className={PILL}><ChatText aria-hidden="true" size={16} weight="bold" />Enviar AYUDA al 988</a>
      </div>
    </HelpCard>
  );
}

/** Who to ask: the student's instructors by name, no contact details. Advising only once approved. */
function InstructorCard({ locked, instructorNames }: HelpViewProps) {
  return (
    <HelpCard id={HELP_INSTRUCTOR_SECTION_ID} icon={<CalendarDots size={20} weight="bold" />} heading="Talk to your instructor">
      <p className={BODY}>{instructorSentence(instructorNames)}</p>
      {!locked && (
        <Link href="/appointments" prefetch={false} className={`mt-3 ${PILL}`}>
          Book a time on Advising →
        </Link>
      )}
    </HelpCard>
  );
}

function WontLoadCard() {
  return (
    <HelpCard icon={<ArrowClockwise size={20} weight="bold" />} heading="Something won't load">
      <p className={BODY}>Refresh the page first. If it still will not load, tell your instructor.</p>
    </HelpCard>
  );
}

function TourCard() {
  return (
    <HelpCard icon={<Signpost size={20} weight="bold" />} heading="Not sure where things are?">
      <p className={BODY}>The tour shows what VisionQuest is for and where to find each part.</p>
      <Link href={TOUR_AGAIN_HREF} prefetch={false} className={`mt-3 ${PILL}`}>
        Take the tour again
        <ArrowRight aria-hidden="true" size={16} weight="bold" />
      </Link>
    </HelpCard>
  );
}

function SageCard() {
  return (
    <HelpCard icon={<ChatCircle size={20} weight="bold" />} heading="What Sage Can Help With">
      <p className={BODY}>Sage can help with goals, forms, and certificates. Sage can also help you plan next steps.</p>
      <div className="mt-3">
        <AskSageLink prompt="I have a question and I'm not sure where to start." label="Talk to Sage" variant="subtle" />
      </div>
    </HelpCard>
  );
}

function LoginCard() {
  return (
    <HelpCard icon={<Lock size={20} weight="bold" />} heading="Can't log in?">
      <p className={BODY}>Use the link below to reset your password. You can also ask your instructor for help in class.</p>
      <Link href="/forgot-password" prefetch={false} className={`mt-3 ${PILL}`}>
        Reset your password →
      </Link>
    </HelpCard>
  );
}

/**
 * The one guaranteed human exit in the app. Sage is the designed help
 * channel everywhere else, but when Sage itself is down, or closed while
 * orientation waits on an instructor (FS10), this page has to work on its
 * own: plain language, no invented contacts, only links to surfaces that
 * really exist. The crisis lines come first and the instructor second.
 */
export function HelpView({ locked, instructorNames }: HelpViewProps) {
  return (
    <div className="page-shell">
      <PageIntro eyebrow="Get Help" title="Get Help" description="Something not working? Here is what to do next." />
      <CrisisCard />
      <InstructorCard locked={locked} instructorNames={instructorNames} />
      <WontLoadCard />
      <TourCard />
      {/* Sage is closed while orientation waits on an instructor. */}
      {!locked && <SageCard />}
      <LoginCard />
    </div>
  );
}
