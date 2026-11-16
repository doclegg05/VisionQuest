/**
 * Demo closeout (readiness H10): what the tool counts and does not delete.
 *
 * Two kinds of count. Orphans: rows that point at an account or a class that
 * does not exist, in a column the database does not check because it has no
 * foreign key. A server that is still running can write such a row after the
 * closeout has deleted the account, and nothing else would ever find it, so
 * the preview counts them and the owner runs it again after the apply. And
 * rows left behind: settings, notifications, listings and stored files that
 * still mention the demo, which the tool keeps because they belong to the
 * program or to other people.
 *
 * Everything here only reads, and returns numbers.
 */
import { Prisma } from "@prisma/client";
import { UNMARKED, chunksOf, countIn, idsOf, tableOf, type CloseoutTx, type Ids, type Run } from "./closeout.core";

/** A column that holds an account id or a class id with no foreign key behind it. */
export interface SoftRef {
  readonly model: string;
  readonly column: string;
  readonly points: "account" | "class";
  /** For a column that can hold several kinds of id: the column that says which, and the values that mean this kind. */
  readonly when?: { readonly column: string; readonly in: readonly string[] };
}

export interface OrphanCounts {
  readonly total: number;
  /** By `Model.column`. Every column that was looked at is listed, zero included. */
  readonly byColumn: Readonly<Record<string, number>>;
}

const fieldsOf = (model: string): readonly Prisma.DMMF.Field[] =>
  Prisma.dmmf.datamodel.models.find((candidate) => candidate.name === model)?.fields ?? [];

/** True when a relation of the model uses this column as its key. */
export function isForeignKey(model: string, column: string): boolean {
  return fieldsOf(model).some((field) => field.relationFromFields?.includes(column) === true);
}

/** True when the column may be empty. Prisma refuses a null filter on one that may not. */
function isOptional(model: string, column: string): boolean {
  return fieldsOf(model).some((field) => field.name === column && !field.isRequired);
}

/**
 * Values these columns hold that are not an id: the system as actor
 * (SageOperation), and a wager resolved by rule (src/lib/sage/wagers.ts).
 */
const NOT_AN_ID = new Set(["system", "deterministic"]);

async function allIds(tx: CloseoutTx, model: string): Promise<ReadonlySet<string>> {
  return new Set(idsOf(await tableOf(tx, model).findMany({ where: {}, select: { id: true } }), "id"));
}

/**
 * Rows that point at an account or a class that does not exist. After an
 * apply every count must be 0. A count above 0 that was there before the
 * apply is older than the closeout.
 */
export async function countOrphans(tx: CloseoutTx, refs: readonly SoftRef[]): Promise<OrphanCounts> {
  const existing = { account: await allIds(tx, "Student"), class: await allIds(tx, "SpokesClass") };
  const byColumn: Record<string, number> = {};
  for (const ref of refs) {
    const filled = isOptional(ref.model, ref.column) ? { [ref.column]: { not: null } } : {};
    const where = ref.when ? { ...filled, [ref.when.column]: { in: ref.when.in } } : filled;
    const values = idsOf(await tableOf(tx, ref.model).findMany({ where, select: { [ref.column]: true } }), ref.column);
    const key = `${ref.model}.${ref.column}`;
    byColumn[key] = (byColumn[key] ?? 0) + values.filter((value) => !existing[ref.points].has(value) && !NOT_AN_ID.has(value)).length;
  }
  return { total: Object.values(byColumn).reduce((sum, count) => sum + count, 0), byColumn };
}

export interface LeftBehind {
  /** Program settings whose value holds a demo class id, such as a pilot class list. */
  readonly settingsNamingDemoClass: number;
  /** Notifications to staff with no demo mark whose title or body holds a demo student's name. */
  readonly staffNotificationsNamingDemoStudents: number;
  /** Opportunity listings copied from a job lead of the demo class. */
  readonly opportunitiesFromDemoJobLeads: number;
}

/** Names shorter than this would match by accident. */
const SHORTEST_NAME = 4;
/** Names tried in one statement. Each becomes two conditions, on the title and on the body. */
const NAMES_PER_STATEMENT = 100;

async function settingsNaming(run: Run): Promise<number> {
  const seen = new Set<string>();
  for (const classId of run.plan.classIds) {
    const rows = await tableOf(run.tx, "SystemConfig").findMany({ where: { value: { contains: classId } }, select: { id: true } });
    idsOf(rows, "id").forEach((id) => seen.add(id));
  }
  return seen.size;
}

/**
 * The names are read to build the filter and go no further. A notification
 * has no column for the student it is about, so the name in its text is the
 * only link, and a real student with the same name would be counted too. That
 * is why this is a count for the owner to look into and never a delete.
 */
