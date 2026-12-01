/**
 * awardEvent's failure logs carry no student identifier. For the orientation
 * milestone the event's `sourceId` is the student's own id, so neither line
 * may print it; each carries the one-way `studentKey` instead
 * (.claude/rules/security.md, Data Privacy).
 */
import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { studentLogKey } from "@/lib/log-keys";

const STUDENT = "ckstudent00000000000000s1";
const errors: Array<Record<string, unknown>> = [];
let createFails = false;
let deleteFails = false;

mock.module("@/lib/db", {
  namedExports: {
    prisma: {
      progressionEvent: {
        create: async () => {
          if (createFails) throw new Error("store unavailable");
          return { id: "event-1" };
        },
        delete: async () => {
          if (deleteFails) throw new Error("store unavailable");
          return {};
        },
      },
    },
  },
});
mock.module("@/lib/logger", {
  namedExports: {
    logger: {
      debug: () => undefined,
      info: () => undefined,
      warn: () => undefined,
      error: (_message: string, fields: Record<string, unknown>) => errors.push(fields),
    },
  },
});
mock.module("./service", {
  namedExports: {
    updateProgression: async () => {
      throw new Error("progression store unavailable");
    },
  },
});

let awardEvent: typeof import("./events").awardEvent;
before(async () => {
  ({ awardEvent } = await import("./events"));
});

beforeEach(() => {
  errors.length = 0;
  createFails = false;
  deleteFails = false;
});

const award = () =>
  awardEvent({
    studentId: STUDENT,
    eventType: "orientation_complete",
    sourceType: "orientation",
    sourceId: STUDENT,
    xp: 75,
    mutate: () => undefined,
  });

function assertNoStudentId(fields: Record<string, unknown>): void {
  assert.equal(JSON.stringify(fields).includes(STUDENT), false, JSON.stringify(fields));
  assert.equal("sourceId" in fields, false);
  assert.equal(fields.studentKey, studentLogKey(STUDENT));
  assert.equal(fields.eventType, "orientation_complete");
  assert.equal(fields.sourceType, "orientation");
}

describe("awardEvent failure logs", () => {
  it("logs a failed event write with a student key, never the source id", async () => {
    createFails = true;
    assert.equal(await award(), false);
    assert.equal(errors.length, 1);
    assertNoStudentId(errors[0]!);
  });

  it("logs a failed roll-back with a student key, never the source id", async () => {
    deleteFails = true;
    await assert.rejects(award(), /progression store unavailable/);
    assert.equal(errors.length, 1);
    assertNoStudentId(errors[0]!);
  });
});
