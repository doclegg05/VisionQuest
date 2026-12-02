/**
 * Grants only the database model (rls-model.ts) needs, for rows the
 * permission table never names (RH1).
 */
export type RlsOnlyGrant =
  /** A staff account row: role teacher, admin, coordinator or cdc (student_self_access). */
  | { readonly kind: "staff-row" }
  /** A record whose subject is not a student (sage_memory_* teacher branch). */
  | { readonly kind: "staff-subject" }
  /** Any student account, enrolled or not (managed_student_ids for a program coordinator). */
  | { readonly kind: "every-student" }
  /** The row names the actor as its advisor (appointment_access teacher branch). */
  | { readonly kind: "advisor" }
  /** The actor's own row, inserted as "proposed" (connection_insert student branch). */
  | { readonly kind: "self-if-proposed" }
  /** The actor's own row, not yet hired or later (connection_update student branch). */
  | { readonly kind: "self-before-hired" }
  /** A ledger row a student acted in themselves (sage_operation_read student branch). */
  | { readonly kind: "own-student-actor" }
  /** A ledger row a staff member acted in with no target student (the CASE ... ELSE true branch). */
  | { readonly kind: "staff-ledger" }
  /** An active row (advisor_availability_read: active = true). */
  | { readonly kind: "active-row" };

export const STAFF_ROW: RlsOnlyGrant = { kind: "staff-row" };
export const STAFF_SUBJECT: RlsOnlyGrant = { kind: "staff-subject" };
export const EVERY_STUDENT: RlsOnlyGrant = { kind: "every-student" };
export const ADVISOR: RlsOnlyGrant = { kind: "advisor" };
export const SELF_IF_PROPOSED: RlsOnlyGrant = { kind: "self-if-proposed" };
export const SELF_BEFORE_HIRED: RlsOnlyGrant = { kind: "self-before-hired" };
export const OWN_STUDENT_ACTOR: RlsOnlyGrant = { kind: "own-student-actor" };
export const STAFF_LEDGER: RlsOnlyGrant = { kind: "staff-ledger" };
export const ACTIVE_ROW: RlsOnlyGrant = { kind: "active-row" };
