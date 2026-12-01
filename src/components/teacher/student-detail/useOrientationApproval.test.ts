import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import {
  APPROVAL_UNFINISHED_NOTICE,
  approvalConfirm,
  approvalDoneText,
  approvalFailureNotice,
  confirmedStepText,
} from "./useOrientationApproval";
import type { StudentData } from "./types";

// FS10 slice B, the approve request's words and outcomes. No DOM library is
// installed, so the hook's decisions are pure functions tested here, and its
// wiring is read from source below.

const studentData = (orientation: Partial<StudentData["orientation"]>): StudentData =>
  ({
    student: { id: "stu-1", displayName: "Dana Rivers" },
    orientation: { items: [], progress: [], approval: null, canApprove: true, cannotApproveReason: null, ...orientation },
  }) as unknown as StudentData;

describe("the approval's words", () => {
  it("names the student in the confirm and says it cannot be undone", () => {
    assert.deepEqual(approvalConfirm("Dana Rivers"), {
      title: "Approve orientation for Dana Rivers?",
      message: "This opens the rest of VisionQuest to them. You cannot undo it.",
      confirmLabel: "Approve orientation",
      destructive: false,
    });
  });

  it("says when the student will see it, or that another instructor got there first", () => {
    assert.equal(
      approvalDoneText({ data: { alreadyApproved: false } }, "approve"),
      "Orientation approved. The student will see it within a minute.",
    );
    assert.equal(
      approvalDoneText({ data: { alreadyApproved: true } }, "approve"),
      "Another instructor already approved this orientation.",
    );
    assert.equal(
      approvalDoneText({ data: { alreadyApproved: true } }, "finish"),
      "The approval is finished. The student will see it within a minute.",
    );
  });

  it("after a failure, says the approval is saved but unfinished when the reload shows one", () => {
    const failed = { ok: false as const, message: "Orientation was not approved. Try again.", status: 500 };
    const saved = studentData({
      approval: { approvedAt: "2026-12-02T15:00:00.000Z", source: "instructor", approverName: "Pat", milestoneSaved: false },
    });
    assert.deepEqual(approvalFailureNotice(failed, saved), { kind: "error", text: APPROVAL_UNFINISHED_NOTICE });
    assert.equal(APPROVAL_UNFINISHED_NOTICE, "The approval is saved but not finished. Use Finish the approval to try again.");
  });

  it("after a failure with no approval saved, shows the request's own message", () => {
    const refused = { ok: false as const, message: "Orientation was not approved. It is not ready yet. 1 step still needs your check.", status: 409 };
    assert.deepEqual(approvalFailureNotice(refused, studentData({})), { kind: "error", text: refused.message });
    assert.deepEqual(approvalFailureNotice(refused, null), { kind: "error", text: refused.message });
  });

  it("says a confirmed step made orientation ready to approve, when it did", () => {
    const items = [{ id: "a", label: "A", required: true }];
    const done = [{ itemId: "a", completed: true, completedAt: null, verificationStatus: "verified", verifiedAt: null }];
    assert.equal(confirmedStepText(studentData({ items, progress: done })), "Step confirmed. Orientation is ready to approve.");
    assert.equal(confirmedStepText(studentData({ items, progress: [] })), "Step confirmed.");
    assert.equal(
      confirmedStepText(studentData({ items, progress: done, approval: { approvedAt: "2026-12-02T15:00:00.000Z", source: "instructor", approverName: "Pat", milestoneSaved: true } })),
      "Step confirmed.",
    );
    assert.equal(confirmedStepText(null), "Step confirmed.");
  });
});

describe("the approve request's wiring (source scan)", () => {
  const SOURCE = readFileSync(path.join(process.cwd(), "src/components/teacher/student-detail/useOrientationApproval.ts"), "utf8");

  it("sends its request with the shared helper and reloads after any answer", () => {
    assert.match(SOURCE, /await sendStudentAction\(/u);
    assert.match(SOURCE, /const reloaded = await reload\(\);/u);
  });

  it("clears its in-flight guard and flag in a finally block", () => {
    const cleanup = SOURCE.split("} finally {")[1] ?? "";
    assert.ok(cleanup.includes("inFlight.current = false"));
    assert.ok(cleanup.includes("setApproving(false)"));
  });
});
