"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, NotePencil } from "@phosphor-icons/react";
import { apiFetch } from "@/lib/api";
import {
  GOAL_SECTION_LINKS,
  INSTRUCTOR_GOAL_REVIEW,
  goalSectionForLevel,
  type GoalSection,
} from "@/lib/progression/goal-review";

/** The receipt's words. The verb is FS1's, so the home page, Goals page and chat agree. */
export const GOAL_RECEIPT_TEXT = `Sage wrote down your goal. ${INSTRUCTOR_GOAL_REVIEW} it.`;

/** The reply a receipt follows, by message id, and where its goal sits on the Goals page. */
export type GoalReceipts = Readonly<Record<string, GoalSection>>;

/** A goal as GET /api/goals returns it; only the fields a receipt reads. */
interface SavedGoal {
  level?: string | null;
  status?: string | null;
  sourceMessageId?: string | null;
}

/** The link: outlined in the ink colour, like FS1's waiting link, never the filled primary. */
const RECEIPT_LINK_CLASSES = `inline-flex min-h-[48px] shrink-0 self-start items-center justify-center gap-2
  rounded-[var(--radius-md)] border-2 border-[var(--ink-strong)] bg-transparent px-4 py-2 text-sm font-semibold
  text-[var(--ink-strong)] transition-colors hover:bg-[var(--chat-sidebar-hover)] sm:self-auto`;

/**
 * Notes the goals one reply wrote against that reply. A Big Vision among them
 * wins, in any order, and keeps its link if more goals land on the reply later.
 */
export function withLiveReceipt(receipts: GoalReceipts, replyId: string, levels: readonly string[]): GoalReceipts {
  const sections = levels.map(goalSectionForLevel);
  const bigVision = receipts[replyId] === "bigVision" || sections.includes("bigVision");
  return { ...receipts, [replyId]: bigVision ? "bigVision" : "roadmap" };
}

/**
 * The receipts for a saved conversation: each reply whose id a goal names as
 * its source, while that goal still waits on the instructor. Pure.
 */
export function receiptsFromGoals(goals: unknown, messageIds: readonly string[]): GoalReceipts {
  if (!Array.isArray(goals)) return {};
  const shown = new Set(messageIds);
  return (goals as SavedGoal[]).reduce<GoalReceipts>((receipts, goal) => {
    const id = goal.sourceMessageId;
    if (goal.status !== "proposed" || !id || !shown.has(id)) return receipts;
    return withLiveReceipt(receipts, id, goal.level ? [goal.level] : []);
  }, {});
}

async function fetchSavedGoals(): Promise<unknown> {
  const res = await apiFetch("/api/goals");
  if (!res.ok) return [];
  const data = await res.json();
  return data.goals;
}

/**
 * The chat's receipts: `noteLive` after the goal poll finds a new goal, and
 * `restore` when a saved conversation loads, so the card comes back.
 */
export function useGoalReceipts() {
  const [receipts, setReceipts] = useState<GoalReceipts>({});
  const restoreRun = useRef(0);

  const noteLive = useCallback((replyId: string, levels: readonly string[]) => {
    setReceipts((prev) => withLiveReceipt(prev, replyId, levels));
  }, []);

  const restore = useCallback(async (messageIds: readonly string[]) => {
    const run = ++restoreRun.current;
    try {
      const goals = await fetchSavedGoals();
      // A later load won the race; its receipts are the ones to keep.
      if (run !== restoreRun.current) return;
      setReceipts((prev) => ({ ...prev, ...receiptsFromGoals(goals, messageIds) }));
    } catch (err) {
      console.error("Failed to load goal receipts:", err instanceof Error ? err.name : "Unknown error");
    }
  }, []);

  return { receipts, noteLive, restore };
}

interface GoalReceiptProps {
  section: GoalSection;
}

/**
 * A lasting note under Sage's reply that a goal was written down. It sits in
 * the conversation log, which announces it once when it appears.
 */
export function GoalReceipt({ section }: GoalReceiptProps) {
  return (
    <div className="ml-11 mt-3 flex flex-col gap-3 rounded-2xl border border-[var(--chat-panel-border)] bg-[var(--chat-sage-mark-bg)] px-4 py-3 sm:flex-row sm:items-center">
      <p className="flex min-w-0 flex-1 items-start gap-2 text-sm leading-6 text-[var(--ink-strong)]">
        <NotePencil size={20} weight="bold" aria-hidden="true" className="mt-0.5 shrink-0" />
        <span>{GOAL_RECEIPT_TEXT}</span>
      </p>
      <Link href={GOAL_SECTION_LINKS[section]} className={RECEIPT_LINK_CLASSES}>
        <span>See My Goal</span>
        <ArrowRight size={16} weight="bold" aria-hidden="true" />
      </Link>
    </div>
  );
}