async function staffNotificationsNaming(run: Run): Promise<number> {
  const names = new Set<string>();
  for (const chunk of chunksOf(run.plan.accountIds, run.chunk)) {
    const rows = await tableOf(run.tx, "Student").findMany({ where: { id: { in: chunk }, role: "student" }, select: { displayName: true } });
    idsOf(rows, "displayName").filter((name) => name.trim().length >= SHORTEST_NAME).forEach((name) => names.add(name));
  }
  const seen = new Set<string>();
  for (const chunk of chunksOf([...names], NAMES_PER_STATEMENT)) {
    const mentions = chunk.flatMap((name) => [{ title: { contains: name } }, { body: { contains: name } }]);
    const rows = await tableOf(run.tx, "Notification").findMany({
      where: { student: { demoAccount: null, role: { not: "student" } }, OR: mentions }, select: { id: true },
    });
    idsOf(rows, "id").forEach((id) => seen.add(id));
  }
  return seen.size;
}

async function opportunitiesFromLeads(run: Run): Promise<number> {
  let total = 0;
  for (const classes of chunksOf(run.plan.classIds, run.chunk)) {
    const leads: Ids = idsOf(await tableOf(run.tx, "JobLead").findMany({ where: { classId: { in: classes } }, select: { id: true } }), "id");
    for (const chunk of chunksOf(leads, run.chunk)) total += await tableOf(run.tx, "Opportunity").count({ where: { sourceJobLeadId: { in: chunk } } });
  }
  return total;
}

export async function countLeftBehind(run: Run): Promise<LeftBehind> {
  return {
    settingsNamingDemoClass: await settingsNaming(run),
    staffNotificationsNamingDemoStudents: await staffNotificationsNaming(run),
    opportunitiesFromDemoJobLeads: await opportunitiesFromLeads(run),
  };
}

/**
 * Folders in file storage that belong to the planned accounts. A stored file's
 * key is `<account id>/<random name>` (generateStorageKey in src/lib/storage.ts),
 * so the folder is the part before the first slash. Returned as a number: the
 * folder names are account ids.
 */
export async function storageFolders(run: Run): Promise<number> {
  const folders = new Set<string>();
  for (const chunk of chunksOf(run.plan.accountIds, run.chunk)) {
    const rows = await tableOf(run.tx, "FileUpload").findMany({ where: { studentId: { in: chunk } }, select: { storageKey: true } });
    idsOf(rows, "storageKey").forEach((key) => folders.add(key.split("/")[0]));
  }
  return folders.size;
}

/**
 * Audit rows the plan deletes whose actor is not a planned account: a real
 * teacher who looked at a demo student, for one. They go because they are
 * about demo data. The closeout's own audit entry keeps how many there were.
 */
export async function auditRowsByOtherActors(run: Run): Promise<number> {
  const planned = new Set(run.plan.accountIds);
  let total = 0;
  for (const chunk of chunksOf([...run.plan.accountIds, ...run.plan.classIds], run.chunk)) {
    const rows = await tableOf(run.tx, "AuditLog").findMany({ where: { targetId: { in: chunk } }, select: { actorId: true } });
    total += idsOf(rows, "actorId").filter((actor) => !planned.has(actor)).length;
  }
  return total;
}

/** The accounts, by whether they carry the demo mark. */
export interface PeopleCounts {
  readonly marked: { readonly students: number; readonly instructors: number; readonly demoClasses: number };
  /** People and pages the tool does not touch. It only counts them, and cannot tell a mock account from a real one. */
  readonly unmarked: {
    readonly students: number;
    readonly staffByRole: { readonly teacher: number; readonly admin: number; readonly coordinator: number; readonly other: number };
    readonly enrolledInDemoClass: number;
    readonly publicCredentialPages: number;
    readonly publicCredentialPagesSwitchedOn: number;
  };
}

const KNOWN_STAFF_ROLES = ["teacher", "admin", "coordinator"] as const;

export async function countPeople(run: Run): Promise<PeopleCounts> {
  const students = tableOf(run.tx, "Student");
  const pages = tableOf(run.tx, "PublicCredentialPage");
  const staff = (role: string) => students.count({ where: { ...UNMARKED, role } });
  return {
    marked: {
      students: await students.count({ where: { demoAccount: "student" } }),
      instructors: await students.count({ where: { demoAccount: "instructor" } }),
      demoClasses: run.plan.classIds.length,
    },
    unmarked: {
      students: await staff("student"),
      staffByRole: {
        teacher: await staff("teacher"),
        admin: await staff("admin"),
        coordinator: await staff("coordinator"),
        other: await students.count({ where: { ...UNMARKED, role: { notIn: ["student", ...KNOWN_STAFF_ROLES] } } }),
      },
      enrolledInDemoClass: await countIn(run, "StudentClassEnrollment", (ids) => ({ classId: { in: ids }, student: UNMARKED }), run.plan.classIds),
      publicCredentialPages: await pages.count({ where: { student: UNMARKED } }),
      publicCredentialPagesSwitchedOn: await pages.count({ where: { student: UNMARKED, isPublic: true } }),
    },
  };
}
