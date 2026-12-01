import test, { before, mock } from "node:test";
import assert from "node:assert/strict";
import { buildStudentStatusSignals } from "./student-status";

// ---------------------------------------------------------------------------
// listBookableAdvisors reads through ./db. The prisma stand-in below applies
// the `advisor` relation filter the way Postgres would (null means IS NULL),
// so an audience that forgets its demoAccount condition returns the wrong
// advisors and the test sees them.
//
// ./advising is imported only after the mock is registered.
// ---------------------------------------------------------------------------

type AdvisorPerson = {
  displayName: string;
  email: string | null;
  role: string;
  demoAccount: string | null;
};

const REAL_ADVISOR: AdvisorPerson = {
  displayName: "Ms. Legg",
  email: "legg@example.test",
  role: "teacher",
  demoAccount: null,
};
const DEMO_INSTRUCTOR: AdvisorPerson = {
  displayName: "Demo Instructor",
  email: null,
  role: "teacher",
  demoAccount: "instructor",
};

function availabilityBlock(id: string, advisorId: string, advisor: AdvisorPerson) {
  return {
    id,
    advisorId,
    weekday: 2,
    startMinutes: 10 * 60,
    endMinutes: 11 * 60,
    slotMinutes: 30,
    locationType: "virtual",
    locationLabel: "Zoom",
    meetingUrl: null,
    active: true,
    advisor,
  };
}

const AVAILABILITY_BLOCKS = [
  availabilityBlock("block-real", "adv-real", REAL_ADVISOR),
  availabilityBlock("block-demo", "adv-demo", DEMO_INSTRUCTOR),
];

type RelationFilter = Partial<Record<keyof AdvisorPerson, unknown>>;

function matchesRelation(person: AdvisorPerson, filter: RelationFilter | undefined): boolean {
  if (!filter) return true;
  return (Object.keys(filter) as Array<keyof AdvisorPerson>).every(
    (key) => person[key] === filter[key],
  );
}

type BlockQuery = { where: { active: boolean; advisor?: RelationFilter } };

const mockAvailabilityFindMany = mock.fn(async (args: BlockQuery) =>
  AVAILABILITY_BLOCKS.filter(
    (block) => block.active === args.where.active && matchesRelation(block.advisor, args.where.advisor),
  ),
);

mock.module("./db", {
  exports: {
    prisma: {
      advisorAvailability: { findMany: mockAvailabilityFindMany },
      appointment: { findMany: async () => [] },
    },
    prismaAdmin: {},
  },
});

type AdvisingModule = typeof import("./advising");
let buildBookableAdvisorSlots: AdvisingModule["buildBookableAdvisorSlots"];
let buildStudentAlertDescriptors: AdvisingModule["buildStudentAlertDescriptors"];
let listBookableAdvisors: AdvisingModule["listBookableAdvisors"];

before(async () => {
  ({ buildBookableAdvisorSlots, buildStudentAlertDescriptors, listBookableAdvisors } =
    await import("./advising"));
});

test("buildStudentAlertDescriptors creates overdue task alerts with escalating severity", () => {
  const now = new Date("2026-03-13T17:00:00.000Z");
  const alerts = buildStudentAlertDescriptors({
    now,
    tasks: [
      {
        id: "task-medium",
        title: "Check in with advisor",
        dueAt: new Date("2026-03-12T20:00:00.000Z"),
      },
      {
        id: "task-high",
        title: "Upload resume",
        dueAt: new Date("2026-03-10T14:00:00.000Z"),
      },
    ],
    appointments: [],
  });

  assert.equal(alerts.length, 2);
  assert.equal(alerts[0]?.type, "overdue_task");
  assert.equal(alerts[0]?.severity, "medium");
  assert.equal(alerts[1]?.severity, "high");
});

