import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { can, grantAllows, type Actor, type Resource } from "./policy";
import { hasShape } from "./records";
import { cellFor } from "./table";
import { ACTIONS, INVITED_ROLES, RECORD_TYPES, ROLES, type Grant, type RecordType } from "./vocabulary";

/**
 * Generated from the table: every role against every record type and action.
 * For each grant in a cell, one record just inside it must be allowed; a
 * record that misses every grant must be refused, and so must the nearest
 * miss of a cell's only grant.
 *
 * This proves the function reads the table correctly. It does not prove the
 * table is true of the code: that is the agreement tests (agreement.test.ts,
 * agreement-gates.test.ts) and the database test in CI.
 */

const ACTOR_ID = "actor";

function actorFor(role: string): Actor {
  return {
    id: ACTOR_ID,
    role,
    managedClassIds: ["class-in"],
    managedRegionIds: ["region-in"],
    enrolledClassIds: ["class-enrolled"],
  };
}

interface Facts {
  subjectId: string;
  authorId: string;
  creatorId: string;
  classId: string;
  regionId: string;
  published: boolean;
  invitedRole: (typeof INVITED_ROLES)[number];
}

const MISS: Facts = {
  subjectId: "someone-else",
  authorId: "someone-else",
  creatorId: "someone-else",
  classId: "class-out",
  regionId: "region-out",
  published: false,
  invitedRole: "teacher",
};

function build(type: RecordType, facts: Facts): Resource {
  if (hasShape(type, "person")) {
    return { shape: "person", type, subjectId: facts.subjectId, classIds: [facts.classId], regionIds: [facts.regionId] };
  }
  if (hasShape(type, "authored-person")) {
    return {
      shape: "authored-person",
      type,
      subjectId: facts.subjectId,
      authorId: facts.authorId,
      classIds: [facts.classId],
      regionIds: [facts.regionId],
    };
  }
  if (hasShape(type, "class")) {
    return { shape: "class", type, classId: facts.classId, regionId: facts.regionId, creatorId: facts.creatorId };
  }
  if (hasShape(type, "region")) return { shape: "region", type, regionId: facts.regionId };
  if (hasShape(type, "invite")) {
    return { shape: "invite", type, inviterId: facts.creatorId, regionId: facts.regionId, invitedRole: facts.invitedRole };
  }
  if (hasShape(type, "program")) return { shape: "program", type, creatorId: facts.creatorId, published: facts.published };
  throw new Error(`no shape for ${type}`);
}

/** Facts that satisfy one grant and nothing else. */
function inside(grant: Grant): Facts {
  switch (grant.kind) {
    case "self":
      return { ...MISS, subjectId: ACTOR_ID };
    case "enrolled":
      return { ...MISS, classId: "class-enrolled" };
    case "my-classes":
      return { ...MISS, classId: "class-in" };
    case "my-region":
      return { ...MISS, regionId: "region-in" };
    case "all":
      return MISS;
    case "published":
      return { ...MISS, published: true };
    case "created-by-me":
      return { ...MISS, creatorId: ACTOR_ID, authorId: ACTOR_ID };
    case "wrote-it-and-my-classes":
      return { ...MISS, authorId: ACTOR_ID, classId: "class-in" };
    case "invite":
      return {
        ...MISS,
        invitedRole: grant.roles[0] ?? "teacher",
        regionId: grant.reach === "my-region" ? "region-in" : "region-out",
      };
  }
}

/** Facts one step outside a grant, or null when nothing is outside it. */
function nearMisses(grant: Grant): Facts[] {
  switch (grant.kind) {
    case "self":
      return [{ ...MISS, subjectId: "someone-else", classId: "class-in", regionId: "region-in" }];
    case "enrolled":
      return [{ ...MISS, classId: "class-in" }];
    case "my-classes":
      return [{ ...MISS, classId: "class-out", regionId: "region-in" }];
    case "my-region":
      return [{ ...MISS, classId: "class-in", regionId: "region-out" }];
    case "all":
      return [];
    case "published":
      return [{ ...MISS, published: false }];
    case "created-by-me":
      return [{ ...MISS, creatorId: "someone-else", authorId: "someone-else", classId: "class-in" }];
    case "wrote-it-and-my-classes":
      return [
        { ...MISS, authorId: ACTOR_ID, classId: "class-out" },
        { ...MISS, authorId: "someone-else", classId: "class-in" },
      ];
    case "invite": {
      const outsider = INVITED_ROLES.find((role) => !grant.roles.includes(role));
      return [
        ...(outsider ? [{ ...inside(grant), invitedRole: outsider }] : []),
        ...(grant.reach === "my-region" ? [{ ...inside(grant), regionId: "region-out" }] : []),
      ];
    }
  }
}

