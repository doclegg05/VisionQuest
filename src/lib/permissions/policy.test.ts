import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { can, scopeAllows, type Actor, type Resource } from "./policy";
import { scopeFor } from "./table";
import { ACTIONS, RECORD_TYPES, ROLES, type RecordType, type Scope } from "./vocabulary";

/**
 * Generated from the table: every role against every record type and action,
 * with one record just inside the cell's scope and one just outside it.
 */

function actorFor(role: string): Actor {
  return { id: "actor", role, managedClassIds: ["class-in"], managedRegionIds: ["region-in"] };
}

function resource(type: RecordType, ownerId: string | null, classIds: string[], regionIds: string[]): Resource {
  return { type, ownerId, classIds, regionIds };
}

/** A record the scope reaches, or null when nothing can be inside `none`. */
function insideOf(scope: Scope, type: RecordType): Resource | null {
  switch (scope) {
    case "none":
      return null;
    case "own":
      return resource(type, "actor", [], []);
    case "my-classes":
      return resource(type, "someone-else", ["class-in"], []);
    case "my-region":
      return resource(type, "someone-else", [], ["region-in"]);
    case "all":
      return resource(type, "someone-else", ["class-out"], ["region-out"]);
  }
}

/** The nearest record the scope does not reach, or null when `all` leaves nothing outside. */
function outsideOf(scope: Scope, type: RecordType): Resource | null {
  switch (scope) {
    case "none":
      return resource(type, "actor", ["class-in"], ["region-in"]);
    case "own":
      return resource(type, "someone-else", ["class-in"], ["region-in"]);
    case "my-classes":
      return resource(type, "someone-else", ["class-out"], ["region-in"]);
    case "my-region":
      return resource(type, "someone-else", ["class-in"], ["region-out"]);
    case "all":
      return null;
  }
}

describe("can() matches the table for every cell", () => {
  for (const role of ROLES) {
    for (const type of RECORD_TYPES) {
      for (const action of ACTIONS) {
        const scope = scopeFor(role, type, action);
        it(`${role} ${action} ${type} is ${scope}`, () => {
          const inside = insideOf(scope, type);
          const outside = outsideOf(scope, type);
          if (inside) assert.equal(can(actorFor(role), action, inside), true, "inside the scope");
          if (outside) assert.equal(can(actorFor(role), action, outside), false, "outside the scope");
        });
      }
    }
  }
});

describe("can() denies by default", () => {
  const everything = resource("studentWork", "actor", ["class-in"], ["region-in"]);

  it("refuses an unknown role", () => {
    assert.equal(can(actorFor("superuser"), "read", everything), false);
    assert.equal(can(actorFor(""), "read", everything), false);
  });

  it("refuses an unknown action", () => {
    assert.equal(can(actorFor("admin"), "impersonate", everything), false);
  });

  it("refuses an unknown record type", () => {
    assert.equal(can(actorFor("admin"), "read", { ...everything, type: "billing" }), false);
  });

  it("does not treat a null owner as the actor's own record", () => {
    const actor: Actor = { ...actorFor("student"), id: "" };
    assert.equal(scopeAllows("own", actor, resource("studentWork", null, [], [])), false);
  });
});
