/**
 * POST /api/teacher/students/:id/orientation-approval (FS10 slice B).
 *
 * Runs the real withTeacherAuth, the real assertStaffCanManageStudent and the
 * real approval rule and award. Only the session read, the database and the
 * alert sync are faked. The fake database keeps rows in memory and answers
 * the unique key on OrientationApproval and ProgressionEvent the way Postgres
 * does, so a second call meets the first call's rows.
 */
import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { Prisma } from "@prisma/client";
import { mockAdminSession, mockRequest, mockStudentSession, mockTeacherSession } from "@/lib/test-helpers";
import type { Session } from "@/lib/api-error";
import { isDemoInstructorRequestAllowed } from "@/lib/demo/instructor-policy";

const STUDENT = "ckstudent00000000000000s1";
const OTHER_STUDENT = "ckstudent00000000000000s2";
const TEACHER = mockTeacherSession({ id: "ckteacher00000000000000t1" });
const OTHER_TEACHER = mockTeacherSession({ id: "ckteacher00000000000000t2" });
const ADMIN = mockAdminSession({ id: "ckadmin0000000000000000a1" });
const COORDINATOR: Session = { ...mockTeacherSession({ id: "ckcoord0000000000000000c1" }), role: "coordinator" };

interface StudentRow { id: string; role: string; instructors: string[]; activeWith: string[] }
interface ApprovalRow { studentId: string; approvedById: string | null; source: string; approvedAt: Date }

let currentSession: Session | null;
let students: StudentRow[];
let requiredItems: string[];
let progress: Array<{ itemId: string; completed: boolean; verificationStatus: string | null }>;
let approvals: ApprovalRow[];
let events: Array<{ studentId: string; eventType: string; sourceId: string; xp: number }>;
let progression: { state: string; version: number } | null;
let audits: Array<Record<string, unknown>>;
let order: string[];
let failProgressionWrite: boolean;
/** Every progression write meets a newer version, as when updateProgression gives up after its retries. */
let exhaustVersions: boolean;
/** Runs once, just before the first progression write lands: another request in between. */
let beforeFirstProgressionWrite: (() => Promise<void>) | null;
let auditFailsOnce: boolean;
let syncFails: boolean;
const loggedErrors: Array<Record<string, unknown>> = [];

function uniqueViolation(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" });
}

/** The fake answers the managed-student question by the teacher id the real clause names. */
function findManagedStudent({ where }: { where: { AND: Array<Record<string, unknown>> } }) {
  const [identifier, managed] = where.AND;
  const ids = (identifier.OR as Array<{ id?: string; studentId?: string }>).map((clause) => clause.id ?? clause.studentId);
  const row = students.find((s) => ids.includes(s.id) && s.role === "student");
  if (!row) return null;
  const scope = JSON.stringify(managed);
  const named = scope.match(/"instructorId":"([^"]+)"/);
  if (named && !row.instructors.includes(named[1])) return null;
  return { id: row.id, displayName: "A student", studentId: "login", role: row.role, isActive: true };
}

