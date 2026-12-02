/**
 * What row-level security alone allows, table by table (RH1).
 *
 * The permission table says what a request gets through the routes. This
 * file models what the database would allow for the same role, so the two can
 * be compared:
 *
 *   RLS_SHAPES      one entry per distinct policy text, with the table the
 *                   database test probes and the grants per role and action.
 *                   Update is split into USING and WITH CHECK, because a row
 *                   that passes USING and fails WITH CHECK throws (42501)
 *                   instead of being skipped.
 *   RLS_TABLES and EXPLANATIONS live in rls-tables.ts: which shape answers
 *   for each table, and the finding behind each disagreement.
 */
import type { ModelName } from "./records";
import { A, ALL, MC, MR, MY_CLASSES, MY_REGION, NONE, P, S, S_MC, SELF, type Grant, type Role } from "./vocabulary";

/** Grants only the database model needs, for rows the permission table never names. */
export type RlsOnlyGrant =
  /** A staff account row: role teacher, admin, coordinator or cdc (student_self_access). */
  | { readonly kind: "staff-row" }
  /** A record whose subject is not a student (sage_memory_* teacher branch). */
  | { readonly kind: "staff-subject" }
  /** Any student account, enrolled or not (managed_student_ids for a program coordinator). */
  | { readonly kind: "every-student" };

export type RlsGrant = Grant | RlsOnlyGrant;
export type RlsCell = readonly RlsGrant[];

export const DB_ACTIONS = ["read", "create", "update", "delete"] as const;
export type DbAction = (typeof DB_ACTIONS)[number];

export interface RlsRoleRules {
  readonly read: RlsCell;
  readonly create: RlsCell;
  readonly updateUsing: RlsCell;
  readonly updateCheck: RlsCell;
  readonly delete: RlsCell;
}

export type RlsRules = { readonly [R in Role]: RlsRoleRules };

/** Which actions the database test tries for a shape. Reads always. */
export type ProbedWrites = "none" | "update" | "create-update-delete";

export interface RlsShape {
  readonly probe: ModelName;
  readonly writes: ProbedWrites;
  readonly rules: RlsRules;
}

const STAFF_ROW: RlsGrant = { kind: "staff-row" };
const STAFF_SUBJECT: RlsGrant = { kind: "staff-subject" };
const EVERY_STUDENT: RlsGrant = { kind: "every-student" };

function same(cell: RlsCell, writes: RlsCell = cell): RlsRoleRules {
  return { read: cell, create: writes, updateUsing: writes, updateCheck: writes, delete: writes };
}

function readOnly(cell: RlsCell): RlsRoleRules {
  return same(cell, NONE);
}

const NO_ACCESS = same(NONE);

