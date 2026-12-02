/**
 * Fixtures and probes for the database agreement test
 * (permission-table-rls.db.test.ts). Seeds, as the superuser, one row per
 * probed table for every owner the model distinguishes, and reads or writes
 * them back under a role's RLS context (RH1).
 *
 * Owners: the actors themselves (so "own" and "none" are told apart), a
 * student inside the actors' class and region, and a student and an
 * instructor outside them.
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { grantAllows, type Actor, type Resource } from "./policy";
import { RLS_SHAPES, type RlsCell, type RlsGrant, type RlsShapeName } from "./rls-model";
import type { Role } from "./vocabulary";

export type Tx = Prisma.TransactionClient;

/** Every row's text field holds this, so a probe update writes the value already there. */
export const PROBE_TEXT = "permission probe";

export const OWNER_KEYS = ["studentIn", "studentOut", "teacher", "teacherOut", "admin", "coordinator", "programCoordinator", "cdc"] as const;
export type OwnerKey = (typeof OWNER_KEYS)[number];

export const OWNER_ROLE: { readonly [K in OwnerKey]: string } = {
  studentIn: "student",
  studentOut: "student",
  teacher: "teacher",
  teacherOut: "teacher",
  admin: "admin",
  coordinator: "coordinator",
  programCoordinator: "program_coordinator",
  cdc: "cdc",
};

/** The owner who acts for each role. */
export const ACTOR_KEY: { readonly [R in Role]: OwnerKey } = {
  student: "studentIn",
  teacher: "teacher",
  admin: "admin",
  coordinator: "coordinator",
  program_coordinator: "programCoordinator",
  cdc: "cdc",
};

export interface World {
  regionIn: string;
  regionOut: string;
  classIn: string;
  classOut: string;
  /** A class with no region and no instructor; only the staff enrollments sit here. */
  classNone: string;
  users: Record<OwnerKey, string>;
}

/** Ledger rows of SageOperation, by who acted and whether a student is named. */
export type LedgerTag = "none" | "student-actor" | "staff-untargeted" | "staff-targeted";

/**
 * One probed row: its id, the facts `can()` reads, and the facts only the
 * database-only grants read. Every field is always present; "" or null means
 * the row has no such fact.
 */
export interface ProbeRow {
  readonly id: string;
  readonly resource: Resource;
  /** Student.role of the row's subject, or "" for rows about no person. */
  readonly subjectRole: string;
  /** Appointment.advisorId, or null. */
  readonly advisorId: string | null;
  /** Connection.status, or null. */
  readonly status: string | null;
  readonly ledger: LedgerTag;
}

export function actorFor(world: World, role: Role): Actor {
  const everything = role === "admin" || role === "program_coordinator";
  return {
    id: world.users[ACTOR_KEY[role]],
    role,
    managedClassIds: everything ? [world.classIn, world.classOut] : role === "teacher" || role === "coordinator" ? [world.classIn] : [],
    managedRegionIds: everything ? [world.regionIn, world.regionOut] : role === "coordinator" ? [world.regionIn] : [],
    enrolledClassIds: role === "student" ? [world.classIn] : [],
  };
}

/** A person row about `owner`: the inside student is in the inside class and region. */
export function personRow(world: World, id: string, owner: OwnerKey, subjectRole: string = OWNER_ROLE[owner]): ProbeRow {
  const classIds = owner === "studentIn" ? [world.classIn] : owner === "studentOut" ? [world.classOut] : [];
  const regionIds = owner === "studentIn" ? [world.regionIn] : owner === "studentOut" ? [world.regionOut] : [];
  return {
    id,
    subjectRole,
    advisorId: null,
    status: null,
    ledger: "none",
    resource: { shape: "person", type: "studentWork", subjectId: world.users[owner], classIds, regionIds },
  };
}

/** A row about no person (a class, a region, a program record). */
export function plainRow(id: string, resource: Resource): ProbeRow {
  return { id, resource, subjectRole: "", advisorId: null, status: null, ledger: "none" };
}

const STAFF_ROW_ROLES = ["teacher", "admin", "coordinator", "cdc"];
const HIRED_OR_LATER = ["hired", "started", "retained_30", "retained_60", "retained_90"];

function isSelf(actor: Actor, row: ProbeRow): boolean {
  return grantAllows({ kind: "self" }, actor, row.resource);
}

function rlsGrantAllows(grant: RlsGrant, actor: Actor, row: ProbeRow): boolean {
  switch (grant.kind) {
    case "staff-row":
      return STAFF_ROW_ROLES.includes(row.subjectRole);
    case "staff-subject":
      return row.subjectRole !== "student" && row.subjectRole !== "";
    case "every-student":
      return row.subjectRole === "student";
    case "advisor":
      return row.advisorId !== null && row.advisorId === actor.id;
    case "self-if-proposed":
      return isSelf(actor, row) && row.status === "proposed";
    case "self-before-hired":
      return isSelf(actor, row) && row.status !== null && !HIRED_OR_LATER.includes(row.status);
    case "own-student-actor":
      return row.ledger === "student-actor" && isSelf(actor, row);
    case "staff-ledger":
      return row.ledger === "staff-untargeted";
    case "active-row":
      return row.status === "active";
    default:
      return grantAllows(grant, actor, row.resource);
  }
}

