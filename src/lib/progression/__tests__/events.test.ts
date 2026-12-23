/* eslint-disable @typescript-eslint/no-explicit-any -- mock.fn() scaffolding is assigned to many different real function signatures; a shared "accept any implementation" escape hatch is intentional for test setup only. */
import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { studentLogKey } from "@/lib/log-keys";

// ---------------------------------------------------------------------------
// awardEvent — idempotency tests
//
// `awardEvent` keys idempotency on the unique constraint
//   (studentId, eventType, sourceType, sourceId)
// declared on ProgressionEvent. The insert is ON CONFLICT DO NOTHING, so a
// repeat comes back as no rows: the function must return false and skip the
// state mutation. It must not be an insert that fails, because every failed
// insert writes an ERROR to the Postgres log and most calls are repeats.
//
// Covers Tests review #2 / #7 in the 2026-05-08 remediation pass.
// ---------------------------------------------------------------------------

const mockInsert = mock.fn() as any;
const mockDelete = mock.fn() as any;
const mockUpdateProgression = mock.fn() as any;

mock.module("@/lib/db", {
  namedExports: {
    prisma: {
      progressionEvent: {
        createManyAndReturn: mockInsert,
        delete: mockDelete,
      },
    },
    prismaAdmin: {
      progressionEvent: {
        createManyAndReturn: mockInsert,
        delete: mockDelete,
      },
    },
  },
});

mock.module("../service", {
  namedExports: {
    updateProgression: mockUpdateProgression,
  },
});

let events: Awaited<typeof import("../events")>;

before(async () => {
  events = await import("../events");
});

