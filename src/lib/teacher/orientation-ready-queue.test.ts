import assert from "node:assert/strict";
import test from "node:test";
import { compareQueueAlerts, type QueueAlert } from "./intervention-queue";
import { groupQueueIssues } from "./queue-issue-groups";

// FS10 slice B: how the ready-for-approval alert sits in the instructor's queue.

const STUDENT = "student-1";

function alert(id: string, type: string, title: string): QueueAlert {
  return {
    id,
    type,
    severity: "medium",
    title,
    summary: `Summary ${id}`,
    sourceType: "student",
    sourceId: STUDENT,
    detectedAt: "2026-12-01T00:00:00.000Z",
  };
}

const READY = alert("r1", "orientation_ready_for_approval", "Orientation ready for your approval");

test("shows under Orientation with its own title and a link to the orientation review", () => {
  const [group] = groupQueueIssues([READY], STUDENT);
  assert.equal(group?.category, "Orientation");
  assert.equal(group?.label, "Orientation ready for your approval");
  assert.deepEqual(group?.link, { href: `/teacher/students/${STUDENT}#orientation-review`, label: "Review and approve" });
  assert.equal(group?.urgent, false);
});

test("links an unfinished approval to Finish the approval", () => {
  const unfinished: QueueAlert = {
    ...alert("r2", "orientation_ready_for_approval", "Orientation approval did not finish"),
    sourceType: "orientation_approval",
  };
  const [group] = groupQueueIssues([unfinished], STUDENT);
  assert.equal(group?.label, "Orientation approval did not finish");
  assert.deepEqual(group?.link, { href: `/teacher/students/${STUDENT}#orientation-review`, label: "Finish the approval" });
});

test("sorts above the step checks that lead to it, at the same severity", () => {
  const record = (queueAlert: QueueAlert) => ({ ...queueAlert, detectedAt: new Date(queueAlert.detectedAt) });
  const verification = record(alert("v1", "orientation_verification_pending", "Orientation steps need your verification"));
  const sorted = [verification, record(READY)].sort(compareQueueAlerts);
  assert.deepEqual(sorted.map((row) => row.type), ["orientation_ready_for_approval", "orientation_verification_pending"]);
});
