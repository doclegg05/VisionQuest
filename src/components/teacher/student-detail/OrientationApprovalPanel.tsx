"use client";

import { useId } from "react";
import { readinessFromItems, readinessSentences } from "@/lib/orientation-approval-rule";
import type { OrientationApprovalData, OrientationItemData, OrientationProgressData } from "./types";

/**
 * FS10: the instructor's "Approve orientation" control, at the foot of the
 * Progress tab's orientation review. Approving opens the rest of VisionQuest
 * to the student and cannot be undone here. StudentDetail asks for
 * confirmation and sends the request; this shows where things stand.
 */

export type ApprovalView =
  | { kind: "ready" }
  | { kind: "blocked"; reason: string }
  | { kind: "approved"; line: string; reachNote: boolean };

interface ViewInput {
  items: readonly OrientationItemData[];
  progress: readonly OrientationProgressData[];
  approval: OrientationApprovalData | null;
  /** The instructor approved during this visit: say it can take a minute to reach the student. */
  approvedThisVisit: boolean;
  dateFormatter: Intl.DateTimeFormat;
}

function approvedLine(approval: OrientationApprovalData, dateFormatter: Intl.DateTimeFormat): string {
  const date = dateFormatter.format(new Date(approval.approvedAt));
  switch (approval.source) {
    case "instructor":
      return `Approved by ${approval.approverName ?? "an instructor"} on ${date}.`;
    case "backfill":
      return `Marked complete on ${date}, before instructor approval was added.`;
    case "seed":
      return "Approved when this test account was set up.";
    case "demo":
      return "Approved for the demo.";
    default: {
      const exhaustive: never = approval.source;
      return exhaustive;
    }
  }
}

/** Where the approval stands, from the student detail data. Pure. */
export function orientationApprovalView({ items, progress, approval, approvedThisVisit, dateFormatter }: ViewInput): ApprovalView {
  if (approval) return { kind: "approved", line: approvedLine(approval, dateFormatter), reachNote: approvedThisVisit };
  const readiness = readinessFromItems(items, progress);
  if (readiness.missingRequired === 0) return { kind: "ready" };
  return {
    kind: "blocked",
    reason: `You can approve orientation when every required step is done. ${readinessSentences(readiness)}`,
  };
}

export const APPROVE_LABEL = "Approve orientation";
const APPROVING_LABEL = "Approving…";
const REACH_NOTE = "It can take up to a minute to reach the student.";
const READY_NOTE = "Every required step is done. Approving opens the rest of VisionQuest to the student.";

interface OrientationApprovalPanelProps extends ViewInput {
  approving: boolean;
  onApprove: () => void;
}

export function OrientationApprovalPanel({ approving, onApprove, ...input }: OrientationApprovalPanelProps) {
  const reasonId = useId();
  const view = orientationApprovalView(input);

  if (view.kind === "approved") {
    return (
      <div className="mt-4 border-t border-[var(--border)] pt-4">
        <p className="text-sm font-semibold text-[var(--ink-strong)]">Orientation approved</p>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">{view.line}</p>
        {view.reachNote && <p className="mt-1 text-sm text-[var(--ink-muted)]">{REACH_NOTE}</p>}
      </div>
    );
  }

  const blocked = view.kind === "blocked";
  return (
    <div className="mt-4 flex flex-col gap-2 border-t border-[var(--border)] pt-4">
      <p id={reasonId} className="text-sm text-[var(--ink-muted)]">
        {blocked ? view.reason : READY_NOTE}
      </p>
      <div>
        <button
          type="button"
          onClick={onApprove}
          disabled={blocked || approving}
          aria-describedby={reasonId}
          className="primary-button min-h-11 px-4 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-60"
        >
          {approving ? APPROVING_LABEL : APPROVE_LABEL}
        </button>
      </div>
    </div>
  );
}
