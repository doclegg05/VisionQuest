/**
 * The demo closeout's guards for rows that are about somebody else (readiness
 * H10): records a marked account is on that describe a real person, signs that
 * the demo is still being used, and links the database would quietly blank.
 *
 * Every refusal here is found by reading only, so "changes nothing" is checked
 * two ways: the snapshot of every table is the same, and no statement wrote.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { REFUSALS, runDemoCloseout, type CloseoutOptions, type CloseoutOutcome, type RefusalCode } from "./closeout";
import { LOCAL, copyOf, scene, type FakeDb, type Scene } from "./closeout.fixtures";

const preview = (db: FakeDb, extra: Partial<CloseoutOptions> = {}): Promise<CloseoutOutcome> =>
  runDemoCloseout(db.client(), { apply: false, env: {}, local: LOCAL, ...extra });
const apply = (db: FakeDb, extra: Partial<CloseoutOptions> = {}): Promise<CloseoutOutcome> =>
  runDemoCloseout(db.client(), { apply: true, env: {}, local: LOCAL, expectAccounts: 2, ...extra });

const codes = (outcome: CloseoutOutcome): RefusalCode[] => outcome.refusals.map((entry) => entry.code);
const minutesBefore = (now: Date, minutes: number): Date => new Date(now.getTime() - minutes * 60_000);

function audit(db: FakeDb, id: string, columns: { actorId: string | null; targetType: string; targetId: string | null }): void {
  db.insert("AuditLog", { id, actorRole: "teacher", action: "teacher.student.view.student_detail", ...columns });
}

interface GuardCase {
  name: string;
  code: RefusalCode;
  count?: number;
  expectAccounts?: number;
  arrange: (staged: Scene) => void;
}

const ABOUT_OTHERS: readonly GuardCase[] = [
  {
    name: "the demo instructor opened a real student's record", code: "marked_account_on_records_about_others",
    arrange: ({ db, demo, real }) => audit(db, "audit-view", { actorId: demo.staffId, targetType: "student", targetId: real.studentId }),
  },
  {
    name: "a demo account acted on a real class", code: "marked_account_on_records_about_others",
    arrange: ({ db, demo, real }) => audit(db, "audit-class", { actorId: demo.staffId, targetType: "class", targetId: real.classId }),
  },
  {
    name: "the audit row's target type is written with a capital", code: "marked_account_on_records_about_others",
    arrange: ({ db, demo, real }) => audit(db, "audit-capital", { actorId: demo.studentId, targetType: "Student", targetId: real.studentId }),
  },
  {
    name: "a demo account ran a Sage operation on a real student", code: "marked_account_on_records_about_others",
    arrange: ({ db, demo, real }) => void copyOf(db, "SageOperation", "dm-", { actorId: demo.staffId, targetStudentId: real.studentId }),
  },
  {
    name: "a message to a demo account is on a real student's connection", code: "marked_account_on_records_about_others",
    arrange: ({ db, demo }) => void db.insert("OutboundMessage", {
      id: "message-on-real-connection", channel: "sms", toKind: "staff", toId: demo.staffId, templateKey: "t", body: "b", connectionId: "rl-Connection",
    }),
  },
  {
    name: "all three kinds of record are about real people at once", code: "marked_account_on_records_about_others", count: 3,
    arrange: ({ db, demo, real }) => {
      audit(db, "audit-view", { actorId: demo.staffId, targetType: "student", targetId: real.studentId });
      copyOf(db, "SageOperation", "dm-", { actorId: demo.staffId, targetStudentId: real.studentId });
      db.insert("OutboundMessage", { id: "m", channel: "sms", toKind: "staff", toId: demo.staffId, templateKey: "t", body: "b", connectionId: "rl-Connection" });
    },
  },
];

const BLANKED: readonly GuardCase[] = [
  {
    name: "a real student's goal has a demo goal as its parent", code: "kept_rows_would_be_blanked",
    arrange: ({ db }) => void copyOf(db, "Goal", "rl-", { parentId: "dm-Goal" }),
  },
  {
    name: "a real student's record names a demo application as its placement", code: "kept_rows_would_be_blanked",
    arrange: ({ db }) => {
      db.insert("Student", { id: "rl-second", studentId: "rl-second", displayName: "rl- Second", role: "student", demoAccount: null });
      copyOf(db, "SpokesRecord", "rl-", { studentId: "rl-second", placementApplicationId: "dm-Application" });
    },
  },
  {
    name: "a real student's task is tied to a demo appointment", code: "kept_rows_would_be_blanked",
    arrange: ({ db }) => void copyOf(db, "StudentTask", "rl-", { appointmentId: "dm-Appointment" }),
  },
  {
    name: "a real student's connection points at a demo consent record, appointment and application", code: "kept_rows_would_be_blanked", count: 3,
    arrange: ({ db }) => void copyOf(db, "Connection", "rl-", {
      consentRecordId: "dm-ConsentRecord", interviewAppointmentId: "dm-Appointment", applicationId: "dm-Application",
    }),
  },
  {
    name: "a real student saved a job listing of the demo class", code: "kept_rows_would_be_blanked",
    arrange: ({ db }) => void copyOf(db, "StudentSavedJob", "rl-", { jobListingId: "dm-JobListing", jobBrowseListingId: null }),
  },
  {
    name: "a shared employer record is owned by a demo account", code: "kept_rows_would_be_blanked",
    arrange: ({ db, demo }) => void copyOf(db, "Employer", "rl-", { relationshipOwnerId: demo.staffId }),
  },
];

describe("demo closeout guards", () => {
  for (const guard of [...ABOUT_OTHERS, ...BLANKED]) {
    it(`refuses and changes nothing when ${guard.name}`, async () => {
      const staged = await scene();
      guard.arrange(staged);
      const before = staged.db.snapshot();

      const outcome = await apply(staged.db, { expectAccounts: guard.expectAccounts ?? 2 });

      assert.equal(outcome.kind, "refused");
      assert.deepEqual(outcome.refusals.filter((entry) => entry.code === guard.code),
        [{ code: guard.code, sentence: REFUSALS[guard.code], count: guard.count ?? 1 }]);
      assert.equal(staged.db.snapshot(), before);
      assert.equal(staged.db.writes, 0);
    });
  }

  it("lists both guards in a preview", async () => {
    const staged = await scene();
    ABOUT_OTHERS[0].arrange(staged);
    BLANKED[0].arrange(staged);

    const outcome = await preview(staged.db);

    assert.equal(outcome.kind, "preview");
    assert.deepEqual(codes(outcome), ["marked_account_on_records_about_others", "kept_rows_would_be_blanked"]);
  });

  it("still deletes an audit row whose target is not a person or a class, such as an AI request on a demo chat", async () => {
    const { db, demo } = await scene();
    audit(db, "audit-ai", { actorId: demo.studentId, targetType: "ai_request", targetId: "dm-Conversation" });
    audit(db, "audit-ai-elsewhere", { actorId: demo.studentId, targetType: "ai_request", targetId: "a-conversation-id-the-plan-does-not-hold" });
    audit(db, "audit-no-target", { actorId: demo.staffId, targetType: "student", targetId: null });

    const outcome = await apply(db);

    assert.equal(outcome.kind, "applied");
    assert.deepEqual(db.rows("AuditLog").filter((row) => String(row.id).startsWith("audit-")), []);
  });

  it("still deletes the records that name only demo accounts and the demo class", async () => {
    const { db, demo } = await scene();
    audit(db, "audit-own-student", { actorId: demo.staffId, targetType: "student", targetId: demo.studentId });
    audit(db, "audit-own-class", { actorId: demo.staffId, targetType: "class", targetId: demo.classId });
    db.insert("OutboundMessage", { id: "message-own", channel: "sms", toKind: "student", toId: demo.studentId, templateKey: "t", body: "b", connectionId: "dm-Connection" });

    const outcome = await apply(db);

    assert.equal(outcome.kind, "applied");
    assert.deepEqual(db.rows("AuditLog").filter((row) => String(row.id).startsWith("audit-")), []);
    assert.deepEqual(db.rows("OutboundMessage").filter((row) => row.id === "message-own"), []);
    assert.deepEqual(db.rows("SageOperation").filter((row) => row.actorId === demo.staffId || row.targetStudentId === demo.studentId), []);
  });

  it("still deletes a real teacher's view of a demo student, and keeps that teacher's other audit rows", async () => {
    const { db, demo, real } = await scene();
    audit(db, "audit-real-on-demo", { actorId: real.staffId, targetType: "student", targetId: demo.studentId });
    audit(db, "audit-real-on-real", { actorId: real.staffId, targetType: "student", targetId: real.studentId });

    const outcome = await apply(db);

    assert.equal(outcome.kind, "applied");
    assert.deepEqual(db.rows("AuditLog").filter((row) => String(row.id).startsWith("audit-")).map((row) => row.id), ["audit-real-on-real"]);
  });
});

interface Activity {
  name: string;
  refused: boolean;
  expectAccounts?: number;
  arrange: (staged: Scene) => void;
}

const ACTIVITY: readonly Activity[] = [
  {
    name: "a marked account was created 10 minutes ago", refused: true, expectAccounts: 3,
    arrange: ({ db }) => void db.insert("Student", {
      id: "dm-new", studentId: "demo-new", displayName: "dm- New", role: "student", demoAccount: "student", createdAt: minutesBefore(db.now, 10),
    }),
  },
  {
    name: "a marked account sent a message 29 minutes ago", refused: true,
    arrange: ({ db }) => void copyOf(db, "Message", "dm-", { createdAt: minutesBefore(db.now, 29) }),
  },
  {
    name: "a marked account's conversation changed 5 minutes ago", refused: true,
    arrange: ({ db }) => void copyOf(db, "Conversation", "dm-", { updatedAt: minutesBefore(db.now, 5) }),
  },
  {
    name: "a marked account started a conversation 5 minutes ago", refused: true,
    arrange: ({ db }) => void copyOf(db, "Conversation", "dm-", { createdAt: minutesBefore(db.now, 5) }),
  },
  {
    name: "a marked account is the actor of an audit row from 1 minute ago", refused: true,
    arrange: ({ db, demo }) => void db.insert("AuditLog", {
      id: "audit-now", actorId: demo.staffId, action: "demo.instructor.entry", targetType: "demo", createdAt: minutesBefore(db.now, 1),
    }),
  },
  {
    name: "a marked account sent a message 31 minutes ago", refused: false,
    arrange: ({ db }) => void copyOf(db, "Message", "dm-", { createdAt: minutesBefore(db.now, 31) }),
  },
  {
    name: "only an unmarked account was active a minute ago", refused: false,
    arrange: ({ db, real }) => {
      copyOf(db, "Message", "rl-", { createdAt: minutesBefore(db.now, 1) });
      db.insert("AuditLog", { id: "audit-real-now", actorId: real.staffId, action: "teacher.login", targetType: "system", createdAt: minutesBefore(db.now, 1) });
    },
  },
];

describe("demo closeout and a demo that is still being used", () => {
  for (const activity of ACTIVITY) {
    it(activity.refused ? `refuses and changes nothing when ${activity.name}` : `does not refuse when ${activity.name}`, async () => {
      const staged = await scene();
      activity.arrange(staged);
      const before = staged.db.snapshot();

      const outcome = await apply(staged.db, { expectAccounts: activity.expectAccounts ?? 2 });

      if (!activity.refused) return void assert.equal(outcome.kind, "applied");
      assert.equal(outcome.kind, "refused");
      assert.deepEqual(outcome.refusals, [{ code: "demo_recently_active", sentence: REFUSALS.demo_recently_active, count: 1 }]);
      assert.equal(staged.db.snapshot(), before);
      assert.equal(staged.db.writes, 0);
    });
  }

  it("counts each sign once, so the count says how much is still going on", async () => {
    const staged = await scene();
    ACTIVITY[1].arrange(staged);
    ACTIVITY[4].arrange(staged);

    const outcome = await preview(staged.db);

    assert.deepEqual(outcome.refusals, [{ code: "demo_recently_active", sentence: REFUSALS.demo_recently_active, count: 2 }]);
  });

  it("measures the 30 minutes on the database server's clock, not this computer's", async () => {
    const future = await scene();
    future.db.now = new Date("2031-03-01T09:00:00.000Z");
    copyOf(future.db, "Message", "dm-", { createdAt: new Date("2031-03-01T08:45:00.000Z") });
    const past = await scene();
    past.db.now = new Date("2020-01-01T00:00:00.000Z");
    copyOf(past.db, "Message", "dm-", { createdAt: new Date("2019-12-31T23:00:00.000Z") });

    assert.deepEqual(codes(await preview(future.db)), ["demo_recently_active"]);
    assert.deepEqual(codes(await preview(past.db)), []);
  });
});