/** A record outside every grant of the cell, or null when the cell reaches everything. */
function missFor(cell: readonly Grant[]): Facts | null {
  if (cell.some((grant) => grant.kind === "all")) return null;
  const invited = cell.flatMap((grant) => (grant.kind === "invite" ? grant.roles : []));
  const outsider = INVITED_ROLES.find((role) => !invited.includes(role));
  if (!outsider) return null;
  return { ...MISS, invitedRole: outsider };
}

describe("can() reads every cell of the table", () => {
  for (const role of ROLES) {
    for (const type of RECORD_TYPES) {
      for (const action of ACTIONS) {
        const cell = cellFor(role, type, action);
        it(`${role} ${action} ${type}: ${cell.map((grant) => grant.kind).join(", ") || "none"}`, () => {
          for (const grant of cell) {
            assert.equal(can(actorFor(role), action, build(type, inside(grant))), true, `inside ${grant.kind}`);
          }
          const miss = missFor(cell);
          if (miss) assert.equal(can(actorFor(role), action, build(type, miss)), false, "a record that misses every grant");
          const only = cell.length === 1 ? cell[0] : undefined;
          for (const facts of only ? nearMisses(only) : []) {
            assert.equal(can(actorFor(role), action, build(type, facts)), false, `just outside ${only?.kind}`);
          }
        });
      }
    }
  }
});

describe("can() denies by default", () => {
  const everything = build("studentWork", { ...MISS, subjectId: ACTOR_ID, classId: "class-in", regionId: "region-in" });

  it("refuses an unknown role", () => {
    assert.equal(can(actorFor("superuser"), "read", everything), false);
    assert.equal(can(actorFor(""), "read", everything), false);
  });

  it("refuses an actor with an empty id, even on all", () => {
    assert.equal(can({ ...actorFor("admin"), id: "" }, "read", everything), false);
  });

  it("never matches an empty id, even when the actor's id is empty too (grantAllows directly)", () => {
    const empty: Actor = { ...actorFor("teacher"), id: "" };
    const note = build("caseNotes", { ...MISS, subjectId: "", authorId: "", classId: "class-in" });
    assert.equal(grantAllows({ kind: "self" }, empty, note), false);
    assert.equal(grantAllows({ kind: "created-by-me" }, empty, note), false);
    assert.equal(grantAllows({ kind: "wrote-it-and-my-classes" }, empty, note), false);
  });

  it("answers no, without throwing, to an action or record type the table does not know", () => {
    const answer: unknown = Reflect.apply(can, undefined, [actorFor("admin"), "impersonate", everything]);
    assert.equal(answer, false);
    const unknownType: unknown = Reflect.apply(can, undefined, [actorFor("admin"), "read", { ...everything, type: "billing" }]);
    assert.equal(unknownType, false);
  });

  it("refuses an invite for a role that needs a region when it names none, even for a reach of all", () => {
    const invite: Resource = { shape: "invite", type: "staffInvites", inviterId: "x", regionId: null, invitedRole: "teacher" };
    assert.equal(can(actorFor("admin"), "create", invite), false);
    assert.equal(can(actorFor("admin"), "create", { ...invite, invitedRole: "program_coordinator" }), true);
  });

  it("does not let an empty class id match an empty managed class", () => {
    const actor = { ...actorFor("teacher"), managedClassIds: [""] };
    assert.equal(can(actor, "read", build("studentWork", { ...MISS, classId: "" })), false);
  });
});
