import assert from "node:assert/strict";
import { before, describe, it, mock } from "node:test";
import { matchesWhere } from "../test-helpers";
import type { Actor, Resource } from "./policy";
import type { Action, RecordType } from "./vocabulary";

/**
 * Agreement between the permission table and the checks the app runs today,
 * without a database. Only `@/lib/auth` (the session) and `@/lib/db` (a fake
 * client that evaluates each real where clause over fixtures with
 * `matchesWhere`) are faked. The wrappers in api-error.ts and
 * coordinator-auth.ts, the scope helpers in classroom.ts and region.ts, and
 * hasPermission in rbac.ts are the production code.
 *
 * A route answers with the wrapper AND the helper it calls, so each case
 * wraps the helper in the wrapper its routes use and compares the status
 * with `can()` for the same inputs.
 */

const R1 = "region-1";
const R2 = "region-2";

type Session = { id: string; studentId: string; displayName: string; role: string };
const sessionOf = (id: string, role: string): Session => ({ id, studentId: id, displayName: id, role });

const SESSIONS = {
  teacher: sessionOf("teacher-1", "teacher"),
  otherTeacher: sessionOf("teacher-2", "teacher"),
  coordinator: sessionOf("coordinator-1", "coordinator"),
  programCoordinator: sessionOf("program-coordinator-1", "program_coordinator"),
  admin: sessionOf("admin-1", "admin"),
  cdc: sessionOf("cdc-1", "cdc"),
  student: sessionOf("student-a", "student"),
} as const;

interface ClassFixture {
  id: string;
  regionId: string | null;
  instructorIds: string[];
}

const CLASSES: ClassFixture[] = [
  { id: "class-a", regionId: R1, instructorIds: ["teacher-1"] },
  { id: "class-b", regionId: R2, instructorIds: ["teacher-2"] },
  { id: "class-n", regionId: null, instructorIds: ["teacher-1"] },
];

const REGION_COORDINATORS: Record<string, string[]> = { [R1]: ["coordinator-1"], [R2]: [] };

/** Student id, then each enrollment as [classId, status]. */
const STUDENTS: Array<[string, Array<[string, string]>]> = [
  ["student-a", [["class-a", "active"]]],
  ["student-b", [["class-b", "active"]]],
  ["student-n", [["class-n", "completed"]]],
  ["student-archived", [["class-a", "archived"]]],
  ["student-unenrolled", []],
];

function classRow(fixture: ClassFixture) {
  return {
    id: fixture.id,
    name: fixture.id,
    code: fixture.id,
    status: "active",
    instructors: fixture.instructorIds.map((instructorId) => ({ instructorId })),
    region: fixture.regionId
      ? { id: fixture.regionId, coordinators: REGION_COORDINATORS[fixture.regionId].map((coordinatorId) => ({ coordinatorId })) }
      : null,
  };
}

const classById = new Map(CLASSES.map((fixture) => [fixture.id, fixture]));

const studentRows = STUDENTS.map(([id, enrollments]) => ({
  id,
  studentId: id,
  displayName: id,
  role: "student",
  isActive: true,
  classEnrollments: enrollments.map(([classId, status]) => {
    const fixture = classById.get(classId);
    if (!fixture) throw new Error(`no class ${classId}`);
    return { classId, status, class: classRow(fixture) };
  }),
}));

/** Grants the migrations seed (baseline and 20261107100000). */
const COORDINATOR_PERMISSIONS = [
  "coordinator.dashboard.view",
  "coordinator.class.view.region",
  "coordinator.student.view.region",
  "coordinator.forms.export",
  "coordinator.grant.view",
  "coordinator.grant.edit",
  "coordinator.instructor.metrics.view",
];
const SEEDED_GRANTS: Record<string, string[]> = {
  coordinator: COORDINATOR_PERMISSIONS,
  program_coordinator: COORDINATOR_PERMISSIONS.filter((key) => key !== "coordinator.grant.edit"),
  admin: COORDINATOR_PERMISSIONS,
};

interface WhereArgs {
  where: Record<string, unknown>;
}

const fakePrisma = {
  student: { findFirst: async (args: WhereArgs) => studentRows.find((row) => matchesWhere(row, args.where)) ?? null },
  spokesClass: {
    findFirst: async (args: WhereArgs) => CLASSES.map(classRow).find((row) => matchesWhere(row, args.where)) ?? null,
  },
  region: { count: async (args: { where: { id: string } }) => [R1, R2].filter((id) => id === args.where.id).length },
  regionCoordinator: {
    findUnique: async (args: { where: { regionId_coordinatorId: { regionId: string; coordinatorId: string } } }) => {
      const { regionId, coordinatorId } = args.where.regionId_coordinatorId;
      return REGION_COORDINATORS[regionId]?.includes(coordinatorId) ? { regionId } : null;
    },
  },
};

