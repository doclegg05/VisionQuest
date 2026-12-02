/**
 * Where row-level security answers differently from the permission table
 * (RH1). The table says what a real request gets through the routes; these
 * entries say what the database alone would allow for the same role, record
 * type and action, and which finding explains the gap.
 *
 * The database agreement test (`permission-table-rls.db.test.ts`) expects
 * `rlsScopeFor(...)`: this override where one exists, else the table's scope.
 * Only the probed actions (read, and update where a probe exists) are listed.
 */
import { scopeFor } from "./table";
import type { Action, RecordType, Role, Scope } from "./vocabulary";

export interface RlsDivergence {
  readonly role: Role;
  readonly recordType: RecordType;
  readonly action: Action;
  readonly rlsScope: Scope;
  readonly findingId: string;
}

export const RLS_DIVERGENCES: readonly RlsDivergence[] = [
  // Full chat transcripts: RLS lets the teacher role read managed students' messages.
  { role: "teacher", recordType: "chatTranscript", action: "read", rlsScope: "my-classes", findingId: "P1" },
  { role: "admin", recordType: "chatTranscript", action: "read", rlsScope: "all", findingId: "P1" },
  // Coordinators: routes refuse, RLS reads their region (program coordinator: all).
  { role: "coordinator", recordType: "studentWork", action: "read", rlsScope: "my-region", findingId: "P5" },
  { role: "program_coordinator", recordType: "studentWork", action: "read", rlsScope: "all", findingId: "P5" },
  { role: "coordinator", recordType: "studentAccount", action: "read", rlsScope: "my-region", findingId: "P5" },
  { role: "program_coordinator", recordType: "studentAccount", action: "read", rlsScope: "all", findingId: "P5" },
  { role: "coordinator", recordType: "caseNotes", action: "read", rlsScope: "my-region", findingId: "P6" },
  { role: "program_coordinator", recordType: "caseNotes", action: "read", rlsScope: "all", findingId: "P6" },
  // Any instructor of the student may change any note under RLS.
  { role: "teacher", recordType: "caseNotes", action: "update", rlsScope: "my-classes", findingId: "P16" },
  // Staff guides: RLS gives TEACHER-audience documents to the RLS teacher role.
  { role: "coordinator", recordType: "staffGuides", action: "read", rlsScope: "all", findingId: "P8" },
  { role: "program_coordinator", recordType: "staffGuides", action: "read", rlsScope: "all", findingId: "P8" },
  // Invites go through prismaAdmin; RLS alone is admin-only.
  { role: "coordinator", recordType: "staffInvites", action: "read", rlsScope: "none", findingId: "P14" },
  { role: "program_coordinator", recordType: "staffInvites", action: "read", rlsScope: "none", findingId: "P14" },
];

export function rlsScopeFor(role: Role, recordType: RecordType, action: Action): Scope {
  const divergence = RLS_DIVERGENCES.find(
    (entry) => entry.role === role && entry.recordType === recordType && entry.action === action,
  );
  return divergence?.rlsScope ?? scopeFor(role, recordType, action);
}
