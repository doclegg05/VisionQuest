import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";

// OrientationItem and CertTemplate hold the same rows for every student and
// every role (their read policies are `USING (true)`), so one copy serves
// everyone. An empty answer is never kept: an unseeded table, or a read that
// went wrong, must not pin "no orientation" on every student for ten minutes.

let itemCount: number;
let templates: { id: string; certType: string }[];
let itemReads: number;
let templateReads: number;

mock.module("@/lib/db", {
  exports: {
    prisma: {
      orientationItem: { count: async () => { itemReads += 1; return itemCount; } },
      certTemplate: {
        findMany: async ({ where }: { where: { certType: string } }) => {
          templateReads += 1;
          return templates.filter((template) => template.certType === where.certType);
        },
      },
    },
  },
});

let rows: typeof import("./global-rows");
let invalidateGlobalRows: typeof import("./invalidation").invalidateGlobalRows;
before(async () => {
  rows = await import("./global-rows");
  ({ invalidateGlobalRows } = await import("./invalidation"));
});

beforeEach(() => {
  itemCount = 8;
  templates = [{ id: "tpl-1", certType: "ready-to-work" }, { id: "tpl-2", certType: "other" }];
  itemReads = 0;
  templateReads = 0;
  invalidateGlobalRows();
});

describe("global rows", () => {
  it("reads the orientation item count once and serves it from memory after", async () => {
    assert.equal(await rows.readOrientationItemCount(), 8);
    assert.equal(await rows.readOrientationItemCount(), 8);
    assert.equal(itemReads, 1);
  });

  it("reads the Ready-to-Work templates once and serves them from memory after", async () => {
    assert.deepEqual(await rows.readReadyToWorkTemplates(), [{ id: "tpl-1", certType: "ready-to-work" }]);
    assert.deepEqual(await rows.readReadyToWorkTemplates(), [{ id: "tpl-1", certType: "ready-to-work" }]);
    assert.equal(templateReads, 1);
  });

  it("never keeps a count of zero", async () => {
    itemCount = 0;
    assert.equal(await rows.readOrientationItemCount(), 0);
    itemCount = 8;

    assert.equal(await rows.readOrientationItemCount(), 8);
    assert.equal(itemReads, 2);
  });

  it("never keeps an empty template list", async () => {
    templates = [];
    assert.deepEqual(await rows.readReadyToWorkTemplates(), []);
    templates = [{ id: "tpl-1", certType: "ready-to-work" }];

    assert.equal((await rows.readReadyToWorkTemplates()).length, 1);
    assert.equal(templateReads, 2);
  });

  it("reads again after the rows are cleared, as a write to either table does", async () => {
    await rows.readOrientationItemCount();
    await rows.readReadyToWorkTemplates();
    itemCount = 9;
    invalidateGlobalRows();

    assert.equal(await rows.readOrientationItemCount(), 9);
    await rows.readReadyToWorkTemplates();
    assert.deepEqual([itemReads, templateReads], [2, 2]);
  });

  it("reads again after a write to either table goes through the app client", async () => {
    const { applyChatContextWriteThrough } = await import("@/lib/chat-context-write-through");
    await rows.readOrientationItemCount();
    await rows.readReadyToWorkTemplates();

    // What src/lib/db.ts calls after an admin adds an orientation item.
    applyChatContextWriteThrough("OrientationItem", "create", { data: { label: "New item" } }, { id: "item-9" });
    await rows.readOrientationItemCount();
    assert.equal(itemReads, 2);

    applyChatContextWriteThrough("CertTemplate", "update", { where: { id: "tpl-1" }, data: { required: false } }, { id: "tpl-1" });
    await rows.readReadyToWorkTemplates();
    assert.equal(templateReads, 2);
  });

  it("hands each caller its own copy, so one caller cannot change what the next one gets", async () => {
    const first = await rows.readReadyToWorkTemplates();
    first.length = 0;

    assert.equal((await rows.readReadyToWorkTemplates()).length, 1);
  });
});