const fakePrismaAdmin = {
  rolePermission: {
    findMany: async (args: { where: { role: { name: string } } }) =>
      (SEEDED_GRANTS[args.where.role.name] ?? []).map((key) => ({ permission: { key } })),
  },
};

let currentSession: Session | null = null;

type Handler = (req: Request) => Promise<Response>;
let api: typeof import("../api-error");
let coordinatorAuth: typeof import("../coordinator-auth");
let classroom: typeof import("../classroom");
let region: typeof import("../region");
let policy: typeof import("./policy");

before(async () => {
  const realAuth = await import("@/lib/auth");
  mock.module("@/lib/auth", { exports: { ...realAuth, getSession: async () => currentSession } });
  mock.module("@/lib/db", { namedExports: { prisma: fakePrisma, prismaAdmin: fakePrismaAdmin } });
  api = await import("../api-error");
  coordinatorAuth = await import("../coordinator-auth");
  classroom = await import("../classroom");
  region = await import("../region");
  policy = await import("./policy");
});

async function statusAs(session: Session, handler: Handler): Promise<number> {
  currentSession = session;
  const response = await handler(new Request("http://localhost/api/test"));
  return response.status;
}

/** Scope facts as the fixtures declare them, independent of the code under test. */
function actorFacts(session: Session): Actor {
  const everything = session.role === "admin" || session.role === "program_coordinator";
  const coordinated = Object.entries(REGION_COORDINATORS)
    .filter(([, ids]) => ids.includes(session.id))
    .map(([regionId]) => regionId);
  const managedClassIds = CLASSES.filter(
    (fixture) =>
      everything ||
      (session.role === "teacher" && fixture.instructorIds.includes(session.id)) ||
      (session.role === "coordinator" && fixture.regionId !== null && coordinated.includes(fixture.regionId)),
  ).map((fixture) => fixture.id);
  return {
    id: session.id,
    role: session.role,
    managedClassIds,
    managedRegionIds: everything ? [R1, R2] : coordinated,
  };
}

const NON_ARCHIVED = new Set(["active", "inactive", "completed", "withdrawn"]);

function studentResource(type: RecordType, studentId: string): Resource {
  const enrollments = (STUDENTS.find(([id]) => id === studentId)?.[1] ?? []).filter(([, status]) =>
    NON_ARCHIVED.has(status),
  );
  const classIds = enrollments.map(([classId]) => classId);
  const regionIds = classIds.flatMap((classId) => {
    const regionId = classById.get(classId)?.regionId;
    return regionId ? [regionId] : [];
  });
  return { type, ownerId: studentId, classIds, regionIds };
}

/**
 * Cells whose staff routes are withTeacherAuth plus assertStaffCanManageStudent
 * (src/app/api/teacher/students/[id]/** and its siblings).
 */
const STUDENT_SCOPED_CELLS: Array<[RecordType, Action[]]> = [
  ["studentWork", ["read", "create", "update", "delete", "approve", "export"]],
  ["studentAccount", ["read", "update", "delete"]],
  ["wellbeing", ["read"]],
  ["sageMemory", ["read", "update", "delete"]],
  ["caseNotes", ["read", "create"]],
  ["followUpQueue", ["read", "update"]],
];

describe("withTeacherAuth + assertStaffCanManageStudent agree with can()", () => {
  for (const [type, actions] of STUDENT_SCOPED_CELLS) {
    for (const session of Object.values(SESSIONS)) {
      for (const [studentId] of STUDENTS) {
        if (studentId === session.id) continue; // a student's own records go through own-only routes
        it(`${session.role} ${session.id} on ${studentId} (${type}: ${actions.join(", ")})`, async () => {
          const handler = api.withTeacherAuth(async (s: Session) => {
            await classroom.assertStaffCanManageStudent(s, studentId);
            return new Response("ok");
          });
          const allowed = (await statusAs(session, handler)) === 200;
          for (const action of actions) {
            assert.equal(
              policy.can(actorFacts(session), action, studentResource(type, studentId)),
              allowed,
              `${action}: route says ${allowed}`,
            );
          }
        });
      }
    }
  }
});

