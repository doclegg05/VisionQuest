// Pure parts of scripts/fs10-preflight.mjs: the queries, which ones need the
// FS10 table, and the output formatters. No database import here.

import { isSelectOnly } from "./org-tree-preflight.mjs";

export { isSelectOnly };

const S = '"visionquest"';

// Progression.state is JSON stored as text, written by JSON.stringify. A
// read-only transaction cannot create the safe parser the backfill uses, so
// the preflight matches the key in the text. The backfill reads only the top
// level, and this match would also count the key inside a nested object, so
// the marked-complete counts can run slightly high (MARKED_COMPLETE_NOTE).
const MARKED_COMPLETE = `EXISTS (SELECT 1 FROM ${S}."Progression" p WHERE p."studentId" = s."id" AND p."state" ~ '"orientationComplete"[[:space:]]*:[[:space:]]*true')`;

const STUDENT = `s."role" = 'student'`;
const DEMO = `s."demoAccount" = 'student'`;
const NOT_DEMO = `s."demoAccount" IS DISTINCT FROM 'student'`;
const ACTIVE_REAL = `${STUDENT} AND s."isActive" = true AND s."demoAccount" IS NULL`;

// $1 is the text[] of required items an instructor must verify.
const EVERY_INSTRUCTOR_ITEM_VERIFIED = `NOT EXISTS (SELECT 1 FROM unnest($1::text[]) AS item(id) WHERE NOT EXISTS (SELECT 1 FROM ${S}."OrientationProgress" op WHERE op."studentId" = s."id" AND op."itemId" = item.id AND op."verificationStatus" = 'verified'))`;

// Every required checklist item has a completed row for the student: the
// approval rule (src/lib/orientation-approval-rule.ts).
const EVERY_REQUIRED_ITEM_DONE = `NOT EXISTS (SELECT 1 FROM ${S}."OrientationItem" i WHERE i."required" = true AND NOT EXISTS (SELECT 1 FROM ${S}."OrientationProgress" op WHERE op."studentId" = s."id" AND op."itemId" = i."id" AND op."completed" = true))`;

/** Present only once migration 20261202120000 has run. */
export const APPROVAL_TABLE_PRESENT_SQL = `SELECT (to_regclass('${S}."OrientationApproval"') IS NOT NULL) AS present`;

/** Required checklist items, so the script can tell which need an instructor. Program content, no student data. */
export const REQUIRED_ITEMS_SQL = `SELECT "id", "label" FROM ${S}."OrientationItem" WHERE "required" = true`;

/**
 * Whether the migration's `ALTER FUNCTION ... OWNER TO <owner of Student>`
 * can run for this connection: it owns Student, or it may act as the role
 * that does. Two booleans, nothing else.
 */
export const OWNER_CHECK_SQL = `SELECT pg_get_userbyid(relowner) = current_user AS owner_is_runner, pg_has_role(current_user, relowner, 'MEMBER') AS runner_can_assign FROM pg_class WHERE oid = '${S}."Student"'::regclass`;

export const OWNER_CHECK_NOTE =
  "The DIRECT_URL lines are the ones that matter: Render migrates with DIRECT_URL. The ADMIN_DATABASE_URL lines describe the connection the counts used.";

/** The two connection lines the preflight reads, by name. */
export const CONNECTION_NAMES = ["ADMIN_DATABASE_URL", "DIRECT_URL"];

/**
 * The two connection strings from .env.local's text, or null for a line that
 * is missing or empty. Only the file counts: a value is never taken from the
 * shell, so nobody has to put one on a command line. Quotes are stripped as
 * the app's own loader strips them (scripts/lib/sage-rag-utils.mjs).
 */
export function connectionsFromEnvText(text) {
  const found = Object.fromEntries(CONNECTION_NAMES.map((name) => [name, null]));
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const index = line.indexOf("=");
    const name = line.slice(0, index).trim();
    if (!CONNECTION_NAMES.includes(name)) continue;
    let value = line.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    found[name] = value || null;
  }
  return found;
}

export const MARKED_COMPLETE_NOTE =
  "Marked-complete counts can run slightly high: they also count the flag inside a nested part of the saved state, which the backfill ignores.";

const approvalsFrom = (source) =>
  `SELECT count(*)::int AS n FROM ${S}."OrientationApproval" WHERE "source" = '${source}'`;

