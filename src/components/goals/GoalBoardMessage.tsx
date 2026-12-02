"use client";

import type { RefObject } from "react";
import { WarningCircle } from "@phosphor-icons/react";

export interface BoardMessage {
  tone: "success" | "error";
  text: string;
}

interface GoalBoardMessageProps {
  message: BoardMessage;
  messageRef?: RefObject<HTMLDivElement | null>;
}

/**
 * The goal board's one message line. An error reads like the empty page's:
 * ink-strong words with a warning icon, not the critical colours, which are
 * kept for safety concerns (FS8 review).
 */
export function GoalBoardMessage({ message, messageRef }: GoalBoardMessageProps) {
  if (message.tone === "error") {
    return (
      <div
        ref={messageRef}
        role="alert"
        className="surface-section scroll-my-24 flex items-center gap-2 p-4 text-sm font-semibold text-[var(--ink-strong)]"
      >
        <WarningCircle size={18} weight="fill" aria-hidden="true" className="shrink-0" />
        {message.text}
      </div>
    );
  }
  return (
    <div
      ref={messageRef}
      role="status"
      className="surface-section scroll-my-24 border border-[var(--border-strong)] bg-[var(--badge-success-bg)] p-4 text-sm text-[var(--badge-success-text)]"
    >
      {message.text}
    </div>
  );
}
