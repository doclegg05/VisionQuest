import assert from "node:assert/strict";
import { before, describe, it, mock } from "node:test";
import { createStudentAlertStore, STUDENT_ID, WELLBEING_ONLY_STUDENT_ID } from "@/lib/student-alerts.test-support";

// The dashboard needs the visible-alert total and the jobs-ready count. They
// are two counts over the same rows; countStudentVisibleAlertsByType answers
// both from one read. It must apply the same allowlist as the two counts, so
// the staff crisis card can never be counted for a student.

const store = createStudentAlertStore();
mock.module("@/lib/db", { exports: { prisma: { studentAlert: store } } });

let alerts: typeof import("./student-alerts");
before(async () => { alerts = await import("./student-alerts"); });

describe("countStudentVisibleAlertsByType", () => {
  it("gives the same total as countStudentVisibleAlerts and the same per-type counts as countStudentVisibleAlertsOfType", async () => {
    for (const studentId of [STUDENT_ID, WELLBEING_ONLY_STUDENT_ID, "nobody"]) {
      const counts = await alerts.countStudentVisibleAlertsByType(studentId);

      assert.equal(counts.total, await alerts.countStudentVisibleAlerts(studentId));
      for (const type of alerts.STUDENT_VISIBLE_ALERT_TYPES) {
        assert.equal(counts.byType[type], await alerts.countStudentVisibleAlertsOfType(studentId, type), `${studentId} ${type}`);
      }
    }
  });

  it("does not count the staff wellbeing card, a resolved alert or another student's alert", async () => {
    assert.deepEqual(await alerts.countStudentVisibleAlertsByType(STUDENT_ID), {
      total: 1,
      byType: { overdue_task: 1, missed_appointment: 0, connect_weekly_jobs_ready: 0 },
    });
    assert.equal((await alerts.countStudentVisibleAlertsByType(WELLBEING_ONLY_STUDENT_ID)).total, 0);
  });

  it("answers from one read, scoped to the student, open alerts and the allowlist", async () => {
    store.findMany.mock.resetCalls();
    store.count.mock.resetCalls();
    await alerts.countStudentVisibleAlertsByType(STUDENT_ID);

    assert.equal(store.count.mock.callCount(), 0);
    assert.equal(store.findMany.mock.callCount(), 1);
    assert.deepEqual(store.findMany.mock.calls[0].arguments[0], {
      where: { studentId: STUDENT_ID, status: "open", type: { in: [...alerts.STUDENT_VISIBLE_ALERT_TYPES] } },
      select: { type: true },
    });
  });
});
