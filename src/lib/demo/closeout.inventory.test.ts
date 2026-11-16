/**
 * The demo closeout's lists against the schema (readiness H10).
 *
 * closeout.ts names tables and columns as plain strings, so the compiler
 * cannot check them. These tests read the schema from Prisma's DMMF and fail
 * when a list names something the schema does not have, and, the other way
 * round, when the schema has a link to Student or SpokesClass that no list
 * mentions. A new student-linked model cannot slip past the tool: adding one
 * fails here until it is deleted by a step, guarded, or kept on purpose.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PrismaClient } from "@prisma/client";
import {
  CLASS_COLUMNS, DELETE_STEPS, GUARDED_REFS, KEPT_ON_PURPOSE, NOT_A_PERSON_ID, RELATIONS_HANDLED_BY_NAME, SET_NULL_LINKS,
  UNMARKED_ON_DEMO_CLASS, tableOf,
} from "./closeout";
import { EDGES, MODELS, modelNamed } from "./closeout.fixtures";

const key = (model: string, column: string) => `${model}.${column}`;

const accountSteps = DELETE_STEPS.filter((step) => step.scope === "account");
const ownedColumns = new Set(accountSteps.flatMap((step) => (step.column ? [key(step.model, step.column)] : [])));
const guardedColumns = new Set(GUARDED_REFS.map((ref) => key(ref.model, ref.column)));
const classColumns = new Set(CLASS_COLUMNS.map((ref) => key(ref.model, ref.column)));
const deletedModels = new Set<string>(DELETE_STEPS.map((step) => step.model));

/** Field and relation names in a where clause that the schema does not have, followed through relations. */
function unknownNames(model: string, where: unknown, path = model): string[] {
  if (typeof where !== "object" || where === null || Array.isArray(where)) return [];
  return Object.entries(where).flatMap(([name, condition]): string[] => {
    if (name === "AND" || name === "OR" || name === "NOT") {
      return (Array.isArray(condition) ? condition : [condition]).flatMap((part) => unknownNames(model, part, path));
    }
    const field = modelNamed(model).fields.find((candidate) => candidate.name === name);
    if (!field) return [`${path}.${name}`];
    return field.kind === "object" ? unknownNames(field.type, condition, `${path}.${name}`) : [];
  });
}