export const RLS_SHAPES = {
  /** "studentId" = me, or a managed student for the teacher role, or admin; tree readers write only their own rows. */
  ownerManaged: {
    probe: "Goal",
    writes: "create-update-delete",
    rules: {
      student: same(S),
      teacher: same(S_MC),
      admin: same(A),
      coordinator: same([SELF, MY_REGION], S),
      program_coordinator: same([SELF, ALL], S),
      cdc: same(S),
    },
  },
  /** As ownerManaged, and tree readers neither read nor write anyone else's rows. */
  ownerManagedTreeBlocked: {
    probe: "MoodEntry",
    writes: "create-update-delete",
    rules: {
      student: same(S),
      teacher: same(S_MC),
      admin: same(A),
      coordinator: same(S),
      program_coordinator: same(S),
      cdc: same(S),
    },
  },
  /** No owner branch: managed students for the teacher role, or admin. Tree readers read but do not write. */
  caseNote: {
    probe: "CaseNote",
    writes: "create-update-delete",
    rules: {
      student: NO_ACCESS,
      teacher: same(MC),
      admin: same(A),
      coordinator: readOnly(MR),
      program_coordinator: readOnly(A),
      cdc: NO_ACCESS,
    },
  },
  /** As caseNote, and tree readers are blocked from reading too. */
  failedExtraction: {
    probe: "FailedExtraction",
    writes: "none",
    rules: {
      student: NO_ACCESS,
      teacher: same(MC),
      admin: same(A),
      coordinator: NO_ACCESS,
      program_coordinator: NO_ACCESS,
      cdc: NO_ACCESS,
    },
  },
  /** Read only: every row for admin and the teacher role; own rows for the student role. No write policy. */
  teacherReadsAll: {
    probe: "Wager",
    writes: "none",
    rules: {
      student: readOnly(S),
      teacher: readOnly(A),
      admin: readOnly(A),
      coordinator: readOnly(A),
      program_coordinator: readOnly(A),
      cdc: readOnly(S),
    },
  },
  /** Every row for admin and the teacher role, own rows for the student role; tree readers write only their own. */
  consent: {
    probe: "ConsentRecord",
    writes: "none",
    rules: {
      student: same(S),
      teacher: same(A),
      admin: same(A),
      coordinator: same(A, S),
      program_coordinator: same(A, S),
      cdc: same(S),
    },
  },
  /** Own rows, or admin. */
  ownerOnly: {
    probe: "SecurityQuestionAnswer",
    writes: "none",
    rules: {
      student: same(S),
      teacher: same(S),
      admin: same(A),
      coordinator: same(S),
      program_coordinator: same(S),
      cdc: same(S),
    },
  },
  /** student_self_access plus the restrictive delete and tree-reader policies. */
  studentRow: {
    probe: "Student",
    writes: "update",
    rules: {
      student: same(S),
      teacher: { read: [SELF, MY_CLASSES, STAFF_ROW], create: MC, updateUsing: [SELF, MY_CLASSES, STAFF_ROW], updateCheck: S_MC, delete: S_MC },
      admin: same(A),
      coordinator: { read: [SELF, MY_REGION, STAFF_ROW], create: S, updateUsing: S, updateCheck: S, delete: S },
      program_coordinator: { read: [SELF, EVERY_STUDENT, STAFF_ROW], create: S, updateUsing: S, updateCheck: S, delete: S },
      cdc: same(S),
    },
  },
  /** sage_memory_*: the teacher role reaches managed students' memories and every staff memory. */
  sageMemory: {
    probe: "SageMemory",
    writes: "none",
    rules: {
      student: { read: S, create: S, updateUsing: NONE, updateCheck: NONE, delete: NONE },
      teacher: same([MY_CLASSES, STAFF_SUBJECT]),
      admin: same(A),
      coordinator: same(S),
      program_coordinator: same(S),
      cdc: { read: S, create: S, updateUsing: NONE, updateCheck: NONE, delete: NONE },
    },
  },
  /** Enrollment rows: own, classes the teacher role reaches (regions for coordinators), or admin. */
  enrollment: {
    probe: "StudentClassEnrollment",
    writes: "none",
    rules: {
      student: same(S),
      teacher: same(MC),
      admin: same(A),
      coordinator: same(MR, NONE),
      program_coordinator: same(A, NONE),
      cdc: same(S),
    },
  },
  /** Class rows: enrolled for the student role, reached classes for the teacher role, or admin. */
  spokesClass: {
    probe: "SpokesClass",
    writes: "none",
    rules: {
      student: readOnly([{ kind: "enrolled" }]),
      teacher: same(MC),
      admin: same(A),
      coordinator: readOnly(MR),
      program_coordinator: readOnly(A),
      cdc: readOnly([{ kind: "enrolled" }]),
    },
  },
  /** Class settings: as spokesClass, written by the teacher role for reached classes. */
  classScoped: {
    probe: "JobClassConfig",
    writes: "none",
    rules: {
      student: readOnly([{ kind: "enrolled" }]),
      teacher: same(MC),
      admin: same(A),
      coordinator: readOnly(MR),
      program_coordinator: readOnly(A),
      cdc: readOnly([{ kind: "enrolled" }]),
    },
  },
  /** Region placement of instructors: own row, coordinated regions, or admin. Writes admin only. */
  regionInstructor: {
    probe: "RegionInstructor",
    writes: "none",
    rules: {
      student: NO_ACCESS,
      teacher: readOnly(S),
      admin: same(A),
      coordinator: readOnly(MR),
      program_coordinator: readOnly(A),
      cdc: NO_ACCESS,
    },
  },
  /** Admin only. */
  adminOnly: {
    probe: "GrantGoal",
    writes: "update",
    rules: {
      student: NO_ACCESS,
      teacher: NO_ACCESS,
      admin: same(A),
      coordinator: NO_ACCESS,
      program_coordinator: NO_ACCESS,
      cdc: NO_ACCESS,
    },
  },
  /** Everyone reads; admin writes. */
  readAllWriteAdmin: {
    probe: "OrientationItem",
    writes: "update",
    rules: {
      student: readOnly(A),
      teacher: readOnly(A),
      admin: same(A),
      coordinator: readOnly(A),
      program_coordinator: readOnly(A),
      cdc: readOnly(A),
    },
  },
  /** Everyone reads; admin and the teacher role write, tree readers excepted. */
  readAllWriteTeacher: {
    probe: "CareerEvent",
    writes: "update",
    rules: {
      student: readOnly(A),
      teacher: same(A),
      admin: same(A),
      coordinator: readOnly(A),
      program_coordinator: readOnly(A),
      cdc: readOnly(A),
    },
  },
  /** Admin and the teacher role only. */
  staffOnly: {
    probe: "Employer",
    writes: "none",
    rules: {
      student: NO_ACCESS,
      teacher: same(A),
      admin: same(A),
      coordinator: same(A, NONE),
      program_coordinator: same(A, NONE),
      cdc: NO_ACCESS,
    },
  },
  /** Active rows for everyone, every row for admin and the teacher role. */
  formTemplate: {
    probe: "FormTemplate",
    writes: "none",
    rules: {
      student: readOnly(P),
      teacher: same(A),
      admin: same(A),
      coordinator: same(A, NONE),
      program_coordinator: same(A, NONE),
      cdc: readOnly(P),
    },
  },
  /** ProgramDocument rows with audience TEACHER. */
  staffDocument: {
    probe: "ProgramDocument",
    writes: "none",
    rules: {
      student: NO_ACCESS,
      teacher: same(A),
      admin: same(A),
      coordinator: same(A, NONE),
      program_coordinator: same(A, NONE),
      cdc: NO_ACCESS,
    },
  },
  /** ProgramDocument rows with audience BOTH. */
  everyoneDocument: {
    probe: "ProgramDocument",
    writes: "none",
    rules: {
      student: readOnly(A),
      teacher: same(A),
      admin: same(A),
      coordinator: same(A, NONE),
      program_coordinator: same(A, NONE),
      cdc: readOnly(A),
    },
  },
} as const satisfies Record<string, RlsShape>;

export type RlsShapeName = keyof typeof RLS_SHAPES;