test("buildStudentAlertDescriptors creates follow-up alerts for past appointments", () => {
  const now = new Date("2026-03-13T17:00:00.000Z");
  const alerts = buildStudentAlertDescriptors({
    now,
    tasks: [],
    appointments: [
      {
        id: "apt-1",
        title: "Weekly coaching",
        startsAt: new Date("2026-03-13T14:00:00.000Z"),
        endsAt: new Date("2026-03-13T14:30:00.000Z"),
      },
    ],
  });

  assert.equal(alerts.length, 1);
  assert.equal(alerts[0]?.type, "missed_appointment");
  assert.equal(alerts[0]?.sourceId, "apt-1");
});

test("buildStudentAlertDescriptors adds inactivity and career momentum alerts", () => {
  const now = new Date("2026-03-13T17:00:00.000Z");
  const alerts = buildStudentAlertDescriptors({
    now,
    tasks: [],
    appointments: [],
    signals: {
      orientationStarted: false,
      orientationApprovedAt: null,
      studentId: "student-1",
      studentCreatedAt: new Date("2026-02-01T12:00:00.000Z"),
      lastActivityAt: new Date("2026-02-26T15:00:00.000Z"),
      applicationCount: 0,
      eventRegistrationCount: 0,
      certification: null,
      orientationComplete: true,
      birthDate: new Date("2000-05-12T00:00:00.000Z"),
    },
  });

  assert.deepEqual(
    alerts.map((alert) => alert.type),
    ["inactive_student_14", "career_inactive"]
  );
  assert.equal(alerts[0]?.alertKey, "inactive_student:student-1");
  assert.equal(alerts[1]?.severity, "medium");
});

test("buildStudentAlertDescriptors escalates inactivity stages at 30, 60, and 90 days", () => {
  const now = new Date("2026-04-15T17:00:00.000Z");

  const thirtyDayAlert = buildStudentAlertDescriptors({
    now,
    tasks: [],
    appointments: [],
    signals: {
      orientationStarted: false,
      orientationComplete: false,
      orientationApprovedAt: null,
      studentId: "student-30",
      studentCreatedAt: new Date("2026-01-01T12:00:00.000Z"),
      lastActivityAt: new Date("2026-03-15T12:00:00.000Z"),
      applicationCount: 1,
      eventRegistrationCount: 0,
      certification: null,
    },
  })[0];

  const sixtyDayAlert = buildStudentAlertDescriptors({
    now,
    tasks: [],
    appointments: [],
    signals: {
      orientationStarted: false,
      orientationComplete: false,
      orientationApprovedAt: null,
      studentId: "student-60",
      studentCreatedAt: new Date("2026-01-01T12:00:00.000Z"),
      lastActivityAt: new Date("2026-02-14T12:00:00.000Z"),
      applicationCount: 1,
      eventRegistrationCount: 0,
      certification: null,
    },
  })[0];

  const ninetyDayAlert = buildStudentAlertDescriptors({
    now,
    tasks: [],
    appointments: [],
    signals: {
      orientationStarted: false,
      orientationComplete: false,
      orientationApprovedAt: null,
      studentId: "student-90",
      studentCreatedAt: new Date("2025-12-01T12:00:00.000Z"),
      lastActivityAt: new Date("2026-01-01T12:00:00.000Z"),
      applicationCount: 1,
      eventRegistrationCount: 0,
      certification: null,
    },
  })[0];

  assert.equal(thirtyDayAlert?.type, "inactive_student_30");
  assert.equal(sixtyDayAlert?.type, "inactive_student_60");
  assert.equal(ninetyDayAlert?.type, "inactive_student_90");
  assert.match(ninetyDayAlert?.summary || "", /archive/i);
});

