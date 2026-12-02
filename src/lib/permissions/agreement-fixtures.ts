/**
 * Fixtures shared by the agreement tests (agreement.test.ts and
 * agreement-gates.test.ts): classes, students, case notes, sessions, a fake
 * Prisma client that evaluates real where clauses with `matchesWhere`, and
 * the scope facts each fixture declares (RH1). No mocks are installed here;
 * each test file installs its own.
 */
import { matchesWhere } from "../test-helpers";
import type { Actor, PersonResource } from "./policy";
import type { TypeOfShape } from "./records";

export const R1 = "cregion000000000000000001";
export const R2 = "cregion000000000000000002";

export type Session = { id: string; studentId: string; displayName: string; role: string };
export const sessionOf = (id: string, role: string): Session => ({ id, studentId: id, displayName: id, role });

export const SESSIONS = {
  teacher: sessionOf("teacher-1", "teacher"),
  otherTeacher: sessionOf("teacher-2", "teacher"),
  coordinator: sessionOf("coordinator-1", "coordinator"),
  programCoordinator: sessionOf("program-coordinator-1", "program_coordinator"),
  admin: sessionOf("admin-1", "admin"),
  cdc: sessionOf("cdc-1", "cdc"),
  student: sessionOf("student-a", "student"),
} as const;

export interface ClassFixture {
  id: string;
  regionId: string | null;
  instructorIds: string[];
}

export const CLASSES: ClassFixture[] = [
  { id: "class-a", regionId: R1, instructorIds: ["teacher-1"] },
  { id: "class-b", regionId: R2, instructorIds: ["teacher-2"] },
  { id: "class-n", regionId: null, instructorIds: ["teacher-1"] },
];

export const REGION_COORDINATORS: Record<string, string[]> = { [R1]: ["coordinator-1"], [R2]: [] };

/** Student id, then each enrollment as [classId, status]. */
export const STUDENTS: Array<[string, Array<[string, string]>]> = [
  ["student-a", [["class-a", "active"]]],
  ["student-b", [["class-b", "active"]]],
  ["student-n", [["class-n", "completed"]]],
  ["student-archived", [["class-a", "archived"]]],
  ["student-unenrolled", []],
];

function classRow(fixture: ClassFixture) {
  return {
    id: fixture.id,
    name: fixture.id,
    code: fixture.id,
    status: "active",
    instructors: fixture.instructorIds.map((instructorId) => ({ instructorId })),
    region: fixture.regionId
      ? { id: fixture.regionId, coordinators: (REGION_COORDINATORS[fixture.regionId] ?? []).map((coordinatorId) => ({ coordinatorId })) }
      : null,
  };
}

export const classById = new Map(CLASSES.map((fixture) => [fixture.id, fixture]));

export const studentRows = STUDENTS.map(([id, enrollments]) => ({
  id,
  studentId: id,
  displayName: id,
  role: "student",
  isActive: true,
  classEnrollments: enrollments.map(([classId, status]) => {
    const fixture = classById.get(classId);
    if (!fixture) throw new Error(`no class ${classId}`);
    return { classId, status, class: classRow(fixture) };
  }),
}));

/** Case notes: [note id, student, author]. */
export const NOTES: Array<[string, string, string]> = [
  ["note-own-in-class", "student-a", "teacher-1"],
  ["note-other-author", "student-a", "teacher-2"],
  ["note-own-moved-away", "student-b", "teacher-1"],
  ["note-admin", "student-a", "admin-1"],
];

/** Grants the migrations seed (baseline and 20261107100000). */
export const COORDINATOR_PERMISSIONS = [
  "coordinator.dashboard.view",
  "coordinator.class.view.region",
  "coordinator.student.view.region",
  "coordinator.forms.export",
  "coordinator.grant.view",
  "coordinator.grant.edit",
  "coordinator.instructor.metrics.view",
];
export const SEEDED_GRANTS: Record<string, string[]> = {
  coordinator: COORDINATOR_PERMISSIONS,
  program_coordinator: COORDINATOR_PERMISSIONS.filter((key) => key !== "coordinator.grant.edit"),
  admin: COORDINATOR_PERMISSIONS,
};

interface WhereArgs {
  where: Record<string, unknown>;
}

