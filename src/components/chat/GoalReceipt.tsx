"use client";

import { useEffect, useId, useRef, type RefObject } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle, Clock, NotePencil } from "@phosphor-icons/react";
import { apiFetch } from "@/lib/api";
import { goalCountsTowardPlan } from "@/lib/goals";
import {
  GOAL_SECTION_LINKS,
  INSTRUCTOR_CONFIRMED_GOAL,
  INSTRUCTOR_GOAL_REVIEW,
  WAITING_ON_INSTRUCTOR,
  goalSectionForLevel,
  type GoalSection,
} from "@/lib/progression/goal-review";

/** The receipt's words. The verb is FS1's, so the home page, Goals page and chat agree. */
export const GOAL_RECEIPT_TEXT = `Sage wrote down your goal. ${INSTRUCTOR_GOAL_REVIEW} it.`;

/**
 * A budget for one render, not a failure threshold: goals that arrive within
 * this long after the history render with it, so a screen reader hears the
 * conversation once. Slower goals still arrive; their cards render after.
 */
export const GOALS_HEAD_START_MS = 300;

/** One reply's card: waiting on the instructor, or confirmed, with the goal's own words. */
export interface GoalReceiptEntry {
  kind: "waiting" | "confirmed";
  section: GoalSection;
  content: string;
}

/** Each card, by the id of the saved reply whose goal it shows. */
export type GoalReceipts = Readonly<Record<string, GoalReceiptEntry>>;

/** A goal Sage wrote down that still waits on the instructor or counts toward the plan. */
interface ReceiptGoal {
  kind: GoalReceiptEntry["kind"];
  level: string;
  sourceMessageId: string;
  content: string;
}

/** The link: outlined in the ink colour, like FS1's waiting link, never the filled primary. */
const RECEIPT_LINK_CLASSES = `inline-flex min-h-[48px] shrink-0 self-start items-center justify-center gap-2
  rounded-[var(--radius-md)] border-2 border-[var(--ink-strong)] bg-transparent px-4 py-2 text-sm font-semibold
  text-[var(--ink-strong)] transition-colors hover:bg-[var(--chat-sidebar-hover)] sm:self-auto`;

/** The home page's waiting badge (PathToEmployment), so waiting looks the same everywhere. */
const WAITING_BADGE_CLASSES =
  "inline-flex items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface-muted)] px-2 py-1 text-xs font-bold text-[var(--ink-strong)]";

/** Both cards sit in the same place; the confirmed one drops the tint. */
const CARD_CLASSES = {
  waiting: "ml-11 mt-3 flex flex-col gap-3 rounded-2xl border border-[var(--chat-panel-border)] bg-[var(--chat-sage-mark-bg)] px-4 py-3 sm:flex-row sm:items-center",
  confirmed: "ml-11 mt-3 flex flex-col gap-3 rounded-2xl border border-[var(--chat-panel-border)] px-4 py-3 sm:flex-row sm:items-center",
} as const;

/** How close to the end of the conversation still counts as reading the newest message. */
const BOTTOM_SLACK_PX = 48;

/**
 * A goal's card kind. "Waiting" while proposed. "Confirmed" only once an
 * instructor confirmed it: confirmedAt is set only by a confirming transition
 * (transition-goal-status.ts, the teacher goals route), and a student is refused
 * that on a goal Sage wrote down. So a goal the student dismissed and revived,
 * or one staff moved on without confirming, draws none; nor does an abandoned one.
 */
function receiptKind(status: unknown, confirmedAt: unknown): GoalReceiptEntry["kind"] | null {
  if (status === "proposed") return "waiting";
  const confirmed = typeof confirmedAt === "string" && confirmedAt !== "";
  return confirmed && typeof status === "string" && goalCountsTowardPlan(status) ? "confirmed" : null;
}