describe("demo closeout inventory", () => {
  it("classifies every foreign key to Student as deleted with its owner or guarded", () => {
    const unclassified = EDGES.filter((edge) => edge.parent === "Student")
      .map((edge) => key(edge.child, edge.from[0]))
      .filter((column) => !ownedColumns.has(column) && !guardedColumns.has(column));

    assert.deepEqual(unclassified, []);
  });

  it("deletes every model with a relation to Student, or keeps it on purpose with a reason", () => {
    const linked = [...new Set(EDGES.filter((edge) => edge.parent === "Student").map((edge) => edge.child))];
    const unaccounted = linked.filter((model) => !deletedModels.has(model) && !Object.hasOwn(KEPT_ON_PURPOSE, model));

    assert.deepEqual(unaccounted, []);
    for (const [model, reason] of Object.entries(KEPT_ON_PURPOSE)) {
      modelNamed(model);
      assert.ok(reason.trim().length > 20, `${model} needs a reason for being kept`);
    }
  });

  it("deletes every model below Student and the demo class that is not kept on purpose", () => {
    // Rows reached through a parent (a certification's requirements, a class's
    // job listings) have no account column, so the rule above cannot see them.
    const cascades = (parent: string): string[] =>
      EDGES.filter((edge) => edge.parent === parent && edge.onDelete === "Cascade" && edge.child !== parent).map((edge) => edge.child);
    const below = new Set<string>();
    let frontier = [...deletedModels].filter((model) => !Object.hasOwn(KEPT_ON_PURPOSE, model) || model === "SpokesClass");
    while (frontier.length > 0) {
      const next = frontier.flatMap(cascades).filter((model) => !below.has(model));
      next.forEach((model) => below.add(model));
      frontier = [...new Set(next)];
    }

    assert.deepEqual([...below].filter((model) => !deletedModels.has(model)), []);
  });

  it("lists every foreign key to SpokesClass as a class column", () => {
    const unlisted = EDGES.filter((edge) => edge.parent === "SpokesClass")
      .map((edge) => key(edge.child, edge.from[0]))
      .filter((column) => !classColumns.has(column));

    assert.deepEqual(unlisted, []);
  });

  it("classifies every text column whose name reads like a person's id", () => {
    // A column that holds an account id with no foreign key is invisible to
    // the rules above. The name is the only clue the schema gives, so the net
    // is wide: `student` anywhere, a `By` or `ById` ending, and the usual
    // names for the person on a row. A column caught by the net that is not a
    // person's id is listed in NOT_A_PERSON_ID with the reason.
    const personLike = /student|(By|ById)$|^(actor|author|owner|user|recipient|advisor|subject|target|instructor|coordinator|teacher|staff|to|from)Id$/i;
    const keysElsewhere = new Set(EDGES.filter((edge) => edge.parent !== "Student").flatMap((edge) => edge.from.map((column) => key(edge.child, column))));
    const caught = MODELS.filter((model) => model.name !== "Student")
      .flatMap((model) => model.fields.filter((field) => field.kind === "scalar" && field.type === "String" && !field.isList && personLike.test(field.name))
        .map((field) => key(model.name, field.name)))
      .filter((column) => !keysElsewhere.has(column));
    const unclassified = caught.filter((column) => !ownedColumns.has(column) && !guardedColumns.has(column) && !Object.hasOwn(NOT_A_PERSON_ID, column));

    assert.ok(caught.length > 90, `the net caught only ${caught.length} columns`);
    assert.deepEqual(unclassified, []);
    for (const column of ["SageMemory.subjectId", "AuditLog.actorId", "AuditLog.targetId", "SageOperation.actorId", "OutboundMessage.toId", "LmsLink.createdBy", "SageSnippet.authorId"]) {
      assert.ok(caught.includes(column), `${column} should be caught by the name net`);
    }
  });

  it("gives a reason for every column it says is not a person's id, and lists none that is deleted or guarded", () => {
    for (const [column, reason] of Object.entries(NOT_A_PERSON_ID)) {
      const [model, name] = column.split(".");
      assert.ok(modelNamed(model).fields.some((field) => field.name === name), `${column} is not in the schema`);
      assert.ok(reason.trim().length > 20, `${column} needs a reason`);
      assert.equal(ownedColumns.has(column) || guardedColumns.has(column), false, `${column} is already handled`);
    }
  });

  it("accounts for every relation, of any delete rule, into a model the tool deletes from", () => {
    // Cascade: the child must be deleted by a step of its own, so the row
    // count check can tell a planned removal from an unplanned one. SetNull:
    // the kept row would be blanked and no count would change, so the run
    // itself must look (SET_NULL_LINKS). Anything else is named with a reason.
    const blankGuarded = new Set(SET_NULL_LINKS.map((link) => key(link.child, link.column)));
    const handling = (edge: (typeof EDGES)[number]): string | null => {
      const column = key(edge.child, edge.from[0]);
      if (Object.hasOwn(RELATIONS_HANDLED_BY_NAME, column)) return "named";
      if (edge.onDelete === "SetNull") return blankGuarded.has(column) ? "blank guard" : null;
      if (edge.parent === "Student") return ownedColumns.has(column) || guardedColumns.has(column) ? "account column" : null;
      if (edge.parent === "SpokesClass") return classColumns.has(column) ? "class column" : null;
      return edge.onDelete === "Cascade" && deletedModels.has(edge.child) ? "deleted with its parent" : null;
    };
    const into = EDGES.filter((edge) => deletedModels.has(edge.parent));

    assert.ok(into.length > 90, `only ${into.length} relations found`);
    assert.deepEqual(into.filter((edge) => handling(edge) === null).map((edge) => `${key(edge.child, edge.from[0])} -> ${edge.parent} (${edge.onDelete})`), []);
    assert.deepEqual(into.filter((edge) => edge.from.length !== 1).map((edge) => key(edge.child, edge.from.join("+"))), []);
  });

  it("guards at run time every SetNull relation into a deleted model, and can read an id on both sides", () => {
    const fromSchema = EDGES.filter((edge) => edge.onDelete === "SetNull" && deletedModels.has(edge.parent)).map((edge) => `${key(edge.child, edge.from[0])} -> ${edge.parent}`).sort();
    const guarded = SET_NULL_LINKS.map((link) => `${key(link.child, link.column)} -> ${link.parent}`).sort();

    assert.ok(fromSchema.length >= 20, `only ${fromSchema.length} SetNull relations found`);
    assert.deepEqual(guarded, fromSchema);
    for (const link of SET_NULL_LINKS) {
      for (const model of [link.child, link.parent]) assert.ok(modelNamed(model).fields.some((field) => field.name === "id" && field.type === "String"), `${model} has no id`);
    }
  });

  it("names only real relations in the list handled by name, each with a reason", () => {
    for (const [column, reason] of Object.entries(RELATIONS_HANDLED_BY_NAME)) {
      assert.ok(EDGES.some((edge) => key(edge.child, edge.from[0]) === column && deletedModels.has(edge.parent)), `${column} is not a relation into a deleted model`);
      assert.ok(reason.trim().length > 20, `${column} needs a reason`);
    }
  });

  it("names only columns the schema has, each a single text column", () => {
    const named = [
      ...DELETE_STEPS.flatMap((step) => (step.column ? [{ model: step.model, column: step.column }] : [])),
      ...GUARDED_REFS.map((ref) => ({ model: ref.model, column: ref.column })),
      ...GUARDED_REFS.flatMap((ref) => (ref.survives.kind === "ownerKey" ? [{ model: ref.model, column: ref.survives.key }] : [])),
      ...CLASS_COLUMNS,
    ];
    const wrong = named.filter(({ model, column }) => {
      const field = modelNamed(model).fields.find((candidate) => candidate.name === column);
      return !field || field.kind !== "scalar" || field.type !== "String" || field.isList;
    });

    assert.deepEqual(wrong, []);
  });

  it("filters only on fields and relations the schema has, however deep the filter goes", () => {
    const ids = ["an-id"];
    const filters = [
      ...DELETE_STEPS.map((step) => ({ model: step.model, where: step.where(ids) })),
      ...UNMARKED_ON_DEMO_CLASS.map((entry) => ({ model: entry.model, where: entry.where(ids) })),
      ...GUARDED_REFS.flatMap((ref) => (ref.survives.kind === "where" ? [{ model: ref.model, where: ref.survives.where(ids) }] : [])),
    ];

    assert.ok(filters.length >= 100);
    assert.deepEqual(filters.flatMap((filter) => unknownNames(filter.model, filter.where)), []);
    assert.deepEqual(unknownNames("Goal", { student: { noSuchColumn: null }, OR: [{ nope: 1 }] }), ["Goal.student.noSuchColumn", "Goal.nope"]);
  });

  it("gives an id column to every model that more than one step deletes from", () => {
    // The preview counts such a model by distinct id, so a row two steps both
    // match is counted once.
    const counts = new Map<string, number>();
    for (const step of DELETE_STEPS) counts.set(step.model, (counts.get(step.model) ?? 0) + 1);
    const withoutId = [...counts].filter(([model, steps]) => steps > 1 && !modelNamed(model).fields.some((field) => field.name === "id"));

    assert.deepEqual(withoutId, []);
  });

  it("names each deleted or guarded column once", () => {
    const all = [...DELETE_STEPS.flatMap((step) => (step.column ? [`${step.scope}:${key(step.model, step.column)}`] : [])),
      ...GUARDED_REFS.map((ref) => `account:${key(ref.model, ref.column)}`)];

    assert.deepEqual(all.filter((entry, index) => all.indexOf(entry) !== index), []);
  });

  it("deletes the accounts last and the demo class just before them", () => {
    assert.deepEqual(DELETE_STEPS.slice(-2).map((step) => step.model), ["SpokesClass", "Student"]);
  });

  it("repeats the demo marker in the statement that deletes accounts", () => {
    // The plan is checked for unmarked accounts before anything is deleted.
    // This is the second lock: the statement itself cannot match one.
    const [accounts] = DELETE_STEPS.slice(-1);

    assert.deepEqual(accounts.where(["an-id"]), { id: { in: ["an-id"] }, demoAccount: { not: null } });
  });

  it("finds a table on the real Prisma client for every model", async () => {
    // Never connects: the client only opens a connection when a query runs.
    const client = new PrismaClient({ datasources: { db: { url: "postgresql://127.0.0.1:1/closeout_inventory" } } });
    try {
      for (const model of MODELS) assert.equal(typeof tableOf(client, model.name).count, "function", model.name);
      assert.throws(() => tableOf(client, "NoSuchModel"), /no table/);
    } finally {
      await client.$disconnect();
    }
  });
});
