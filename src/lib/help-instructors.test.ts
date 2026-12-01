import assert from "node:assert/strict";
import { before, describe, it, mock } from "node:test";

// FS10: Help names a student's current instructors. The database is stubbed;
// the filters in listCurrentInstructorNames are the gate under test.

let lastWhere: unknown = null;
let rows: unknown[] = [];
mock.module("@/lib/db", {
  exports: {
    prismaAdmin: {
      studentClassEnrollment: {
        findMany: async (args: { where: unknown; select: unknown }) => {
          lastWhere = args.where;
          return rows;
        },
      },
    },
  },
});

let list: typeof import("./help-instructors").listCurrentInstructorNames;
before(async () => {
  list = (await import("./help-instructors")).listCurrentInstructorNames;
});

const person = (id: string, displayName: string, extra: Partial<{ isActive: boolean; role: string }> = {}) => ({
  instructor: { id, displayName, isActive: true, role: "teacher", ...extra },
});

describe("listCurrentInstructorNames", () => {
  it("asks only for active enrollments in classes that are not archived", async () => {
    rows = [];
    await list("stu-1");
    assert.deepEqual(lastWhere, { studentId: "stu-1", status: "active", class: { status: { not: "archived" } } });
  });

  // Archived classes are left out by the query (pinned above), not here.
  it("keeps active staff once each, sorted, and drops inactive and non-staff accounts", async () => {
    rows = [
      { class: { instructors: [person("t2", "Ben Cole"), person("t1", "Ana Ruiz")] } },
      { class: { instructors: [person("t1", "Ana Ruiz"), person("c1", "Coordinator", { role: "coordinator" })] } },
      { class: { instructors: [person("t3", "Gone Away", { isActive: false })] } },
    ];
    assert.deepEqual(await list("stu-1"), ["Ana Ruiz", "Ben Cole"]);
  });
});