/** One item of GET /api/goals, checked field by field, so a bad item costs only itself. */
function asReceiptGoal(item: unknown): ReceiptGoal | null {
  if (typeof item !== "object" || item === null) return null;
  const { status, confirmedAt, sourceMessageId, content, level } = item as Record<string, unknown>;
  const kind = receiptKind(status, confirmedAt);
  if (!kind || typeof sourceMessageId !== "string" || !sourceMessageId) return null;
  if (typeof content !== "string" || !content.trim()) return null;
  return { kind, level: typeof level === "string" ? level : "", sourceMessageId, content: content.trim() };
}

/**
 * The one rule, for a reload and for every check after a reply: a card for each
 * saved reply a goal names, while that goal waits on the instructor or counts
 * toward the plan. A Big Vision leads its reply's card; otherwise the first
 * goal the reply wrote. Pure.
 */
export function receiptsFromGoals(goals: unknown): GoalReceipts {
  if (!Array.isArray(goals)) return {};
  return goals.map(asReceiptGoal).reduce<GoalReceipts>((receipts, goal) => {
    if (!goal) return receipts;
    const section = goalSectionForLevel(goal.level);
    const held = receipts[goal.sourceMessageId];
    if (held && (held.section === "bigVision" || section !== "bigVision")) return receipts;
    return { ...receipts, [goal.sourceMessageId]: { kind: goal.kind, section, content: goal.content } };
  }, {});
}

function sameReceipts(a: GoalReceipts, b: GoalReceipts): boolean {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => {
    const [x, y] = [a[key], b[key]];
    return y !== undefined && x.kind === y.kind && x.section === y.section && x.content === y.content;
  });
}

/**
 * A state updater for the cards: the one rule's result, or the previous object
 * when nothing changed, so a check that finds nothing new does not re-render.
 */
export function nextReceipts(goals: unknown): (previous: GoalReceipts) => GoalReceipts {
  const next = receiptsFromGoals(goals);
  return (previous) => (sameReceipts(previous, next) ? previous : next);
}

/**
 * Lets the newest goals read win. Every read takes a number when it begins; its
 * result applies only if no newer read has applied and the student is still on
 * the conversation (the view) it began in. Like a ref: one per chat window.
 */
export interface ReceiptReadGuard {
  /** The student opened another conversation or a new chat: reads begun before apply nothing. */
  changeView(): void;
  /** Begins a read; the returned check says whether its result may apply now, and records it if so. */
  begin(): () => boolean;
}

export function createReceiptReadGuard(): ReceiptReadGuard {
  let view = 0;
  let started = 0;
  let applied = 0;
  return {
    changeView() {
      view += 1;
    },
    begin() {
      const read = ++started;
      const beganIn = view;
      return () => {
        if (beganIn !== view || read <= applied) return false;
        applied = read;
        return true;
      };
    },
  };
}

/**
 * Begins one goals read and returns where its result goes: through the one
 * rule into the cards, unless the guard says a newer read or a new view won.
 */
export function startReceiptRead(
  guard: ReceiptReadGuard,
  setReceipts: (update: (previous: GoalReceipts) => GoalReceipts) => void,
): (goals: unknown) => void {
  const mayApply = guard.begin();
  return (goals) => {
    if (mayApply()) setReceipts(nextReceipts(goals));
  };
}

/** A message's card. Only Sage's replies in the conversation on screen carry one. */
export function receiptForMessage(receipts: GoalReceipts, message: { id: string; role: string }): GoalReceiptEntry | null {
  return message.role === "assistant" ? receipts[message.id] ?? null : null;
}

/** Receipts are a student's own: staff chat never reads goals for them. */
export function showsGoalReceipts(role: string): boolean {
  return role === "student";
}

/** The student's goals for the receipts. On any failure, none: the chat loads anyway. */
export async function loadGoalsForReceipts(): Promise<unknown> {
  try {
    const res = await apiFetch("/api/goals");
    if (!res.ok) return [];
    const data: unknown = await res.json();
    return typeof data === "object" && data !== null && "goals" in data ? data.goals : [];
  } catch (err) {
    console.error("Failed to load goal receipts:", err instanceof Error ? err.name : "Unknown error");
    return [];
  }
}

