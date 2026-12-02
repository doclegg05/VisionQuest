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
 * table. `src/lib/permissions/labels.ts` names each in plain words and lists
 * the tables behind it.
 */
export const RECORD_TYPES = [
  "studentWork",
  "studentAccount",
  "chatList",
  "chatTranscript",
  "wellbeing",
  "sageMemory",
  "caseNotes",
  "followUpQueue",
  "classRoster",
  "regionReports",
  "grantGoals",
  "staffGuides",
  "studentResources",
  "programSetup",
  "curriculumTemplates",
  "aiSettings",
  "auditLog",
  "staffInvites",
] as const;
export type RecordType = (typeof RECORD_TYPES)[number];

/**
 * read, create, update and delete, plus the two actions the code checks
 * separately: `approve` (an instructor confirming a certificate, an outcome
 * or a Sage-proposed goal) and `export` (a CSV, a ZIP of packets or a
 * report download). No impersonation exists in the code.
 */
export const ACTIONS = ["read", "create", "update", "delete", "approve", "export"] as const;
export type Action = (typeof ACTIONS)[number];

/**
 * How far an answer reaches, narrowest first. Every scope except `none` also
 * covers the actor's own records, because every row-level-security branch
 * that grants a wider scope keeps its owner clause.
 */
export const SCOPES = ["none", "own", "my-classes", "my-region", "all"] as const;
export type Scope = (typeof SCOPES)[number];

/** One record type's answers for one role, one per action. */
export type ActionScopes = { readonly [A in Action]: Scope };

/** One record type's answers for every role. */
export type RoleScopes = { readonly [R in Role]: ActionScopes };

/** The whole table: every record type, every role, every action. */
export type PermissionTable = { readonly [T in RecordType]: RoleScopes };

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

/** Position of a scope from narrowest (0) to widest. */
export function scopeRank(scope: Scope): number {
  return SCOPES.indexOf(scope);
}

/**
 * Shorthand for one row of the table, in ACTIONS order:
 * read, create, update, delete, approve, export.
 */
export function row(
  read: Scope,
  create: Scope,
  update: Scope,
  remove: Scope,
  approve: Scope,
  exportScope: Scope,
): ActionScopes {
  return { read, create, update, delete: remove, approve, export: exportScope };
}

/** A row that allows nothing. */
export const NOTHING: ActionScopes = row("none", "none", "none", "none", "none", "none");
