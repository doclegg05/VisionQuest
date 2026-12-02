import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkSnapshot, disagreementKey, mergeForWrite, ruleFinding, type Disagreement, type PinnedDisagreement } from "./rls-compare";

/** A disagreement with nothing route-only and an explaining finding by hand. */
const explained: PinnedDisagreement = {
  recordType: "caseNotes",
  shape: "caseNote",
  role: "teacher",
  action: "update",
  route: "wrote-it-and-my-classes",
  database: "my-classes",
  findings: ["P16"],
};

const strip = ({ findings: _findings, ...entry }: PinnedDisagreement): Disagreement => entry;

describe("the disagreement snapshot cannot launder a regression", () => {
  it("passes when nothing changed", () => {
    assert.deepEqual(checkSnapshot([explained], [strip(explained)]), []);
  });

  it("fails on a changed route answer, even though the entry was explained", () => {
    const changed: Disagreement = { ...strip(explained), route: "all" };
    const problems = checkSnapshot([explained], [changed]);
    assert.equal(problems.length, 1);
    assert.match(problems[0] ?? "", /^changed: /);
  });

  it("the writer refuses that change and writes nothing, so the test stays red", () => {
    const changed: Disagreement = { ...strip(explained), route: "all" };
    const { refused } = mergeForWrite([explained], [changed]);
    assert.deepEqual(refused, [`changed: ${disagreementKey(explained)}`]);
    assert.notDeepEqual(checkSnapshot([explained], [changed]), []);
  });

  it("the writer refuses a vanished entry: a cell changed until the two answers agree", () => {
    const { refused } = mergeForWrite([explained], []);
    assert.deepEqual(refused, [`gone: ${disagreementKey(explained)}`]);
  });

  it("a new entry no rule explains is written with no finding and still fails the check", () => {
    const fresh: Disagreement = { ...strip(explained), action: "delete" };
    const { next, refused } = mergeForWrite([explained], [strip(explained), fresh]);
    assert.deepEqual(refused, []);
    assert.deepEqual(checkSnapshot(next, [strip(explained), fresh]), [
      `unexplained: ${disagreementKey(fresh)} route=${fresh.route} database=${fresh.database}`,
    ]);
  });
});

describe("rule findings", () => {
  const base = { recordType: "studentWork", shape: "ownerManaged", action: "read" } as const;

  it("tags a gap of exactly the actor's own rows as P21", () => {
    assert.equal(ruleFinding({ ...base, role: "coordinator", route: "none", database: "self" }), "P21");
  });

  it("tags the teacher role's own and class rows, and admin's all rows, as P22", () => {
    assert.equal(ruleFinding({ ...base, role: "teacher", route: "none", database: "my-classes,self" }), "P22");
    assert.equal(ruleFinding({ ...base, role: "admin", route: "none", database: "all" }), "P22");
  });

  it("leaves anything else to a person", () => {
    assert.equal(ruleFinding({ ...base, role: "teacher", route: "none", database: "all" }), null);
    assert.equal(ruleFinding({ ...base, role: "coordinator", route: "none", database: "my-region,self" }), null);
    assert.equal(ruleFinding({ ...base, role: "teacher", route: "my-classes", database: "self" }), null);
  });
});
