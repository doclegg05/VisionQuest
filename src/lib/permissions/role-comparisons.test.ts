import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addTallies, countInText, matchesInText, ZERO } from "./role-comparisons";

describe("role comparison counter", () => {
  it("counts each family on sample lines", () => {
    const sample = [
      `if (session.role === "admin") {}`,
      `if ("teacher" !== actorRole) {}`,
      `if (session.role === PROGRAM_COORDINATOR) {}`,
      `if (INVITER_ROLES.includes(session.role)) {}`,
      `switch (role) { case "student": break; }`,
      `const STAFF = ["teacher", "admin"];`,
      `const SEEN = new Set(["coordinator", "program_coordinator"]);`,
      `if (SEEN.has(session.role)) {}`,
      `const tool = { requiredRoles: ["student", "teacher"] };`,
      `const typed = { requiredRoles: ["admin"] };`,
      `if (isStaffRole(session.role) || seesWholeState(role)) {}`,
      `export function isStaffRole(role: string) { return true; }`,
    ].join("\n");
    assert.deepEqual(countInText(sample), {
      equality: 2, constant: 1, includes: 1, setHas: 1, case: 1, inlineList: 2, registry: 2, predicate: 2,
    });
  });

  it("ignores chat message roles, which are not role names", () => {
    const sample = `if (message.role === "user" || m.role === "assistant") {} const r = ["user", "assistant"];`;
    assert.deepEqual(countInText(sample), ZERO);
  });

  it("does not count a list that mixes a role name with other words", () => {
    assert.equal(countInText(`const x = ["admin", "banana"];`).inlineList, 0);
  });

  it("lists the matched text for a family", () => {
    assert.deepEqual(matchesInText(`a.role === "cdc"`, "equality"), [`a.role === "cdc"`]);
  });

  it("adds tallies", () => {
    const one = countInText(`x.role === "admin"`);
    assert.equal(addTallies(one, one).equality, 2);
  });
});
