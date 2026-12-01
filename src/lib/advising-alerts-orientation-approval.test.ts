import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { buildStudentAlertDescriptors, type AlertInputs } from "./advising-alerts";
import type { StudentStatusSignals } from "./student-status";
import { STUDENT_VISIBLE_ALERT_TYPES } from "./student-alerts";

// FS10 slice B: the instructor's queue is told when a student's orientation is
// ready for approval, and the two older orientation alerts stop reading goals
// as a start and stop calling a student who is only waiting on the instructor
// overdue.

const NOW = new Date("2026-12-02T17:00:00.000Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);

type Checklist = StudentStatusSignals["orientationChecklist"];
const item = (id: string) => ({ id, label: `Step ${id}` });

/** Two required items, each completed, pending or not done. */
function checklist(a: "done" | "pending" | "open", b: "done" | "pending" | "open"): Checklist {
  const states = { a, b };
  const ids = ["a", "b"] as const;
  return {
    totalRequired: 2,
    completedRequired: ids.filter((id) => states[id] === "done").length,
    incompleteRequired: ids.filter((id) => states[id] === "open").map(item),
    pendingVerification: ids.filter((id) => states[id] === "pending").map(item),
  };
}

function alertsFor(options: {
  orientationChecklist: Checklist;
  enrolledDaysAgo?: number;
  orientationStarted?: boolean;
  orientationApprovedAt?: Date | null;
  orientationComplete?: boolean;
  goals?: NonNullable<AlertInputs["signals"]>["goals"];
}) {
  return buildStudentAlertDescriptors({
    now: NOW,
    tasks: [],
    appointments: [],
    signals: {
      studentId: "student-1",
      studentCreatedAt: daysAgo(options.enrolledDaysAgo ?? 1),
      lastActivityAt: daysAgo(0),
      applicationCount: 1,
      eventRegistrationCount: 1,
      orientationComplete: options.orientationComplete ?? false,
      orientationStarted: options.orientationStarted ?? true,
      orientationApprovedAt: options.orientationApprovedAt ?? null,
      birthDate: new Date("2000-05-12T00:00:00.000Z"),
      goals: options.goals ?? [],
      orientationStatus: {
        requiredForms: { total: 0, approved: [], pendingReview: [], needsRevision: [], missing: [] },
        orientationChecklist: options.orientationChecklist,
      },
    },
  });
}

const types = (alerts: ReturnType<typeof alertsFor>) => alerts.map((alert) => alert.type);
const readyAlert = (alerts: ReturnType<typeof alertsFor>) =>
  alerts.find((alert) => alert.type === "orientation_ready_for_approval");

describe("orientation_ready_for_approval", () => {
  it("is raised when every required item is complete and there is no approval", () => {
    const alert = readyAlert(alertsFor({ orientationChecklist: checklist("done", "done") }));
    assert.ok(alert);
    assert.equal(alert.title, "Orientation ready for your approval");
    // True whether or not the program has required steps.
    assert.equal(alert.summary, "Approve orientation to open the rest of VisionQuest to the student.");
    assert.equal(alert.severity, "medium");
    assert.equal(alert.alertKey, "orientation_ready_for_approval:student-1");
    assert.equal(alert.sourceType, "student");
    assert.equal(alert.sourceId, "student-1");
  });

  it("is not raised once the milestone is saved, even with no approval row", () => {
    // Before FS10 the milestone was the only record; the backfill gives those
    // students a row, and the alert must not fire in between.
    assert.equal(readyAlert(alertsFor({ orientationChecklist: checklist("done", "done"), orientationComplete: true })), undefined);
  });

  it("is gone once the approval's milestone is saved", () => {
    const alerts = alertsFor({
      orientationChecklist: checklist("done", "done"),
      orientationApprovedAt: daysAgo(0),
      orientationComplete: true,
    });
    assert.equal(readyAlert(alerts), undefined);
  });

  // An approval whose milestone did not save stays in the queue under the
  // same alert, reworded, until someone presses Finish the approval.
  it("asks to finish an approval that is saved but did not finish", () => {
    const alert = readyAlert(
      alertsFor({ orientationChecklist: checklist("done", "done"), orientationApprovedAt: daysAgo(0), orientationComplete: false }),
    );
    assert.ok(alert);
    assert.equal(alert.title, "Orientation approval did not finish");
    assert.equal(alert.summary, "The approval is saved but did not finish. Open orientation and press Finish the approval.");
    assert.equal(alert.alertKey, "orientation_ready_for_approval:student-1", "the same alert, so the row is reworded in place");
    assert.equal(alert.sourceType, "orientation_approval");
    assert.equal(alert.sourceId, "student-1");
  });

  // The route finishes an existing approval whatever the items say, so a
  // required step added after the approval does not hide the unfinished one.
  it("asks to finish an unfinished approval even when a required step was added since", () => {
    const alert = readyAlert(
      alertsFor({ orientationChecklist: checklist("done", "open"), orientationApprovedAt: daysAgo(0), orientationComplete: false }),
    );
    assert.equal(alert?.title, "Orientation approval did not finish");
  });

  it("is not raised while a required item is not done", () => {
    assert.equal(readyAlert(alertsFor({ orientationChecklist: checklist("done", "open") })), undefined);
  });

  it("is not raised while a required item waits on the instructor's check", () => {
    // That step has its own alert, orientation_verification_pending.
    const alerts = alertsFor({ orientationChecklist: checklist("done", "pending") });
    assert.equal(readyAlert(alerts), undefined);
    assert.ok(types(alerts).includes("orientation_verification_pending"));
  });

  // Decided on purpose (FS10): under the orientation lock every student waits
  // for an approval, so with nothing required the alert still fires.
  // Otherwise those students would be locked with no instructor told.
  it("is raised when the program has no required items at all", () => {
    const none = { totalRequired: 0, completedRequired: 0, incompleteRequired: [], pendingVerification: [] };
    assert.equal(readyAlert(alertsFor({ orientationChecklist: none }))?.summary, "Approve orientation to open the rest of VisionQuest to the student.");
  });

  it("is never shown to the student", () => {
    assert.equal((STUDENT_VISIBLE_ALERT_TYPES as readonly string[]).includes("orientation_ready_for_approval"), false);
  });
});

describe("orientation_not_started", () => {
  const confirmedGoal = { id: "g1", level: "bhag", status: "active", updatedAt: daysAgo(1), createdAt: daysAgo(1) };

  it("fires for a student with a goal and no orientation progress", () => {
    const alerts = alertsFor({
      orientationChecklist: checklist("open", "open"),
      orientationStarted: false,
      enrolledDaysAgo: 4,
      goals: [confirmedGoal],
    });
    assert.ok(types(alerts).includes("orientation_not_started"));
  });

  it("stays quiet for a student with orientation progress and no goal", () => {
    const alerts = alertsFor({ orientationChecklist: checklist("done", "open"), orientationStarted: true, enrolledDaysAgo: 4 });
    assert.equal(types(alerts).includes("orientation_not_started"), false);
  });
});

describe("orientation_overdue", () => {
  it("fires after a week while the student still has a required step", () => {
    const alerts = alertsFor({ orientationChecklist: checklist("done", "open"), enrolledDaysAgo: 8 });
    assert.ok(types(alerts).includes("orientation_overdue"));
  });

  it("does not fire while the student is only waiting on the instructor's check", () => {
    const alerts = alertsFor({ orientationChecklist: checklist("done", "pending"), enrolledDaysAgo: 8 });
    assert.equal(types(alerts).includes("orientation_overdue"), false);
  });

  it("does not fire while the student is only waiting on the approval", () => {
    const alerts = alertsFor({ orientationChecklist: checklist("done", "done"), enrolledDaysAgo: 20 });
    assert.equal(types(alerts).includes("orientation_overdue"), false);
    assert.ok(readyAlert(alerts));
  });

  it("does not fire once approved, even before the milestone flag is saved", () => {
    const alerts = alertsFor({ orientationChecklist: checklist("done", "done"), enrolledDaysAgo: 20, orientationApprovedAt: daysAgo(1) });
    // Only the request to finish the approval remains.
    assert.deepEqual(types(alerts).filter((type) => type.startsWith("orientation_")), ["orientation_ready_for_approval"]);
  });
});
