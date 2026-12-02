/**
 * The words the permission table is written in (RH1).
 *
 * Every list here is a `const` tuple, and the table's types are mapped over
 * these unions, so adding a role, record type or action makes `tsc` fail at
 * every place that has not said what the new value may do.
 *
 * Roles are every `Student.role` value the code knows today:
 *   - student, teacher, admin: `scripts/seed-rbac.ts` SYSTEM_ROLES.
 *   - coordinator, cdc: seeded as Role rows in the baseline migration.
 *   - program_coordinator: migration 20261107100000_add_program_coordinator_role,
 *     named in `src/lib/org-roles.ts` (PROGRAM_COORDINATOR).
 */
export const ROLES = [
  "student",
  "teacher",
  "admin",
  "coordinator",
  "program_coordinator",
  "cdc",
] as const;
export type Role = (typeof ROLES)[number];

/**
 * Kinds of records, grouped the way a person thinks of them, not table by
 * table. `records.ts` says which tables sit behind each, and what each
 * record's subject is.
 */
export const RECORD_TYPES = [
  "studentAccount",
  "signInSecrets",
  "studentWork",
  "progressCounts",
  "studentFiles",
  "formsAndSignatures",
  "intakePacket",
  "spokesRecord",
  "jobSearch",
  "connections",
  "employers",
  "contactSettings",
  "appointments",
  "advisorAvailability",
  "chatList",
  "chatTranscript",
  "wellbeing",
  "sageMemory",
  "sageSuggestions",
  "failedExtractions",
  "caseNotes",
  "followUpQueue",
  "classRoster",
  "classJobBoard",
  "regionAssignments",
  "regionReports",
  "grantGoals",
  "staffGuides",
  "studentResources",
  "programSetup",
  "curriculumTemplates",
  "aiSettings",
  "auditLog",
  "staffInvites",
  "messageQueue",
] as const;
export type RecordType = (typeof RECORD_TYPES)[number];

/**
 * read, create, update and delete, plus the two actions the code checks
 * separately: `approve` (an instructor confirming a certificate, an outcome
 * or a Sage-proposed goal) and `export` (a CSV, a ZIP of packets, a student's
 * archive or a report download). No impersonation exists in the code.
 */
export const ACTIONS = ["read", "create", "update", "delete", "approve", "export"] as const;
export type Action = (typeof ACTIONS)[number];

/** Roles a staff invite can name (`InvitableRole` in src/lib/org-roles.ts). */
export const INVITED_ROLES = ["program_coordinator", "coordinator", "teacher"] as const;
export type InvitedRole = (typeof INVITED_ROLES)[number];

/**
 * One way a request can be allowed. A cell is a list of grants and any one of
 * them allows the request; an empty list allows nothing. There is no implied
 * self-access: a cell that lets the actor reach their own records says
 * `self` explicitly.
 *
 * Grants that are conjunctions in today's code are named here, so `can()`
 * requires every fact they need:
 *   - `wrote-it-and-my-classes`: the actor wrote the record AND manages its
 *     subject (case notes).
 *   - `invite`: the invited role is in `roles` AND the invite's region is in
 *     reach (staff invites; `canInviteRole` plus `coordinatorHasRegion`).
 */
export type Grant =
  /** The record is about the actor. */
  | { readonly kind: "self" }
  /** A class the actor is enrolled in (membership, not ownership). */
  | { readonly kind: "enrolled" }
  /** The record is about a student in, or is, a class the actor manages. */
  | { readonly kind: "my-classes" }
  /** The record sits in a region the actor coordinates. */
  | { readonly kind: "my-region" }
  /** Every record of the type. */
  | { readonly kind: "all" }
  /** Program records that are switched on (not archived, active). */
  | { readonly kind: "published" }
  /** The actor created the record (a link, a class, an invite). */
  | { readonly kind: "created-by-me" }
  | { readonly kind: "wrote-it-and-my-classes" }
  | { readonly kind: "invite"; readonly reach: "my-region" | "all"; readonly roles: readonly InvitedRole[] };

export type GrantKind = Grant["kind"];

/** Grants for one action. Empty means no. */
export type Cell = readonly Grant[];

/** One record type's answers for one role, one per action. */
export type ActionRules = { readonly [A in Action]: Cell };

/** One record type's answers for every role. */
export type RoleRules = { readonly [R in Role]: ActionRules };

/** The whole table: every record type, every role, every action. */
export type PermissionTable = { readonly [T in RecordType]: RoleRules };

function includes<T extends string>(list: readonly T[], value: string): value is T {
  return list.some((item) => item === value);
}

export function isRole(value: string): value is Role {
  return includes(ROLES, value);
}

export function isRecordType(value: string): value is RecordType {
  return includes(RECORD_TYPES, value);
}

export function isAction(value: string): value is Action {
  return includes(ACTIONS, value);
}

/** The one parse step for untyped input (a URL, a form, a model's tool call). */
export function parseRequest(action: string, recordType: string): { action: Action; recordType: RecordType } | null {
  if (!isAction(action) || !isRecordType(recordType)) return null;
  return { action, recordType };
}

// Shorthands the table files use. Frozen so no caller can change a shared cell.
export const SELF: Grant = Object.freeze({ kind: "self" });
export const ENROLLED: Grant = Object.freeze({ kind: "enrolled" });
export const MY_CLASSES: Grant = Object.freeze({ kind: "my-classes" });
export const MY_REGION: Grant = Object.freeze({ kind: "my-region" });
export const ALL: Grant = Object.freeze({ kind: "all" });
export const PUBLISHED: Grant = Object.freeze({ kind: "published" });
export const CREATED_BY_ME: Grant = Object.freeze({ kind: "created-by-me" });
export const WROTE_IT_AND_MY_CLASSES: Grant = Object.freeze({ kind: "wrote-it-and-my-classes" });

export const NONE: Cell = Object.freeze([]);
export const S: Cell = Object.freeze([SELF]);
export const E: Cell = Object.freeze([ENROLLED]);
export const MC: Cell = Object.freeze([MY_CLASSES]);
export const MR: Cell = Object.freeze([MY_REGION]);
export const A: Cell = Object.freeze([ALL]);
export const P: Cell = Object.freeze([PUBLISHED]);
export const CBM: Cell = Object.freeze([CREATED_BY_ME]);
export const S_MC: Cell = Object.freeze([SELF, MY_CLASSES]);
export const S_A: Cell = Object.freeze([SELF, ALL]);

/** A role that may do nothing with a record type. */
export const NOTHING: ActionRules = Object.freeze({
  read: NONE, create: NONE, update: NONE, delete: NONE, approve: NONE, export: NONE,
});
