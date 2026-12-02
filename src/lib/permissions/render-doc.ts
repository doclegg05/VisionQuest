/**
 * Renders docs/permissions/who-can-do-what.md from the typed table (RH1).
 * `scripts/permissions/write-who-can-do-what.ts` writes the file, and
 * `render-doc.test.ts` fails when the page and the data differ.
 */
import { FINDINGS } from "./findings";
import { ACTION_LABELS, RECORD_LABELS, ROLE_COLUMNS, ROLE_LABELS, SCOPE_LABELS } from "./labels";
import { scopeFor } from "./table";
import { ACTIONS, RECORD_TYPES, scopeRank, type RecordType, type Role, type Scope } from "./vocabulary";

const WRITE_ACTIONS = ["create", "update", "delete"] as const;

function widest(scopes: readonly Scope[]): Scope {
  return scopes.reduce<Scope>((best, scope) => (scopeRank(scope) > scopeRank(best) ? scope : best), "none");
}

/** One summary cell: what the role may see, and how far its changes reach when that differs. */
export function summaryCell(role: Role, recordType: RecordType): string {
  const read = scopeFor(role, recordType, "read");
  const write = widest(WRITE_ACTIONS.map((action) => scopeFor(role, recordType, action)));
  if (read === "none" && write === "none") return SCOPE_LABELS.none;
  if (write === "none") return `${SCOPE_LABELS[read]}, read only`;
  if (write === read) return SCOPE_LABELS[read];
  return `${SCOPE_LABELS[read]}; changes: ${SCOPE_LABELS[write]}`;
}

function tableRow(cells: readonly string[]): string {
  return `| ${cells.join(" | ")} |`;
}

function summaryTable(): string[] {
  const header = ["Records", ...ROLE_COLUMNS.map((role) => ROLE_LABELS[role])];
  return [
    tableRow(header),
    tableRow(header.map(() => "---")),
    ...RECORD_TYPES.map((type) =>
      tableRow([RECORD_LABELS[type], ...ROLE_COLUMNS.map((role) => summaryCell(role, type))]),
    ),
  ];
}

function detailTable(type: RecordType): string[] {
  const header = ["Action", ...ROLE_COLUMNS.map((role) => ROLE_LABELS[role])];
  return [
    `### ${RECORD_LABELS[type]}`,
    "",
    tableRow(header),
    tableRow(header.map(() => "---")),
    ...ACTIONS.map((action) =>
      tableRow([ACTION_LABELS[action], ...ROLE_COLUMNS.map((role) => SCOPE_LABELS[scopeFor(role, type, action)])]),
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
  "- **Own**: only records that belong to the person's own account.",
  "- **My classes**: records of students in the classes the person teaches.",
  "- **My region**: records in the classes of the regions the person coordinates.",
  "- **All**: every record in the program.",
  "- **None**: no access.",
  "- **read only**: the person can look but not change anything.",
  "- **changes**: how far the person's changes reach, when that differs from what they can see.",
  "",
  "Every staff account is also a person with their own small set of records, such as their own chats with Sage.",
  "That is why some staff cells say Own.",
  "",
  "## The table",
  "",
];

/** The whole page, ending with one newline. */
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
    "## Full detail",
    "",
    "Each table below splits one row of the table above into actions.",
    "Confirm means approving something, such as a certificate or a goal Sage suggested.",
    "Download means a spreadsheet, a report or a packet of files.",
    "",
    ...RECORD_TYPES.flatMap((type) => detailTable(type)),
  ];
  return `${lines.join("\n").trimEnd()}\n`;
}
