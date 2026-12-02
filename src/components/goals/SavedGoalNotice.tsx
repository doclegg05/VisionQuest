"use client";

import { useEffect, useRef } from "react";
import AskSageLink from "@/components/sage/AskSageLink";

interface SavedGoalNoticeProps {
  /** The Big Vision the student just saved, in their own words. */
  content: string;
}

const PLAN_PROMPT = "Help me plan the steps toward my goal.";

/**
 * Shown at the top of the board right after the first goal is saved (FS8).
 * It takes focus, so the student, and a screen reader, land on the proof
 * that the save worked instead of on the page body.
 */
export function SavedGoalNotice({ content }: SavedGoalNoticeProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);

  return (
    <div
      ref={ref}
      role="status"
      tabIndex={-1}
      className="surface-section scroll-mt-28 p-4 text-sm text-[var(--ink-strong)]"
    >
      {/* One string, so a screen reader hears one sentence. React escapes the student's words. */}
      <p className="font-semibold break-words">{`Saved. Your Big Vision: "${content}".`}</p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <p>Next, Sage can help you plan the steps.</p>
        <AskSageLink variant="subtle" prompt={PLAN_PROMPT} />
      </div>
    </div>
  );
}