test("buildStudentAlertDescriptors flags certifications that have stalled", () => {
  const now = new Date("2026-03-13T17:00:00.000Z");
  const alerts = buildStudentAlertDescriptors({
    now,
    tasks: [],
    appointments: [],
    signals: {
      orientationStarted: false,
      orientationApprovedAt: null,
      studentId: "student-2",
      studentCreatedAt: new Date("2026-01-20T12:00:00.000Z"),
      lastActivityAt: new Date("2026-03-10T12:00:00.000Z"),
      applicationCount: 2,
      eventRegistrationCount: 1,
      orientationComplete: true,
      birthDate: new Date("2000-05-12T00:00:00.000Z"),
      certification: {
        status: "in_progress",
        startedAt: new Date("2026-02-01T12:00:00.000Z"),
        lastProgressAt: new Date("2026-02-10T12:00:00.000Z"),
        completedRequiredCount: 1,
        requiredCount: 5,
      },
    },
  });

  assert.equal(alerts.length, 1);
  assert.equal(alerts[0]?.type, "certification_stalled");
  assert.equal(alerts[0]?.severity, "high");
});

test("buildStudentAlertDescriptors flags missing and stale goal reliability states", () => {
  const now = new Date("2026-04-20T12:00:00.000Z");
  const alerts = buildStudentAlertDescriptors({
    now,
    tasks: [],
    appointments: [],
    signals: {
      orientationStarted: true,
      orientationApprovedAt: null,
      studentId: "student-goals",
      studentCreatedAt: new Date("2026-04-01T12:00:00.000Z"),
      lastActivityAt: new Date("2026-04-19T12:00:00.000Z"),
      applicationCount: 1,
      eventRegistrationCount: 1,
      orientationComplete: true,
      birthDate: new Date("2000-05-12T00:00:00.000Z"),
      certification: null,
      goals: [
        {
          id: "monthly-1",
          level: "monthly",
          status: "active",
          updatedAt: new Date("2026-04-01T12:00:00.000Z"),
          lastReviewedAt: new Date("2026-04-01T12:00:00.000Z"),
          confirmedAt: null,
        },
      ],
    },
  });

  assert.ok(alerts.some((alert) => alert.type === "goal_missing_confirmed"));
  assert.ok(alerts.some((alert) => alert.type === "goal_review_stale"));
});

test("buildStudentAlertDescriptors flags Sage-proposed goals awaiting confirmation for over a week", () => {
  const now = new Date("2026-04-20T12:00:00.000Z");
  const alerts = buildStudentAlertDescriptors({
    now,
    tasks: [],
    appointments: [],
    signals: {
      orientationStarted: true,
      orientationApprovedAt: null,
      studentId: "student-proposed",
      studentCreatedAt: new Date("2026-03-01T12:00:00.000Z"),
      lastActivityAt: new Date("2026-04-19T12:00:00.000Z"),
      applicationCount: 1,
      eventRegistrationCount: 1,
      orientationComplete: true,
      birthDate: new Date("2000-05-12T00:00:00.000Z"),
      certification: null,
      goals: [
        {
          // 8 days old → medium
          id: "proposed-medium",
          level: "monthly",
          status: "proposed",
          sourceMessageId: "msg-1",
          createdAt: new Date("2026-04-12T12:00:00.000Z"),
          updatedAt: new Date("2026-04-12T12:00:00.000Z"),
          lastReviewedAt: null,
          confirmedAt: null,
        },
        {
          // 15 days old → high
          id: "proposed-high",
          level: "bhag",
          status: "proposed",
          sourceMessageId: "msg-2",
          createdAt: new Date("2026-04-05T12:00:00.000Z"),
          updatedAt: new Date("2026-04-05T12:00:00.000Z"),
          lastReviewedAt: null,
          confirmedAt: null,
        },
        {
          // Fresh proposal → no alert yet
          id: "proposed-fresh",
          level: "weekly",
          status: "proposed",
          sourceMessageId: "msg-3",
          createdAt: new Date("2026-04-18T12:00:00.000Z"),
          updatedAt: new Date("2026-04-18T12:00:00.000Z"),
          lastReviewedAt: null,
          confirmedAt: null,
        },
        {
          // Student-created proposal (no source message) → not Sage's loop
          id: "proposed-manual",
          level: "monthly",
          status: "proposed",
          sourceMessageId: null,
          createdAt: new Date("2026-04-01T12:00:00.000Z"),
          updatedAt: new Date("2026-04-01T12:00:00.000Z"),
          lastReviewedAt: null,
          confirmedAt: null,
        },
      ],
    },
  });

  const unconfirmed = alerts.filter((alert) => alert.type === "goal_unconfirmed");
  assert.equal(unconfirmed.length, 2);
  assert.equal(
    unconfirmed.find((alert) => alert.sourceId === "proposed-medium")?.severity,
    "medium",
  );
  assert.equal(
    unconfirmed.find((alert) => alert.sourceId === "proposed-high")?.severity,
    "high",
  );
  assert.equal(unconfirmed[0]?.alertKey, `goal_unconfirmed:${unconfirmed[0]?.sourceId}`);
});

