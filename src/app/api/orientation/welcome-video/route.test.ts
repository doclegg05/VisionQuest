import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { mockStudentSession } from "@/lib/test-helpers";

const student = mockStudentSession();
const mockSyncStudentAlerts = mock.fn<(studentId: string) => Promise<void>>();
/** The writes that were saved, in order. */
let saved: string[] = [];
let awardFails = false;

// Fails the way the real awardEvent does.
async function awardEvent({ rethrowOnFailure }: { rethrowOnFailure: boolean }): Promise<boolean> {
  if (awardFails) {
    if (rethrowOnFailure) throw new Error("Progression was not saved");
    return false;
  }
  if (saved.includes("xp")) return false;
  saved.push("xp");
  return true;
}

mock.module("@/lib/auth", { namedExports: { getSession: async () => student } });
mock.module("@/lib/db", {
  namedExports: {
    prisma: {
      orientationItem: { findUnique: async () => ({ id: "welcome-video" }) },
      orientationProgress: { upsert: async () => { saved.push("step"); return {}; } },
    },
  },
});
mock.module("@/lib/progression/events", { namedExports: { awardEvent } });
mock.module("@/lib/advising", { namedExports: { syncStudentAlerts: mockSyncStudentAlerts } });

let route: typeof import("./route");
before(async () => {
  route = await import("./route");
});

// Holds the mocked alert sync open, calls the handler, and fails if the
// response waited on the sync (prod, 2026-09-07: ~45 s on "Submitting...").
type SyncMock = {
  mock: { mockImplementation: (impl: (studentId: string) => Promise<void>) => void };
};

async function respondsWithoutWaiting(sync: SyncMock, call: () => Promise<Response>): Promise<Response> {
  let release: () => void = () => undefined;
  sync.mock.mockImplementation(() => new Promise<void>((resolve) => {
    release = resolve;
  }));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timed out">((resolve) => {
    timer = setTimeout(() => resolve("timed out"), 2000);
  });
  const outcome = await Promise.race([call(), timeout]);
  clearTimeout(timer);
  release();
  await new Promise((resolve) => setImmediate(resolve));
  if (outcome === "timed out") assert.fail("the response waited on the alert sync");
  return outcome;
}

describe("POST /api/orientation/welcome-video", () => {
  beforeEach(() => {
    saved = [];
    awardFails = false;
    mockSyncStudentAlerts.mock.resetCalls();
    mockSyncStudentAlerts.mock.mockImplementation(async () => undefined);
    mock.method(console, "error", () => {});
  });

  it("saves the step and its XP", async () => {
    const res = await route.POST();
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, awarded: true, xp: 25 });
    assert.deepEqual([...saved].sort(), ["step", "xp"]);
  });

  // The player does not send a finished video again, so a step saved without
  // its XP would lose the XP for good.
  it("answers an error and leaves the step open when the XP is not saved, so a second try awards it", async () => {
    awardFails = true;
    assert.equal((await route.POST()).status, 500);
    assert.deepEqual(saved, []);

    awardFails = false;
    assert.equal((await (await route.POST()).json()).awarded, true);
    assert.deepEqual([...saved].sort(), ["step", "xp"]);
  });

  it("answers without waiting for the alert sync, and still starts it for the student", async () => {
    const res = await respondsWithoutWaiting(mockSyncStudentAlerts, () => route.POST());
    assert.equal(res.status, 200);
    assert.equal(mockSyncStudentAlerts.mock.callCount(), 1);
    assert.deepEqual(mockSyncStudentAlerts.mock.calls[0].arguments, [student.id]);
  });
});
