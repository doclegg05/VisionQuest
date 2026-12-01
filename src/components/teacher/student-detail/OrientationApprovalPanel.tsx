"use client";

import { useId } from "react";
import { CheckCircle } from "@phosphor-icons/react";
import { useHeadingFocus } from "@/components/orientation/WizardEndScreens";
import { readinessFromItems, readinessSentences } from "@/lib/orientation-approval-rule";
import type { OrientationApprovalData, OrientationItemData, OrientationProgressData } from "./types";
import type { ApprovalMode } from "./useOrientationApproval";

/**
 * FS10: the instructor's "Approve orientation" control, at the foot of the
 * Progress tab's orientation review. Approving opens the rest of VisionQuest
 * to the student and cannot be undone here. useOrientationApproval asks for
 * confirmation and sends the request; this shows where things stand, with a
 * heading in every state.
 */

export type ApprovalView =
  | { kind: "ready"; text: string }
  | { kind: "blocked"; text: string }
  | { kind: "noAccess"; text: string }
  | { kind: "unfinished"; text: string; line: string; canFinish: boolean }
  | { kind: "approved"; line: string; reachNote: boolean };

interface ViewInput {
  items: readonly OrientationItemData[];
  progress: readonly OrientationProgressData[];
  approval: OrientationApprovalData | null;
  /** The approve route's own rule for this viewer (the student detail API). */
  canApprove: boolean;
  cannotApproveReason: string | null;
  /** The instructor approved during this visit: say it can take a minute to reach the student. */
  approvedThisVisit: boolean;
}

/** Dates in the approved lines: month, day and year, no time ("Dec 1, 2026"). */
const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

const NO_ACCESS = "Only the student's instructor or an admin can approve orientation.";
const UNFINISHED = "The approval is saved and the student can get in, but their progress still shows orientation as not done.";

function approvedLine(approval: OrientationApprovalData): string {
  const date = DATE.format(new Date(approval.approvedAt));
  switch (approval.source) {
    case "instructor":
      return `Approved by ${approval.approverName ?? "an instructor"} on ${date}.`;
    case "backfill":
      return `Finished on ${date}. Orientation did not need approval then.`;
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
export function orientationApprovalView(input: ViewInput): ApprovalView {
  const { items, progress, approval, canApprove, cannotApproveReason, approvedThisVisit } = input;
  if (approval?.milestoneSaved) return { kind: "approved", line: approvedLine(approval), reachNote: approvedThisVisit };
  if (approval) {
    // The lock reads the approval, so the student can get in; only their
    // progress still says orientation is not done.
    const next = canApprove ? "Press Finish the approval." : "Ask the student's instructor or an admin to finish it.";
    return { kind: "unfinished", text: `${UNFINISHED} ${next}`, line: approvedLine(approval), canFinish: canApprove };
  }
  if (!canApprove) return { kind: "noAccess", text: cannotApproveReason ?? NO_ACCESS };
  const readiness = readinessFromItems(items, progress);
  if (readiness.missingRequired === 0) {
    const opens = "Approving opens the rest of VisionQuest to the student.";
    return items.some((item) => item.required)
      ? { kind: "ready", text: `Every required step is done. Optional steps can wait. ${opens}` }
      : { kind: "ready", text: `This program has no required orientation steps. ${opens}` };
  }
  const where = readiness.waitingForCheck > 0 ? " Use Confirm or Send back above." : "";
  return {
    kind: "blocked",
    text: `You can approve orientation when every required step is done. ${readinessSentences(readiness)}${where}`,
  };
}

const HEADING = "text-sm font-semibold text-[var(--ink-strong)] focus:outline-none";
const NOTE = "text-sm text-[var(--ink-muted)]";
const BUTTON = "primary-button min-h-11 px-4 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-60";

interface OrientationApprovalPanelProps extends ViewInput {
  approving: boolean;
  onApprove: (mode: ApprovalMode) => void;
}

function ApprovedSection({ line, reachNote, focusOnMount }: { line: string; reachNote: boolean; focusOnMount: boolean }) {
  const headingRef = useHeadingFocus(focusOnMount);
  return (
    <section className="mt-4 border-t border-[var(--border)] pt-4">
      <div className="flex items-center gap-2">
        <CheckCircle size={20} weight="fill" aria-hidden="true" className="shrink-0 text-success" />
        <h4 ref={headingRef} tabIndex={-1} className={HEADING}>
          Orientation approved
        </h4>
      </div>
      <p className={`mt-1 ${NOTE}`}>{line}</p>
      {reachNote && <p className={`mt-1 ${NOTE}`}>The student will see it within a minute.</p>}
    </section>
  );
}

export function OrientationApprovalPanel({ approving, onApprove, ...input }: OrientationApprovalPanelProps) {
  const reasonId = useId();
  const view = orientationApprovalView(input);

  if (view.kind === "approved") {
    return <ApprovedSection line={view.line} reachNote={view.reachNote} focusOnMount={view.reachNote} />;
  }

  const unfinished = view.kind === "unfinished";
  const showButton = view.kind === "ready" || view.kind === "blocked" || (unfinished && view.canFinish);
  const mode: ApprovalMode = unfinished ? "finish" : "approve";
  const idleLabel = unfinished ? "Finish the approval" : "Approve orientation";
  const busyLabel = unfinished ? "Finishing…" : "Approving…";
  return (
    <section className="mt-4 flex flex-col gap-2 border-t border-[var(--border)] pt-4">
      <h4 className={HEADING}>Orientation approval</h4>
      {unfinished && <p className={NOTE}>{view.line}</p>}
      <p id={reasonId} className={NOTE}>
        {view.text}
      </p>
      {showButton && (
        <div>
          <button
            type="button"
            onClick={() => onApprove(mode)}
            disabled={view.kind === "blocked" || approving}
            aria-describedby={reasonId}
            className={BUTTON}
          >
            {approving ? busyLabel : idleLabel}
          </button>
        </div>
      )}
    </section>
  );
}