test("buildStudentAlertDescriptors flags missing monthly goal separately from confirmed direction", () => {
  const now = new Date("2026-04-20T12:00:00.000Z");
  const alerts = buildStudentAlertDescriptors({
    now,
    tasks: [],
    appointments: [],
    signals: {
      orientationStarted: true,
      orientationApprovedAt: null,
      studentId: "student-monthly",
      studentCreatedAt: new Date("2026-04-01T12:00:00.000Z"),
      lastActivityAt: new Date("2026-04-19T12:00:00.000Z"),
      applicationCount: 1,
      eventRegistrationCount: 1,
      orientationComplete: true,
      birthDate: new Date("2000-05-12T00:00:00.000Z"),
      certification: null,
      goals: [
        {
          id: "bhag-1",
          level: "bhag",
          status: "confirmed",
          updatedAt: new Date("2026-04-10T12:00:00.000Z"),
          lastReviewedAt: new Date("2026-04-10T12:00:00.000Z"),
          confirmedAt: new Date("2026-04-10T12:00:00.000Z"),
        },
      ],
    },
  });

  assert.ok(alerts.some((alert) => alert.type === "goal_missing_monthly"));
  assert.ok(!alerts.some((alert) => alert.type === "goal_missing_confirmed"));
});

test("buildStudentAlertDescriptors adds orientation follow-up alerts from shared student status", () => {
  const now = new Date("2026-03-13T17:00:00.000Z");
  const alerts = buildStudentAlertDescriptors({
    now,
    tasks: [],
    appointments: [],
    signals: {
      orientationStarted: false,
      orientationComplete: false,
      orientationApprovedAt: null,
      studentId: "student-3",
      studentCreatedAt: new Date("2026-03-01T12:00:00.000Z"),
      lastActivityAt: new Date("2026-03-12T12:00:00.000Z"),
      applicationCount: 0,
      eventRegistrationCount: 0,
      orientationStatus: buildStudentStatusSignals({
        formSubmissions: [
          {
            formId: "student-profile",
            status: "pending",
            updatedAt: "2026-03-09T12:00:00.000Z",
            reviewedAt: null,
            notes: null,
          },
          {
            formId: "rights-responsibilities",
            status: "rejected",
            updatedAt: "2026-03-10T12:00:00.000Z",
            reviewedAt: "2026-03-11T12:00:00.000Z",
            notes: "Please add initials",
          },
        ],
        orientationItems: [
          { id: "orientation-1", label: "Meet your instructor", required: true },
          { id: "orientation-2", label: "Review class expectations", required: true },
        ],
        orientationProgress: [],
      }),
      certification: null,
    },
  });

  assert.ok(alerts.some((alert) => alert.type === "orientation_form_missing"));
  assert.ok(alerts.some((alert) => alert.type === "orientation_form_pending_review"));
  assert.ok(alerts.some((alert) => alert.type === "orientation_form_revision_needed"));
  assert.ok(alerts.some((alert) => alert.type === "orientation_item_incomplete"));
});

