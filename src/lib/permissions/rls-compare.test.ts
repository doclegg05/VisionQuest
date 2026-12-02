import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  checkSnapshot,
  disagreementKey,
  disagreements,
  mergeForWrite,
  parseSnapshot,
  ruleFinding,
  type Disagreement,
  type PinnedDisagreement,
} from "./rls-compare";
import { RLS_SHAPES, same } from "./rls-model";
import { S } from "./vocabulary";

/** A disagreement with nothing route-only and an explaining finding by hand. */
const explained: PinnedDisagreement = {
  recordType: "caseNotes",
  shape: "caseNote",
  role: "teacher",
  action: "update",
  route: "wrote-it-and-my-classes",
  database: "my-classes",
  explanation: { by: "hand", findings: ["P16"] },
};

const strip = ({ explanation: _explanation, ...entry }: PinnedDisagreement): Disagreement => entry;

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

  it("fails a rule claim the rule does not make", () => {
    const claimed: PinnedDisagreement = { ...explained, explanation: { by: "rule", finding: "P22" } };
    const problems = checkSnapshot([claimed], [strip(claimed)]);
    assert.equal(problems.length, 1);
    assert.match(problems[0] ?? "", /^rule P22 does not apply \(the rule gives none\)/);
  });

  it("fails a hand entry that names no finding", () => {
    const empty: PinnedDisagreement = { ...explained, explanation: { by: "hand", findings: [] } };
    assert.match(checkSnapshot([empty], [strip(empty)])[0] ?? "", /^unexplained: /);
  });
});

describe("widening the case-note policy so students read and write their own notes", () => {
  const file = path.join(process.cwd(), "src", "lib", "permissions", "rls-disagreements.json");
  const pinned = parseSnapshot(JSON.parse(readFileSync(file, "utf8")));
  const widened = { ...RLS_SHAPES, caseNote: { ...RLS_SHAPES.caseNote, rules: { ...RLS_SHAPES.caseNote.rules, student: same(S) } } };
  const current = disagreements(widened);
  const added = current.filter((entry) => entry.recordType === "caseNotes" && entry.role === "student");

  it("produces new student entries, which no rule may file", () => {
    assert.deepEqual(added.map((entry) => entry.action).sort(), ["create", "delete", "read", "update"]);
    for (const entry of added) assert.equal(ruleFinding(entry), null, entry.action);
  });

  it("--write adds them as unreviewed and the check stays red until a person names a finding", () => {
    const { next, refused } = mergeForWrite(pinned, current);
    assert.deepEqual(refused, []);
    const problems = checkSnapshot(next, current);
    assert.deepEqual(
      problems,
      added.map((entry) => `unreviewed: ${disagreementKey(entry)} route=${entry.route} database=${entry.database}`),
    );
    const reviewed = next.map((entry): PinnedDisagreement =>
      added.some((fresh) => disagreementKey(fresh) === disagreementKey(entry))
        ? { ...entry, explanation: { by: "hand", findings: ["P6"] } }
        : entry,
    );
    assert.deepEqual(checkSnapshot(reviewed, current), []);
  });

  it("a person cannot clear them by claiming the own-rows rule", () => {
    const claimed = mergeForWrite(pinned, current).next.map((entry): PinnedDisagreement =>
      entry.explanation.by === "unreviewed" ? { ...entry, explanation: { by: "rule", finding: "P21" } } : entry,
    );
    assert.equal(checkSnapshot(claimed, current).length, added.length);
  });
});

describe("rule findings", () => {
  const base = { recordType: "studentWork", shape: "ownerManaged", action: "read" } as const;

  it("tags a gap of exactly the actor's own rows as P21", () => {
    assert.equal(ruleFinding({ ...base, role: "coordinator", route: "none", database: "self" }), "P21");
    assert.equal(ruleFinding({ ...base, action: "update", role: "coordinator", route: "none", database: "self" }), "P21");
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

  it("files no delete, no write to an account and nothing on the sensitive record types", () => {
    assert.equal(ruleFinding({ ...base, action: "delete", role: "coordinator", route: "none", database: "self" }), null);
    assert.equal(ruleFinding({ ...base, recordType: "studentAccount", shape: "studentRow", action: "create", role: "student", route: "none", database: "self" }), null);
    for (const recordType of ["signInSecrets", "chatTranscript", "wellbeing", "caseNotes", "auditLog"] as const) {
      assert.equal(ruleFinding({ ...base, recordType, role: "admin", route: "none", database: "all" }), null, recordType);
    }
  });

  it("treats all rows and all rows plus own as the same answer", () => {
    const keys = new Set(disagreements().map((entry) => `${entry.route}|${entry.database}`));
    assert.equal(keys.has("all,self|all"), false);
    assert.equal(keys.has("all|all,self"), false);
  });
});