export const fakePrisma = {
  student: {
    findFirst: async (args: WhereArgs) => studentRows.find((row) => matchesWhere(row, args.where)) ?? null,
    findMany: async (args: WhereArgs) => studentRows.filter((row) => matchesWhere(row, args.where)),
  },
  spokesClass: {
    findFirst: async (args: WhereArgs) => CLASSES.map(classRow).find((row) => matchesWhere(row, args.where)) ?? null,
  },
  region: { count: async (args: { where: { id: string } }) => [R1, R2].filter((id) => id === args.where.id).length },
  regionCoordinator: {
    findUnique: async (args: { where: { regionId_coordinatorId: { regionId: string; coordinatorId: string } } }) => {
      const { regionId, coordinatorId } = args.where.regionId_coordinatorId;
      return REGION_COORDINATORS[regionId]?.includes(coordinatorId) ? { regionId } : null;
    },
  },
  caseNote: {
    findUnique: async (args: { where: { id: string } }) => {
      const note = NOTES.find(([id]) => id === args.where.id);
      return note ? { id: note[0], studentId: note[1], authorId: note[2] } : null;
    },
    update: async (args: { where: { id: string } }) => ({
      id: args.where.id,
      category: "general",
      body: "edited",
      updatedAt: new Date("2026-12-01T00:00:00Z"),
    }),
    delete: async (args: { where: { id: string } }) => ({ id: args.where.id }),
  },
};

/** Staff invites the fake admin client holds, by id: [role, regionId]. Filled by the invite tests. */
export const INVITE_ROWS = new Map<string, { role: string; regionId: string | null }>();

export const fakePrismaAdmin = {
  rolePermission: {
    findMany: async (args: { where: { role: { name: string } } }) =>
      (SEEDED_GRANTS[args.where.role.name] ?? []).map((key) => ({ permission: { key } })),
  },
  region: {
    findUnique: async (args: { where: { id: string } }) => ([R1, R2].includes(args.where.id) ? { status: "active" } : null),
  },
  staffInvite: {
    create: async (args: { data: { role: string; regionId: string | null } }) => {
      const id = `cinvite${String(INVITE_ROWS.size).padStart(18, "0")}`;
      INVITE_ROWS.set(id, { role: args.data.role, regionId: args.data.regionId });
      return { id };
    },
    findUnique: async (args: { where: { id: string } }) => {
      const row = INVITE_ROWS.get(args.where.id);
      return row ? { id: args.where.id, ...row, acceptedAt: null, revokedAt: null } : null;
    },
    updateMany: async () => ({ count: 1 }),
  },
};


/** The signed-in session the faked getSession returns. */
export const sessionBox: { current: Session | null } = { current: null };

export async function statusAs(session: Session | null, call: () => Promise<Response>): Promise<number> {
  sessionBox.current = session;
  return (await call()).status;
}

export const request = () => new Request("http://localhost/api/test");

/** Scope facts as the fixtures declare them, independent of the code under test. */
export function actorFacts(session: Session): Actor {
  const everything = session.role === "admin" || session.role === "program_coordinator";
  const coordinated = Object.entries(REGION_COORDINATORS)
    .filter(([, ids]) => ids.includes(session.id))
    .map(([regionId]) => regionId);
  const managedClassIds = CLASSES.filter(
    (fixture) =>
      everything ||
      (session.role === "teacher" && fixture.instructorIds.includes(session.id)) ||
      (session.role === "coordinator" && fixture.regionId !== null && coordinated.includes(fixture.regionId)),
  ).map((fixture) => fixture.id);
  const enrolledClassIds = (STUDENTS.find(([id]) => id === session.id)?.[1] ?? []).map(([classId]) => classId);
  return {
    id: session.id,
    role: session.role,
    managedClassIds,
    managedRegionIds: everything ? [R1, R2] : coordinated,
    enrolledClassIds,
  };
}

const NON_ARCHIVED = new Set(["active", "inactive", "completed", "withdrawn"]);

export function studentFacts(studentId: string): { classIds: string[]; regionIds: string[] } {
  const enrollments = (STUDENTS.find(([id]) => id === studentId)?.[1] ?? []).filter(([, status]) => NON_ARCHIVED.has(status));
  const classIds = enrollments.map(([classId]) => classId);
  const regionIds = classIds.flatMap((classId) => {
    const regionId = classById.get(classId)?.regionId;
    return regionId ? [regionId] : [];
  });
  return { classIds, regionIds };
}

export function personResource(type: TypeOfShape<"person">, studentId: string): PersonResource {
  return { shape: "person", type, subjectId: studentId, ...studentFacts(studentId) };
}