// Each count returns exactly one integer column named "n". SELECT only.
// `needsApprovalTable` marks a count that reads the FS10 table or column;
// `usesInstructorItems` marks one that takes the item ids as $1.
export const PREFLIGHT_COUNTS = [
  {
    label: "expected backfill rows: students marked complete who are not demo accounts",
    sql: `SELECT count(*)::int AS n FROM ${S}."Student" s WHERE ${STUDENT} AND ${NOT_DEMO} AND ${MARKED_COMPLETE}`,
  },
  {
    label: "of those, students with every instructor-verified item verified",
    sql: `SELECT count(*)::int AS n FROM ${S}."Student" s WHERE ${STUDENT} AND ${NOT_DEMO} AND ${MARKED_COMPLETE} AND ${EVERY_INSTRUCTOR_ITEM_VERIFIED}`,
    usesInstructorItems: true,
  },
  {
    label: "expected demo rows: demo students",
    sql: `SELECT count(*)::int AS n FROM ${S}."Student" s WHERE ${STUDENT} AND ${DEMO}`,
  },
  {
    label: "active students not marked complete (locked when the gate ships)",
    sql: `SELECT count(*)::int AS n FROM ${S}."Student" s WHERE ${ACTIVE_REAL} AND NOT ${MARKED_COMPLETE}`,
  },
  {
    label:
      "of those, students with every required step done (ready for approval on the first morning; until approved they no longer count as complete in reports)",
    sql: `SELECT count(*)::int AS n FROM ${S}."Student" s WHERE ${ACTIVE_REAL} AND NOT ${MARKED_COMPLETE} AND ${EVERY_REQUIRED_ITEM_DONE}`,
  },
  {
    label: "active students with no instructor",
    sql: `SELECT count(*)::int AS n FROM ${S}."Student" s WHERE ${ACTIVE_REAL} AND NOT EXISTS (SELECT 1 FROM ${S}."StudentClassEnrollment" e JOIN ${S}."SpokesClassInstructor" ci ON ci."classId" = e."classId" WHERE e."studentId" = s."id" AND e."status" = 'active' AND e."archivedAt" IS NULL)`,
  },
  { label: "approval rows from the backfill", sql: approvalsFrom("backfill"), needsApprovalTable: true },
  { label: "approval rows for demo students", sql: approvalsFrom("demo"), needsApprovalTable: true },
  { label: "approval rows from instructors", sql: approvalsFrom("instructor"), needsApprovalTable: true },
  { label: "approval rows from seeds", sql: approvalsFrom("seed"), needsApprovalTable: true },
  {
    // A demo row comes with the milestone (the backfill marks it). A demo
    // student whose saved state does not parse, is not an object, or has no
    // progression row cannot be marked, and shows up here.
    label: "approval rows whose student is not marked complete (must be 0 after the migrations)",
    sql: `SELECT count(*)::int AS n FROM ${S}."OrientationApproval" a JOIN ${S}."Student" s ON s."id" = a."studentId" WHERE NOT ${MARKED_COMPLETE}`,
    needsApprovalTable: true,
  },
  {
    label: "student rows with the mirror set and no approval row (must be 0)",
    sql: `SELECT count(*)::int AS n FROM ${S}."Student" s WHERE s."orientationApprovedAt" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ${S}."OrientationApproval" a WHERE a."studentId" = s."id")`,
    needsApprovalTable: true,
  },
];

/** The ids of the required items an instructor must verify, by the app's own rule. */
export function instructorItemIds(items, isVerificationRequired) {
  return items.filter((item) => isVerificationRequired(item.label)).map((item) => item.id);
}

export const NOT_MIGRATED = "not available: migration 20261202120000_add_orientation_approval is not applied";

/**
 * Prints a label and a whole number per line, or the not-migrated sentence
 * for a count that needs the FS10 table. Anything else is refused.
 */
export function formatCounts(rows) {
  return rows
    .map(({ label, n }) => {
      if (n === null) return `${label}: ${NOT_MIGRATED}`;
      if (!Number.isInteger(n) || n < 0) throw new Error(`Count for "${label}" is not a whole number`);
      return `${label}: ${n}`;
    })
    .join("\n");
}

/** The owner check's two booleans, as two lines under the connection's name. Anything but a boolean is refused. */
export function formatOwnerCheck(row, via) {
  const prefix = `migration owner, through ${via}`;
  const lines = [
    [`${prefix}: this connection owns Student`, row?.owner_is_runner],
    [`${prefix}: this connection may act as the owner of Student`, row?.runner_can_assign],
  ];
  return lines
    .map(([label, value]) => {
      if (typeof value !== "boolean") throw new Error(`"${label}" is not true or false`);
      return `${label}: ${value ? "yes" : "no"}`;
    })
    .join("\n");
}

/** One line for a connection the owner check did not run through. Never prints the value. */
export function formatOwnerCheckSkipped(via, reason, errorName = "unknown error") {
  const prefix = `migration owner, through ${via}`;
  return reason === "missing"
    ? `${prefix}: not checked, .env.local has no ${via} line`
    : `${prefix}: the check failed (${errorName})`;
}