const db = {
  student: { findFirst: mock.fn(async (args: { where: { AND: Array<Record<string, unknown>> } }) => findManagedStudent(args)) },
  studentClassEnrollment: {
    findFirst: mock.fn(async ({ where }: { where: { studentId: string; class: { instructors: { some: { instructorId: string } } } } }) => {
      const row = students.find((s) => s.id === where.studentId);
      return row?.activeWith.includes(where.class.instructors.some.instructorId) ? { id: "enr" } : null;
    }),
  },
  orientationItem: { findMany: mock.fn(async () => requiredItems.map((id) => ({ id }))) },
  orientationProgress: {
    findMany: mock.fn(async () => progress.filter((p) => p.completed).map((p) => ({ itemId: p.itemId }))),
    count: mock.fn(async ({ where }: { where: { itemId: { in: string[] } } }) =>
      progress.filter((p) => where.itemId.in.includes(p.itemId) && p.verificationStatus === "pending").length),
  },
  orientationApproval: {
    create: mock.fn(async ({ data }: { data: Omit<ApprovalRow, "approvedAt"> & { approvedAt?: Date } }) => {
      order.push("approval.create");
      if (approvals.some((a) => a.studentId === data.studentId)) throw uniqueViolation();
      // The database sets the time; anything the caller passed is not used.
      const row = { studentId: data.studentId, approvedById: data.approvedById, source: data.source, approvedAt: new Date() };
      approvals.push(row);
      return { approvedAt: row.approvedAt, source: row.source, approvedById: row.approvedById };
    }),
    findUnique: mock.fn(async ({ where }: { where: { studentId: string } }) => {
      const row = approvals.find((a) => a.studentId === where.studentId);
      return row ? { approvedAt: row.approvedAt, source: row.source, approvedById: row.approvedById } : null;
    }),
  },
  progressionEvent: {
    create: mock.fn(async ({ data }: { data: { studentId: string; eventType: string; sourceId: string; xp: number } }) => {
      order.push("event.create");
      if (events.some((e) => e.studentId === data.studentId && e.eventType === data.eventType && e.sourceId === data.sourceId)) {
        throw uniqueViolation();
      }
      events.push(data);
      return { id: `event-${events.length}` };
    }),
    delete: mock.fn(async () => {
      events.pop();
      return {};
    }),
    deleteMany: mock.fn(async ({ where }: { where: { studentId: string; eventType: string; sourceId: string } }) => {
      const before = events.length;
      events = events.filter((e) => !(e.studentId === where.studentId && e.eventType === where.eventType && e.sourceId === where.sourceId));
      return { count: before - events.length };
    }),
  },
  progression: {
    findUnique: mock.fn(async () => (progression ? { ...progression } : null)),
    create: mock.fn(async ({ data }: { data: { state: string; version: number } }) => {
      progression = { state: data.state, version: data.version };
      return { ...progression };
    }),
    updateMany: mock.fn(async ({ where, data }: { where: { version: number }; data: { state: string; version: number } }) => {
      if (failProgressionWrite) throw new Error("progression store unavailable");
      if (beforeFirstProgressionWrite) {
        const other = beforeFirstProgressionWrite;
        beforeFirstProgressionWrite = null;
        await other();
      }
      if (exhaustVersions) return { count: 0 };
      if (!progression || progression.version !== where.version) return { count: 0 };
      order.push("progression.update");
      progression = { state: data.state, version: data.version };
      return { count: 1 };
    }),
  },
};

const invalidateSessionCache = mock.fn((id: string) => {
  order.push(`session.invalidate:${id === STUDENT ? "student" : "other"}`);
});
const syncStudentAlerts = mock.fn(async () => {
  order.push("sync");
  if (syncFails) throw new Error("alert sync failed");
});

let notifyFails = false;
const notified: Array<{ to: string; payload: Record<string, unknown> }> = [];
const sendNotification = mock.fn(async (to: string, payload: Record<string, unknown>) => {
  order.push("notify");
  if (notifyFails) throw new Error("notification store unavailable");
  notified.push({ to: to === STUDENT ? "student" : "other", payload });
});

mock.module("@/lib/auth", { namedExports: { getSession: async () => currentSession, invalidateSessionCache } });
mock.module("@/lib/notifications", { namedExports: { sendNotification } });
mock.module("@/lib/advising", { namedExports: { syncStudentAlerts } });
mock.module("@/lib/logger", {
  namedExports: {
    logger: {
      debug: () => undefined,
      info: () => undefined,
      warn: () => undefined,
      error: (_message: string, fields: Record<string, unknown>) => loggedErrors.push(fields),
    },
  },
});
mock.module("@/lib/db", {
  namedExports: {
    prisma: db,
    prismaAdmin: {
      auditLog: {
        create: mock.fn(async ({ data }: { data: Record<string, unknown> }) => {
          if (auditFailsOnce) {
            auditFailsOnce = false;
            throw new Error("audit store unavailable");
          }
          order.push("audit");
          audits.push(data);
          return data;
        }),
        findFirst: mock.fn(async ({ where }: { where: { action: string; targetId: string } }) => {
          const row = audits.find((a) => a.action === where.action && a.targetId === where.targetId);
          return row ? { id: "audit-1" } : null;
        }),
      },
    },
  },
});

let route: Awaited<typeof import("./route")>;
before(async () => {
  route = await import("./route");
});

beforeEach(() => {
  currentSession = TEACHER;
  students = [
    { id: STUDENT, role: "student", instructors: [TEACHER.id], activeWith: [TEACHER.id] },
    { id: OTHER_STUDENT, role: "student", instructors: [TEACHER.id], activeWith: [] },
  ];
  requiredItems = ["item-a", "item-b"];
  progress = [
    { itemId: "item-a", completed: true, verificationStatus: null },
    { itemId: "item-b", completed: true, verificationStatus: "verified" },
  ];
  approvals = [];
  events = [];
  progression = { state: JSON.stringify({ xp: 10, orientationComplete: false, achievements: [] }), version: 3 };
  audits = [];
  order = [];
  failProgressionWrite = false;
  exhaustVersions = false;
  beforeFirstProgressionWrite = null;
  auditFailsOnce = false;
  syncFails = false;
  notifyFails = false;
  notified.length = 0;
  loggedErrors.length = 0;
  invalidateSessionCache.mock.resetCalls();
  syncStudentAlerts.mock.resetCalls();
});

