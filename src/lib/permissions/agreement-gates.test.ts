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

const sessions = Object.values(SESSIONS);

/** Every combination of the lists, flat, so each case list is one loop deep. */
function product<A, B>(as: readonly A[], bs: readonly B[]): Array<[A, B]> {
  return as.flatMap((a) => bs.map((b): [A, B] => [a, b]));
}

const NOTE_METHOD: Record<"update" | "delete", "PATCH" | "DELETE"> = { update: "PATCH", delete: "DELETE" };
const noteActions = CASE_NOTE_ROUTE.flatMap((cells) => cells.actions).filter(
  (action): action is "update" | "delete" => action === "update" || action === "delete",
);

async function caseNoteCase(session: Session, note: (typeof NOTES)[number], action: "update" | "delete"): Promise<void> {
  const [noteId, studentId, authorId] = note;
  const method = NOTE_METHOD[action];
  const handler = method === "PATCH" ? notes.PATCH : notes.DELETE;
  const req = new Request(`http://localhost/api/teacher/students/${studentId}/notes`, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ noteId, body: "edited" }),
  });
  const status = await statusAs(session, () => handler(req, { params: Promise.resolve({ id: studentId }) }));
  const resource: Resource = { shape: "authored-person", type: "caseNotes", subjectId: studentId, authorId, ...studentFacts(studentId) };
  assert.equal(policy.can(actorFacts(session), action, resource), status === 200, `route answered ${status}`);
}

describe("the case-note route agrees with can() (author AND manages the student)", () => {
  for (const [session, [note, action]] of product(sessions, product(NOTES, noteActions))) {
    it(`${session.role} ${session.id} ${NOTE_METHOD[action]} ${note[0]}`, () => caseNoteCase(session, note, action));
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

const regionCells = REGION_SCOPED.flatMap(({ recordType, actions }) => actions.map((action) => ({ recordType, action })));

async function regionCase(session: Session, cell: (typeof regionCells)[number], regionId: string): Promise<void> {
  const permission = REGION_PERMISSION[`${cell.recordType}|${cell.action}`];
  assert.ok(permission, `no permission named for ${cell.recordType} ${cell.action}`);
  const gate = (await statusAs(session, () => regionHandler(permission, regionId)(request()))) === 200;
  // GrantGoal is admin-only under RLS (adminOnly shape, checked in the database test),
  // so a coordinator who passes the gate still gets nothing (finding P2).
  const grant = cell.recordType === "grantGoals";
  const expected = grant ? gate && session.role === "admin" : gate;
  const resource: Resource = { shape: "region", type: grant ? "grantGoals" : "regionReports", regionId };
  assert.equal(policy.can(actorFacts(session), cell.action, resource), expected);
}

describe("withCoordinatorAuth + coordinatorHasRegion agree with can()", () => {
  for (const [session, [cell, regionId]] of product(sessions, product(regionCells, [R1, R2]))) {
    it(`${session.role} ${session.id}: ${cell.recordType} ${cell.action} in ${regionId}`, () => regionCase(session, cell, regionId));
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

const inviteActions = INVITES.flatMap((cells) => cells.actions);
const inviteTargets = product(INVITED_ROLES, [R1, R2, null]);

async function inviteCase(session: Session, action: Action, invitedRole: InvitedRole, regionId: string | null): Promise<void> {
  const answer = await inviteAnswer(session, action, invitedRole, regionId);
  const resource: Resource = { shape: "invite", type: "staffInvites", inviterId: "someone-else", regionId, invitedRole };
  assert.equal(policy.can(actorFacts(session), action, resource), answer);
}

describe("staff invites: the real create and revoke code agrees with can()", () => {
  for (const [session, [action, [invitedRole, regionId]]] of product(sessions, product(inviteActions, inviteTargets))) {
    it(`${session.role} ${session.id} ${action}: a ${invitedRole} in ${regionId ?? "no region"}`, () =>
      inviteCase(session, action, invitedRole, regionId));
  }
});

/** The wrapper each gate's routes use. */
const WRAPPER_FOR: Partial<Record<string, "admin" | "teacher">> = {
  aiSettings: "admin",
  auditLog: "admin",
  employers: "teacher",
  programSetup: "teacher",
};

const ok = async (_session: Session, _req: Request) => new Response("ok");

async function wrapperCase(session: Session, cells: (typeof WRAPPER_GATES)[number]): Promise<void> {
  const which = WRAPPER_FOR[cells.recordType];
  assert.ok(which, `no wrapper named for ${cells.recordType}`);
  const wrapper = which === "admin" ? api.withAdminAuth(ok) : api.withTeacherAuth(ok);
  const admitted = (await statusAs(session, () => wrapper(request()))) === 200;
  const type = cells.recordType;
  assert.ok(type === "aiSettings" || type === "auditLog" || type === "employers" || type === "programSetup", type);
  const resource: Resource = { shape: "program", type, creatorId: null, published: true };
  for (const action of cells.actions) assert.equal(policy.can(actorFacts(session), action, resource), admitted, action);
}

describe("wrapper role gates agree with the table", () => {
  for (const [session, cells] of product(sessions, WRAPPER_GATES)) {
    it(`${session.role} ${session.id}: ${cells.recordType} ${cells.actions.join(", ")}`, () => wrapperCase(session, cells));
  }

  it("refuses a request with no session at every wrapper", async () => {
    for (const wrapped of [api.withAuth(ok), api.withTeacherAuth(ok), api.withAdminAuth(ok)]) {
      assert.equal(await statusAs(null, () => wrapped(request())), 401);
    }
  });
});
