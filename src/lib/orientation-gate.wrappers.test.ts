import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import type { Session } from "@/lib/api-error";
import {
  mockAdminSession,
  mockLockedStudentSession,
  mockRequest,
  mockStudentSession,
  mockTeacherSession,
} from "@/lib/test-helpers";
import { ORIENTATION_APPROVAL_REQUIRED_CODE, ORIENTATION_APPROVAL_REQUIRED_MESSAGE } from "./orientation-gate";

// ---------------------------------------------------------------------------
// FS10: the gate, through the real wrappers and the real routes.
//
// Only the session source and the database are stubbed. `withAuth`,
// `withRegistry`, the gate and every route module stay real. The database
// stub answers every read with an empty result and records every call, so a
// refusal that touched the database (an RLS context read, a permission read,
// an audit row) shows up as a recorded call.
// ---------------------------------------------------------------------------

// "server-only" throws outside a Next.js server build; some routes import it.
mock.module("server-only", { namedExports: {} });

let session: Session | null = null;
const dbCalls: string[] = [];

mock.module("@/lib/auth", {
  exports: {
    getSession: async () => session,
    invalidateSessionCache: () => undefined,
  },
});

function emptyAnswer(method: string): unknown {
  if (method.startsWith("findMany") || method === "groupBy") return [];
  if (method === "count") return 0;
  if (method.startsWith("find")) return null;
  if (method === "aggregate") return { _count: 0, _sum: {}, _max: {} };
  return {};
}

function modelStub(model: string): unknown {
  return new Proxy(
    {},
    {
      get: (_t, method: string) => async () => {
        dbCalls.push(`${model}.${method}`);
        return emptyAnswer(method);
      },
    },
  );
}

const client: unknown = new Proxy(
  {},
  {
    get: (_t, key: string) => {
      if (key === "then") return undefined;
      if (key === "$transaction") {
        return async (work: unknown) => {
          dbCalls.push("$transaction");
          return typeof work === "function" ? (work as (tx: unknown) => unknown)(client) : Promise.all(work as unknown[]);
        };
      }
      if (key.startsWith("$")) {
        return async () => {
          dbCalls.push(key);
          return [];
        };
      }
      return modelStub(key);
    },
  },
);

mock.module("@/lib/db", {
  exports: {
    prisma: client,
    prismaAdmin: client,
    withAppTransaction: async (work: (tx: unknown) => unknown) => work(client),
    withAppReadTransaction: async (work: (tx: unknown) => unknown) => work(client),
  },
});

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
interface RouteCase {
  name: string;
  load: () => Promise<Handler>;
  method: string;
  url: string;
  body?: unknown;
}

const NO_PARAMS = { params: Promise.resolve({}) };

const CLOSED: RouteCase[] = [
  { name: "chat conversations (registry)", load: async () => (await import("@/app/api/chat/conversations/route")).GET as Handler, method: "GET", url: "/api/chat/conversations" },
  { name: "chat send (registry)", load: async () => (await import("@/app/api/chat/send/route")).POST as Handler, method: "POST", url: "/api/chat/send", body: { message: "hi" } },
  { name: "goals list (registry)", load: async () => (await import("@/app/api/goals/route")).GET as Handler, method: "GET", url: "/api/goals" },
  { name: "portfolio", load: async () => (await import("@/app/api/portfolio/route")).GET as Handler, method: "GET", url: "/api/portfolio" },
  { name: "resume", load: async () => (await import("@/app/api/resume/route")).GET as Handler, method: "GET", url: "/api/resume" },
  { name: "jobs", load: async () => (await import("@/app/api/jobs/route")).GET as Handler, method: "GET", url: "/api/jobs" },
  { name: "mood (registry)", load: async () => (await import("@/app/api/mood/route")).GET as Handler, method: "GET", url: "/api/mood" },
  { name: "personal API key", load: async () => (await import("@/app/api/settings/api-key/route")).GET as Handler, method: "GET", url: "/api/settings/api-key" },
];