describe("withTeacherAuth + assertStaffCanManageClass agree with can()", () => {
  for (const session of Object.values(SESSIONS)) {
    for (const fixture of CLASSES) {
      it(`${session.role} ${session.id} on ${fixture.id} (classRoster: update, export)`, async () => {
        const handler = api.withTeacherAuth(async (s: Session) => {
          await classroom.assertStaffCanManageClass(s, fixture.id);
          return new Response("ok");
        });
        const allowed = (await statusAs(session, handler)) === 200;
        const resource: Resource = {
          type: "classRoster",
          ownerId: null,
          classIds: [fixture.id],
          regionIds: fixture.regionId ? [fixture.regionId] : [],
        };
        for (const action of ["update", "export"] as const) {
          assert.equal(policy.can(actorFacts(session), action, resource), allowed, action);
        }
      });
    }
  }
});

function regionHandler(permission: `coordinator.${string}`, regionId: string): Handler {
  return coordinatorAuth.withCoordinatorAuth(permission, async (s: Session) => {
    if (!(await region.coordinatorHasRegion(s, regionId))) throw api.forbidden();
    return new Response("ok");
  });
}

describe("withCoordinatorAuth + coordinatorHasRegion agree with can()", () => {
  for (const session of Object.values(SESSIONS)) {
    for (const regionId of [R1, R2]) {
      it(`${session.role} ${session.id} reads region reports for ${regionId}`, async () => {
        const allowed = (await statusAs(session, regionHandler("coordinator.dashboard.view", regionId))) === 200;
        const resource: Resource = { type: "regionReports", ownerId: null, classIds: [], regionIds: [regionId] };
        assert.equal(policy.can(actorFacts(session), "read", resource), allowed);
      });

      it(`${session.role} ${session.id} downloads monthly reports for ${regionId}`, async () => {
        const allowed = (await statusAs(session, regionHandler("coordinator.forms.export", regionId))) === 200;
        const resource: Resource = { type: "regionReports", ownerId: null, classIds: [], regionIds: [regionId] };
        assert.equal(policy.can(actorFacts(session), "export", resource), allowed);
      });
    }
  }

  it("the grant-goal route admits a regional coordinator, but the table says none (finding P2: RLS refuses)", async () => {
    const allowed = (await statusAs(SESSIONS.coordinator, regionHandler("coordinator.grant.edit", R1))) === 200;
    assert.equal(allowed, true, "the app layer lets the coordinator through");
    const resource: Resource = { type: "grantGoals", ownerId: null, classIds: [], regionIds: [R1] };
    assert.equal(policy.can(actorFacts(SESSIONS.coordinator), "create", resource), false);
  });

  it("RBAC keeps grant edits from a program coordinator, as the table says", async () => {
    const status = await statusAs(SESSIONS.programCoordinator, regionHandler("coordinator.grant.edit", R1));
    assert.equal(status, 403);
    const resource: Resource = { type: "grantGoals", ownerId: null, classIds: [], regionIds: [R1] };
    assert.equal(policy.can(actorFacts(SESSIONS.programCoordinator), "update", resource), false);
  });
});

describe("wrapper role gates agree with the table", () => {
  const ok = async (_session: Session, _req: Request) => new Response("ok");

  for (const session of Object.values(SESSIONS)) {
    it(`${session.role}: withAuth admits, as every role may read resources for everyone`, async () => {
      assert.equal(await statusAs(session, api.withAuth(ok)), 200);
      const resource: Resource = { type: "studentResources", ownerId: null, classIds: [], regionIds: [] };
      assert.equal(policy.can(actorFacts(session), "read", resource), true);
    });

    it(`${session.role}: withAdminAuth admits only where the audit log is readable`, async () => {
      const admitted = (await statusAs(session, api.withAdminAuth(ok))) === 200;
      const resource: Resource = { type: "auditLog", ownerId: null, classIds: [], regionIds: [] };
      assert.equal(policy.can(actorFacts(session), "read", resource), admitted);
    });

    it(`${session.role}: withTeacherAuth admits only where staff guides are readable`, async () => {
      const admitted = (await statusAs(session, api.withTeacherAuth(ok))) === 200;
      const resource: Resource = { type: "staffGuides", ownerId: null, classIds: [], regionIds: [] };
      assert.equal(policy.can(actorFacts(session), "read", resource), admitted);
    });
  }

  it("refuses a request with no session at every wrapper", async () => {
    currentSession = null;
    for (const wrapped of [api.withAuth(ok), api.withTeacherAuth(ok), api.withAdminAuth(ok)]) {
      assert.equal((await wrapped(new Request("http://localhost/api/test"))).status, 401);
    }
  });
});
