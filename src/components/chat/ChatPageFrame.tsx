import type { ReactNode } from "react";
import PageIntro from "@/components/ui/PageIntro";

/**
 * The page around the full chat, for every role (SH3). On a phone, below md,
 * the width at which the app shell swaps its sidebar for the phone tab bar,
 * the chat opens on the message box:
 *
 * - The page intro is kept for screen readers only. The chat header names
 *   Sage in one row, and the top bar names the app.
 * - The chat fills the room the shell's <main> leaves between the top bar
 *   (pt-20) and the tab bar (pb-28 for students, the larger of the roles),
 *   less 0.5rem above the chat, and the safe area under the tab bar. The
 *   conversation scrolls inside it and the message box stays in view.
 * - It never gets shorter than 240px, a header and a message box. That floor
 *   is in px because the parts it holds (the 52px box, the 44px buttons) are.
 *
 * Both breakpoints read the same `md`, so whenever the tab bar shows, this
 * phone layout shows. The reserve is in rem like the shell's own padding, so
 * a larger text size grows both together. chat-phone-first.test.tsx checks
 * the reserve against every role's layout.
 */
export const PHONE_CHAT_FRAME = "page-shell page-shell-wide max-md:pt-2! max-md:pb-0!";
export const PHONE_CHAT_HEIGHT = "max-md:h-[max(calc(100dvh_-_12.5rem_-_env(safe-area-inset-bottom)),240px)]";

interface ChatPageFrameProps {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}

export function ChatPageFrame({ eyebrow, title, description, children }: ChatPageFrameProps) {
  return (
    <div className={PHONE_CHAT_FRAME}>
      <div className="max-md:sr-only">
        <PageIntro eyebrow={eyebrow} title={title} description={description} />
      </div>
      <div className={`surface-section overflow-hidden p-0 ${PHONE_CHAT_HEIGHT}`}>{children}</div>
    </div>
  );
}
