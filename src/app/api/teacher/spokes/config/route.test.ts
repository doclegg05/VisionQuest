import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { mockAdminSession, mockRequest, mockTeacherSession } from "@/lib/test-helpers";

// The SPOKES checklist and module templates are admin-only in the database.
// The route used to admit instructors and answer their writes with a 500.

const TEMPLATE = { id: "tpl-1", label: "Dress for success", category: "orientation" };

let session = mockAdminSession();
let writes: string[] = [];

function table(name: string) {
  const record = (label: string) => async () => {
    writes.push(`${name}.${label}`);
    return { ...TEMPLATE };
  };
  return {
    findMany: async () => [TEMPLATE],
    findUnique: async ({ where }: { where: { id: string } }) => (where.id === TEMPLATE.id ? TEMPLATE : null),
    aggregate: async () => ({ _max: { sortOrder: 0 } }),
    create: record("create"),
    update: record("update"),
    delete: record("delete"),
  };
}

const prisma = { spokesChecklistTemplate: table("checklist"), spokesModuleTemplate: table("module") };
const logAuditEvent = mock.fn(async () => undefined);

mock.module("@/lib/auth", { namedExports: { getSession: async () => session } });
mock.module("@/lib/db", { namedExports: { prisma, prismaAdmin: prisma } });
mock.module("@/lib/audit", { namedExports: { logAuditEvent } });

let route: typeof import("./route");
before(async () => {
  route = await import("./route");
});

const send = (method: "POST" | "PUT" | "DELETE", body: Record<string, unknown>) =>
  route[method](mockRequest("/api/teacher/spokes/config", { method, body }) as never);

describe("/api/teacher/spokes/config writes", () => {
  beforeEach(() => {
    session = mockAdminSession();
    writes = [];
    logAuditEvent.mock.resetCalls();
  });

  for (const entity of ["checklist", "module"] as const) {
    for (const [method, body] of [
      ["POST", { entity, label: "New" }],
      ["PUT", { entity, id: TEMPLATE.id, label: "Renamed" }],
      ["DELETE", { entity, id: TEMPLATE.id }],
    ] as const) {
      it(`${method} of a ${entity} from an instructor is refused before anything is written`, async () => {
        session = mockTeacherSession();

        assert.equal((await send(method, body)).status, 403);
        assert.deepEqual(writes, []);
        assert.equal(logAuditEvent.mock.callCount(), 0);
      });
    }

    it(`an admin deletes a ${entity}`, async () => {
      assert.equal((await send("DELETE", { entity, id: TEMPLATE.id })).status, 200);
      assert.deepEqual(writes, [`${entity}.delete`]);
      assert.equal(logAuditEvent.mock.callCount(), 1);
    });

    it(`deleting a ${entity} that is already gone answers 404 and writes nothing`, async () => {
      assert.equal((await send("DELETE", { entity, id: "gone" })).status, 404);
      assert.deepEqual(writes, []);
    });
  }

  it("an instructor still reads both lists", async () => {
    session = mockTeacherSession();
    assert.equal((await route.GET()).status, 200);
  });
});