describe("awardEvent idempotency", () => {
  beforeEach(() => {
    mockInsert.mock.resetCalls();
    mockDelete.mock.resetCalls();
    mockUpdateProgression.mock.resetCalls();
    mockUpdateProgression.mock.mockImplementation(async () => undefined);
    mockDelete.mock.mockImplementation(async () => undefined);
  });

  it("the same (studentId, eventType, sourceType, sourceId) cannot award twice", async () => {
    let callCount = 0;
    mockInsert.mock.mockImplementation(async () => {
      callCount += 1;
      // The second insert has the same key tuple, so Postgres skips it.
      return callCount === 1 ? [{ id: "evt-1" }] : [];
    });
    const mutate = mock.fn();

    const first = await events.awardEvent({
      studentId: "stu-1",
      eventType: "chat_session",
      sourceType: "conversation",
      sourceId: "conv-1",
      xp: 10,
      mutate,
      rethrowOnFailure: false,
    });

    const second = await events.awardEvent({
      studentId: "stu-1",
      eventType: "chat_session",
      sourceType: "conversation",
      sourceId: "conv-1",
      xp: 10,
      mutate,
      rethrowOnFailure: false,
    });

    assert.equal(first, true, "first call should award");
    assert.equal(second, false, "duplicate call should no-op");
    // The insert was sent both times (the unique key is enforced server-side).
    assert.equal(mockInsert.mock.callCount(), 2);
    for (const call of mockInsert.mock.calls) {
      assert.equal(call.arguments[0].skipDuplicates, true, "a repeat must be skipped, not raise a database error");
    }
    // updateProgression should run exactly once — only on the successful insert.
    assert.equal(mockUpdateProgression.mock.callCount(), 1);
  });

  it("different sourceId values award independently", async () => {
    mockInsert.mock.mockImplementation(async () => [{ id: "evt-x" }]);
    const mutate = mock.fn();

    const first = await events.awardEvent({
      studentId: "stu-1",
      eventType: "chat_session",
      sourceType: "conversation",
      sourceId: "conv-A",
      xp: 10,
      mutate,
      rethrowOnFailure: false,
    });

    const second = await events.awardEvent({
      studentId: "stu-1",
      eventType: "chat_session",
      sourceType: "conversation",
      sourceId: "conv-B",
      xp: 10,
      mutate,
      rethrowOnFailure: false,
    });

    assert.equal(first, true);
    assert.equal(second, true);
    assert.equal(mockInsert.mock.callCount(), 2);
    assert.equal(mockUpdateProgression.mock.callCount(), 2);
  });

  it("missing sourceId is silently allowed by the route — FLAGGED in PR body", async () => {
    // The function signature requires `sourceId: string` at TypeScript level
    // but does not validate it at runtime, so calling with an empty string
    // results in two events sharing the same `(studentId, eventType,
    // sourceType, "")` tuple. The DB unique constraint will catch the second
    // one, but at the route layer this means callers that forget to thread a
    // dedupe key get a single "first writer wins" award rather than an
    // explicit error. Documenting the current behavior here.
    let callCount = 0;
    mockInsert.mock.mockImplementation(async () => {
      callCount += 1;
      return callCount === 1 ? [{ id: "evt-empty-1" }] : [];
    });

    const first = await events.awardEvent({
      studentId: "stu-1",
      eventType: "chat_session",
      sourceType: "conversation",
      sourceId: "",
      xp: 10,
      rethrowOnFailure: false,
    });
    const second = await events.awardEvent({
      studentId: "stu-1",
      eventType: "chat_session",
      sourceType: "conversation",
      sourceId: "",
      xp: 10,
      rethrowOnFailure: false,
    });

    // First award succeeds; second collapses into a no-op.
    assert.equal(first, true);
    assert.equal(second, false);
  });

  it("returns false on a failed insert and does NOT mutate progression", async () => {
    mockInsert.mock.mockImplementation(async () => {
      const err = Object.assign(new Error("some other DB error"), { code: "P9999" });
      throw err;
    });
    const mutate = mock.fn();

    const result = await events.awardEvent({
      studentId: "stu-1",
      eventType: "chat_session",
      sourceType: "conversation",
      sourceId: "conv-X",
      xp: 10,
      mutate,
      rethrowOnFailure: false,
    });

    assert.equal(result, false, "a failed insert should also return false");
    assert.equal(mockUpdateProgression.mock.callCount(), 0, "no state mutation on error");
  });

  it("rethrowOnFailure rethrows a failed insert instead of swallowing it (W2)", async () => {
    // Without this option, awardEvent returns false on ANY failed insert —
    // indistinguishable from the idempotent "already recorded" false. A
    // caller that needs to tell the two apart (e.g. a route that must 500 on
    // a real write failure rather than 200) opts in per-call.
    mockInsert.mock.mockImplementation(async () => {
      const err = Object.assign(new Error("connection reset"), { code: "P9999" });
      throw err;
    });
    const mutate = mock.fn();

    await assert.rejects(
      () =>
        events.awardEvent({
          studentId: "stu-1",
          eventType: "welcome_complete",
          sourceType: "welcome",
          sourceId: "welcome-flow",
          xp: 0,
          mutate,
          rethrowOnFailure: true,
        }),
      /connection reset/,
    );
    assert.equal(mockUpdateProgression.mock.callCount(), 0, "no state mutation on error");
  });

  it("rethrowOnFailure still returns false (no throw) on a repeat — idempotency is preserved (W2)", async () => {
    mockInsert.mock.mockImplementation(async () => []);

    const result = await events.awardEvent({
      studentId: "stu-1",
      eventType: "welcome_complete",
      sourceType: "welcome",
      sourceId: "welcome-flow",
      xp: 0,
      rethrowOnFailure: true,
    });

    assert.equal(result, false, "idempotent repeat must not throw even with rethrowOnFailure");
  });

  it("rethrowOnFailure: false swallows a real failure and returns false", async () => {
    mockInsert.mock.mockImplementation(async () => {
      const err = Object.assign(new Error("connection reset"), { code: "P9999" });
      throw err;
    });

    const result = await events.awardEvent({
      studentId: "stu-1",
      eventType: "chat_session",
      sourceType: "conversation",
      sourceId: "conv-Y",
      xp: 10,
      rethrowOnFailure: false,
    });

    assert.equal(result, false, "a caller that chose false gets false, not a throw");
  });

  // rethrowOnFailure covers both writes. The snapshot step used to throw at a
  // caller that chose false, and those callers save something first: a student
  // whose goal was saved got an error, and trying again added the goal twice.
  for (const rethrowOnFailure of [true, false]) {
    it(`rolls back the event row when updateProgression fails, then ${rethrowOnFailure ? "rethrows" : "returns false"}`, async () => {
      mockInsert.mock.mockImplementation(async () => [{ id: "evt-rollback" }]);
      mockUpdateProgression.mock.mockImplementation(async () => {
        throw new Error("progression write hard-failed");
      });
      const award = () =>
        events.awardEvent({
          studentId: "stu-1",
          eventType: "orientation_complete",
          sourceType: "certification",
          sourceId: "cert-1",
          xp: 100,
          mutate: mock.fn(),
          rethrowOnFailure,
        });

      if (rethrowOnFailure) await assert.rejects(award, /progression write hard-failed/);
      else assert.equal(await award(), false);

      // The just-created event row must be deleted so the unique constraint
      // doesn't block re-applying both the event and the mutation on retry.
      assert.equal(mockDelete.mock.callCount(), 1, "event row should be rolled back");
      assert.deepEqual(mockDelete.mock.calls[0].arguments[0], {
        where: { id: "evt-rollback" },
      });
    });
  }
});

describe("awardEvent logs", () => {
  // A goal award's key is `<student id>:<level>`, and finishing orientation uses the student id itself.
  for (const sourceId of ["stu-1:weekly", "stu-1"]) {
    it(`never write the student id when the key is "${sourceId}"`, async (t) => {
      const lines: string[] = [];
      t.mock.method(console, "error", (...line: unknown[]) => { lines.push(line.map(String).join(" ")); });
      const award = () =>
        events.awardEvent({
          studentId: "stu-1", eventType: "weekly_set", sourceType: "goal", sourceId, xp: 50, mutate: () => {}, rethrowOnFailure: false,
        });

      mockInsert.mock.mockImplementation(async () => { throw new Error("insert failed"); });
      await award();
      mockInsert.mock.mockImplementation(async () => [{ id: "evt-1" }]);
      mockUpdateProgression.mock.mockImplementation(async () => { throw new Error("update failed"); });
      mockDelete.mock.mockImplementation(async () => { throw new Error("delete failed"); });
      await award();

      assert.equal(lines.length, 3, "the insert, the removal and the update each say they failed");
      for (const line of lines) {
        assert.ok(!line.includes("stu-1"), line);
        assert.ok(line.includes(studentLogKey("stu-1")), "failures for one student can still be matched up");
      }
      assert.ok(lines.some((line) => line.includes("evt-1")), "the event that could not be removed can be found");
    });
  }
});
