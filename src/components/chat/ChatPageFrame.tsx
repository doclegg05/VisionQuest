import type { ReactNode } from "react";
import PageIntro from "@/components/ui/PageIntro";

/**
 * The page around the full chat, for every role (SH3). On a phone, below md,
 * the width at which the app shell swaps its sidebar for the phone tab bar,
 * the chat opens on the message box:
 *
 * - The page intro is kept for screen readers only. The chat header names
 *   Sage in one row, and the top bar names the app. A short `phoneNote`, such
 *   as the coordinator's scope line, stays on screen above the chat.
 * - The chat takes the room left in the shell's <main>, by layout, not by
 *   arithmetic. The `data-chat-page` marker turns <main> into a column one
 *   dynamic viewport tall (globals.css, "Chat pages on a phone"), and each
 *   box below grows into what is left. Each keeps its content's height as a
 *   minimum, so when the screen cannot hold the header, the conversation's
 *   minimum and the message box, <main> scrolls rather than cutting anything.
 *   The conversation's minimum is one row of starter chips (3.75rem with its
 *   padding) when empty, and four lines of message text (4 x 1.75rem, plus
 *   1rem of padding: 8rem) once it has messages (ChatWindow.tsx).
 * - When chat opens, the message box area is scrolled to the bottom of the
 *   screen (log-scroll.ts), so anything that gives way goes off the top: the
 *   header first, then the conversation's older lines.
 *
 * A short screen (under 32rem tall) also keeps the intro for screen readers
 * only, on a desktop too, and then shows the phone note there as well.
 */
interface ChatPageFrameProps {
  eyebrow: string;
  title: string;
  description: string;
  /** One short line a phone shows above the chat; screen readers hear it in the intro. */
  phoneNote?: string;
  children: ReactNode;
}

export function ChatPageFrame({ eyebrow, title, description, phoneNote, children }: ChatPageFrameProps) {
  return (
    <div
      data-chat-page=""
      className="page-shell page-shell-wide max-md:flex max-md:grow max-md:basis-0 max-md:flex-col max-md:px-2! max-md:pt-2! max-md:pb-0!"
    >
      <div className="max-md:sr-only [@media(max-height:32rem)]:sr-only">
        <PageIntro eyebrow={eyebrow} title={title} description={description} />
      </div>
      {phoneNote && (
        <p aria-hidden="true" className="mb-2 px-1 text-xs text-[var(--ink-muted)] md:hidden [@media(max-height:32rem)]:block">
          {phoneNote}
        </p>
      )}
      <div className="surface-section overflow-hidden p-0 max-md:flex max-md:grow max-md:basis-0 max-md:flex-col max-md:overflow-clip">
        {children}
      </div>
    </div>
  );
}
