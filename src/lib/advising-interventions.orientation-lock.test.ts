/* eslint-disable @typescript-eslint/no-explicit-any -- mock.fn() scaffolding is loose on purpose, as in advising-interventions.test.ts. */
/**
 * FS14: the student nudges an alert sync sends, while orientation is locked.
 *
 * A nudge carries its own link (studentInterventionHref). The FS10 lock opens
 * only Orientation, the tour, Help and Settings, so a locked student is sent
 * only the nudges that link to one of those (the orientation nudges), and
 * none that link to Goals or home. An approved student gets every nudge, as
 * before. Teacher nudges about the student are never filtered. The real spec
 * builder runs on real alerts; only the database, the sender and mail are
 * stubbed.
 */
import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import type { AlertDescriptor } from "./advising-alerts";

const mockSendNotification = mock.fn() as any;
const teacher = { id: "teacher-1", email: null, displayName: "Teacher One", isActive: true, role: "teacher" };

mock.module("./db", {
  namedExports: {
    prisma: { student: { findMany: async () => [] }, studentClassEnrollment: { findMany: async () => [] } },
    prismaAdmin: {
      student: { findMany: async () => [teacher], findUnique: async () => ({ demoAccount: null }) },
      studentClassEnrollment: {
        findMany: async () => [{ class: { status: "active", instructors: [{ instructor: teacher }] } }],
      },
    },
  },
});
mock.module("./logger", { namedExports: { logger: { debug: mock.fn(), info: mock.fn(), warn: mock.fn(), error: mock.fn() } } });
mock.module("./notifications", { namedExports: { sendNotificationWithCooldown: mockSendNotification } });
mock.module("./jobs", { namedExports: { enqueueJobWithCooldown: async () => null } });
mock.module("./email", { namedExports: { isEmailDeliveryConfigured: () => false } });

function alert(type: string): AlertDescriptor {
  return {
    alertKey: `${type}:student-1`,
    type,
    severity: "medium",
    title: `${type} title`,
    summary: `${type} summary`,
    sourceType: "test",
    sourceId: type,
  };
}

const ALERTS = [alert("orientation_item_incomplete"), alert("goal_resource_stale")];

let sync: typeof import("./advising-interventions").syncInterventionNotifications;
before(async () => {
  ({ syncInterventionNotifications: sync } = await import("./advising-interventions"));
});

beforeEach(() => {
  mockSendNotification.mock.resetCalls();
  mockSendNotification.mock.mockImplementation(async () => true);
});

async function run(orientationApproved: boolean): Promise<void> {
  await sync({
    studentId: "student-1",
    studentName: "Jane Doe",
    studentLabel: "S-001",
    studentEmail: null,
    orientationApproved,
    alerts: ALERTS,
    evidenceEntries: [],
    reviewQueue: [],
  });
}

const typesSentTo = (id: string) =>
  mockSendNotification.mock.calls.filter((call: any) => call.arguments[0] === id).map((call: any) => call.arguments[1].type);

describe("FS14: student nudges while orientation is locked", () => {
  it("sends a locked student only the nudges that open an open page", async () => {
    await run(false);
    assert.deepEqual(typesSentTo("student-1"), ["nudge.orientation_checklist"]);
  });

  it("sends an approved student every nudge, as before", async () => {
    await run(true);
    assert.deepEqual(typesSentTo("student-1").sort(), ["nudge.goal_stale", "nudge.orientation_checklist"]);
  });

  it("never filters the teacher nudges about the student", async () => {
    await run(false);
    const locked = typesSentTo("teacher-1");
    assert.ok(locked.length > 0, "the teacher is sent the nudges about the student");
    mockSendNotification.mock.resetCalls();
    await run(true);
    assert.deepEqual(locked, typesSentTo("teacher-1"));
  });
});
