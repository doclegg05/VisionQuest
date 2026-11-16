import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { createInitialState } from "@/lib/progression/engine";

// The dashboard's slow signals (readiness, goal counts, discovery, overview
// records) are kept per student between requests. These cases pin the rules a
// cache of student data has to keep: one student's values never reach another,
// only the student's own session reads or fills their entry, an empty or
// failed read is never kept, and alerts, tasks and appointments are read from
// the database every time.

interface StudentRows {
  /** null models a student whose rows the read could not see. */
  xp: number | null;
  goals: { level: string; status: string; sourceMessageId: string | null; confirmedAt: Date | null }[];
  orientationDone: number;
  discovery: string | null;
  applications: number;
  alerts: string[];
  appointmentTitle: string | null;
  openTasks: number;
  savedJobs: number;
  educationPlan: string | null;
  enrolled: boolean;
}

const planned = (level: string) => ({ level, status: "active", sourceMessageId: null, confirmedAt: null });

function studentA(): StudentRows {
  return {
    xp: 120, goals: [planned("monthly"), planned("weekly")], orientationDone: 8, discovery: "complete",
    applications: 2, alerts: ["overdue_task"], appointmentTitle: "Advising with A", openTasks: 1, savedJobs: 1,
    educationPlan: "approved", enrolled: true,
  };
}
function studentB(): StudentRows {
  return {
    xp: 5, goals: [], orientationDone: 1, discovery: null,
    applications: 0, alerts: [], appointmentTitle: null, openTasks: 0, savedJobs: 0,
    educationPlan: null, enrolled: true,
  };
}

let students: Record<string, StudentRows>;
let queries: string[];
let failNext: string | null;

type ByStudent = { where: { studentId: string } };

function row(studentId: string): StudentRows | undefined {
  return students[studentId];
}
function note(name: string, studentId: string) {
  queries.push(`${name}:${studentId}`);
  if (failNext === name) { failNext = null; throw new Error("database offline"); }
}
const read = <T>(name: string, pick: (rows: StudentRows | undefined, where: ByStudent["where"]) => T) =>
  async ({ where }: ByStudent) => { note(name, where.studentId); return pick(row(where.studentId), where); };

mock.module("@/lib/db", {
  exports: {
    prisma: {
      progression: { findUnique: read("progression", (s) => (s?.xp == null ? null : { state: JSON.stringify({ ...createInitialState(), xp: s.xp, orientationComplete: true }) })) },
      orientationProgress: { count: read("orientationProgress", (s) => s?.orientationDone ?? 0) },
      orientationItem: {
        count: async () => { queries.push("orientationItem.count"); return 8; },
        findMany: async () => { queries.push("orientationItem.findMany"); return [{ id: "item-1", label: "Sign the attendance policy" }]; },
      },
      goal: {
        findMany: read("goal.findMany", (s) => s?.goals ?? []),
        count: read("goal.count", () => 0),
        findFirst: read("goal.findFirst", () => null),
      },
      certification: { count: read("certification.count", () => 0), findMany: read("certification.findMany", () => []) },
      certTemplate: { findMany: async () => { queries.push("certTemplate"); return [{ id: "tpl-1", certType: "ready-to-work", required: true, needsFile: false, needsVerify: true }]; } },
      portfolioItem: { count: read("portfolioItem", () => 0) },
      resumeData: { findUnique: read("resumeData", () => null) },
      publicCredentialPage: { findUnique: read("publicCredentialPage", () => null) },
      careerDiscovery: { findUnique: read("careerDiscovery", (s) => (s?.discovery ? { status: s.discovery } : null)) },
      message: { count: read("message", () => 0) },
      studentClassEnrollment: { findFirst: read("enrollment", (s) => (s?.enrolled ? { class: { requirements: [{ status: "required" }] } } : null)) },
      formSubmission: { findFirst: read("formSubmission", (s) => (s?.educationPlan ? { status: s.educationPlan } : null)) },
      // Live reads.
      application: { count: read("application", (s) => s?.applications ?? 0) },
      studentSavedJob: { count: read("studentSavedJob", (s) => s?.savedJobs ?? 0) },
      studentTask: { count: read("studentTask", (s) => s?.openTasks ?? 0) },
      studentAlert: { findMany: read("studentAlert", (s) => (s?.alerts ?? []).map((type) => ({ type }))) },
      appointment: { findFirst: read("appointment", (s) => (s?.appointmentTitle ? { id: "appt", title: s.appointmentTitle, startsAt: new Date("2026-12-01T15:00:00Z"), locationLabel: "Room 2" } : null)) },
    },
  },
});

