/**
 * Renders docs/permissions/who-can-do-what.md and
 * docs/permissions/why-each-role-needs-access.md from the typed data (RH1).
 * `scripts/permissions/write-who-can-do-what.ts` writes both files, and
 * `table.test.ts` fails when either page and the data differ.
 */
import { FINDINGS } from "./findings";
import { ACTION_LABELS, RECORD_LABELS, ROLE_COLUMNS, ROLE_LABELS, cellLabel } from "./labels";
import { coverageShares } from "./coverage";
import { ADMIN_CLIENT_GROUPS, COVERAGE, NON_ROLE_ACCESS, TABLE_LIMITS } from "./limits";
import { REASONS } from "./reasons";
import { describeCell } from "./rls-compare";
import { RLS_TABLES } from "./rls-tables";
import { UNCLASSIFIED_MODELS } from "./records";
import { cellFor } from "./table";
import { ACTIONS, RECORD_TYPES, type Cell, type RecordType, type Role } from "./vocabulary";

const WRITE_ACTIONS = ["create", "update", "delete", "approve"] as const;
type WriteAction = (typeof WRITE_ACTIONS)[number];

const WRITE_WORDS: { readonly [A in WriteAction]: string } = {
  create: "add",
  update: "change",
  delete: "remove",
  approve: "confirm",
};

