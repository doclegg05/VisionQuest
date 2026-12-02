import assert from "node:assert/strict";
import { before, describe, it, mock } from "node:test";
import {
  NOTES,
  R1,
  R2,
  SESSIONS,
  actorFacts,
  fakePrisma,
  fakePrismaAdmin,
  personResource,
  request,
  sessionBox,
  statusAs,
  studentFacts,
  type Session,
} from "./agreement-fixtures";
import type { Resource } from "./policy";
import type { TypeOfShape } from "./records";
import { INVITED_ROLES } from "./vocabulary";

/**
 * Agreement, part 2: the case-note route, the coordinator region gate, staff
 * invites and the role gates of the plain wrappers. Same rules as
 * agreement.test.ts.
 */

let api: typeof import("../api-error");
let coordinatorAuth: typeof import("../coordinator-auth");
let region: typeof import("../region");
let orgRoles: typeof import("../org-roles");
let policy: typeof import("./policy");
let notes: { PATCH: NotesHandler; DELETE: NotesHandler };

type Handler = (req: Request) => Promise<Response>;
type NotesHandler = (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;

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
  coordinatorAuth = await import("../coordinator-auth");
  region = await import("../region");
  orgRoles = await import("../org-roles");
  policy = await import("./policy");
  notes = await import("@/app/api/teacher/students/[id]/notes/route");
});

describe("the case-note route agrees with can() (author AND manages the student)", () => {
  for (const session of Object.values(SESSIONS)) {
    for (const [noteId, studentId, authorId] of NOTES) {
      for (const [method, action] of [["PATCH", "update"], ["DELETE", "delete"]] as const) {
        it(`${session.role} ${session.id} ${method} ${noteId}`, async () => {
          const handler = method === "PATCH" ? notes.PATCH : notes.DELETE;
          const req = new Request(`http://localhost/api/teacher/students/${studentId}/notes`, {
            method,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ noteId, body: "edited" }),
          });
          const status = await statusAs(session, () => handler(req, { params: Promise.resolve({ id: studentId }) }));
          const resource: Resource = {
            shape: "authored-person",
            type: "caseNotes",
            subjectId: studentId,
            authorId,
            ...studentFacts(studentId),
          };
          assert.equal(policy.can(actorFacts(session), action, resource), status === 200, `route answered ${status}`);
        });
      }
    }
  }
});

function regionHandler(permission: `coordinator.${string}`, regionId: string): Handler {
  return coordinatorAuth.withCoordinatorAuth(permission, async (s: Session, _req: Request) => {
    if (!(await region.coordinatorHasRegion(s, regionId))) throw api.forbidden();
    return new Response("ok");
  });
}

describe("withCoordinatorAuth + coordinatorHasRegion agree with can()", () => {
  for (const session of Object.values(SESSIONS)) {
    for (const regionId of [R1, R2]) {
      const resource: Resource = { shape: "region", type: "regionReports", regionId };
      it(`${session.role} ${session.id} reads region reports for ${regionId}`, async () => {
        const allowed = (await statusAs(session, () => regionHandler("coordinator.dashboard.view", regionId)(request()))) === 200;
        assert.equal(policy.can(actorFacts(session), "read", resource), allowed);
      });

      it(`${session.role} ${session.id} downloads monthly reports for ${regionId}`, async () => {
        const allowed = (await statusAs(session, () => regionHandler("coordinator.forms.export", regionId)(request()))) === 200;
        assert.equal(policy.can(actorFacts(session), "export", resource), allowed);
      });
    }
  }

  it("the grant-goal route admits a regional coordinator, but the table says none (finding P2: RLS refuses)", async () => {
    const allowed = (await statusAs(SESSIONS.coordinator, () => regionHandler("coordinator.grant.edit", R1)(request()))) === 200;
    assert.equal(allowed, true, "the app layer lets the coordinator through");
    const resource: Resource = { shape: "region", type: "grantGoals", regionId: R1 };
    assert.equal(policy.can(actorFacts(SESSIONS.coordinator), "create", resource), false);
  });

  it("RBAC keeps grant edits from a program coordinator, as the table says", async () => {
    const status = await statusAs(SESSIONS.programCoordinator, () => regionHandler("coordinator.grant.edit", R1)(request()));
    assert.equal(status, 403);
    const resource: Resource = { shape: "region", type: "grantGoals", regionId: R1 };
    assert.equal(policy.can(actorFacts(SESSIONS.programCoordinator), "update", resource), false);
  });
});

describe("staff invites agree with canInviteRole and coordinatorHasRegion (assertMayInvite)", () => {
  for (const session of Object.values(SESSIONS)) {
    for (const invitedRole of INVITED_ROLES) {
      for (const regionId of [R1, R2]) {
        it(`${session.role} ${session.id} invites a ${invitedRole} to ${regionId}`, async () => {
          // assertInviterRole, then assertMayInvite: canInviteRole, then a region check when the role needs one.
          const inviter = ["admin", "program_coordinator", "coordinator"].includes(session.role);
          const regionForInvite = orgRoles.inviteNeedsRegion(invitedRole) ? regionId : null;
          const allowed =
            inviter &&
            orgRoles.canInviteRole(session.role, invitedRole) &&
            (regionForInvite === null || (await region.coordinatorHasRegion(session, regionForInvite)));
          const resource: Resource = {
            shape: "invite",
            type: "staffInvites",
            inviterId: "someone-else",
            regionId: regionForInvite,
            invitedRole,
          };
          assert.equal(policy.can(actorFacts(session), "create", resource), allowed, "create");
          assert.equal(policy.can(actorFacts(session), "delete", resource), allowed, "delete (revoke runs the same check)");
        });
      }
    }
  }
});

describe("wrapper role gates agree with the table", () => {
  const ok = async (_session: Session, _req: Request) => new Response("ok");
  const program = (type: TypeOfShape<"program">): Resource => ({ shape: "program", type, creatorId: null, published: true });

  for (const session of Object.values(SESSIONS)) {
    it(`${session.role}: withAdminAuth (AI settings, audit log) admits only where the table gives all`, async () => {
      const admitted = (await statusAs(session, () => api.withAdminAuth(ok)(request()))) === 200;
      for (const type of ["aiSettings", "auditLog"] as const) {
        assert.equal(policy.can(actorFacts(session), "read", program(type)), admitted, type);
      }
      assert.equal(policy.can(actorFacts(session), "update", program("aiSettings")), admitted, "aiSettings update");
    });

    it(`${session.role}: withTeacherAuth with no scope (employers, Program Setup writes) admits only where the table gives all`, async () => {
      const admitted = (await statusAs(session, () => api.withTeacherAuth(ok)(request()))) === 200;
      assert.equal(policy.can(actorFacts(session), "read", program("employers")), admitted, "employers read");
      assert.equal(policy.can(actorFacts(session), "create", program("programSetup")), admitted, "programSetup create");
    });

    it(`${session.role}: withAuth keyed by session.id (contact settings) admits own records`, async () => {
      assert.equal(await statusAs(session, () => api.withAuth(ok)(request())), 200);
      assert.equal(policy.can(actorFacts(session), "read", personResource("contactSettings", session.id)), true);
    });
  }

  it("refuses a request with no session at every wrapper", async () => {
    for (const wrapped of [api.withAuth(ok), api.withTeacherAuth(ok), api.withAdminAuth(ok)]) {
      assert.equal(await statusAs(null, () => wrapped(request())), 401);
    }
  });
});