const OPEN: RouteCase[] = [
  { name: "orientation", load: async () => (await import("@/app/api/orientation/route")).GET as Handler, method: "GET", url: "/api/orientation" },
  { name: "forms status", load: async () => (await import("@/app/api/forms/status/route")).GET as Handler, method: "GET", url: "/api/forms/status" },
  { name: "settings profile", load: async () => (await import("@/app/api/settings/profile/route")).GET as Handler, method: "GET", url: "/api/settings/profile" },
  { name: "session read", load: async () => (await import("@/app/api/auth/session/route")).GET as Handler, method: "GET", url: "/api/auth/session" },
  { name: "notification list (registry)", load: async () => (await import("@/app/api/notifications/route")).GET as Handler, method: "GET", url: "/api/notifications" },
];

async function call(route: RouteCase): Promise<{ status: number; code?: string; error?: string }> {
  const handler = await route.load();
  const req = mockRequest(route.url, { method: route.method, ...(route.body !== undefined && { body: route.body }) });
  const res = await handler(req, NO_PARAMS);
  let body: { code?: string; error?: string } = {};
  try {
    body = (await res.clone().json()) as typeof body;
  } catch {
    body = {}; // a stream or file answer: not a refusal
  }
  return { status: res.status, code: body.code, error: body.error };
}

function isGateRefusal(result: { status: number; code?: string }): boolean {
  return result.status === 403 && result.code === ORIENTATION_APPROVAL_REQUIRED_CODE;
}

before(async () => {
  // Load every route once so module-level reads are not counted against a case.
  await Promise.all([...CLOSED, ...OPEN].map((route) => route.load()));
});

beforeEach(() => {
  dbCalls.length = 0;
});

describe("FS10 gate: a student whose orientation is not approved", () => {
  for (const route of CLOSED) {
    it(`is refused by ${route.name}, with the plain sentence, before any database call`, async () => {
      session = mockLockedStudentSession();
      const result = await call(route);
      assert.equal(result.status, 403);
      assert.equal(result.code, ORIENTATION_APPROVAL_REQUIRED_CODE);
      assert.equal(result.error, ORIENTATION_APPROVAL_REQUIRED_MESSAGE);
      assert.deepEqual(dbCalls, [], "a refused call must not read, write or audit");
    });
  }

  for (const route of OPEN) {
    it(`is served by ${route.name}`, async () => {
      session = mockLockedStudentSession();
      const result = await call(route);
      assert.equal(isGateRefusal(result), false, `${route.name} answered ${result.status} ${result.code ?? ""}`);
    });
  }

  it("is locked when the session does not say approved at all (a session built by hand)", async () => {
    session = { id: "stu-x", studentId: "x", displayName: "X", role: "student" };
    assert.equal(isGateRefusal(await call(CLOSED[0]!)), true);
    assert.equal(isGateRefusal(await call(CLOSED[3]!)), true);
  });

  it("writes no audit row when a registry route refuses it", async () => {
    session = mockLockedStudentSession();
    await call(CLOSED[0]!);
    assert.equal(dbCalls.filter((c) => c.startsWith("auditLog")).length, 0);
  });
});

describe("FS10 gate: everyone else is unaffected", () => {
  const others: Array<[string, () => Session]> = [
    ["an approved student", () => mockStudentSession()],
    ["a teacher", () => mockTeacherSession()],
    ["a coordinator", () => mockTeacherSession({ id: "crd-1", role: "coordinator" })],
    ["an admin", () => mockAdminSession()],
    ["a demo instructor", () => mockTeacherSession({ demoAccount: "instructor" })],
  ];
  for (const [who, make] of others) {
    for (const route of [...CLOSED, ...OPEN]) {
      it(`${who} is not refused by the gate on ${route.name}`, async () => {
        session = make();
        const result = await call(route);
        assert.equal(isGateRefusal(result), false, `${who} on ${route.name}: ${result.status} ${result.code ?? ""}`);
      });
    }
  }
});

