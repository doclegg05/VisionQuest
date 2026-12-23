import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";

// updateProgression saves only when no other write got in first. After three
// lost races it used to log an error and return, so the caller went on as if
// the change had been saved: a finished orientation could stay unrecorded for
// good, because its event row was already on the ledger.

/** The stored row, and how many more writes will lose to someone else's. */
let row = { state: "{}", version: 0 };
let racesToLose = 0;

const prisma = {
  progression: {
    findUnique: async () => ({ ...row }),
    updateMany: async ({ where, data }: { where: { version: number }; data: { state: string; version: number } }) => {
      if (racesToLose > 0) {
        racesToLose -= 1;
        row = { ...row, version: row.version + 1 };
      }
      if (where.version !== row.version) return { count: 0 };
      row = data;
      return { count: 1 };
    },
  },
};
const invalidatePrefix = mock.fn();

mock.module("@/lib/db", { namedExports: { prisma, prismaAdmin: prisma } });
mock.module("@/lib/cache", { namedExports: { invalidatePrefix } });

let service: typeof import("./service");
before(async () => {
  service = await import("./service");
});

const addTen = () => service.updateProgression("student-1", (state) => { state.xp += 10; });
const savedXp = () => (JSON.parse(row.state) as { xp?: number }).xp;

describe("updateProgression when other writes get in first", () => {
  beforeEach(() => {
    row = { state: "{}", version: 0 };
    racesToLose = 0;
    invalidatePrefix.mock.resetCalls();
    mock.method(console, "warn", () => {});
    mock.method(console, "error", () => {});
  });
  afterEach(() => mock.restoreAll());

  it("saves on the last try, once", async () => {
    racesToLose = 2;
    assert.equal((await addTen()).xp, 10);
    assert.equal(savedXp(), 10);
    assert.equal(invalidatePrefix.mock.callCount(), 1);
  });

  it("throws when every try lost, so no caller takes it for saved", async () => {
    racesToLose = 3;
    await assert.rejects(addTen, /not saved/);
    assert.equal(savedXp(), undefined);
    assert.equal(invalidatePrefix.mock.callCount(), 0);
  });
});
