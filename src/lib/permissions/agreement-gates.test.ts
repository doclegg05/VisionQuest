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
  request,
  sessionBox,
  statusAs,
  studentFacts,
  type Session,
} from "./agreement-fixtures";
import type { Resource } from "./policy";
import { CASE_NOTE_ROUTE, INVITES, REGION_SCOPED, WRAPPER_GATES } from "./coverage";
import type { TypeOfShape } from "./records";
import { INVITED_ROLES, type Action, type InvitedRole } from "./vocabulary";

/**
 * Agreement, part 2: the case-note route, the coordinator region gate, staff
 * invites and the role gates of the plain wrappers. Same rules as
 * agreement.test.ts.
 */

let api: typeof import("../api-error");
let coordinatorAuth: typeof import("../coordinator-auth");
let region: typeof import("../region");
let invites: typeof import("../staff-invites");
let inviteHttp: typeof import("../staff-invite-http");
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
      tryLogAuditEvent: async () => undefined,
      recordStudentView: async () => ({ recorded: true }),
    },
  });
  api = await import("../api-error");
  coordinatorAuth = await import("../coordinator-auth");
  region = await import("../region");
  invites = await import("../staff-invites");
  inviteHttp = await import("../staff-invite-http");
  policy = await import("./policy");
  notes = await import("@/app/api/teacher/students/[id]/notes/route");
});

describe("the case-note route agrees with can() (author AND manages the student)", () => {
  for (const session of Object.values(SESSIONS)) {
    for (const [noteId, studentId, authorId] of NOTES) {
      for (const [method, action] of CASE_NOTE_ROUTE.flatMap((cells) => cells.actions).map((name) => [name === "update" ? "PATCH" : "DELETE", name] as const)) {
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

/** The coordinator permission each region-scoped action's route asks for. */
const REGION_PERMISSION: Partial<Record<string, `coordinator.${string}`>> = {
  "regionReports|read": "coordinator.dashboard.view",
  "regionReports|export": "coordinator.forms.export",
  "grantGoals|create": "coordinator.grant.edit",
  "grantGoals|update": "coordinator.grant.edit",
};

describe("withCoordinatorAuth + coordinatorHasRegion agree with can()", () => {
  for (const { recordType, actions } of REGION_SCOPED) {
    for (const action of actions) {
      const permission = REGION_PERMISSION[`${recordType}|${action}`];
      for (const session of Object.values(SESSIONS)) {
        for (const regionId of [R1, R2]) {
          it(`${session.role} ${session.id}: ${recordType} ${action} in ${regionId}`, async () => {
            assert.ok(permission, `no permission named for ${recordType} ${action}`);
            const gate = (await statusAs(session, () => regionHandler(permission, regionId)(request()))) === 200;
            // GrantGoal is admin-only under RLS (adminOnly shape, checked in the database test),
            // so a coordinator who passes the gate still gets nothing (finding P2).
            const expected = recordType === "grantGoals" ? gate && session.role === "admin" : gate;
            const resource: Resource = { shape: "region", type: recordType === "grantGoals" ? "grantGoals" : "regionReports", regionId };
            assert.equal(policy.can(actorFacts(session), action, resource), expected);
          });
        }
      }
    }
  }
});

/** Runs the real invite route steps: assertInviterRole, then createStaffInvite or revokeStaffInvite. */
async function inviteAnswer(session: Session, action: Action, role: InvitedRole, regionId: string | null): Promise<boolean> {
  try {
    inviteHttp.assertInviterRole(session);
    const created = await invites.createStaffInvite(
      { ...session },
      { email: "probe@example.test", role, ...(regionId ? { regionId } : {}) },
      async () => undefined,
    );
    if (action === "delete") await invites.revokeStaffInvite({ ...session }, created.inviteId);
    return true;
  } catch (error) {
    if (error instanceof invites.StaffInviteRefused || error instanceof api.ApiError) return false;
    throw error;
  }
}

describe("staff invites: the real create and revoke code agrees with can()", () => {
  for (const { actions } of INVITES) {
    for (const action of actions) {
      for (const session of Object.values(SESSIONS)) {
        for (const invitedRole of INVITED_ROLES) {
          for (const regionId of [R1, R2, null]) {
            it(`${session.role} ${session.id} ${action}: a ${invitedRole} in ${regionId ?? "no region"}`, async () => {
              const answer = await inviteAnswer(session, action, invitedRole, regionId);
              const resource: Resource = { shape: "invite", type: "staffInvites", inviterId: "someone-else", regionId, invitedRole };
              assert.equal(policy.can(actorFacts(session), action, resource), answer);
            });
          }
        }
      }
    }
  }
});

/** The wrapper each gate's routes use. */
const WRAPPER_FOR: Partial<Record<string, "admin" | "teacher">> = {
  aiSettings: "admin",
  auditLog: "admin",
  employers: "teacher",
  programSetup: "teacher",
};

describe("wrapper role gates agree with the table", () => {
  const ok = async (_session: Session, _req: Request) => new Response("ok");
  const program = (type: TypeOfShape<"program">): Resource => ({ shape: "program", type, creatorId: null, published: true });

  for (const { recordType, actions } of WRAPPER_GATES) {
    for (const session of Object.values(SESSIONS)) {
      it(`${session.role} ${session.id}: ${recordType} ${actions.join(", ")}`, async () => {
        const wrapper = WRAPPER_FOR[recordType] === "admin" ? api.withAdminAuth(ok) : api.withTeacherAuth(ok);
        assert.ok(WRAPPER_FOR[recordType], `no wrapper named for ${recordType}`);
        const admitted = (await statusAs(session, () => wrapper(request()))) === 200;
        assert.ok(recordType === "aiSettings" || recordType === "auditLog" || recordType === "employers" || recordType === "programSetup");
        for (const action of actions) assert.equal(policy.can(actorFacts(session), action, program(recordType)), admitted, action);
      });
    }
  }

  it("refuses a request with no session at every wrapper", async () => {
    for (const wrapped of [api.withAuth(ok), api.withTeacherAuth(ok), api.withAdminAuth(ok)]) {
      assert.equal(await statusAs(null, () => wrapped(request())), 401);
    }
  });
});
