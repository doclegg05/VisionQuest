/**
 * FS10: the layout-audit teacher cleanup runs against DATABASE_URL, which can
 * be production. It may delete only the approvals OF its candidate accounts.
 * An approval a candidate GAVE to a real student is that student's access, so
 * the cleanup counts those and refuses --apply while any exist.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { applyRefusal, planApprovalCleanup } from "./layout-audit-approvals.mjs";

function fakePrisma(rows) {
  const matches = (where, row) => {
    const inList = (cond, value) => (cond.in ? cond.in.includes(value) : true) && (cond.notIn ? !cond.notIn.includes(value) : true);
    return Object.entries(where).every(([key, cond]) => inList(cond, row[key]));
  };
  return {
    orientationApproval: {
      count: async ({ where }) => rows.filter((row) => matches(where, row)).length,
    },
  };
}

const CANDIDATES = ["t1", "t2"];

describe("planApprovalCleanup", () => {
  it("deletes only approvals whose student is a candidate", async () => {
    const plan = await planApprovalCleanup(fakePrisma([]), CANDIDATES);
    assert.deepEqual(plan.deleteWhere, { studentId: { in: CANDIDATES } });
  });

  it("counts approvals a candidate gave to someone who is not a candidate", async () => {
    const plan = await planApprovalCleanup(
      fakePrisma([
        { studentId: "real-student", approvedById: "t1" },
        { studentId: "t2", approvedById: "t1" },
        { studentId: "t1", approvedById: "someone" },
        { studentId: "other", approvedById: "someone" },
      ]),
      CANDIDATES,
    );
    assert.equal(plan.ownCount, 2);
    assert.equal(plan.givenToOthersCount, 1);
  });
});

describe("applyRefusal", () => {
  it("refuses while a candidate approved someone else, and says what to do", () => {
    const message = applyRefusal({ deleteWhere: {}, ownCount: 0, givenToOthersCount: 2 });
    assert.equal(
      message,
      "Refusing --apply: these accounts approved orientation for 2 student(s) who are not being deleted. " +
        "Deleting the approvals would lock those students out again. An instructor must approve those students again first, or keep the account.",
    );
  });

  it("allows --apply when no other student's approval names a candidate", () => {
    assert.equal(applyRefusal({ deleteWhere: {}, ownCount: 3, givenToOthersCount: 0 }), null);
  });
});
