/**
 * Demo closeout (readiness H10): guards for rows that are about somebody else.
 *
 * Each function here only reads, and returns a count. closeout.ts turns a
 * count above zero into a refusal before anything is deleted. None of them
 * returns, logs or throws an id.
 */
import { Prisma } from "@prisma/client";
import { UNMARKED, chunksOf, countIn, idsOf, tableOf, type Ids, type Row, type Run } from "./closeout.core";

/** How far back a sign that the demo is in use counts. DEPLOY.md tells the owner to wait before running the tool. */
export const RECENT_MINUTES = 30;

/**
 * Signs that the demo is still being served: a marked account created in the
 * last 30 minutes, or one with a message, a conversation or an audit row as
 * actor in that time. The tool cannot see the server's COHORT_DEMO_MODE, and a
 * server with demo mode on would recreate the instructor, the class and the
 * starter students right after the delete, beside real students.
 */
export async function recentDemoActivity(run: Run): Promise<number> {
  const since = { gte: new Date(run.now.getTime() - RECENT_MINUTES * 60_000) };
  const accounts = run.plan.accountIds;
  const signs = [
    await tableOf(run.tx, "Student").count({ where: { demoAccount: { not: null }, createdAt: since } }),
    await countIn(run, "Message", (ids) => ({ studentId: { in: ids }, createdAt: since }), accounts),
    await countIn(run, "Conversation", (ids) => ({ studentId: { in: ids }, OR: [{ createdAt: since }, { updatedAt: since }] }), accounts),
    await countIn(run, "AuditLog", (ids) => ({ actorId: { in: ids }, createdAt: since }), accounts),
  ];
  return signs.filter((count) => count > 0).length;
}

/** Audit target types whose `targetId` is an account or a class. Compared in lower case. */
const PERSON_OR_CLASS = new Set(["student", "class"]);

const text = (row: Row, column: string): string | null => {
  const value = row[column];
  return typeof value === "string" ? value : null;
};

/** Rows of `model` with a planned account in `column`, read batch by batch. */
async function rowsNaming(run: Run, model: string, column: string, select: Readonly<Record<string, true>>): Promise<Row[]> {
  const rows: Row[] = [];
  for (const chunk of chunksOf(run.plan.accountIds, run.chunk)) {
    rows.push(...(await tableOf(run.tx, model).findMany({ where: { [column]: { in: chunk } }, select })));
  }
  return rows;
}

/**
 * Records a planned account is on that are about a person or a class the plan
 * keeps. The closeout deletes audit rows, Sage operations and messages that
 * name a planned account. These three kinds also describe someone else, and
 * deleting them would erase the proof that it happened:
 *
 *   1. an audit row whose actor is planned and whose target is a student or a
 *      class that is not planned. Other target types are left alone on
 *      purpose: an AI audit event puts a conversation id in `targetId`, and
 *      that is not a person.
 *   2. a Sage operation whose actor is planned and whose target student is not.
 *   3. a message to a planned account on a connection of an unmarked student.
 */
export async function recordsAboutOthers(run: Run): Promise<number> {
  const planned = new Set([...run.plan.accountIds, ...run.plan.classIds]);
  const about = (id: string | null): boolean => id !== null && !planned.has(id);
  const audits = (await rowsNaming(run, "AuditLog", "actorId", { targetType: true, targetId: true }))
    .filter((row) => PERSON_OR_CLASS.has((text(row, "targetType") ?? "").toLowerCase()) && about(text(row, "targetId")));
  const operations = (await rowsNaming(run, "SageOperation", "actorId", { targetStudentId: true }))
    .filter((row) => about(text(row, "targetStudentId")));
  const messages = await countIn(run, "OutboundMessage", (ids) => ({ toId: { in: ids }, connection: { student: UNMARKED } }), run.plan.accountIds);
  return audits.length + operations.length + messages;
}

/** A relation the database answers a parent's delete with by blanking the child's column. */
export interface SetNullLink {
  readonly child: string;
  readonly column: string;
  readonly parent: string;
}

type Field = Prisma.DMMF.Field;

/** Prisma's rule when the schema states none: an optional relation is set to null, a required one restricts. */
function setsNull(field: Field): boolean {
  return field.relationOnDelete === "SetNull" || (field.relationOnDelete === undefined && !field.isRequired);
}

/**
 * Every SetNull relation whose parent is one of these models, read from the
 * schema the Prisma client was generated from. Derived, not listed, so a new
 * relation is guarded the day it is added.
 */
export function setNullLinksInto(parents: ReadonlySet<string>): SetNullLink[] {
  return Prisma.dmmf.datamodel.models.flatMap((model) =>
    model.fields
      .filter((field) => field.kind === "object" && field.relationFromFields?.length === 1 && parents.has(field.type) && setsNull(field))
      .map((field) => ({ child: model.name, column: field.relationFromFields?.[0] ?? "", parent: field.type })));
}

/**
 * Kept rows that point, through a SetNull relation, at a row the plan deletes.
 * The database would blank the column on the kept row. No row count changes
 * when that happens, so the count check after the deletes cannot see it, and
 * this has to be looked for directly.
 */
export async function keptRowsThatWouldBeBlanked(
  run: Run,
  links: readonly SetNullLink[],
  plannedIdsOf: (model: string) => Promise<ReadonlySet<string>>,
): Promise<number> {
  let total = 0;
  for (const link of links) {
    const parents: Ids = [...(await plannedIdsOf(link.parent))];
    if (parents.length === 0) continue;
    const alsoDeleted = await plannedIdsOf(link.child);
    for (const chunk of chunksOf(parents, run.chunk)) {
      const pointing = await tableOf(run.tx, link.child).findMany({ where: { [link.column]: { in: chunk } }, select: { id: true } });
      total += idsOf(pointing, "id").filter((id) => !alsoDeleted.has(id)).length;
    }
  }
  return total;
}
