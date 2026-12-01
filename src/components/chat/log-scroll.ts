"use client";

import { useCallback, useMemo, useRef, type RefObject } from "react";

/** The parts of the conversation log this needs, so a test can pass a stand-in. */
export interface ScrollableLog {
  scrollHeight: number;
  scrollTo(options: ScrollToOptions): void;
  nextElementSibling: Element | null;
}

/**
 * Shows the newest content and the message box (SH3). The log moves only its
 * own scroll position: a scrollIntoView on anything inside it would also move
 * every scrollable ancestor, and on a phone <main> is one. Then the message
 * box area, the log's next sibling in the chat column, is brought on screen
 * with its bottom edge in view. That moves <main> on a phone (its scroll
 * margin keeps it above the tab bar) and the window on a desktop.
 */
export function scrollLogToEnd(log: ScrollableLog, behavior: ScrollBehavior): void {
  log.scrollTo({ top: log.scrollHeight, behavior });
  log.nextElementSibling?.scrollIntoView({ block: "end", behavior });
}

export interface LogScroller {
  scrollToBottom(): void;
  /** The next scroll jumps instead of animating, as when a conversation opens. */
  jumpNext(): void;
}

/** The first scroll, when chat opens, jumps; later ones animate unless the reader asks for reduced motion. */
export function createLogScroller(getLog: () => ScrollableLog | null, reducedMotion: () => boolean): LogScroller {
  let jump = true;
  return {
    scrollToBottom() {
      const log = getLog();
      if (!log) return;
      // "instant", not "auto": the page sets scroll-behavior: smooth on <html>, which "auto" would follow.
      const behavior: ScrollBehavior = jump || reducedMotion() ? "instant" : "smooth";
      jump = false;
      scrollLogToEnd(log, behavior);
    },
    jumpNext() {
      jump = true;
    },
  };
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/** One scroller for the life of the chat, made on first use (it reads the log only when it scrolls). */
export function useLogScroll(logRef: RefObject<HTMLElement | null>): LogScroller {
  const scrollerRef = useRef<LogScroller | null>(null);
  const scroller = useCallback(
    () => (scrollerRef.current ??= createLogScroller(() => logRef.current, prefersReducedMotion)),
    [logRef],
  );
  const scrollToBottom = useCallback(() => scroller().scrollToBottom(), [scroller]);
  const jumpNext = useCallback(() => scroller().jumpNext(), [scroller]);
  return useMemo(() => ({ scrollToBottom, jumpNext }), [scrollToBottom, jumpNext]);
}