/** The history, and the goals if they came in time; `late` says which, whatever the goals hold. */
export type HeadStartResult<H> = { history: H; late: false; goals: unknown } | { history: H; late: true };

/**
 * Waits for the history, then gives the goals GOALS_HEAD_START_MS more. Goals
 * in time come back with the history; later ones go to `onLate` when they
 * arrive. The goals can never hold back or break the conversation.
 */
export async function withGoalsHeadStart<H>(
  history: Promise<H>,
  goals: Promise<unknown>,
  onLate: (goals: unknown) => void,
): Promise<HeadStartResult<H>> {
  const settled = goals.then((value) => ({ value }), () => ({ value: [] as unknown }));
  const loaded = await history;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const budget = new Promise<null>((done) => { timer = setTimeout(() => done(null), GOALS_HEAD_START_MS); });
  const early = await Promise.race([settled, budget]);
  clearTimeout(timer);
  if (early) return { history: loaded, late: false, goals: early.value };
  void settled.then(({ value }) => onLate(value));
  return { history: loaded, late: true };
}

/** Whether the conversation is scrolled to its end, give or take a little. */
export function isNearBottom(log: { scrollHeight: number; scrollTop: number; clientHeight: number }): boolean {
  return log.scrollHeight - log.scrollTop - log.clientHeight <= BOTTOM_SLACK_PX;
}

/**
 * Brings a card that lands after its reply into view only when the student was
 * already reading the end; someone who scrolled up stays where they are.
 */
export function useScrollToNewReceipts(
  logRef: RefObject<HTMLElement | null>,
  receipts: GoalReceipts,
  scrollToBottom: () => void,
): void {
  const atBottomRef = useRef(true);
  useEffect(() => {
    const log = logRef.current;
    if (!log) return;
    const note = () => {
      atBottomRef.current = isNearBottom(log);
    };
    log.addEventListener("scroll", note, { passive: true });
    return () => log.removeEventListener("scroll", note);
  }, [logRef]);
  useEffect(() => {
    if (atBottomRef.current) scrollToBottom();
  }, [receipts, scrollToBottom]);
}

interface GoalReceiptProps {
  receipt: GoalReceiptEntry | null;
}

/**
 * A lasting note under Sage's reply that a goal was written down, with the goal
 * itself: waiting on the instructor, or, more quietly, confirmed. It sits in the
 * conversation log, which announces it once when it appears. The link is named
 * by its own words and described by the quoted goal, so the goal is read once.
 */
export function GoalReceipt({ receipt }: GoalReceiptProps) {
  const quoteId = useId();
  if (!receipt) return null;
  const waiting = receipt.kind === "waiting";
  return (
    <div className={CARD_CLASSES[receipt.kind]}>
      <div className="min-w-0 flex-1 space-y-2">
        {waiting ? (
          <p className="flex items-start gap-2 text-sm leading-6 text-[var(--ink-strong)]">
            <NotePencil size={20} weight="bold" aria-hidden="true" className="mt-0.5 shrink-0" />
            <span>{GOAL_RECEIPT_TEXT}</span>
          </p>
        ) : (
          <p className="flex items-start gap-2 text-sm leading-6 text-[var(--ink-muted)]">
            <CheckCircle size={20} weight="bold" aria-hidden="true" className="mt-0.5 shrink-0" />
            <span>{INSTRUCTOR_CONFIRMED_GOAL}</span>
          </p>
        )}
        <p id={quoteId} className="line-clamp-2 break-words pl-7 text-sm leading-6 text-[var(--ink-strong)]">{`“${receipt.content}”`}</p>
        {waiting && (
          <p className="pl-7">
            <span className={WAITING_BADGE_CLASSES}><Clock size={14} weight="bold" aria-hidden="true" />{WAITING_ON_INSTRUCTOR}</span>
          </p>
        )}
      </div>
      <Link href={GOAL_SECTION_LINKS[receipt.section]} aria-describedby={quoteId} className={RECEIPT_LINK_CLASSES}>
        <span>See My Goal</span>
        <ArrowRight size={16} weight="bold" aria-hidden="true" />
      </Link>
    </div>
  );
}