// withCoordinatorAuth runs inside withAuth with no open option, so a locked
// student meets the orientation gate before the coordinator check, and a
// coordinator is never gated, whatever the session says about orientation.
describe("FS10 gate through withCoordinatorAuth", () => {
  const regions: RouteCase = {
    name: "coordinator regions",
    load: async () => (await import("@/app/api/coordinator/regions/route")).GET as Handler,
    method: "GET",
    url: "/api/coordinator/regions",
  };

  it("refuses a locked student with the orientation code, before any database call", async () => {
    session = mockLockedStudentSession();
    const result = await call(regions);
    assert.equal(isGateRefusal(result), true);
    assert.deepEqual(dbCalls, []);
  });

  it("refuses an approved student by role, not by the gate", async () => {
    session = mockStudentSession();
    const result = await call(regions);
    assert.equal(result.status, 403);
    assert.equal(result.code, "FORBIDDEN");
  });

  it("never gates a coordinator, even one whose session says nothing about orientation", async () => {
    for (const role of ["coordinator", "program_coordinator"]) {
      session = { id: `crd-${role}`, studentId: role, displayName: "C", role };
      assert.equal(isGateRefusal(await call(regions)), false, role);
    }
  });
});

// The form routes are open while locked, but only for orientation's forms.
describe("FS10 gate: the form routes serve a locked student only orientation's forms", () => {
  const download = (formId: string): RouteCase => ({
    name: `download ${formId}`,
    load: async () => (await import("@/app/api/forms/download/route")).GET as Handler,
    method: "GET",
    url: `/api/forms/download?formId=${formId}`,
  });
  const sign = (formId: string): RouteCase => ({
    name: `sign ${formId}`,
    // Typed for NextRequest; the test hands it a plain Request, which the route reads the same way.
    load: async () => (await import("@/app/api/forms/sign/route")).POST as unknown as Handler,
    method: "POST",
    url: "/api/forms/sign",
    body: { formId, signature: "data:image/png;base64,AAAA" },
  });

  async function upload(formId: string): Promise<{ status: number; code?: string }> {
    // Typed for NextRequest; a plain Request carries the same form body.
    const handler = (await import("@/app/api/forms/upload/route")).POST as unknown as Handler;
    const form = new FormData();
    form.set("formId", formId);
    form.set("file", new File([new Uint8Array([37, 80, 68, 70])], "x.pdf", { type: "application/pdf" }));
    const res = await handler(new Request("http://localhost/api/forms/upload", { method: "POST", body: form }), NO_PARAMS);
    let body: { code?: string } = {};
    try {
      body = (await res.clone().json()) as typeof body;
    } catch {
      body = {}; // not JSON: not a refusal
    }
    return { status: res.status, code: body.code };
  }

  it("refuses a form no orientation step names, on all three routes, before any database call", async () => {
    session = mockLockedStudentSession();
    assert.equal(isGateRefusal(await call(download("dfa-wvw-70"))), true, "download");
    assert.equal(isGateRefusal(await call(sign("dfa-wvw-70"))), true, "sign");
    assert.equal(isGateRefusal(await upload("dfa-wvw-70")), true, "upload");
    assert.deepEqual(dbCalls, []);
  });

  it("serves orientation's forms", async () => {
    session = mockLockedStudentSession();
    assert.equal(isGateRefusal(await call(download("attendance-contract"))), false, "download");
    assert.equal(isGateRefusal(await call(sign("attendance-contract"))), false, "sign");
    assert.equal(isGateRefusal(await upload("attendance-contract")), false, "upload");
  });

  it("does not limit an approved student", async () => {
    session = mockStudentSession();
    assert.equal(isGateRefusal(await call(download("dfa-wvw-70"))), false);
    assert.equal(isGateRefusal(await upload("dfa-wvw-70")), false);
  });
});
