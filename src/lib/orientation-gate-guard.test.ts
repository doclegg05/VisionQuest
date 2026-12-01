import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import type { Session } from "./api-error";
import { mockLockedStudentSession, mockStudentSession } from "./test-helpers";

// FS10: requireOrientationApproval, the first statement of every closed page.
// Only the session source and the database are stubbed; the guard, the rule
// file and the welcome facts reader are real.

class RedirectSignal extends Error {}

let session: Session | null = null;
let dbReads = 0;
let welcomeDone = false;

mock.module("@/lib/auth", { exports: { getSession: async () => session } });
mock.module("next/navigation", {
  exports: {
    redirect: (to: string) => {
      throw new RedirectSignal(to);
    },
  },
});
mock.module("@/lib/db", {
  exports: {
    prisma: {
      progressionEvent: { findUnique: async () => { dbReads += 1; return welcomeDone ? { occurredAt: new Date() } : null; } },
      goal: { count: async () => { dbReads += 1; return 0; } },
      conversation: { count: async () => { dbReads += 1; return 0; } },
      orientationProgress: { count: async () => { dbReads += 1; return 0; } },
    },
  },
});

let guard: typeof import("./orientation-gate-guard").requireOrientationApproval;
before(async () => {
  guard = (await import("./orientation-gate-guard")).requireOrientationApproval;
});

beforeEach(() => {
  dbReads = 0;
  welcomeDone = false;
});

async function redirectOf(): Promise<string> {
  try {
    await guard();
  } catch (error) {
    if (error instanceof RedirectSignal) return error.message;
    throw error;
  }
  return "(no redirect)";
}

describe("requireOrientationApproval", () => {
  it("lets an approved student through and reads nothing more than the session", async () => {
    session = mockStudentSession();
    assert.equal((await guard()).id, session.id);
    assert.equal(dbReads, 0, "the launch-metric pins depend on this");
  });

  it("sends a locked student who has not taken the tour to the tour", async () => {
    session = mockLockedStudentSession();
    assert.equal(await redirectOf(), "/welcome");
  });

  it("sends a locked student who finished the tour to Orientation", async () => {
    session = mockLockedStudentSession();
    welcomeDone = true;
    assert.equal(await redirectOf(), "/orientation");
  });

  it("treats a session with no approval fact as locked", async () => {
    session = { id: "s", studentId: "s", displayName: "S", role: "student" };
    welcomeDone = true;
    assert.equal(await redirectOf(), "/orientation");
  });

  it("sends a signed-out visitor to sign in", async () => {
    session = null;
    assert.equal(await redirectOf(), "/");
  });
});
