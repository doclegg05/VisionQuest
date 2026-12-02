/**
 * Row-level security agrees with the permission table (RH1).
 *
 * For each role and record type, reads the record type's probe table under
 * that role's RLS context (and, for six record types, tries an update) and
 * asserts the database answers what `rlsScopeFor` says: the table's scope,
 * or the recorded divergence in `rls-divergence.ts` where the route and the
 * database disagree today.
 *
 * Opt-in like rls.test.ts: set PERMISSION_TABLE_RLS_TEST=true and point
 * DATABASE_URL at a migrated, non-production Postgres. Without both, the file
 * registers one passing placeholder and touches no database.
 *
 *   PERMISSION_TABLE_RLS_TEST=true DATABASE_URL=postgres://...test... \
 *     node --import tsx --test src/lib/permissions/permission-table-rls.db.test.ts
 *
 * Region reports are computed, not stored, so they have no probe.
 */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient, type Prisma } from "@prisma/client";
import { rlsRoleFor } from "../rls-headers";
import { scopeAllows, type Actor, type Resource } from "./policy";
import { rlsScopeFor } from "./rls-divergence";
import { ROLES, isRecordType, type Action, type RecordType, type Role } from "./vocabulary";

type Tx = Prisma.TransactionClient;

/** Every probe row's text field holds this, so a probe update writes the value already there. */
const PROBE_TEXT = "permission probe";

/** Record types seeded once per student (inside and outside the scope). */
const STUDENT_ROW_TYPES: RecordType[] = [
  "studentWork", "studentAccount", "chatList", "chatTranscript",
  "wellbeing", "sageMemory", "caseNotes", "followUpQueue",
];

const SHOULD_RUN = process.env.PERMISSION_TABLE_RLS_TEST === "true" && !!process.env.DATABASE_URL;

interface Fixtures {
  regionIn: string;
  regionOut: string;
  classIn: string;
  classOut: string;
  users: Record<Role, string>;
  otherTeacher: string;
  studentOut: string;
  /** Probe row ids per record type: [inside, outside] or a single program-wide row. */
  rows: Partial<Record<RecordType, string[]>>;
  resources: Map<string, Resource>;
}