let signals: typeof import("./student-signals");
let invalidation: typeof import("./invalidation");

before(async () => {
  signals = await import("./student-signals");
  invalidation = await import("./invalidation");
});

const session = (id: string, role = "student") => ({ id, studentId: id, displayName: id, role });
const A = session("stu-a");
const B = session("stu-b");

const LIVE_READS = ["studentAlert", "appointment", "studentTask", "studentSavedJob", "application"];
const issued = (name: string, studentId: string) => queries.filter((query) => query === `${name}:${studentId}`).length;

beforeEach(() => {
  students = { "stu-a": studentA(), "stu-b": studentB() };
  queries = [];
  failNext = null;
  invalidation.invalidateAllStudentDashboards();
  invalidation.invalidateGlobalRows();
});

describe("readStudentSignals", () => {
  it("reads a student's slow signals once and serves the next request from memory", async () => {
    const first = await signals.readStudentSignals(A);
    const read = queries.length;
    const second = await signals.readStudentSignals(A);

    assert.ok(read > 0);
    assert.equal(queries.length, read, "the second request read the database again");
    assert.deepEqual(second, first);
    assert.equal(first.readiness.state.xp, 120);
    assert.deepEqual(first.goals, { goalCount: 2, monthlyGoalCount: 1, sageProposedUnconfirmedGoalCount: 0, completedMilestoneCount: 0 });
    assert.equal(first.discovery.hasCompletedDiscovery, true);
  });

  it("never serves one student another student's signals", async () => {
    const a = await signals.readStudentSignals(A);
    const b = await signals.readStudentSignals(B);
    const aAgain = await signals.readStudentSignals(A);

    assert.equal(a.readiness.state.xp, 120);
    assert.equal(b.readiness.state.xp, 5);
    assert.equal(b.goals.goalCount, 0);
    assert.equal(b.discovery.hasCompletedDiscovery, false);
    assert.deepEqual(aAgain, a);
    assert.equal(issued("progression", "stu-a"), 1, "A's second request came from A's own entry");
    assert.equal(issued("progression", "stu-b"), 1);
  });

  it("clears only the student a write names", async () => {
    await signals.readStudentSignals(A);
    await signals.readStudentSignals(B);
    students["stu-a"] = { ...studentA(), goals: [] };
    students["stu-b"] = { ...studentB(), goals: [planned("monthly")] };

    invalidation.invalidateStudentDashboard("stu-a");

    assert.equal((await signals.readStudentSignals(A)).goals.goalCount, 0, "A's entry was cleared, so A sees the change");
    assert.equal((await signals.readStudentSignals(B)).goals.goalCount, 0, "B's entry was not cleared");
    assert.equal(issued("goal.findMany", "stu-b"), 1);
  });

  it("never keeps signals read without the student's rows, as a query that lost its RLS context returns", async () => {
    // Every student-scoped read comes back empty: no progression row, no goals, orientation at zero.
    students["stu-a"] = { ...studentA(), xp: null, goals: [], orientationDone: 0, discovery: null };
    const empty = await signals.readStudentSignals(A);
    assert.equal(empty.readiness.orientationProgress.completed, 0);

    // The next request sees the student's real rows. A kept empty answer would still say zero.
    students["stu-a"] = studentA();
    const real = await signals.readStudentSignals(A);

    assert.equal(real.readiness.orientationProgress.completed, 8);
    assert.equal(real.goals.goalCount, 2);
    assert.equal(issued("progression", "stu-a"), 2);
  });

  it("does not keep a failed read", async () => {
    failNext = "careerDiscovery";
    await assert.rejects(signals.readStudentSignals(A), /database offline/);

    assert.equal((await signals.readStudentSignals(A)).discovery.hasCompletedDiscovery, true);
  });

  it("neither reads from nor fills a cache for a staff session", async () => {
    const teacher = session("tch-1", "teacher");
    students["tch-1"] = studentA();
    await signals.readStudentSignals(teacher);
    await signals.readStudentSignals(teacher);

    assert.equal(issued("progression", "tch-1"), 2);
  });

  it("neither reads from nor fills a cache for a demo account, whose rows are reset outside the app client", async () => {
    const demo = { ...A, demoAccount: "student" as const };
    await signals.readStudentSignals(demo);
    await signals.readStudentSignals(demo);

    assert.equal(issued("progression", "stu-a"), 2);
    // And the real student with that id is not served what the demo session read.
    await signals.readStudentSignals(A);
    assert.equal(issued("progression", "stu-a"), 3);
  });
});

