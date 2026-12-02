/**
 * The alert sync's reads (FS10 slice B). The ready-for-approval alert reads
 * Student.orientationApprovedAt as one more scalar on the sync's existing
 * student read, so it adds no query: the dashboard's pinned query counts and
 * the deferred student-facing sync depend on that.
 */
import assert from "node:assert/strict";
import { before, describe, it, mock } from "node:test";

type Call = { model: string; method: string; args: Record<string, unknown> };
const calls: Call[] = [];

function model(name: string, methods: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(methods).map(([method, answer]) => [
      method,
      async (args: Record<string, unknown>) => {
        calls.push({ model: name, method, args });
        return answer;
      },
    ]),
  );
}

mock.module("server-only", { namedExports: {} });
mock.module("@/lib/db", {
  namedExports: {
    prisma: {
      studentTask: model("studentTask", { findMany: [] }),
      appointment: model("appointment", { findMany: [] }),
      student: model("student", { findUnique: null }),
      orientationItem: model("orientationItem", { findMany: [] }),
      studentAlert: model("studentAlert", { findMany: [] }),
      moodEntry: model("moodEntry", { findMany: [] }),
    },
  },
});
mock.module("@/lib/class-requirement-compliance", { namedExports: { checkStudentCompliance: async () => null } });
mock.module("@/lib/placement-bridge", {
  namedExports: { getPlacementBridgeScope: async () => null, PLACEMENT_ALERT_TYPE: "placement_outcome_pending" },
});

let loadStudentAlertSyncContext: typeof import("./advising-sync-context").loadStudentAlertSyncContext;
before(async () => {
  ({ loadStudentAlertSyncContext } = await import("./advising-sync-context"));
});

describe("loadStudentAlertSyncContext", () => {
  it("reads the approval mirror as a scalar on its one student read and adds no query", async () => {
    await loadStudentAlertSyncContext("student-1", new Date("2026-12-02T12:00:00Z"));

    assert.deepEqual(
      calls.map((call) => `${call.model}.${call.method}`).sort(),
      [
        "appointment.findMany",
        "moodEntry.findMany",
        "orientationItem.findMany",
        "student.findUnique",
        "studentAlert.findMany",
        "studentTask.findMany",
      ],
    );
    const studentRead = calls.find((call) => call.model === "student");
    const select = studentRead?.args.select as Record<string, unknown>;
    assert.equal(select.orientationApprovedAt, true);
    assert.equal(select.role, true, "the lock rule's role, on the same read");
    assert.equal("orientationApproval" in select, false, "a relation would cost a query of its own");
  });
});
