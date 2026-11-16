import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { SECURITY_QUESTIONS } from "@/lib/security-questions";

// The student layout runs two gates on every student page: the Sage notice and
// the recovery questions. Each is a database read that matters only until the
// student has satisfied it. These cases pin that a satisfied answer is
// remembered, and that an unsatisfied student is asked the database every time,
// so a stale answer can neither hold a student at a gate nor let one past it.

const FULL_SET = SECURITY_QUESTIONS.map((question) => question.key);

let questionKeysByStudent: Record<string, string[]>;
let acknowledgedScopesByStudent: Record<string, string[]>;
let questionReads: string[];
let noticeReads: string[];
let failNextRead: boolean;

function maybeFail() {
  if (!failNextRead) return;
  failNextRead = false;
  throw new Error("database offline");
}

mock.module("@/lib/db", {
  exports: {
    prisma: {
      securityQuestionAnswer: {
        findMany: async ({ where }: { where: { studentId: string } }) => {
          questionReads.push(where.studentId);
          maybeFail();
          return (questionKeysByStudent[where.studentId] ?? []).map((questionKey) => ({ questionKey }));
        },
      },
      consentRecord: {
        findFirst: async ({ where }: { where: { studentId: string; scope: string } }) => {
          noticeReads.push(`${where.studentId}|${where.scope}`);
          maybeFail();
          return (acknowledgedScopesByStudent[where.studentId] ?? []).includes(where.scope) ? { id: "ack" } : null;
        },
      },
    },
  },
});

let gates: typeof import("./one-time-gates");
before(async () => { gates = await import("./one-time-gates"); });

beforeEach(() => {
  questionKeysByStudent = {};
  acknowledgedScopesByStudent = {};
  questionReads = [];
  noticeReads = [];
  failNextRead = false;
  for (const studentId of ["stu-a", "stu-b"]) gates.forgetStudentGates(studentId);
});

describe("recovery questions gate", () => {
  it("asks the database every time while the student has no full set", async () => {
    questionKeysByStudent["stu-a"] = FULL_SET.slice(0, 1);

    for (let request = 0; request < 3; request += 1) {
      assert.deepEqual(await gates.readRecoveryQuestionKeys("stu-a"), FULL_SET.slice(0, 1));
    }
    assert.equal(questionReads.length, 3);
  });

  it("stops asking once the full set is on file", async () => {
    questionKeysByStudent["stu-a"] = FULL_SET;

    assert.deepEqual(await gates.readRecoveryQuestionKeys("stu-a"), FULL_SET);
    assert.deepEqual(await gates.readRecoveryQuestionKeys("stu-a"), FULL_SET);
    assert.deepEqual(await gates.readRecoveryQuestionKeys("stu-a"), FULL_SET);
    assert.equal(questionReads.length, 1);
  });

  it("lets a student through on the very next request after they finish setup", async () => {
    await gates.readRecoveryQuestionKeys("stu-a");
    questionKeysByStudent["stu-a"] = FULL_SET;

    assert.deepEqual(await gates.readRecoveryQuestionKeys("stu-a"), FULL_SET);
  });

  it("never answers one student with another's set", async () => {
    questionKeysByStudent["stu-a"] = FULL_SET;
    await gates.readRecoveryQuestionKeys("stu-a");

    assert.deepEqual(await gates.readRecoveryQuestionKeys("stu-b"), []);
    assert.deepEqual(questionReads, ["stu-a", "stu-b"]);
  });

  it("does not remember a failed read", async () => {
    questionKeysByStudent["stu-a"] = FULL_SET;
    failNextRead = true;

    await assert.rejects(gates.readRecoveryQuestionKeys("stu-a"), /database offline/);
    assert.deepEqual(await gates.readRecoveryQuestionKeys("stu-a"), FULL_SET);
    assert.equal(questionReads.length, 2);
  });
});

describe("Sage notice gate", () => {
  it("asks the database every time until the student acknowledges", async () => {
    for (let request = 0; request < 3; request += 1) {
      assert.equal(await gates.readSageNoticeAcknowledged("stu-a", "2026-11-10"), false);
    }
    assert.equal(noticeReads.length, 3);
  });

  it("stops asking once the current version is acknowledged", async () => {
    acknowledgedScopesByStudent["stu-a"] = ["sage_notice:2026-11-10"];

    assert.equal(await gates.readSageNoticeAcknowledged("stu-a", "2026-11-10"), true);
    assert.equal(await gates.readSageNoticeAcknowledged("stu-a", "2026-11-10"), true);
    assert.equal(noticeReads.length, 1);
  });

  it("lets a student through on the very next request after they acknowledge", async () => {
    await gates.readSageNoticeAcknowledged("stu-a", "2026-11-10");
    acknowledgedScopesByStudent["stu-a"] = ["sage_notice:2026-11-10"];

    assert.equal(await gates.readSageNoticeAcknowledged("stu-a", "2026-11-10"), true);
  });

  it("asks again for a new version of the notice, at once", async () => {
    acknowledgedScopesByStudent["stu-a"] = ["sage_notice:2026-11-10"];
    await gates.readSageNoticeAcknowledged("stu-a", "2026-11-10");

    assert.equal(await gates.readSageNoticeAcknowledged("stu-a", "2027-01-01"), false);
  });

  it("never answers one student with another's acknowledgement", async () => {
    acknowledgedScopesByStudent["stu-a"] = ["sage_notice:2026-11-10"];
    await gates.readSageNoticeAcknowledged("stu-a", "2026-11-10");

    assert.equal(await gates.readSageNoticeAcknowledged("stu-b", "2026-11-10"), false);
  });

  it("does not remember a failed read", async () => {
    acknowledgedScopesByStudent["stu-a"] = ["sage_notice:2026-11-10"];
    failNextRead = true;

    await assert.rejects(gates.readSageNoticeAcknowledged("stu-a", "2026-11-10"), /database offline/);
    assert.equal(await gates.readSageNoticeAcknowledged("stu-a", "2026-11-10"), true);
  });
});