function joinWords(words: readonly string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** The write part of a summary cell, split by action when the actions differ. */
function changesPart(role: Role, recordType: RecordType, read: Cell): string | null {
  const groups = new Map<string, { actions: WriteAction[]; cell: Cell }>();
  for (const action of WRITE_ACTIONS) {
    const cell = cellFor(role, recordType, action);
    if (cell.length === 0) continue;
    const key = describeCell(cell);
    const group = groups.get(key);
    if (group) group.actions.push(action);
    else groups.set(key, { actions: [action], cell });
  }
  if (groups.size === 0) return null;
  const only = [...groups.values()];
  if (only.length === 1 && only[0]) {
    return describeCell(only[0].cell) === describeCell(read) ? "" : `changes: ${cellLabel(only[0].cell, role)}`;
  }
  return only
    .map((group) => `${joinWords(group.actions.map((action) => WRITE_WORDS[action]))}: ${cellLabel(group.cell, role)}`)
    .join("; ");
}

/** One summary cell: what the role may see, change and download. */
export function summaryCell(role: Role, recordType: RecordType): string {
  const read = cellFor(role, recordType, "read");
  const changes = changesPart(role, recordType, read);
  const download = cellFor(role, recordType, "export");
  if (read.length === 0 && changes === null && download.length === 0) return "None";
  const seeing = read.length === 0 ? "None to see" : cellLabel(read, role);
  const parts = [changes === null && read.length > 0 ? `${seeing}, read only` : seeing];
  if (changes) parts.push(changes);
  if (download.length > 0 && describeCell(download) !== describeCell(read)) {
    parts.push(`download: ${cellLabel(download, role)}`);
  }
  return parts.join("; ");
}

function tableRow(cells: readonly string[]): string {
  return `| ${cells.join(" | ")} |`;
}

function header(first: string): string[] {
  const cells = [first, ...ROLE_COLUMNS.map((role) => ROLE_LABELS[role])];
  return [tableRow(cells), tableRow(cells.map(() => "---"))];
}

function summaryTable(): string[] {
  return [
    ...header("Records"),
    ...RECORD_TYPES.map((type) =>
      tableRow([RECORD_LABELS[type], ...ROLE_COLUMNS.map((role) => summaryCell(role, type))]),
    ),
  ];
}

function detailTable(type: RecordType): string[] {
  return [
    `### ${RECORD_LABELS[type]}`,
    "",
    ...header("Action"),
    ...ACTIONS.map((action) =>
      tableRow([ACTION_LABELS[action], ...ROLE_COLUMNS.map((role) => cellLabel(cellFor(role, type, action), role))]),
    ),
    "",
  ];
}

const INTRO = [
  "# Who can do what in VisionQuest",
  "",
  "This page shows who can see and change each kind of record in VisionQuest today.",
  "It describes the app as it works now. It is not a plan.",
  "A program generates this page from the rules in the code, and a test fails if the two ever differ.",
  "",
  "## How to read the table",
  "",
  "- **Own**: a student's own records.",
  "- **Their own only**: a staff member's own records, such as their own chats with Sage. It never means a student's records.",
  "- **My classes**: records of students in the classes the person teaches.",
  "- **My region**: records in the classes of the regions the person coordinates.",
  "- **All**: every record in the program. **All in use** leaves out archived or switched-off items.",
  "- **None**: no access.",
  "- **read only**: the person can look but not change anything.",
  "- **changes** and **download**: how far the person's changes and downloads reach, when that differs from what they can see. A download includes a student's archive, a zip of nearly the whole record.",
  "",
  "## The table",
  "",
];

function nonRoleSection(): string[] {
  return [
    "## Access that does not depend on a role",
    "",
    "| What | What it shows | What protects it |",
    "| --- | --- | --- |",
    ...NON_ROLE_ACCESS.map((entry) => tableRow([entry.what, entry.exposes, entry.guard])),
    "",
    "Some code reads the database with a special account that skips the database's own checks. The code limits each use itself:",
    "",
    ...ADMIN_CLIENT_GROUPS.map(
      (group) => `- **${group.what}** (${group.files.length} ${group.files.length === 1 ? "file" : "files"}). ${group.limits}`,
    ),
    "",
  ];
}

function limitsSection(): string[] {
  return [
    "## Not in this table yet",
    "",
    "These rules are real, but the table above does not show them:",
    "",
    ...TABLE_LIMITS.map((limit) => `- ${limit}`),
    "",
    "These system tables are left out of the table on purpose:",
    "",
    ...Object.values(UNCLASSIFIED_MODELS).map((reason) => `- ${reason}`),
    "",
  ];
}

function share(part: number, whole: number): string {
  return `${part} of ${whole} (${Math.round((100 * part) / whole)}%)`;
}

function coverageSection(): string[] {
  const shares = coverageShares();
  const notProbed = Object.values(RLS_TABLES).filter((entry) => entry.status === "not-probed").length;
  return [
    "## Not checked by a test",
    "",
    `The table has ${shares.total} pairs of a kind of record and an action. Each rests on one or more of three proofs:`,
    "",
    `- ${COVERAGE.agreement} They cover ${share(shares.agreement, shares.total)} pairs.`,
    `- ${COVERAGE.database} It covers ${share(shares.database, shares.total)} pairs. ${notProbed} of the database tables behind this table are not probed by it.`,
    `- ${COVERAGE.reading} That leaves ${share(shares.readingOnly, shares.total)} pairs resting on reading alone.`,
    "",
    `Together, ${share(shares.either, shares.total)} pairs rest on at least one test, ${shares.both} of them on both.`,
    "",
  ];
}

/** The owner's page, ending with one newline. */
export function renderWhoCanDoWhat(): string {
  const surprises = FINDINGS.flatMap((finding) => (finding.plainWords ? [`- ${finding.plainWords}`] : []));
  const lines = [
    ...INTRO,
    ...summaryTable(),
    "",
    "## Things the code does today that you may not expect",
    "",
    ...surprises,
    "",
    ...nonRoleSection(),
    ...limitsSection(),
    ...coverageSection(),
    "## Full detail",
    "",
    "Each table below splits one row of the table above into actions.",
    "Confirm means approving something, such as a certificate or a goal Sage suggested.",
    "Download means a spreadsheet, a report, a packet of files or a student's archive.",
    "",
    ...RECORD_TYPES.flatMap((type) => detailTable(type)),
  ];
  return `${lines.join("\n").trimEnd()}\n`;
}

/** True when the role reaches more than its own records for the record type. */
export function reachesBeyondSelf(role: Role, recordType: RecordType): boolean {
  return ACTIONS.some((action) => cellFor(role, recordType, action).some((grant) => grant.kind !== "self"));
}

const WHY_INTRO = [
  "# Why each role needs its access",
  "",
  "FERPA lets school staff see a student's records only when they have a legitimate educational interest in them.",
  "This page gives the reason for each kind of access in [Who can do what in VisionQuest](./who-can-do-what.md).",
  "Each reason comes from the product guide or the product decisions record, the two documents that set what VisionQuest is for.",
  "Where neither gives a reason, the page says \"No reason found\". Those are the rows to decide on.",
  "A program generates the access column from the same rules as the other page, and a test fails if they differ.",
  "Rows where a person reaches only their own account's records are left out.",
  "",
];

/** The FERPA reasons page, ending with one newline. */
export function renderWhyEachRole(): string {
  const sections = ROLE_COLUMNS.flatMap((role) => {
    const rows = RECORD_TYPES.filter((type) => reachesBeyondSelf(role, type));
    return [
      `## ${ROLE_LABELS[role]}`,
      "",
      ...(rows.length === 0
        ? ["This role reaches nothing beyond its own account's records.", ""]
        : [
            "| Records | Access | Reason |",
            "| --- | --- | --- |",
            ...rows.map((type) =>
              tableRow([RECORD_LABELS[type], summaryCell(role, type), REASONS[role][type] ?? "No reason found"]),
            ),
            "",
          ]),
    ];
  });
  return `${[...WHY_INTRO, ...sections].join("\n").trimEnd()}\n`;
}
