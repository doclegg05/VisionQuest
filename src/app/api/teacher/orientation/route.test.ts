import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { mockAdminSession, mockRequest, mockTeacherSession } from "@/lib/test-helpers";

// Row security refuses an instructor's write to OrientationItem but allows one
// to their own students' OrientationProgress. A route that let instructors in
// and cleared the progress first erased it, then failed.

const ITEM = { id: "cm00000000000000000000001", label: "Tour the building" };
const MISSING_ID = "cm00000000000000000000002";

let session = mockAdminSession();
/** Every write that reached the database, in order. */
let writes: string[] = [];
const record = (name: string) => async () => {
  writes.push(name);
  return { ...ITEM };
};

const prisma = {
  orientationItem: {
    findMany: async () => [ITEM],
    findUnique: async ({ where }: { where: { id: string } }) => (where.id === ITEM.id ? ITEM : null),
    aggregate: async () => ({ _max: { sortOrder: 3 } }),
    create: record("item.create"),
    update: async ({ where }: { where: { id: string } }) => {
      if (where.id !== ITEM.id) throw Object.assign(new Error("No record was found for an update."), { code: "P2025" });
      return record("item.update")();
    },
    delete: record("item.delete"),
  },
  orientationProgress: { deleteMany: record("progress.deleteMany") },
};

const logAuditEvent = mock.fn(async () => undefined);

mock.module("@/lib/auth", { namedExports: { getSession: async () => session } });
mock.module("@/lib/db", { namedExports: { prisma, prismaAdmin: prisma } });
mock.module("@/lib/audit", { namedExports: { logAuditEvent } });

let route: typeof import("./route");
before(async () => {
  route = await import("./route");
});

const send = (method: "POST" | "PUT" | "DELETE", body: Record<string, unknown>) =>
  route[method](mockRequest("/api/teacher/orientation", { method, body }) as never);

describe("/api/teacher/orientation writes", () => {
  beforeEach(() => {
    session = mockAdminSession();
    writes = [];
    logAuditEvent.mock.resetCalls();
    mock.method(console, "error", () => {});
  });

  for (const [method, body] of [
    ["POST", { label: "New step" }],
    ["PUT", { id: ITEM.id, label: "Renamed" }],
    ["DELETE", { id: ITEM.id }],
  ] as const) {
    it(`${method} from an instructor is refused before anything is written`, async () => {
      session = mockTeacherSession();

      assert.equal((await send(method, body)).status, 403);
      assert.deepEqual(writes, []);
      assert.equal(logAuditEvent.mock.callCount(), 0);
    });
  }

  it("an instructor still reads the list", async () => {
    session = mockTeacherSession();

    const res = await route.GET();
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { items: [ITEM] });
  });

  it("an admin's delete is one statement, and the database removes the progress with it", async () => {
    assert.equal((await send("DELETE", { id: ITEM.id })).status, 200);
    assert.deepEqual(writes, ["item.delete"]);
    assert.equal(logAuditEvent.mock.callCount(), 1);
  });

  it("editing a step that is already gone answers 404", async () => {
    assert.equal((await send("PUT", { id: MISSING_ID, label: "Renamed" })).status, 404);
    assert.equal(logAuditEvent.mock.callCount(), 0);
  });

  it("deleting a step that is already gone answers 404 and writes nothing", async () => {
    assert.equal((await send("DELETE", { id: MISSING_ID })).status, 404);
    assert.deepEqual(writes, []);
    assert.equal(logAuditEvent.mock.callCount(), 0);
  });
});
