import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";

// A caller that already holds a row hands it to fetchStudentReadinessData,
// which then must not read that table again, and must score the student
// exactly as it would have from its own read.

const queries: string[] = [];
const answer = <T>(name: string, value: T) => async () => { queries.push(name); return value; };

const PROGRESSION = { state: JSON.stringify({ certificationsEarned: 0, portfolioItemCount: 0 }) };

mock.module("@/lib/db", {
  exports: {
    prisma: {
      progression: { findUnique: answer("progression", PROGRESSION) },
      orientationProgress: { count: answer("orientationProgress", 6) },
      orientationItem: { count: answer("orientationItem", 12) },
      goal: { findFirst: answer("goal", null) },
      certification: { count: answer("certification", 3) },
      portfolioItem: { count: answer("portfolioItem", 2) },
      resumeData: { findUnique: answer("resumeData", { id: "resume-1" }) },
      publicCredentialPage: { findUnique: answer("publicCredentialPage", { isPublic: false }) },
    },
  },
});

let fetchStudentReadinessData: typeof import("./fetch-readiness-data").fetchStudentReadinessData;
before(async () => { ({ fetchStudentReadinessData } = await import("./fetch-readiness-data")); });
beforeEach(() => { queries.length = 0; });

describe("fetchStudentReadinessData with reads the caller already has", () => {
  it("reads all eight facts itself when it is handed none", async () => {
    await fetchStudentReadinessData("stu-1");

    assert.equal(queries.length, 8);
  });

  it("does not read again what the caller hands it", async () => {
    await fetchStudentReadinessData("stu-1", {
      progression: async () => PROGRESSION,
      orientationDoneCount: async () => 6,
      resumeData: async () => ({ id: "resume-1" }),
    });

    assert.deepEqual([...queries].sort(), ["certification", "goal", "orientationItem", "portfolioItem", "publicCredentialPage"]);
  });

  it("scores the student the same from handed rows as from its own read", async () => {
    const own = await fetchStudentReadinessData("stu-1");
    const handed = await fetchStudentReadinessData("stu-1", {
      progression: async () => PROGRESSION,
      orientationDoneCount: async () => 6,
      resumeData: async () => ({ id: "resume-1" }),
    });

    assert.deepEqual(handed, own);
  });

  it("uses the handed value, not the table: no resume handed means no resume scored", async () => {
    const withResume = await fetchStudentReadinessData("stu-1");
    const without = await fetchStudentReadinessData("stu-1", { resumeData: async () => null });

    assert.equal(withResume.state.resumeCreated, true);
    assert.equal(without.state.resumeCreated, false);
  });
});
