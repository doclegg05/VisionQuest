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
/** How close to the end still counts as at the end after the log moved up: a clamp when content shrinks. */
const AT_END_PX = 2;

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
  /** Existing messages changed size. Keep the end in view only if the reader was following it. */
  syncLayout(): void;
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
 * - Chat opening, a conversation opened, or a new chat: jumps. A conversation
 *   with messages goes to its end; an empty one goes to its top, so the
 *   starter chips show. Then the message box is brought on screen.
 * - The reader's own send: the log goes to its end and the box is brought on
 *   screen, wherever the reader had scrolled.
 * - Anything else arriving (a reply streaming in, a goal receipt): only the
 *   log moves, and only while the reader is at its end. Any scroll up by the
 *   reader stops that, unless the log is still at its very end (the browser
 *   clamping it when content got shorter); it starts again when the reader
 *   comes back within 48px of the end, or sends.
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
  const toTop = (log: ScrollableLog) => scrollWithFallback((b) => log.scrollTo({ top: 0, behavior: b }), "instant");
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
        else toTop(log);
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
    syncLayout() {
      const log = getLog();
      if (!log || next || !following || !hasMessages()) return;
      toEnd(log, "instant");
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
      const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight <= AT_END_PX;
      following = movedUp ? atEnd : following || isNearBottom(log);
    },
  };
}

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/** One scroller for the life of the chat, made on first use; it listens to the reader's own scrolling. */
export function useLogScroll(
  logRef: RefObject<HTMLElement | null>,
  hasMessages: boolean,
  readAloudAvailable: boolean,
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
  useEffect(() => {
    // When voices load late, every finished Sage reply gains a button in the same render.
    if (readAloudAvailable) scroller().syncLayout();
  }, [readAloudAvailable, scroller]);
  const scrollToBottom = useCallback(() => scroller().follow(), [scroller]);
  const jumpNext = useCallback(() => scroller().jumpNext(), [scroller]);
  const sendNext = useCallback(() => scroller().sendNext(), [scroller]);
  return useMemo(() => ({ scrollToBottom, jumpNext, sendNext }), [scrollToBottom, jumpNext, sendNext]);
}
