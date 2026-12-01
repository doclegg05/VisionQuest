"use client";

import { useCallback, useRef, useState } from "react";
import type { ConfirmOptions } from "@/components/ui/useConfirm";
import { readinessFromItems } from "@/lib/orientation-approval-rule";
import { sendStudentAction, type Notice, type StudentActionResult } from "@/lib/teacher/student-action";
import type { StudentData } from "./types";

/**
 * FS10: the instructor's approve request, moved out of StudentDetail.tsx.
 * "approve" confirms first and writes the approval; "finish" sends the same
 * request again for an approval that is saved but did not finish (the route
 * finishes it). After any answer the page reloads, so the panel never keeps
 * saying "ready" or "not approved" against the facts.
 */

export type ApprovalMode = "approve" | "finish";

export function approvalConfirm(displayName: string): ConfirmOptions {
  return {
    title: `Approve orientation for ${displayName}?`,
    message: "This opens the rest of VisionQuest to them. You cannot undo it.",
    confirmLabel: "Approve orientation",
    destructive: false,
  };
}

function alreadyApproved(payload: unknown): boolean {
  if (typeof payload !== "object" || payload === null || !("data" in payload)) return false;
  const data = (payload as { data: unknown }).data;
  return typeof data === "object" && data !== null && (data as { alreadyApproved?: unknown }).alreadyApproved === true;
}

/** The success line for an answer that was ok. */
export function approvalDoneText(payload: unknown, mode: ApprovalMode): string {
  if (mode === "finish") return "The approval is finished. The student will see it within a minute.";
  // It may be the same instructor in another tab, or an older record.
  if (alreadyApproved(payload)) return "This orientation was already approved.";
  return "Orientation approved. The student will see it within a minute.";
}

export const APPROVAL_UNFINISHED_NOTICE =
  "The approval is saved but not finished. Use Finish the approval to try again.";

/**
 * The failure line, decided after the page has reloaded, because the request's
 * own "was not approved" can be false: the row may be written and only the
 * finish failed, or another tab may have finished it meanwhile.
 */
export function approvalFailureNotice(
  result: Extract<StudentActionResult, { ok: false }>,
  reloaded: StudentData | null,
): Notice {
  if (!reloaded) return { kind: "error", text: "We could not tell whether orientation was approved. Reload the page to check." };
  const approval = reloaded.orientation.approval;
  if (approval && !approval.milestoneSaved) return { kind: "error", text: APPROVAL_UNFINISHED_NOTICE };
  if (approval) return { kind: "success", text: "Orientation is approved." };
  return { kind: "error", text: result.message };
}

/** The line after a confirmed step: says so when it made orientation ready to approve. */
export function confirmedStepText(reloaded: StudentData | null): string {
  if (!reloaded || reloaded.orientation.approval) return "Step confirmed.";
  const { missingRequired } = readinessFromItems(reloaded.orientation.items, reloaded.orientation.progress);
  return missingRequired === 0 ? "Step confirmed. Orientation is ready to approve." : "Step confirmed.";
}

interface UseOrientationApprovalInput {
  data: StudentData | null;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  notify: (notice: Notice | null) => void;
  /** Reloads the student and returns what it read, or null when the read failed. */
  reload: () => Promise<StudentData | null>;
}

export function useOrientationApproval({ data, confirm, notify, reload }: UseOrientationApprovalInput) {
  const [approving, setApproving] = useState(false);
  const [approvedAt, setApprovedAt] = useState<number | null>(null);
  // A second tap can land before React re-renders the disabled button.
  const inFlight = useRef(false);

  const approve = useCallback(
    async (mode: ApprovalMode) => {
      if (inFlight.current || !data) return;
      if (mode === "approve" && !(await confirm(approvalConfirm(data.student.displayName)))) return;
      if (inFlight.current) return;
      inFlight.current = true;
      setApproving(true);
      notify(null);
      try {
        const result = await sendStudentAction({
          url: `/api/teacher/students/${encodeURIComponent(data.student.id)}/orientation-approval`,
          method: "POST",
          failed: mode === "approve" ? "Orientation was not approved." : "The approval was not finished.",
        });
        const reloaded = await reload();
        if (result.ok) {
          setApprovedAt(Date.now());
          notify({ kind: "success", text: approvalDoneText(result.payload, mode) });
        } else {
          notify(approvalFailureNotice(result, reloaded));
        }
      } finally {
        inFlight.current = false;
        setApproving(false);
      }
    },
    [data, confirm, notify, reload],
  );

  return { approving, approvedThisVisit: approvedAt !== null, approve };
}
