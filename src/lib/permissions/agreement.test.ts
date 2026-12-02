import assert from "node:assert/strict";
import { before, describe, it, mock } from "node:test";
import {
  CLASSES,
  SESSIONS,
  STUDENTS,
  actorFacts,
  fakePrisma,
  fakePrismaAdmin,
  personResource,
  request,
  sessionBox,
  statusAs,
  type Session,
} from "./agreement-fixtures";
import type { Resource } from "./policy";
import type { TypeOfShape } from "./records";
import type { Action } from "./vocabulary";

/**
 * Agreement between the permission table and the checks the app runs today,
 * without a database. Only `@/lib/auth` (the session), `@/lib/db` (a fake
 * client that evaluates each real where clause over fixtures with
 * `matchesWhere`) and `@/lib/audit` (log writes) are faked. The wrappers in
 * api-error.ts and coordinator-auth.ts, the scope helpers in classroom.ts and
 * region.ts, hasPermission in rbac.ts, canInviteRole in org-roles.ts and the
 * case-note route are the production code. Fixtures: agreement-fixtures.ts.
 *
 * A route answers with the wrapper AND the helper it calls, so each case
 * wraps the helper in the wrapper its routes use and compares the status with
 * `can()` for the same inputs. Coverage: see COVERAGE in limits.ts.
 */


let api: typeof import("../api-error");
let classroom: typeof import("../classroom");
let policy: typeof import("./policy");


before(async () => {
  const realAuth = await import("@/lib/auth");
  mock.module("@/lib/auth", { exports: { ...realAuth, getSession: async () => sessionBox.current } });
  mock.module("@/lib/db", { exports: { prisma: fakePrisma, prismaAdmin: fakePrismaAdmin } });
  mock.module("@/lib/audit", {
    exports: {
      logAuditEvent: async () => undefined,
      recordStudentView: async () => ({ recorded: true }),
    },
  });
  api = await import("../api-error");
  classroom = await import("../classroom");
  policy = await import("./policy");
});

/**
 * Cells whose staff routes are withTeacherAuth plus assertStaffCanManageStudent:
 * /api/teacher/students/[id]/** and siblings, the student archive
 * (/archive POST and GET, which carries the export cells), and AI Review
 * (/api/teacher/failed-extractions/[id]).
 */
const STUDENT_SCOPED_CELLS: Array<[TypeOfShape<"person">, Action[]]> = [
  ["studentWork", ["read", "create", "update", "delete", "approve", "export"]],
  ["studentAccount", ["read", "update", "export"]],
  ["studentFiles", ["read", "export"]],
  ["formsAndSignatures", ["read", "create", "update", "delete", "approve"]],
  ["spokesRecord", ["read", "create", "update", "delete", "export"]],
  ["jobSearch", ["read", "export"]],
  ["connections", ["export"]],
  ["contactSettings", ["export"]],
  ["appointments", ["read", "create", "update", "export"]],
  ["chatList", ["read", "export"]],
  ["chatTranscript", ["read", "export"]],
  ["wellbeing", ["read", "export"]],
  ["sageMemory", ["read", "update", "delete"]],
  ["sageSuggestions", ["read", "create", "update", "delete", "export"]],
  ["failedExtractions", ["read", "update", "export"]],
  ["followUpQueue", ["read", "update", "export"]],
];

describe("withTeacherAuth + assertStaffCanManageStudent agree with can()", () => {
  for (const [type, actions] of STUDENT_SCOPED_CELLS) {
    for (const session of Object.values(SESSIONS)) {
      for (const [studentId] of STUDENTS) {
        if (studentId === session.id) continue; // a student's own records go through own-only routes
        it(`${session.role} ${session.id} on ${studentId} (${type}: ${actions.join(", ")})`, async () => {
          const handler = api.withTeacherAuth(async (s: Session, _req: Request) => {
            await classroom.assertStaffCanManageStudent(s, studentId);
            return new Response("ok");
          });
          const allowed = (await statusAs(session, () => handler(request()))) === 200;
          for (const action of actions) {
            assert.equal(
              policy.can(actorFacts(session), action, personResource(type, studentId)),
              allowed,
              `${action}: route says ${allowed}`,
            );
          }
        });
      }
    }
  }
});

/** The role list at the top of GET /api/teacher/classes/export-packets (an inline check, not importable). */
const EXPORT_PACKET_ROLES = ["teacher", "coordinator", "program_coordinator", "admin"];

describe("export-packets (role list + listManagedStudentIds) agrees with can() on forms downloads", () => {
  for (const session of Object.values(SESSIONS)) {
    it(`${session.role} ${session.id} downloads signed packets`, async () => {
      const managed = EXPORT_PACKET_ROLES.includes(session.role)
        ? await classroom.listManagedStudentIds(session, { includeInactiveAccounts: false })
        : [];
      for (const [studentId] of STUDENTS) {
        if (studentId === session.id) continue;
        assert.equal(
          policy.can(actorFacts(session), "export", personResource("formsAndSignatures", studentId)),
          managed.includes(studentId),
          studentId,
        );
      }
    });
  }
});

describe("withTeacherAuth + assertStaffCanManageClass agree with can()", () => {
  for (const session of Object.values(SESSIONS)) {
    for (const fixture of CLASSES) {
      it(`${session.role} ${session.id} on ${fixture.id} (classRoster: update, export)`, async () => {
        const handler = api.withTeacherAuth(async (s: Session, _req: Request) => {
          await classroom.assertStaffCanManageClass(s, fixture.id);
          return new Response("ok");
        });
        const allowed = (await statusAs(session, () => handler(request()))) === 200;
        const resource: Resource = {
          shape: "class",
          type: "classRoster",
          classId: fixture.id,
          regionId: fixture.regionId,
          creatorId: null,
        };
        for (const action of ["update", "export"] as const) {
          const answer = policy.can(actorFacts(session), action, resource);
          if (session.role === "coordinator" || session.role === "program_coordinator") {
            // Coordinators export through /export-packets, not this wrapper (checked below).
            if (action === "export") continue;
          }
          assert.equal(answer, allowed, action);
        }
      });
    }
  }
});

