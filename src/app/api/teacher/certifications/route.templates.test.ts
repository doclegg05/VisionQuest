import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { mockAdminSession, mockRequest, mockTeacherSession } from "@/lib/test-helpers";

// Row security refuses an instructor's write to CertTemplate but allows one to
// their own students' CertRequirement, which holds the completion, the file and
// the instructor's sign-off. The foreign key is RESTRICT, so an admin's delete
// needs both steps, and they must commit or roll back together.

const TEMPLATE = { id: "cm00000000000000000000001", label: "Mock interview", certType: "ready-to-work" };
const MISSING_ID = "cm00000000000000000000002";

let session = mockAdminSession();
/** Every write that reached the database, in order, with the client it used. */
let writes: string[] = [];
let templateDeleteFails = false;

function client(name: "global" | "tx") {
  const record = (label: string) => async () => {
    writes.push(`${name}:${label}`);
    return { ...TEMPLATE };
  };
  return {
    certTemplate: {
      findUnique: async ({ where }: { where: { id: string } }) => (where.id === TEMPLATE.id ? TEMPLATE : null),
      findMany: async () => [TEMPLATE],
      aggregate: async () => ({ _max: { sortOrder: 3 } }),
      create: record("template.create"),
      update: async ({ where }: { where: { id: string } }) => {
        if (where.id !== TEMPLATE.id) throw Object.assign(new Error("No record was found for an update."), { code: "P2025" });
        return record("template.update")();
      },
      delete: async () => {
        if (templateDeleteFails) throw new Error("the database refused");
        return record("template.delete")();
      },
    },
    certRequirement: { deleteMany: record("requirement.deleteMany"), createMany: record("requirement.createMany") },
    certification: { findMany: async () => [] },
  };
}

const prisma = {
  ...client("global"),
  // Like Postgres: what the callback wrote is gone when it throws.
  $transaction: async (work: (tx: ReturnType<typeof client>) => Promise<unknown>) => {
    const before = [...writes];
    try {
      return await work(client("tx"));
    } catch (error) {
      writes = before;
      throw error;
    }
  },
};

const logAuditEvent = mock.fn(async () => undefined);
const recompute = mock.fn(async () => undefined);

mock.module("@/lib/auth", { namedExports: { getSession: async () => session } });
mock.module("@/lib/db", { namedExports: { prisma, prismaAdmin: prisma } });
mock.module("@/lib/audit", { namedExports: { logAuditEvent } });
mock.module("@/lib/advising", { namedExports: { syncStudentAlerts: async () => undefined } });
mock.module("@/lib/classroom", {
  namedExports: { assertStaffCanManageStudent: async () => undefined, listManagedStudentIds: async () => [] },
});
mock.module("@/lib/certification-progress", { namedExports: { verifyRequirement: async () => undefined } });
mock.module("@/lib/certification-service", { namedExports: { recomputeCertificationStatusesForType: recompute } });
mock.module("@/lib/sage/memory/operation-memory", {
  namedExports: { recordCertVerificationMemory: async () => undefined },
});

let route: typeof import("./route");
before(async () => {
  route = await import("./route");
});

const send = (method: "POST" | "PUT" | "DELETE", body: Record<string, unknown>) =>
  route[method](mockRequest("/api/teacher/certifications", { method, body }) as never);

describe("/api/teacher/certifications template writes", () => {
  beforeEach(() => {
    session = mockAdminSession();
    writes = [];
    templateDeleteFails = false;
    logAuditEvent.mock.resetCalls();
    recompute.mock.resetCalls();
    mock.method(console, "error", () => {});
  });

  for (const [method, body] of [
    ["POST", { label: "New requirement" }],
    ["PUT", { id: TEMPLATE.id, label: "Renamed" }],
    ["DELETE", { id: TEMPLATE.id }],
  ] as const) {
    it(`${method} from an instructor is refused before anything is written`, async () => {
      session = mockTeacherSession();

      assert.equal((await send(method, body)).status, 403);
      assert.deepEqual(writes, []);
      assert.equal(logAuditEvent.mock.callCount(), 0);
    });
  }

  it("an admin's delete removes the student records and the requirement in one transaction", async () => {
    assert.equal((await send("DELETE", { id: TEMPLATE.id })).status, 200);
    assert.deepEqual(writes, ["tx:requirement.deleteMany", "tx:template.delete"]);
    assert.equal(recompute.mock.callCount(), 1);
    assert.equal(logAuditEvent.mock.callCount(), 1);
  });

  it("a delete the database refuses keeps the student records", async () => {
    templateDeleteFails = true;

    assert.equal((await send("DELETE", { id: TEMPLATE.id })).status, 500);
    assert.deepEqual(writes, []);
    assert.equal(logAuditEvent.mock.callCount(), 0);
  });

  it("editing a requirement that is already gone answers 404 and works out no statuses", async () => {
    assert.equal((await send("PUT", { id: MISSING_ID, label: "Renamed" })).status, 404);
    assert.equal(recompute.mock.callCount(), 0);
    assert.equal(logAuditEvent.mock.callCount(), 0);
  });

  it("deleting a requirement that is already gone answers 404 and writes nothing", async () => {
    assert.equal((await send("DELETE", { id: MISSING_ID })).status, 404);
    assert.deepEqual(writes, []);
  });
});