test("buildBookableAdvisorSlots excludes booked slots and sorts the remainder", () => {
  const now = new Date("2026-03-16T08:00:00.000Z");
  const advisors = buildBookableAdvisorSlots({
    now,
    days: 3,
    minimumLeadMinutes: 0,
    maxSlotsPerAdvisor: 10,
    advisors: [
      {
        id: "block-1",
        advisorId: "teacher-1",
        advisorName: "Avery Coach",
        advisorEmail: "avery@example.com",
        weekday: 1,
        startMinutes: 9 * 60,
        endMinutes: 11 * 60,
        slotMinutes: 30,
        locationType: "virtual",
        locationLabel: "Zoom",
        meetingUrl: null,
        active: true,
      },
    ],
    appointments: [
      {
        advisorId: "teacher-1",
        startsAt: new Date("2026-03-16T09:30:00.000Z"),
        endsAt: new Date("2026-03-16T10:00:00.000Z"),
        status: "scheduled",
      },
    ],
  });

  assert.equal(advisors.length, 1);
  assert.equal(advisors[0]?.slots.length, 3);
  assert.deepEqual(
    advisors[0]?.slots.map((slot) => slot.startsAt),
    [
      "2026-03-16T09:00:00.000Z",
      "2026-03-16T10:00:00.000Z",
      "2026-03-16T10:30:00.000Z",
    ]
  );
});

test("buildBookableAdvisorSlots respects minimum lead time", () => {
  const now = new Date("2026-03-16T08:15:00.000Z");
  const advisors = buildBookableAdvisorSlots({
    now,
    days: 1,
    minimumLeadMinutes: 60,
    maxSlotsPerAdvisor: 10,
    advisors: [
      {
        id: "block-1",
        advisorId: "teacher-1",
        advisorName: "Avery Coach",
        advisorEmail: "avery@example.com",
        weekday: 1,
        startMinutes: 8 * 60,
        endMinutes: 11 * 60,
        slotMinutes: 30,
        locationType: "virtual",
        locationLabel: "Zoom",
        meetingUrl: null,
        active: true,
      },
    ],
    appointments: [],
  });

  assert.equal(advisors.length, 1);
  assert.deepEqual(
    advisors[0]?.slots.map((slot) => slot.startsAt),
    [
      "2026-03-16T09:30:00.000Z",
      "2026-03-16T10:00:00.000Z",
      "2026-03-16T10:30:00.000Z",
    ]
  );
});

// 2026-10-20 is a Tuesday (weekday 2), the day both fixture blocks open.
const BOOKING_NOW = new Date("2026-10-19T12:00:00.000Z");
const BOOKING_WINDOW = { now: BOOKING_NOW, days: 7, maxSlotsPerAdvisor: 10, minimumLeadMinutes: 0 };

test("listBookableAdvisors lists only the demo instructor for the demo audience", async () => {
  const advisors = await listBookableAdvisors({ ...BOOKING_WINDOW, audience: "demo" });

  assert.deepEqual(
    advisors.map((advisor) => advisor.advisorId),
    ["adv-demo"],
  );
  assert.equal(advisors[0]?.advisorName, "Demo Instructor");
  assert.ok((advisors[0]?.slots.length ?? 0) > 0, "the demo instructor has open slots");
});

test("listBookableAdvisors hides the demo instructor from the standard audience", async () => {
  const advisors = await listBookableAdvisors({ ...BOOKING_WINDOW, audience: "standard" });

  assert.deepEqual(
    advisors.map((advisor) => advisor.advisorId),
    ["adv-real"],
  );
});

test("listBookableAdvisors defaults to the standard audience", async () => {
  const advisors = await listBookableAdvisors(BOOKING_WINDOW);

  assert.deepEqual(
    advisors.map((advisor) => advisor.advisorId),
    ["adv-real"],
  );
});
