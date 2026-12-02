/**
 * RLS shapes with conditions of their own: appointments (an advisor branch),
 * connections (status conditions), SPOKES child rows (through their record),
 * the Sage action ledger, and advisor availability (active rows). Part of the
 * model in rls-model.ts (RH1).
 */
import {
  ACTIVE_ROW,
  ADVISOR,
  EVERY_STUDENT,
  OWN_STUDENT_ACTOR,
  SELF_BEFORE_HIRED,
  SELF_IF_PROPOSED,
  STAFF_LEDGER,
} from "./rls-grants";
import { readOnly, same, type RlsShape } from "./rls-model-types";
import { A, MC, MY_CLASSES, MY_REGION, NONE, S, S_MC, SELF } from "./vocabulary";

export const RELATION_SHAPES = {
  /** appointment_access: own rows, the advisor's rows and managed students for the teacher role, or admin. */
  appointment: {
    probe: "Appointment",
    writes: "create-update-delete",
    rules: {
      student: same(S),
      teacher: same([SELF, MY_CLASSES, ADVISOR]),
      admin: same(A),
      coordinator: same([SELF, MY_REGION, ADVISOR], S),
      program_coordinator: same([SELF, EVERY_STUDENT, ADVISOR], S),
      cdc: same(S),
    },
  },
  /**
   * Connection: a student reads their own, inserts only as "proposed", and
   * changes their own only before hired (and only to approve or withdraw).
   * No delete policy, so nobody deletes through RLS.
   */
  connection: {
    probe: "Connection",
    writes: "create-update",
    rules: {
      student: { read: S, create: [SELF_IF_PROPOSED], updateUsing: [SELF_BEFORE_HIRED], updateCheck: S, delete: NONE },
      // connection_read's owner clause applies to every role; insert and update have none for non-students.
      teacher: { read: S_MC, create: MC, updateUsing: MC, updateCheck: MC, delete: NONE },
      admin: { read: A, create: A, updateUsing: A, updateCheck: A, delete: NONE },
      // The teacher branch reaches managed students; the tree-reader policies allow only own rows; together, none.
      coordinator: { read: [SELF, MY_REGION], create: NONE, updateUsing: NONE, updateCheck: NONE, delete: NONE },
      program_coordinator: { read: [SELF, EVERY_STUDENT], create: NONE, updateUsing: NONE, updateCheck: NONE, delete: NONE },
      cdc: { read: S, create: [SELF_IF_PROPOSED], updateUsing: [SELF_BEFORE_HIRED], updateCheck: S, delete: NONE },
    },
  },
  /**
   * SPOKES checklist, module and follow-up rows, through their SpokesRecord.
   * The subquery runs under SpokesRecord's own policy, which keeps unlinked
   * records admin-only, so the teacher branch's "studentId IS NULL" reaches
   * nothing.
   */
  spokesChild: {
    probe: "SpokesChecklistProgress",
    writes: "none",
    rules: {
      student: readOnly(S),
      teacher: same(S_MC),
      admin: same(A),
      coordinator: readOnly([SELF, MY_REGION]),
      program_coordinator: readOnly([SELF, EVERY_STUDENT]),
      cdc: readOnly(S),
    },
  },
  /**
   * sage_operation_read, _write (insert) and _update, and the tree-reader block
   * on actorId. No delete policy. Only reads are probed.
   */
  sageOperation: {
    probe: "SageOperation",
    writes: "none",
    rules: {
      student: { read: [OWN_STUDENT_ACTOR], create: [OWN_STUDENT_ACTOR], updateUsing: NONE, updateCheck: NONE, delete: NONE },
      teacher: { read: [MY_CLASSES, STAFF_LEDGER], create: A, updateUsing: A, updateCheck: A, delete: NONE },
      admin: { read: A, create: A, updateUsing: A, updateCheck: A, delete: NONE },
      coordinator: { read: S, create: S, updateUsing: S, updateCheck: S, delete: NONE },
      program_coordinator: { read: S, create: S, updateUsing: S, updateCheck: S, delete: NONE },
      cdc: { read: NONE, create: [OWN_STUDENT_ACTOR], updateUsing: NONE, updateCheck: NONE, delete: NONE },
    },
  },
  /**
   * advisor_availability_read: active slots for everyone, the advisor's own
   * slots, or admin. Writes: admin, or the teacher role for its own slots;
   * tree readers write nothing (NOT TREE, no own exception).
   */
  advisorAvailability: {
    probe: "AdvisorAvailability",
    writes: "create-update-delete",
    rules: {
      student: readOnly([ACTIVE_ROW, SELF]),
      teacher: same([ACTIVE_ROW, SELF], S),
      admin: same(A),
      coordinator: readOnly([ACTIVE_ROW, SELF]),
      program_coordinator: readOnly([ACTIVE_ROW, SELF]),
      cdc: readOnly([ACTIVE_ROW, SELF]),
    },
  },
} as const satisfies Record<string, RlsShape>;
