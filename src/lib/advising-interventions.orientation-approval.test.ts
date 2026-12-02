/* eslint-disable @typescript-eslint/no-explicit-any -- mock.fn() scaffolding is loose on purpose, as in advising-interventions.test.ts. */
/**
 * Who is told that a student's orientation is ready for approval (FS10 slice B).
 *
 * advising-interventions.test.ts pins the recipient rule for every teacher
 * nudge with a stand-in spec. This file runs the real spec builder on the real
 * alert, so the ready-for-approval alert is shown to reach the same rule:
 * the student's assigned instructors, and with none, every active teacher
 * plus the count-only fallback log. A student with no instructor is not
 * locked unseen.
 */
import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import type { AlertDescriptor } from "./advising-alerts";

const mockAdminStudentFindMany = mock.fn() as any;
const mockAdminEnrollmentFindMany = mock.fn() as any;
const mockSendNotification = mock.fn() as any;
const mockLogWarn = mock.fn() as any;
const mockLogError = mock.fn() as any;

mock.module("./db", {
  namedExports: {
    prisma: { student: { findMany: async () => [] }, studentClassEnrollment: { findMany: async () => [] } },
    prismaAdmin: {
      student: { findMany: mockAdminStudentFindMany, findUnique: async () => ({ demoAccount: null }) },
      studentClassEnrollment: { findMany: mockAdminEnrollmentFindMany },
    },
  },
});
mock.module("./logger", {
  namedExports: { logger: { debug: mock.fn(), info: mock.fn(), warn: mockLogWarn, error: mockLogError } },
});
mock.module("./notifications", { namedExports: { sendNotificationWithCooldown: mockSendNotification } });
mock.module("./jobs", { namedExports: { enqueueJobWithCooldown: async () => null } });
mock.module("./email", { namedExports: { isEmailDeliveryConfigured: () => false } });

const READY: AlertDescriptor = {
  alertKey: "orientation_ready_for_approval:student-1",
  type: "orientation_ready_for_approval",
  severity: "medium",
  title: "Orientation ready for your approval",
  summary: "Approve orientation to open the rest of VisionQuest to the student.",
  sourceType: "student",
  sourceId: "student-1",
};

const TEACHERS = [
  { id: "teacher-1", email: null, displayName: "Teacher One" },
  { id: "teacher-2", email: null, displayName: "Teacher Two" },
];
const ASSIGNED = [
  {
    class: {
      status: "active",
      instructors: [{ instructor: { id: "teacher-1", email: null, displayName: "Teacher One", isActive: true, role: "teacher" } }],
    },
  },
];

let syncInterventionNotifications: typeof import("./advising-interventions").syncInterventionNotifications;
before(async () => {
  ({ syncInterventionNotifications } = await import("./advising-interventions"));
});

beforeEach(() => {
  for (const m of [mockAdminStudentFindMany, mockAdminEnrollmentFindMany, mockSendNotification, mockLogWarn, mockLogError]) {
    m.mock.resetCalls();
  }
  mockAdminStudentFindMany.mock.mockImplementation(async () => TEACHERS);
  mockAdminEnrollmentFindMany.mock.mockImplementation(async () => ASSIGNED);
  mockSendNotification.mock.mockImplementation(async () => true);
});

async function run(): Promise<void> {
  await syncInterventionNotifications({
    studentId: "student-1",
    studentName: "Jane Doe",
    studentLabel: "S-001",
    studentEmail: null,
    orientationApproved: true,
    alerts: [READY],
    evidenceEntries: [],
    reviewQueue: [],
  });
}

const sentTo = (id: string) => mockSendNotification.mock.calls.filter((call: any) => call.arguments[0] === id);

describe("orientation_ready_for_approval reaches an instructor", () => {
  it("tells the student's assigned instructor, under the alert's own title", async () => {
    await run();
    const [call] = sentTo("teacher-1");
    assert.ok(call, "the assigned instructor is told");
    assert.equal(call.arguments[1].type, "teacher_nudge.orientation_approval");
    assert.equal(call.arguments[1].title, "Orientation ready for your approval");
    assert.equal(sentTo("teacher-2").length, 0, "an unassigned teacher is not told");
  });

  it("names the student without their login id; the link already goes to the student", async () => {
    await run();
    const [call] = sentTo("teacher-1");
    assert.equal(call.arguments[1].body.includes("S-001"), false, call.arguments[1].body);
    assert.ok(call.arguments[1].body.startsWith("Jane Doe: "), call.arguments[1].body);
  });

  it("titles the reminder for an unfinished approval with the alert's own title", async () => {
    const unfinished: AlertDescriptor = {
      ...READY,
      title: "Orientation approval did not finish",
      summary: "The approval is saved but did not finish. Open orientation and press Finish the approval.",
      sourceType: "orientation_approval",
    };
    await syncInterventionNotifications({
      studentId: "student-1",
      studentName: "Jane Doe",
      studentLabel: "S-001",
      studentEmail: null,
      orientationApproved: true,
      alerts: [unfinished],
      evidenceEntries: [],
      reviewQueue: [],
    });
    const [call] = sentTo("teacher-1");
    assert.equal(call.arguments[1].title, "Orientation approval did not finish");
    assert.equal(call.arguments[1].body, "Jane Doe: The approval is saved but did not finish. Open orientation and press Finish the approval.");
  });

  it("never tells the student", async () => {
    await run();
    assert.equal(sentTo("student-1").length, 0);
  });

  it("with no instructor, tells every active teacher and logs the fallback with a count only", async () => {
    mockAdminEnrollmentFindMany.mock.mockImplementation(async () => []);
    await run();
    assert.equal(sentTo("teacher-1").length, 1);
    assert.equal(sentTo("teacher-2").length, 1);
    const fallback = mockLogWarn.mock.calls.find((call: any) => call.arguments[1]?.alert === "intervention_nudge_fallback_program_wide");
    assert.ok(fallback);
    assert.deepEqual(Object.keys(fallback.arguments[1]).sort(), ["alert", "recipientCount"]);
  });

  it("raises the no-recipients alarm when nobody at all could be told", async () => {
    mockAdminEnrollmentFindMany.mock.mockImplementation(async () => []);
    mockAdminStudentFindMany.mock.mockImplementation(async () => []);
    await run();
    const alarm = mockLogError.mock.calls.find((call: any) => call.arguments[1]?.alert === "intervention_nudge_no_recipients");
    assert.ok(alarm);
  });
});
