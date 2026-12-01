"use client";

import { useEffect, useState, type RefObject } from "react";
import { CaretDown } from "@phosphor-icons/react";

/** More is below only while the last link's bottom edge is under the visible bottom; padding does not count. */
export function isMoreBelow(lastLinkBottom: number, visibleBottom: number): boolean {
  return lastLinkBottom > visibleBottom + 0.5;
}

/**
 * Tracks whether a scroll area hides links below its bottom edge. It re-checks on scroll, when
 * the area or any row changes size (a late font swap that rewraps a label), and once fonts load.
 */
export function useMoreBelow(scrollRef: RefObject<HTMLElement | null>, itemCount: number): boolean {
  const [moreBelow, setMoreBelow] = useState(false);
  useEffect(() => {
    const area = scrollRef.current;
    if (!area) return;
    const update = () => {
      const links = area.querySelectorAll("a");
      const last = links[links.length - 1];
      setMoreBelow(last ? isMoreBelow(last.getBoundingClientRect().bottom, area.getBoundingClientRect().bottom) : false);
    };
    update();
    area.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(area);
    for (const row of area.children) observer.observe(row);
    void document.fonts?.ready.then(update);
    return () => {
      area.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [scrollRef, itemCount]);
  return moreBelow;
}

/**
 * The cue that a list continues below the fold (macOS hides scrollbars): a fade from the
 * sidebar's dark navy with a down caret. Decorative and never in the way of a tap.
 */
export function SidebarScrollCue({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <div
      aria-hidden="true"
      data-scroll-cue="more-below"
      className="pointer-events-none absolute inset-x-0 bottom-0 flex h-12 items-end justify-center bg-linear-to-t from-[var(--dark)] to-transparent pb-1"
    >
      <CaretDown size={18} weight="bold" className="text-white/90" />
    </div>
  );
}
