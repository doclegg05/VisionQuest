/**
 * The whole permission table (RH1): VisionQuest's access rules as the code
 * enforces them on 2026-12-01. Typed as `PermissionTable`, so a missing role,
 * record type or action fails `tsc`.
 *
 * Nothing in the app reads this yet. RH3 moves routes, pages and the menu onto
 * it; until then the existing checks decide, and the agreement tests in this
 * folder fail when the two drift apart.
 */
import { PROGRAM_RECORD_TABLE } from "./table-program-records";
import { STUDENT_RECORD_TABLE } from "./table-student-records";
import type { Action, PermissionTable, RecordType, Role, Scope } from "./vocabulary";

export const PERMISSION_TABLE: PermissionTable = {
  ...STUDENT_RECORD_TABLE,
  ...PROGRAM_RECORD_TABLE,
};

/** The scope one role has for one action on one record type. */
export function scopeFor(role: Role, recordType: RecordType, action: Action): Scope {
  return PERMISSION_TABLE[recordType][role][action];
}