/** Whether a database-model cell reaches the row. */
export function rlsAllows(cell: RlsCell, actor: Actor, row: ProbeRow): boolean {
  return cell.some((grant) => rlsGrantAllows(grant, actor, row));
}

const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "::1", "[::1]"];

/**
 * The database test seeds and deletes rows, so it runs only against a database
 * that is BOTH on a loopback host AND named *_ci or *_local, with no `host`
 * query parameter (libpq lets `?host=` override the URL's host).
 */
export function isLoopbackTestDatabase(databaseUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    return false;
  }
  const params = [...url.searchParams.keys()].map((name) => name.toLowerCase());
  if (params.includes("host") || params.includes("hostaddr")) return false;
  const database = url.pathname.replace(/^\//, "");
  return LOOPBACK_HOSTS.includes(url.hostname) && /(_ci|_local)$/i.test(database);
}

export function rulesFor(shape: RlsShapeName, role: Role) {
  return RLS_SHAPES[shape].rules[role];
}

/** Seeds one row per owner in a person table and returns the probe rows. */
export async function seedPerOwner(
  world: World,
  create: (studentId: string, owner: OwnerKey) => Promise<{ id: string }>,
  subjectRoleOf: (owner: OwnerKey) => string = (owner) => OWNER_ROLE[owner],
): Promise<ProbeRow[]> {
  const rows: ProbeRow[] = [];
  for (const owner of OWNER_KEYS) {
    const { id } = await create(world.users[owner], owner);
    rows.push(personRow(world, id, owner, subjectRoleOf(owner)));
  }
  return rows;
}

export async function seedWorld(db: PrismaClient, suffix: string): Promise<World> {
  const regionIn = (await db.region.create({ data: { name: `In ${suffix}`, code: `IN-${suffix}` } })).id;
  const regionOut = (await db.region.create({ data: { name: `Out ${suffix}`, code: `OUT-${suffix}` } })).id;
  const classIn = (await db.spokesClass.create({ data: { name: `In ${suffix}`, code: `CIN-${suffix}`, regionId: regionIn } })).id;
  const classOut = (await db.spokesClass.create({ data: { name: `Out ${suffix}`, code: `COUT-${suffix}`, regionId: regionOut } })).id;
  const classNone = (await db.spokesClass.create({ data: { name: `None ${suffix}`, code: `CNONE-${suffix}` } })).id;
  const make = async (owner: OwnerKey): Promise<string> =>
    (await db.student.create({
      data: { studentId: `${owner}-${suffix}`, displayName: PROBE_TEXT, role: OWNER_ROLE[owner], passwordHash: "x" },
      select: { id: true },
    })).id;
  const users: Record<OwnerKey, string> = {
    studentIn: await make("studentIn"),
    studentOut: await make("studentOut"),
    teacher: await make("teacher"),
    teacherOut: await make("teacherOut"),
    admin: await make("admin"),
    coordinator: await make("coordinator"),
    programCoordinator: await make("programCoordinator"),
    cdc: await make("cdc"),
  };
  await db.spokesClassInstructor.createMany({
    data: [
      { classId: classIn, instructorId: users.teacher },
      { classId: classOut, instructorId: users.teacherOut },
    ],
  });
  await db.regionCoordinator.create({ data: { regionId: regionIn, coordinatorId: users.coordinator } });
  await db.studentClassEnrollment.createMany({
    data: [
      { classId: classIn, studentId: users.studentIn, status: "active" },
      { classId: classOut, studentId: users.studentOut, status: "active" },
      // Staff enrollments exercise the SELF grant on enrollment rows. managed_student_ids
      // returns anyone enrolled in a class the actor instructs or in a class whose region the
      // actor coordinates (every region, for a program coordinator), whatever the enrolled
      // account's role (finding P35). So these sit in a class with no region and no
      // instructor, which no actor's managed set reaches; a program coordinator still reads
      // the rows through instructor_class_ids, which covers every class.
      { classId: classNone, studentId: users.teacher, status: "active" },
      { classId: classNone, studentId: users.coordinator, status: "active" },
    ],
  });
  return { regionIn, regionOut, classIn, classOut, classNone, users };
}

/** Runs `fn` as `vq_app` with the RLS settings the app derives for `role`. */
export function asRole<T>(db: PrismaClient, rlsRole: string, userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SET LOCAL ROLE vq_app`);
    await tx.$executeRawUnsafe(`SELECT set_config('app.current_user_id', $1, true)`, userId);
    await tx.$executeRawUnsafe(`SELECT set_config('app.current_role', $1, true)`, rlsRole);
    await tx.$executeRawUnsafe(`SELECT set_config('app.current_student_id', $1, true)`, rlsRole === "student" ? userId : "");
    return fn(tx);
  });
}

/** True for a row-level-security refusal, and nothing else: a missing GRANT reads "permission denied for table". */
export function isRlsPolicyViolation(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error);
  return text.includes("violates row-level security policy");
}