async function approve(id = STUDENT, body?: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const req = mockRequest(`/api/teacher/students/${id}/orientation-approval`, { method: "POST", body });
  const res = await route.POST(req, { params: Promise.resolve({ id }) });
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

const NOT_FINISHED = "The approval is saved, but the student's progress did not update. Try again to finish it.";

function savedState(): { xp: number; orientationComplete: boolean; achievements: string[] } {
  assert.ok(progression);
  return JSON.parse(progression.state);
}

function nothingWritten(): void {
  assert.equal(approvals.length, 0);
  assert.equal(events.length, 0);
  assert.equal(audits.length, 0);
  assert.equal(invalidateSessionCache.mock.callCount(), 0);
  assert.equal(savedState().orientationComplete, false);
}

describe("POST /api/teacher/students/:id/orientation-approval: who may approve", () => {
  it("refuses a request with no session", async () => {
    currentSession = null;
    assert.equal((await approve()).status, 401);
    nothingWritten();
  });

  it("refuses a student, including the student themself", async () => {
    currentSession = mockStudentSession({ id: STUDENT });
    assert.equal((await approve()).status, 403);
    nothingWritten();
  });

  it("refuses a coordinator", async () => {
    currentSession = COORDINATOR;
    assert.equal((await approve()).status, 403);
    nothingWritten();
  });

  it("refuses a teacher who does not manage the student", async () => {
    currentSession = OTHER_TEACHER;
    assert.equal((await approve()).status, 403);
    nothingWritten();
  });

  it("refuses a teacher whose student is not actively enrolled in their class", async () => {
    const res = await approve(OTHER_STUDENT);
    assert.equal(res.status, 403);
    assert.match(String(res.json.error), /class you teach/);
    nothingWritten();
  });

  it("refuses an id that is not a record id", async () => {
    assert.equal((await approve("not a cuid")).status, 400);
    nothingWritten();
  });

  it("is refused to the demo instructor by the proxy policy", () => {
    assert.equal(isDemoInstructorRequestAllowed("POST", `/api/teacher/students/${STUDENT}/orientation-approval`), false);
  });
});

describe("POST /api/teacher/students/:id/orientation-approval: the rule", () => {
  it("writes nothing while a required step is not done, and says why with counts", async () => {
    progress = [
      { itemId: "item-a", completed: false, verificationStatus: "pending" },
      { itemId: "item-b", completed: false, verificationStatus: null },
    ];
    const res = await approve();
    assert.equal(res.status, 409);
    assert.equal(res.json.error, "It is not ready yet. 1 step still needs your check. The student still has 1 step to finish.");
    nothingWritten();
  });

  it("approves, clears the session, audits, awards and syncs alerts, in that order", async () => {
    const res = await approve();
    assert.equal(res.status, 200);
    assert.equal(res.json.success, true);
    const data = res.json.data as { approval: { source: string; approvedAt: string }; alreadyApproved: boolean };
    assert.equal(data.approval.source, "instructor");
    assert.equal(data.alreadyApproved, false);

    assert.deepEqual(approvals.map((a) => [a.studentId, a.approvedById, a.source]), [[STUDENT, TEACHER.id, "instructor"]]);
    assert.deepEqual(order, ["approval.create", "session.invalidate:student", "audit", "event.create", "progression.update", "notify", "sync"]);
    assert.deepEqual(events, [{ studentId: STUDENT, eventType: "orientation_complete", sourceType: "orientation", sourceId: STUDENT, xp: 75, metadata: null }]);
    const state = savedState();
    assert.equal(state.orientationComplete, true);
    assert.equal(state.xp, 85);
    assert.ok(state.achievements.includes("orientation:complete"));
  });

  it("writes an audit row with ids and the actor's role only", async () => {
    await approve();
    assert.equal(audits.length, 1);
    assert.deepEqual(audits[0], {
      actorId: TEACHER.id,
      actorRole: "teacher",
      action: "teacher.orientation.approve",
      targetType: "student",
      targetId: STUDENT,
      summary: "Approved the student's orientation.",
      metadata: null,
    });
  });

  it("lets an admin approve any student, with no class check", async () => {
    currentSession = ADMIN;
    const res = await approve(OTHER_STUDENT);
    assert.equal(res.status, 200);
    assert.equal(approvals[0].approvedById, ADMIN.id);
  });

  it("returns the first approval on a second call and writes nothing new", async () => {
    const first = await approve();
    const audited = audits.length;
    order = [];
    const second = await approve();
    assert.equal(second.status, 200);
    const data = second.json.data as { approval: { approvedAt: string }; alreadyApproved: boolean };
    assert.equal(data.alreadyApproved, true);
    assert.equal(data.approval.approvedAt, (first.json.data as { approval: { approvedAt: string } }).approval.approvedAt);
    assert.equal(approvals.length, 1);
    assert.equal(events.length, 1);
    assert.equal(savedState().xp, 85, "no second award");
    assert.equal(audits.length, audited, "no second audit row");
  });

  it("repairs the milestone when the row exists but the award never landed", async () => {
    failProgressionWrite = true;
    const failed = await approve();
    assert.equal(failed.status, 500);
    assert.equal(failed.json.error, NOT_FINISHED);
    assert.equal(audits.length, 1, "the new approval has its audit row before the award");
    assert.equal(approvals.length, 1, "the row stays");
    assert.equal(events.length, 0, "the event was rolled back");
    assert.equal(savedState().orientationComplete, false, "never the flag without the row, and here not yet");

    failProgressionWrite = false;
    const retried = await approve();
    assert.equal(retried.status, 200);
    assert.equal((retried.json.data as { alreadyApproved: boolean }).alreadyApproved, true);
    assert.equal(events.length, 1);
    assert.equal(savedState().orientationComplete, true);
    assert.equal(savedState().xp, 85);
    assert.equal(audits.length, 1, "no second audit row");
  });

  it("answers a failure when the award gave up without saving, and a retry adds the points", async () => {
    exhaustVersions = true;
    const failed = await approve();
    assert.equal(failed.status, 500);
    assert.equal(failed.json.error, NOT_FINISHED);
    assert.equal(events.length, 0, "the unsaved award's event is removed so a retry awards in full");
    assert.equal(savedState().orientationComplete, false);

    exhaustVersions = false;
    const retried = await approve();
    assert.equal(retried.status, 200);
    assert.equal(savedState().orientationComplete, true);
    assert.equal(savedState().xp, 85);
  });

  it("keeps the 75 points when a second approval's repair lands first", async () => {
    // Request A has written the event and is about to save the points; request
    // B arrives, finds the event, and repairs the flag first. A's save then
    // meets a newer version, re-reads the state with the flag already set, and
    // must still add the points.
    beforeFirstProgressionWrite = async () => {
      const second = await approve();
      assert.equal(second.status, 200);
    };
    const first = await approve();
    assert.equal(first.status, 200);
    const state = savedState();
    assert.equal(state.orientationComplete, true);
    assert.equal(state.xp, 85, "the points were added once");
    assert.equal(events.length, 1);
  });

  it("finishes an existing approval even after a step was sent back", async () => {
    failProgressionWrite = true;
    assert.equal((await approve()).status, 500);
    failProgressionWrite = false;
    progress = [
      { itemId: "item-a", completed: true, verificationStatus: null },
      { itemId: "item-b", completed: false, verificationStatus: "declined" },
    ];
    const finished = await approve();
    assert.equal(finished.status, 200);
    assert.equal(savedState().orientationComplete, true);
  });

  it("writes the audit row on a repeat when the first one failed", async () => {
    auditFailsOnce = true;
    const failed = await approve();
    assert.equal(failed.status, 500);
    assert.equal(approvals.length, 1);
    assert.equal(audits.length, 0);

    const retried = await approve();
    assert.equal(retried.status, 200);
    assert.equal(audits.length, 1);
    assert.equal(audits[0]?.actorId, TEACHER.id);
    assert.equal(audits[0]?.actorRole, "teacher");
  });

  const FINISH_ROW = {
    actorId: ADMIN.id,
    actorRole: "admin",
    action: "teacher.orientation.approval_finish",
    targetType: "student",
    targetId: STUDENT,
    summary: "Finished an orientation approval that someone else made.",
    metadata: null,
  };

  it("writes a second audit row naming who finished someone else's approval", async () => {
    failProgressionWrite = true;
    assert.equal((await approve()).status, 500);
    failProgressionWrite = false;
    currentSession = ADMIN;
    assert.equal((await approve()).status, 200);
    assert.deepEqual(audits.map((a) => a.action), ["teacher.orientation.approve", "teacher.orientation.approval_finish"]);
    assert.deepEqual(audits[1], FINISH_ROW);
  });

  it("writes no finish row when the approval was already finished", async () => {
    await approve();
    currentSession = ADMIN;
    await approve();
    assert.deepEqual(audits.map((a) => a.action), ["teacher.orientation.approve"]);
  });

  it("names who finished an approval no person made (backfill, demo, seed)", async () => {
    approvals = [{ studentId: STUDENT, approvedById: null, source: "demo", approvedAt: new Date("2026-12-02T00:00:00Z") }];
    currentSession = ADMIN;
    assert.equal((await approve()).status, 200);
    assert.deepEqual(audits, [FINISH_ROW]);
  });

  it("answers success when only the finish row fails, and logs no student id", async () => {
    failProgressionWrite = true;
    await approve();
    failProgressionWrite = false;
    currentSession = ADMIN;
    auditFailsOnce = true;
    const res = await approve();
    assert.equal(res.status, 200, "the milestone is saved, so the approval is finished");
    assert.equal(savedState().orientationComplete, true);
    const logged = loggedErrors.find((entry) => entry.alert === "orientation_approval_finish_audit_failed");
    assert.ok(logged);
    assert.equal(JSON.stringify(logged).includes(STUDENT), false);
  });

  it("answers success when the alert sync fails after a committed approval, and logs no student id", async () => {
    syncFails = true;
    const res = await approve();
    assert.equal(res.status, 200);
    assert.equal((res.json.data as { alreadyApproved: boolean }).alreadyApproved, false);
    assert.equal(loggedErrors.length, 1);
    assert.equal(JSON.stringify(loggedErrors[0]).includes(STUDENT), false);
  });

  it("sets the flag without new points when the event exists and the flag was lost", async () => {
    approvals = [{ studentId: STUDENT, approvedById: TEACHER.id, source: "instructor", approvedAt: new Date("2026-12-01T10:00:00Z") }];
    events = [{ studentId: STUDENT, eventType: "orientation_complete", sourceId: STUDENT, xp: 75 }];
    const res = await approve();
    assert.equal(res.status, 200);
    const state = savedState();
    assert.equal(state.orientationComplete, true);
    assert.equal(state.xp, 10, "the points were counted when the event was written");
    assert.ok(state.achievements.includes("orientation:complete"));
  });

  it("ignores a time or a source in the body", async () => {
    const res = await approve(STUDENT, { approvedAt: "2020-01-01T00:00:00Z", source: "backfill", approvedById: OTHER_TEACHER.id });
    assert.equal(res.status, 200);
    const [row] = approvals;
    assert.equal(row.source, "instructor");
    assert.equal(row.approvedById, TEACHER.id);
    assert.ok(Date.now() - row.approvedAt.getTime() < 60_000);
    const create = db.orientationApproval.create.mock.calls.at(-1)?.arguments[0] as { data: Record<string, unknown> };
    assert.deepEqual(Object.keys(create.data).sort(), ["approvedById", "source", "studentId"]);
  });
});

// FS10 review: the student hears they are let in, in the app only.
describe("POST /api/teacher/students/:id/orientation-approval: the student's notification", () => {
  it("sends the student one in-app notification after the approval is finished", async () => {
    const res = await approve();
    assert.equal(res.status, 200);
    assert.deepEqual(notified, [
      {
        to: "student",
        payload: {
          type: "orientation_approved",
          title: "Your instructor approved your orientation. The rest of VisionQuest is open.",
        },
      },
    ]);
  });

  it("sends nothing again on a repeat call that finished nothing", async () => {
    await approve();
    notified.length = 0;
    await approve();
    assert.deepEqual(notified, []);
  });

  it("sends nothing when the approval did not finish", async () => {
    failProgressionWrite = true;
    const res = await approve();
    assert.equal(res.status, 500);
    assert.deepEqual(notified, []);
  });

  it("answers success when the notification fails, and logs no student id", async () => {
    notifyFails = true;
    const res = await approve();
    assert.equal(res.status, 200);
    assert.equal(savedState().orientationComplete, true);
    const logged = loggedErrors.find((fields) => fields.alert === "orientation_approval_notify_failed");
    assert.ok(logged, "the failure is logged");
    assert.doesNotMatch(JSON.stringify(logged), new RegExp(STUDENT));
  });
});
