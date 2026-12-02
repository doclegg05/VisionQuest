/**
 * Counts the ways code under src/ decides on a role inline (RH1). RH3 moves
 * these onto `can()`; these tallies are its starting numbers. Pure: the
 * script scripts/permissions/count-inline-role-comparisons.ts reads files.
 *
 * Families, each counted on its own:
 *   equality    a role-named expression compared with === or !== to a quoted
 *               role name, in either order (`session.role === "admin"`)
 *   constant    a role-named expression compared to an UPPER_CASE constant
 *               (`role === PROGRAM_COORDINATOR`)
 *   includes    `.includes(<something>role)`, a membership test on a list
 *   case        `case "<role name>":` in a switch
 *   list        an array literal made only of quoted role names
 *               (`["teacher", "admin"]`), including `new Set([...])`
 *   predicate   a call to a role predicate (`isStaffRole(`, `seesWholeState(`, ...)
 *
 * Not counted: role-named comparisons against a variable, role strings in
 * object keys, and role names passed as arguments. Counted although they are
 * not authorization: data filters such as `role: { in: ["teacher", "admin"] }`
 * (the list family) and a `case` on a non-role switch that happens to use a
 * role name. Read the --list output before treating a tally as a to-do list.
 */
import { ROLES } from "./vocabulary";

export const FAMILIES = ["equality", "constant", "includes", "case", "list", "predicate"] as const;
export type Family = (typeof FAMILIES)[number];

export const ROLE_PREDICATES = [
  "isStaffRole",
  "isCoordinatorRole",
  "seesWholeState",
  "canManageAnyClass",
  "canManageAnyClassFor",
  "canPerformElevatedStaffAction",
  "canInviteRole",
  "inviteNeedsRegion",
  "rlsRoleFor",
  "isDemoInstructor",
] as const;

const names = ROLES.join("|");
const roleExpr = String.raw`[\w.?\]\[]*[rR]ole\b`;
const quotedRole = String.raw`["'](?:${names})["']`;

const PATTERNS: { readonly [F in Family]: RegExp } = {
  equality: new RegExp(String.raw`${roleExpr}\s*[!=]==\s*${quotedRole}|${quotedRole}\s*[!=]==\s*${roleExpr}`, "g"),
  constant: new RegExp(String.raw`${roleExpr}\s*[!=]==\s*[A-Z][A-Z0-9_]{2,}\b|\b[A-Z][A-Z0-9_]{2,}\s*[!=]==\s*${roleExpr}`, "g"),
  includes: new RegExp(String.raw`\.includes\(\s*${roleExpr}\s*\)`, "g"),
  case: new RegExp(String.raw`\bcase\s+${quotedRole}\s*:`, "g"),
  list: new RegExp(String.raw`\[\s*${quotedRole}(?:\s*,\s*${quotedRole})*\s*,?\s*\]`, "g"),
  predicate: new RegExp(String.raw`\b(?:${ROLE_PREDICATES.join("|")})\(`, "g"),
};

export type Tally = { readonly [F in Family]: number };

export function countInText(text: string): Tally {
  const count = (family: Family): number => [...text.matchAll(PATTERNS[family])].length;
  return {
    equality: count("equality"),
    constant: count("constant"),
    includes: count("includes"),
    case: count("case"),
    list: count("list"),
    predicate: count("predicate"),
  };
}

export function matchesInText(text: string, family: Family): string[] {
  return [...text.matchAll(PATTERNS[family])].map((match) => match[0]);
}

export function addTallies(a: Tally, b: Tally): Tally {
  return {
    equality: a.equality + b.equality,
    constant: a.constant + b.constant,
    includes: a.includes + b.includes,
    case: a.case + b.case,
    list: a.list + b.list,
    predicate: a.predicate + b.predicate,
  };
}

export const ZERO: Tally = { equality: 0, constant: 0, includes: 0, case: 0, list: 0, predicate: 0 };