describe("readStudentSupport", () => {
  it("reads alerts, the next appointment, tasks, saved jobs and applications from the database on every request", async () => {
    await signals.readStudentSupport(A);
    for (const name of LIVE_READS) assert.equal(issued(name, "stu-a"), 1, `${name} on the first request`);

    await signals.readStudentSupport(A);
    await signals.readStudentSupport(A);
    for (const name of LIVE_READS) assert.equal(issued(name, "stu-a"), 3, `${name} must be read on every request`);
    assert.equal(issued("progression", "stu-a"), 1, "the slow signals came from memory");
  });

  it("shows a new alert and a new appointment on the very next request, with the slow signals still in memory", async () => {
    students["stu-a"] = { ...studentA(), alerts: [], appointmentTitle: null, openTasks: 0 };
    const before = await signals.readStudentSupport(A);
    assert.equal(before.alertCount, 0);
    assert.equal(before.appointment, null);

    students["stu-a"] = { ...studentA(), alerts: ["overdue_task", "missed_appointment"], appointmentTitle: "New meeting" };
    const after = await signals.readStudentSupport(A);

    assert.equal(after.alertCount, 2);
    assert.equal(after.appointment?.title, "New meeting");
    assert.equal(after.nextStep.steps.find((step) => step.key === "followUp")?.status, "blocked");
  });

  it("gives each student their own next step, alerts and appointment", async () => {
    const a = await signals.readStudentSupport(A);
    const b = await signals.readStudentSupport(B);

    assert.equal(a.alertCount, 1);
    assert.equal(b.alertCount, 0);
    assert.equal(a.appointment?.title, "Advising with A");
    assert.equal(b.appointment, null);
    assert.notEqual(a.nextStep.currentStepKey, b.nextStep.currentStepKey);
  });

  it("decides the same next step from memory as from the database", async () => {
    const fromDatabase = await signals.readStudentSupport(A);
    const fromMemory = await signals.readStudentSupport(A);

    assert.deepEqual(fromMemory.nextStep, fromDatabase.nextStep);
    assert.deepEqual(fromMemory.orientationItems, fromDatabase.orientationItems);
  });
});

describe("readStudentOverview", () => {
  it("keeps the slow records and reads the application count every time", async () => {
    const first = await signals.readStudentOverview(A);
    students["stu-a"] = { ...studentA(), applications: 5 };
    const second = await signals.readStudentOverview(A);

    assert.equal(first.outcomes[2].value, "2 applications recorded");
    assert.equal(second.outcomes[2].value, "5 applications recorded");
    assert.equal(issued("enrollment", "stu-a"), 1);
    assert.equal(issued("application", "stu-a"), 2);
  });

  it("never serves one student another student's records", async () => {
    const a = await signals.readStudentOverview(A);
    const b = await signals.readStudentOverview(B);

    assert.equal(a.outcomes[3].value, "Education & career plan on file");
    assert.equal(b.outcomes[3].value, "No education plan on file");
  });

  it("never keeps an overview with no student record in it", async () => {
    students["stu-a"] = { ...studentA(), enrolled: false, educationPlan: null };
    await signals.readStudentOverview(A);
    students["stu-a"] = studentA();

    assert.equal((await signals.readStudentOverview(A)).outcomes[3].value, "Education & career plan on file");
    assert.equal(issued("enrollment", "stu-a"), 2);
  });

  it("is cleared with the rest of the student's entry", async () => {
    await signals.readStudentOverview(A);
    students["stu-a"] = { ...studentA(), educationPlan: "pending" };
    invalidation.invalidateStudentDashboard("stu-a");

    assert.match((await signals.readStudentOverview(A)).outcomes[3].detail, /pending/);
  });
});
