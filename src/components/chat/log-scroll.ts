"use client";

import { useCallback, useEffect, useMemo, useRef, type RefObject } from "react";

/** The parts of the conversation log this needs, so a test can pass a stand-in. */
export interface ScrollableLog {
  scrollHeight: number;
  scrollTop: number;
  clientHeight: number;
  scrollTo(options: ScrollToOptions): void;
  nextElementSibling: Element | null;
}

/** How close to the end counts as reading the end, in px. */
const BOTTOM_SLACK_PX = 48;

export function isNearBottom(log: Pick<ScrollableLog, "scrollHeight" | "scrollTop" | "clientHeight">): boolean {
  return log.scrollHeight - log.scrollTop - log.clientHeight <= BOTTOM_SLACK_PX;
}

/**
 * Runs one scroll. A browser that does not know `"instant"` (a newer value)
 * throws from scrollTo and scrollIntoView; it gets `"auto"` instead.
 */
export function scrollWithFallback(scroll: (behavior: ScrollBehavior) => void, behavior: ScrollBehavior): void {
  try {
    scroll(behavior);
  } catch (error) {
    if (behavior !== "instant" || !(error instanceof TypeError)) throw error;
    scroll("auto");
  }
}

export interface LogScroller {
  /** Content changed: follow it if chat just opened, the reader sent, or the reader is at the end. */
  follow(): void;
  /** The next follow is an opening (a conversation was opened): it jumps. */
  jumpNext(): void;
  /** The next follow is the reader's own send: it always goes to the end. */
  sendNext(): void;
  /** The reader scrolled the log. */
  noteScroll(): void;
}

interface LogScrollerSources {
  getLog: () => ScrollableLog | null;
  hasMessages: () => boolean;
  reducedMotion: () => boolean;
}

/**
 * How the conversation follows its newest content (SH3).
 *
 * - Chat opening, or a conversation opened: jumps. A conversation with
 *   messages goes to its end; an empty one stays at its top, so the starter
 *   chips show. Then the message box is brought on screen.
 * - The reader's own send: the log goes to its end and the box is brought on
 *   screen, wherever the reader had scrolled.
 * - Anything else arriving (a reply streaming in, a goal receipt): only the
 *   log moves, and only while the reader is at its end. A reader who scrolled
 *   up stays where they are until they come back down.
 *
 * The log moves only its own scroll position: a scrollIntoView on anything
 * inside it would move every scrollable ancestor, and on a phone <main> is
 * one. The box area (the log's next sibling) uses block "nearest", so a box
 * already on screen moves nothing; on a phone its scroll margin keeps it
 * above the tab bar. Jumps are "instant", not "auto": <html> has
 * scroll-behavior: smooth, which "auto" would follow.
 */
export function createLogScroller({ getLog, hasMessages, reducedMotion }: LogScrollerSources): LogScroller {
  let next: "open" | "send" | null = "open";
  let following = true;
  let lastTop = 0;

  const toEnd = (log: ScrollableLog, behavior: ScrollBehavior) =>
    scrollWithFallback((b) => log.scrollTo({ top: log.scrollHeight, behavior: b }), behavior);
  const boxOnScreen = (log: ScrollableLog, behavior: ScrollBehavior) =>
    scrollWithFallback((b) => log.nextElementSibling?.scrollIntoView({ block: "nearest", behavior: b }), behavior);

  return {
    follow() {
      const log = getLog();
      if (!log) return;
      const mode = next;
      next = null;
      const motion: ScrollBehavior = reducedMotion() ? "instant" : "smooth";
      if (mode === "open") {
        if (hasMessages()) toEnd(log, "instant");
        boxOnScreen(log, "instant");
      } else if (mode === "send") {
        toEnd(log, motion);
        boxOnScreen(log, motion);
      } else if (following && hasMessages()) {
        toEnd(log, motion);
        return;
      } else {
        return;
      }
      following = true;
      lastTop = log.scrollTop;
    },
    jumpNext() {
      next = "open";
    },
    sendNext() {
      next = "send";
    },
    noteScroll() {
      const log = getLog();
      if (!log) return;
      // Our own follow only ever moves down, so moving up is the reader; moving down keeps following.
      const movedUp = log.scrollTop < lastTop - 1;
      lastTop = log.scrollTop;
      following = movedUp ? isNearBottom(log) : following || isNearBottom(log);
    },
  };
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/** One scroller for the life of the chat, made on first use; it listens to the reader's own scrolling. */
export function useLogScroll(
  logRef: RefObject<HTMLElement | null>,
  hasMessages: boolean,
): { scrollToBottom: () => void; jumpNext: () => void; sendNext: () => void } {
  const hasMessagesRef = useRef(hasMessages);
  useEffect(() => {
    hasMessagesRef.current = hasMessages;
  }, [hasMessages]);
  const scrollerRef = useRef<LogScroller | null>(null);
  const scroller = useCallback(
    () =>
      (scrollerRef.current ??= createLogScroller({
        getLog: () => logRef.current,
        hasMessages: () => hasMessagesRef.current,
        reducedMotion: prefersReducedMotion,
      })),
    [logRef],
  );
  useEffect(() => {
    const log = logRef.current;
    if (!log) return;
    const note = () => scroller().noteScroll();
    log.addEventListener("scroll", note, { passive: true });
    return () => log.removeEventListener("scroll", note);
  }, [logRef, scroller]);
  const scrollToBottom = useCallback(() => scroller().follow(), [scroller]);
  const jumpNext = useCallback(() => scroller().jumpNext(), [scroller]);
  const sendNext = useCallback(() => scroller().sendNext(), [scroller]);
  return useMemo(() => ({ scrollToBottom, jumpNext, sendNext }), [scrollToBottom, jumpNext, sendNext]);
}
