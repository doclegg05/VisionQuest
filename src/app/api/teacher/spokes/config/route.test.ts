import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { mockAdminSession, mockRequest, mockTeacherSession } from "@/lib/test-helpers";

// The SPOKES checklist and module templates are admin-only in the database.
// The route used to admit instructors and answer their writes with a 500.

const TEMPLATE = { id: "tpl-1", label: "Dress for success", category: "orientation" };

let session = mockAdminSession();
let writes: string[] = [];
/** The fields the last edit sent to the database. */
let edited: Record<string, unknown> = {};
/** The fields the last new item sent to the database. */
let created: Record<string, unknown> = {};

function table(name: string) {
  const record = (label: string) => async () => {
    writes.push(`${name}.${label}`);
    return { ...TEMPLATE };
  };
  return {
    findMany: async () => [TEMPLATE],
    findUnique: async ({ where }: { where: { id: string } }) => (where.id === TEMPLATE.id ? TEMPLATE : null),
    aggregate: async () => ({ _max: { sortOrder: 0 } }),
    create: async ({ data }: { data: Record<string, unknown> }) => {
      created = data;
      return record("create")();
    },
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      if (where.id !== TEMPLATE.id) throw Object.assign(new Error("No record was found for an update."), { code: "P2025" });
      edited = data;
      return record("update")();
    },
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

const send = (method: "POST" | "PUT" | "DELETE", body: Record<string, unknown> | null) =>
  route[method](mockRequest("/api/teacher/spokes/config", { method, body }) as never);

describe("/api/teacher/spokes/config writes", () => {
  beforeEach(() => {
    session = mockAdminSession();
    writes = [];
    edited = {};
    created = {};
    logAuditEvent.mock.resetCalls();
    mock.method(console, "error", () => {});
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

    // The form sends `id: null` and a sort order with a new item.
    it(`an admin adds a ${entity} at the end of the list`, async () => {
      const form = { id: null, label: " New ", description: " ", category: "", required: false, active: true, sortOrder: "" };
      assert.equal((await send("POST", { entity, ...form })).status, 200);
      assert.deepEqual(created, {
        label: "New",
        description: null,
        ...(entity === "checklist" && { category: "orientation" }),
        required: false,
        active: true,
        sortOrder: 1,
      });
      assert.equal(logAuditEvent.mock.callCount(), 1);
    });

    it(`a new ${entity} goes where the sort order says`, async () => {
      for (const [typed, saved] of [["4", 4], ["0", 0], [7, 7]] as const) {
        assert.equal((await send("POST", { entity, label: "New", sortOrder: typed })).status, 200);
        assert.equal(created.sortOrder, saved);
      }
    });

    it(`a new ${entity} refuses a sort order that is not a whole number`, async () => {
      for (const typed of ["first", "1.5"]) {
        const res = await send("POST", { entity, label: "New", sortOrder: typed });
        assert.equal(res.status, 400);
        assert.equal((await res.json()).error, "Sort order must be a whole number.");
      }
      assert.deepEqual(writes, []);
    });

    it(`a new ${entity} is required and active unless the form says otherwise`, async () => {
      assert.equal((await send("POST", { entity, label: "New" })).status, 200);
      assert.equal(created.required, true);
      assert.equal(created.active, true);
    });

    it(`a new ${entity} needs a label`, async () => {
      for (const label of [undefined, "", "  "]) {
        const res = await send("POST", { entity, label });
        assert.equal(res.status, 400);
        assert.equal((await res.json()).error, "Label is required.");
      }
      assert.deepEqual(writes, []);
    });

    it(`an admin deletes a ${entity}`, async () => {
      assert.equal((await send("DELETE", { entity, id: TEMPLATE.id })).status, 200);
      assert.deepEqual(writes, [`${entity}.delete`]);
      assert.equal(logAuditEvent.mock.callCount(), 1);
    });

    it(`deleting a ${entity} that is already gone answers 404 and writes nothing`, async () => {
      assert.equal((await send("DELETE", { entity, id: "gone" })).status, 404);
      assert.deepEqual(writes, []);
    });

    it(`editing a ${entity} that is already gone answers 404`, async () => {
      assert.equal((await send("PUT", { entity, id: "gone", label: "Renamed" })).status, 404);
      assert.equal(logAuditEvent.mock.callCount(), 0);
    });

    // The form sends "" for an empty box, and Number("") is 0: the top of the list.
    for (const blank of ["", "  ", null]) {
      it(`editing a ${entity} with the sort order ${JSON.stringify(blank)} keeps its place`, async () => {
        assert.equal((await send("PUT", { entity, id: TEMPLATE.id, label: "Renamed", sortOrder: blank })).status, 200);
        assert.equal(edited.label, "Renamed");
        assert.equal(edited.sortOrder, undefined);
      });
    }

    it(`editing a ${entity} saves a sort order that was typed, 0 included`, async () => {
      for (const [typed, saved] of [["4", 4], ["0", 0], [7, 7]] as const) {
        assert.equal((await send("PUT", { entity, id: TEMPLATE.id, sortOrder: typed })).status, 200);
        assert.equal(edited.sortOrder, saved);
      }
    });

    it(`editing a ${entity} refuses a sort order that is not a whole number`, async () => {
      for (const typed of ["first", "1.5"]) {
        const res = await send("PUT", { entity, id: TEMPLATE.id, sortOrder: typed });
        assert.equal(res.status, 400);
        assert.deepEqual((await res.json()).error, "Sort order must be a whole number.");
      }
      assert.deepEqual(writes, []);
    });

    it(`editing a ${entity} clears a description that was emptied and leaves out what was not sent`, async () => {
      await send("PUT", { entity, id: TEMPLATE.id, description: "", active: false });
      assert.equal(edited.description, null);
      assert.equal(edited.active, false);
      assert.equal(edited.label, undefined);
      assert.equal(edited.required, undefined);
    });
  }

  for (const method of ["POST", "PUT", "DELETE"] as const) {
    it(`${method} answers 400 to a body it cannot use`, async () => {
      const broken = new Request("http://localhost/api/teacher/spokes/config", { method, body: "{" });
      assert.equal((await route[method](broken as never)).status, 400);
      for (const body of [null, {}, { entity: "other", id: TEMPLATE.id, label: "New" }]) {
        assert.equal((await send(method, body)).status, 400);
      }
      assert.deepEqual(writes, []);
    });
  }

  for (const id of [undefined, "", 7]) {
    it(`DELETE refuses the id ${JSON.stringify(id)}`, async () => {
      const res = await send("DELETE", { entity: "module", id });
      assert.equal(res.status, 400);
      assert.equal((await res.json()).error, "id is required.");
      assert.deepEqual(writes, []);
    });
  }

  it("an instructor still reads both lists", async () => {
    session = mockTeacherSession();
    assert.equal((await route.GET()).status, 200);
  });
});
