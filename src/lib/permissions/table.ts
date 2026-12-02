/**
 * The whole permission table (RH1): VisionQuest's access rules as the code
 * enforces them on 2026-12-01. Typed as `PermissionTable`, so a missing role,
 * record type or action fails `tsc`, and the three parts must not share a key.
 *
 * Nothing in the app reads this yet. RH3 moves routes, pages and the menu onto
 * it; until then the existing checks decide, and the agreement tests in this
 * folder fail when the two drift apart.
 */
import { CONVERSATION_TABLE } from "./table-conversations";
import { PEOPLE_TABLE } from "./table-people";
import { PROGRAM_TABLE } from "./table-program";
import type { Action, Cell, PermissionTable, RecordType, Role } from "./vocabulary";

type Keys<T> = keyof T;
type Shared =
  | (Keys<typeof PEOPLE_TABLE> & Keys<typeof CONVERSATION_TABLE>)
  | (Keys<typeof PEOPLE_TABLE> & Keys<typeof PROGRAM_TABLE>)
  | (Keys<typeof CONVERSATION_TABLE> & Keys<typeof PROGRAM_TABLE>);

/** Fails to compile when two parts define the same record type (a spread would silently keep the last). */
const PARTS_ARE_DISJOINT: [Shared] extends [never] ? true : never = true;

export const PERMISSION_TABLE: PermissionTable = {
  ...PEOPLE_TABLE,
  ...CONVERSATION_TABLE,
  ...PROGRAM_TABLE,
};

/** The grants one role has for one action on one record type. */
export function cellFor(role: Role, recordType: RecordType, action: Action): Cell {
  return PERMISSION_TABLE[recordType][role][action];
}

export { PARTS_ARE_DISJOINT };