function asRoleOn(db: PrismaClient) {
  return function asRole<T>(role: Role, userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    const rlsRole = rlsRoleFor(role);
    return db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL ROLE vq_app`);
      await tx.$executeRawUnsafe(`SELECT set_config('app.current_user_id', $1, true)`, userId);
      await tx.$executeRawUnsafe(`SELECT set_config('app.current_role', $1, true)`, rlsRole);
      await tx.$executeRawUnsafe(
        `SELECT set_config('app.current_student_id', $1, true)`,
        rlsRole === "student" ? userId : "",
      );
      return fn(tx);
    });
  };
}

type ReadProbe = (tx: Tx, ids: string[]) => Promise<Array<{ id: string }>>;
type UpdateProbe = (tx: Tx, id: string) => Promise<{ count: number }>;

/** Reads each probe table under RLS and returns the ids it can see among `ids`. */
const READ_PROBES = {
  studentWork: (tx, ids) => tx.goal.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  studentAccount: (tx, ids) => tx.student.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  chatList: (tx, ids) => tx.conversation.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  chatTranscript: (tx, ids) => tx.message.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  wellbeing: (tx, ids) => tx.moodEntry.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  sageMemory: (tx, ids) => tx.sageMemory.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  caseNotes: (tx, ids) => tx.caseNote.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  followUpQueue: (tx, ids) => tx.studentAlert.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  classRoster: (tx, ids) => tx.studentClassEnrollment.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  grantGoals: (tx, ids) => tx.grantGoal.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  staffGuides: (tx, ids) => tx.programDocument.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  studentResources: (tx, ids) => tx.programDocument.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  programSetup: (tx, ids) => tx.careerEvent.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  curriculumTemplates: (tx, ids) => tx.orientationItem.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  aiSettings: (tx, ids) => tx.systemConfig.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  auditLog: (tx, ids) => tx.auditLog.findMany({ where: { id: { in: ids } }, select: { id: true } }),
  staffInvites: (tx, ids) => tx.staffInvite.findMany({ where: { id: { in: ids } }, select: { id: true } }),
} satisfies Record<Exclude<RecordType, "regionReports">, ReadProbe>;

const READ_PROBE_LIST: Array<[RecordType, ReadProbe]> = Object.entries(READ_PROBES).flatMap(([type, probe]) =>
  isRecordType(type) ? [[type, probe]] : [],
);

/** Harmless updates (a field set to its current value); the count is how many rows RLS let through. */
const UPDATE_PROBES: Array<[RecordType, UpdateProbe]> = [
  ["studentWork", (tx, id) => tx.goal.updateMany({ where: { id }, data: { content: PROBE_TEXT } })],
  ["studentAccount", (tx, id) => tx.student.updateMany({ where: { id }, data: { displayName: PROBE_TEXT } })],
  ["caseNotes", (tx, id) => tx.caseNote.updateMany({ where: { id }, data: { body: PROBE_TEXT } })],
  ["grantGoals", (tx, id) => tx.grantGoal.updateMany({ where: { id }, data: { targetValue: 10 } })],
  ["programSetup", (tx, id) => tx.careerEvent.updateMany({ where: { id }, data: { title: PROBE_TEXT } })],
  ["curriculumTemplates", (tx, id) => tx.orientationItem.updateMany({ where: { id }, data: { label: PROBE_TEXT } })],
];

function isRlsRefusal(error: unknown): boolean {
  const text = String(error instanceof Error ? error.message : error);
  return text.includes("row-level security") || text.includes("42501");
}

if (!SHOULD_RUN) {
  describe("permission table vs RLS (integration) - SKIPPED", () => {
    it("requires PERMISSION_TABLE_RLS_TEST=true and DATABASE_URL pointing at a test DB", () => {
      assert.ok(true);
    });
  });
} else {
  describe("permission table vs RLS (integration)", () => {
    const db = new PrismaClient();
    const asRole = asRoleOn(db);
    const suffix = `permtable-${Date.now()}`;
    const fx: Fixtures = {
      regionIn: "",
      regionOut: "",
      classIn: "",
      classOut: "",
      users: { student: "", teacher: "", admin: "", coordinator: "", program_coordinator: "", cdc: "" },
      otherTeacher: "",
      studentOut: "",
      rows: {},
      resources: new Map(),
    };

    const createUser = async (key: string, role: string) =>
      (await db.student.create({
        data: { studentId: `${key}-${suffix}`, displayName: PROBE_TEXT, role, passwordHash: "x" },
        select: { id: true },
      })).id;

    /** Seeds one student-owned row per record type for `studentId`, returning ids by type. */
    async function seedStudentRows(studentId: string, author: string): Promise<Partial<Record<RecordType, string>>> {
      const goal = await db.goal.create({ data: { studentId, level: "daily", content: PROBE_TEXT } });
      const conversation = await db.conversation.create({
        data: { studentId, module: "goal", stage: "discovery", summary: "summary" },
      });
      const message = await db.message.create({
        data: { conversationId: conversation.id, studentId, role: "user", content: "hi" },
      });
      const mood = await db.moodEntry.create({ data: { studentId, score: 5, source: "chat", context: "x" } });
      const memory = await db.sageMemory.create({
        data: {
          subjectType: "student", subjectId: studentId, kind: "semantic", content: "x",
          category: "other", sourceType: "conversation", sourceHash: `${studentId}-${suffix}`,
        },
      });
      const note = await db.caseNote.create({ data: { studentId, authorId: author, body: PROBE_TEXT } });
      const alert = await db.studentAlert.create({
        data: { studentId, alertKey: `alert-${studentId}-${suffix}`, type: "wellbeing_concern", title: "x", summary: "x" },
      });
      return {
        studentWork: goal.id,
        studentAccount: studentId,
        chatList: conversation.id,
        chatTranscript: message.id,
        wellbeing: mood.id,
        sageMemory: memory.id,
        caseNotes: note.id,
        followUpQueue: alert.id,
      };
    }

    function addStudentResources(rows: Partial<Record<RecordType, string>>, studentId: string, classId: string, regionId: string, author: string) {
      for (const [type, id] of Object.entries(rows)) {
        const ownerId = type === "caseNotes" ? author : studentId;
        fx.resources.set(id, { type, ownerId, classIds: [classId], regionIds: [regionId] });
      }
    }

    before(async () => {
      fx.regionIn = (await db.region.create({ data: { name: `In ${suffix}`, code: `IN-${suffix}` } })).id;
      fx.regionOut = (await db.region.create({ data: { name: `Out ${suffix}`, code: `OUT-${suffix}` } })).id;
      fx.classIn = (await db.spokesClass.create({ data: { name: `In ${suffix}`, code: `CIN-${suffix}`, regionId: fx.regionIn } })).id;
      fx.classOut = (await db.spokesClass.create({ data: { name: `Out ${suffix}`, code: `COUT-${suffix}`, regionId: fx.regionOut } })).id;
      for (const role of ROLES) fx.users[role] = await createUser(role, role);
      fx.otherTeacher = await createUser("teacher-out", "teacher");
      fx.studentOut = await createUser("student-out", "student");

      await db.spokesClassInstructor.createMany({
        data: [
          { classId: fx.classIn, instructorId: fx.users.teacher },
          { classId: fx.classOut, instructorId: fx.otherTeacher },
        ],
      });
      await db.regionCoordinator.create({ data: { regionId: fx.regionIn, coordinatorId: fx.users.coordinator } });
      const enrollIn = await db.studentClassEnrollment.create({
        data: { classId: fx.classIn, studentId: fx.users.student, status: "active" },
      });
      const enrollOut = await db.studentClassEnrollment.create({
        data: { classId: fx.classOut, studentId: fx.studentOut, status: "active" },
      });

      // Case notes are written by the admin, so a teacher's "own notes" scope does not reach them.
      const author = fx.users.admin;
      const inRows = await seedStudentRows(fx.users.student, author);
      const outRows = await seedStudentRows(fx.studentOut, author);
      addStudentResources(inRows, fx.users.student, fx.classIn, fx.regionIn, author);
      addStudentResources(outRows, fx.studentOut, fx.classOut, fx.regionOut, author);
      for (const type of STUDENT_ROW_TYPES) {
        const inId = inRows[type];
        const outId = outRows[type];
        if (inId && outId) fx.rows[type] = [inId, outId];
      }
      fx.rows.classRoster = [enrollIn.id, enrollOut.id];
      fx.resources.set(enrollIn.id, { type: "classRoster", ownerId: fx.users.student, classIds: [fx.classIn], regionIds: [fx.regionIn] });
      fx.resources.set(enrollOut.id, { type: "classRoster", ownerId: fx.studentOut, classIds: [fx.classOut], regionIds: [fx.regionOut] });

      const period = { periodStart: new Date("2026-07-01T00:00:00Z"), periodEnd: new Date("2027-06-30T00:00:00Z") };
      const goalIn = await db.grantGoal.create({
        data: { regionId: fx.regionIn, programType: "spokes", metric: "placements", targetValue: 10, ...period },
      });
      const goalOut = await db.grantGoal.create({
        data: { regionId: fx.regionOut, programType: "spokes", metric: "placements", targetValue: 10, ...period },
      });
      fx.rows.grantGoals = [goalIn.id, goalOut.id];
      fx.resources.set(goalIn.id, { type: "grantGoals", ownerId: null, classIds: [], regionIds: [fx.regionIn] });
      fx.resources.set(goalOut.id, { type: "grantGoals", ownerId: null, classIds: [], regionIds: [fx.regionOut] });

      const programRow = (type: RecordType, id: string, ownerId: string | null = null, regionIds: string[] = []) => {
        fx.rows[type] = [id];
        fx.resources.set(id, { type, ownerId, classIds: [], regionIds });
      };
      programRow("staffGuides", (await db.programDocument.create({
        data: { title: "staff", storageKey: `staff-${suffix}`, category: "ORIENTATION", audience: "TEACHER" },
      })).id);
      programRow("studentResources", (await db.programDocument.create({
        data: { title: "everyone", storageKey: `both-${suffix}`, category: "ORIENTATION", audience: "BOTH" },
      })).id);
      programRow("programSetup", (await db.careerEvent.create({
        data: { title: PROBE_TEXT, startsAt: new Date("2027-01-01T15:00:00Z"), endsAt: new Date("2027-01-01T16:00:00Z") },
      })).id);
      programRow("curriculumTemplates", (await db.orientationItem.create({ data: { label: PROBE_TEXT } })).id);
      programRow("aiSettings", (await db.systemConfig.create({ data: { key: `perm-${suffix}`, value: "x" } })).id);
      programRow("auditLog", (await db.auditLog.create({
        data: {
          actorId: fx.users.admin, actorRole: "admin", action: "permission_table.fixture",
          targetType: "PermissionTableFixture", targetId: suffix, summary: "fixture",
        },
      })).id);
      programRow("staffInvites", (await db.staffInvite.create({
        data: {
          email: `invite-${suffix}@example.test`, role: "teacher", regionId: fx.regionIn,
          invitedById: fx.users.admin, tokenHash: `hash-${suffix}`,
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      })).id, fx.users.admin, [fx.regionIn]);
    });

    after(async () => {
      const userIds = [...Object.values(fx.users), fx.otherTeacher, fx.studentOut].filter(Boolean);
      await db.staffInvite.deleteMany({ where: { tokenHash: `hash-${suffix}` } });
      await db.auditLog.deleteMany({ where: { targetId: suffix } });
      await db.systemConfig.deleteMany({ where: { key: `perm-${suffix}` } });
      await db.orientationItem.deleteMany({ where: { id: { in: fx.rows.curriculumTemplates ?? [] } } });
      await db.careerEvent.deleteMany({ where: { id: { in: fx.rows.programSetup ?? [] } } });
      await db.programDocument.deleteMany({ where: { storageKey: { in: [`staff-${suffix}`, `both-${suffix}`] } } });
      await db.grantGoal.deleteMany({ where: { id: { in: fx.rows.grantGoals ?? [] } } });
      await db.sageMemory.deleteMany({ where: { subjectId: { in: userIds } } });
      await db.spokesClass.deleteMany({ where: { id: { in: [fx.classIn, fx.classOut] } } });
      await db.student.deleteMany({ where: { id: { in: userIds } } });
      await db.region.deleteMany({ where: { id: { in: [fx.regionIn, fx.regionOut] } } });
      await db.$disconnect();
    });

    /** The actor's scope facts, as the fixtures declare them. */
    function actorFor(role: Role): Actor {
      const everything = role === "admin" || role === "program_coordinator";
      return {
        id: fx.users[role],
        role,
        managedClassIds: everything ? [fx.classIn, fx.classOut] : role === "teacher" || role === "coordinator" ? [fx.classIn] : [],
        managedRegionIds: everything ? [fx.regionIn, fx.regionOut] : role === "coordinator" ? [fx.regionIn] : [],
      };
    }

    function expectedIds(role: Role, type: RecordType, action: Action, ids: string[]): string[] {
      const scope = rlsScopeFor(role, type, action);
      return ids.filter((id) => {
        const resource = fx.resources.get(id);
        if (!resource) throw new Error(`no resource for ${id}`);
        return scopeAllows(scope, actorFor(role), resource);
      });
    }

    for (const role of ROLES) {
      for (const [type, probe] of READ_PROBE_LIST) {
        it(`${role} reads ${type} as the table and its RLS divergences say`, async () => {
          const ids = fx.rows[type] ?? [];
          assert.ok(ids.length > 0, `no fixture rows for ${type}`);
          const seen = await asRole(role, fx.users[role], (tx) => probe(tx, ids));
          assert.deepEqual(
            seen.map((row) => row.id).sort(),
            expectedIds(role, type, "read", ids).sort(),
            `rls scope ${rlsScopeFor(role, type, "read")}`,
          );
        });
      }

      for (const [type, probe] of UPDATE_PROBES) {
        it(`${role} updates ${type} as the table and its RLS divergences say`, async () => {
          const ids = fx.rows[type] ?? [];
          const updated: string[] = [];
          for (const id of ids) {
            try {
              const { count } = await asRole(role, fx.users[role], (tx) => probe(tx, id));
              if (count > 0) updated.push(id);
            } catch (error) {
              if (!isRlsRefusal(error)) throw error;
            }
          }
          assert.deepEqual(updated.sort(), expectedIds(role, type, "update", ids).sort(), `rls scope ${rlsScopeFor(role, type, "update")}`);
        });
      }
    }
  });
}
