/**
 * Compares the permission table (routes) with the RLS model (database), so
 * every place they disagree is pinned and explained (RH1).
 *
 * `disagreements()` lists each (record type, shape, role, action) where the
 * two answers differ. The committed snapshot, rls-disagreements.json, pins
 * both answers for every entry and says how it is explained:
 *   "rule": "P21" or "P22"  claimed by rule; the check confirms `ruleFinding`
 *                           returns exactly that id for the entry
 *   "findings": [...]      named by a person
 *   "unreviewed": true     added by the writer; nobody has read it yet
 *
 * `checkSnapshot` is what table.test.ts runs: a new, changed or vanished
 * entry, an unreviewed one, or a rule claim the rule does not make, is a
 * problem. scripts/permissions/write-rls-disagreements.ts checks by default;
 * with --write it adds new entries as unreviewed, refuses a changed or
 * vanished one, and exits non-zero while anything is unreviewed.
 */
import { FINDING_IDS, type FindingId } from "./findings";
import { RECORD_TABLES, type ClassifiedModel } from "./records";
import { DB_ACTIONS, RLS_SHAPES, type DbAction, type RlsCell, type RlsShape, type RlsShapeName } from "./rls-model";
import { RLS_TABLES } from "./rls-tables";
import { cellFor } from "./table";
import { RECORD_TYPES, ROLES, isRecordType, isRole, type Cell, type RecordType, type Role } from "./vocabulary";

export interface Disagreement {
  readonly recordType: RecordType;
  readonly shape: RlsShapeName;
  readonly role: Role;
  readonly action: DbAction;
  /** The route's answer, as grant kinds. */
  readonly route: string;
  /** The database's answer, as grant kinds. */
  readonly database: string;
}

export type Explanation =
  | { readonly by: "rule"; readonly finding: FindingId }
  | { readonly by: "hand"; readonly findings: readonly FindingId[] }
  | { readonly by: "unreviewed" };

export interface PinnedDisagreement extends Disagreement {
  readonly explanation: Explanation;
}

type ShapeTable = { readonly [S in RlsShapeName]: RlsShape };

/** A cell as a comparable string of its grant kinds. */
export function describeCell(cell: Cell | RlsCell): string {
  const parts = cell.map((grant) =>
    grant.kind === "invite" ? `invite:${grant.reach}:${[...grant.roles].sort().join("+")}` : grant.kind,
  );
  return [...new Set(parts)].sort().join(",") || "none";
}

/** As describeCell, with "all" covering every other kind, so "all,self" and "all" agree. */
function comparable(cell: Cell | RlsCell): string {
  const described = describeCell(cell);
  return described.split(",").includes("all") ? "all" : described;
}

/** The shape that answers for `table` when read as `recordType`, or null when it is not probed. */
export function shapeFor(recordType: RecordType, table: ClassifiedModel): RlsShapeName | null {
  const entry = RLS_TABLES[table];
  if (entry.status === "not-probed") return null;
  if (entry.status === "shape") return entry.shape;
  return entry.shapes[recordType] ?? null;
}

/** The distinct shapes behind one record type. */
export function shapesOf(recordType: RecordType): RlsShapeName[] {
  const tables: readonly ClassifiedModel[] = RECORD_TABLES[recordType];
  const shapes = tables.flatMap((table) => {
    const shape = shapeFor(recordType, table);
    return shape ? [shape] : [];
  });
  return [...new Set(shapes)];
}

/** The database's effective cell for one action. An update needs USING and WITH CHECK; USING covers CHECK in every shape. */
function databaseCell(shapes: ShapeTable, shapeName: RlsShapeName, role: Role, action: DbAction): RlsCell {
  const rules = shapes[shapeName].rules[role];
  if (action === "update") return rules.updateCheck;
  return rules[action];
}

export function disagreementKey(entry: Pick<Disagreement, "recordType" | "shape" | "role" | "action">): string {
  return `${entry.recordType}|${entry.shape}|${entry.role}|${entry.action}`;
}

/** Every disagreement; `shapes` lets a test ask what a changed model would produce. */
export function disagreements(shapes: ShapeTable = RLS_SHAPES): Disagreement[] {
  const pairs = RECORD_TYPES.flatMap((recordType) => shapesOf(recordType).map((shape) => ({ recordType, shape })));
  const combos = pairs.flatMap((pair) => ROLES.flatMap((role) => DB_ACTIONS.map((action) => ({ ...pair, role, action }))));
  return combos.flatMap(({ recordType, shape, role, action }): Disagreement[] => {
    const routeCell = cellFor(role, recordType, action);
    const databaseCellFor = databaseCell(shapes, shape, role, action);
    if (comparable(routeCell) === comparable(databaseCellFor)) return [];
    return [{ recordType, shape, role, action, route: describeCell(routeCell), database: describeCell(databaseCellFor) }];
  });
}

/** Record types whose every disagreement needs a person's judgement: no rule may file them. */
const JUDGEMENT_TYPES: readonly RecordType[] = ["signInSecrets", "chatTranscript", "wellbeing", "caseNotes", "auditLog"];

/** Grant kinds of a described cell, with "all" covering every other kind. */
function kindsOf(described: string): string[] {
  const kinds = described.split(",").filter((kind) => kind !== "none");
  return kinds.includes("all") ? ["all"] : kinds;
}

/**
 * The finding a rule assigns, or null when the entry needs judgement. No rule
 * covers a delete, any write to a student account, or any action on sign-in
 * secrets, chat transcripts, mood check-ins, case notes or the audit log.
 * Otherwise, when the route allows nothing the database refuses:
 *   P21  the database adds exactly the actor's own rows (a read, add or change);
 *   P22  the database adds the teacher role's own and/or its classes' rows, or
 *        (admin) all rows, for a read, add or change.
 */
export function ruleFinding(entry: Disagreement): FindingId | null {
  if (JUDGEMENT_TYPES.includes(entry.recordType) || entry.action === "delete") return null;
  if (entry.recordType === "studentAccount" && entry.action !== "read") return null;
  const route = kindsOf(entry.route);
  const database = kindsOf(entry.database);
  const routeOnly = route.filter((kind) => !database.includes(kind) && !database.includes("all"));
  const databaseOnly = database.filter((kind) => !route.includes(kind) && !route.includes("all"));
  if (routeOnly.length > 0 || databaseOnly.length === 0) return null;
  if (databaseOnly.length === 1 && databaseOnly[0] === "self") return "P21";
  if (entry.role === "admin" && databaseOnly.join() === "all") return "P22";
  if (entry.role === "teacher" && databaseOnly.every((kind) => kind === "self" || kind === "my-classes")) return "P22";
  return null;
}

function explanationProblem(entry: PinnedDisagreement, pin: string): string | null {
  const { explanation } = entry;
  if (explanation.by === "unreviewed") return `unreviewed: ${pin}`;
  if (explanation.by === "hand") return explanation.findings.length > 0 ? null : `unexplained: ${pin}`;
  const ruled = ruleFinding(entry);
  return ruled === explanation.finding ? null : `rule ${explanation.finding} does not apply (the rule gives ${ruled ?? "none"}): ${pin}`;
}

/** Problems between the pinned snapshot and the current disagreements; empty when they agree. */
export function checkSnapshot(pinned: readonly PinnedDisagreement[], current: readonly Disagreement[]): string[] {
  const byKey = new Map(pinned.map((entry) => [disagreementKey(entry), entry]));
  const currentKeys = new Set(current.map(disagreementKey));
  const problems = current.flatMap((entry): string[] => {
    const old = byKey.get(disagreementKey(entry));
    const pin = `${disagreementKey(entry)} route=${entry.route} database=${entry.database}`;
    if (!old) return [`new: ${pin}`];
    if (old.route !== entry.route || old.database !== entry.database) {
      return [`changed: ${pin} (pinned route=${old.route} database=${old.database})`];
    }
    const problem = explanationProblem(old, pin);
    return problem ? [problem] : [];
  });
  const gone = pinned.filter((entry) => !currentKeys.has(disagreementKey(entry))).map((entry) => `gone: ${disagreementKey(entry)}`);
  return [...problems, ...gone];
}

/**
 * What --write may do: add new entries as unreviewed and keep unchanged ones
 * as they are. A changed or vanished entry is refused, never rewritten, so a
 * regression cannot be pinned over.
 */
export function mergeForWrite(
  pinned: readonly PinnedDisagreement[],
  current: readonly Disagreement[],
): { readonly next: PinnedDisagreement[]; readonly refused: string[] } {
  const byKey = new Map(pinned.map((entry) => [disagreementKey(entry), entry]));
  const currentKeys = new Set(current.map(disagreementKey));
  const changed = current.filter((entry) => {
    const old = byKey.get(disagreementKey(entry));
    return old !== undefined && (old.route !== entry.route || old.database !== entry.database);
  });
  const refused = [
    ...changed.map((entry) => `changed: ${disagreementKey(entry)}`),
    ...pinned.filter((entry) => !currentKeys.has(disagreementKey(entry))).map((entry) => `gone: ${disagreementKey(entry)}`),
  ];
  const next = current.map((entry): PinnedDisagreement => ({
    ...entry,
    explanation: byKey.get(disagreementKey(entry))?.explanation ?? { by: "unreviewed" },
  }));
  return { next, refused };
}

/** One entry as it is written to the JSON file. */
export function serializeEntry(entry: PinnedDisagreement): string {
  const { explanation, ...fields } = entry;
  const tail =
    explanation.by === "rule" ? { rule: explanation.finding }
    : explanation.by === "hand" ? { findings: explanation.findings }
    : { unreviewed: true };
  return JSON.stringify({ ...fields, ...tail });
}

function isFindingId(value: unknown): value is FindingId {
  return typeof value === "string" && FINDING_IDS.some((id) => id === value);
}

function isShapeName(value: unknown): value is RlsShapeName {
  return typeof value === "string" && Object.keys(RLS_SHAPES).includes(value);
}

function isDbAction(value: unknown): value is DbAction {
  return typeof value === "string" && DB_ACTIONS.some((action) => action === value);
}

function parseExplanation(entry: ReadonlyMap<string, unknown>, index: number): Explanation {
  const rule = entry.get("rule");
  const findings = entry.get("findings");
  if (entry.get("unreviewed") === true) return { by: "unreviewed" };
  if (rule !== undefined) {
    if (!isFindingId(rule)) throw new Error(`entry ${index} claims an unknown rule`);
    return { by: "rule", finding: rule };
  }
  if (!Array.isArray(findings)) throw new Error(`entry ${index} has no rule, findings or unreviewed marker`);
  const ids = findings.filter(isFindingId);
  if (ids.length !== findings.length) throw new Error(`entry ${index} names an unknown finding`);
  return { by: "hand", findings: ids };
}

/** Parses the committed snapshot (untyped JSON) into pinned entries, or throws naming the bad entry. */
export function parseSnapshot(raw: unknown): PinnedDisagreement[] {
  if (!Array.isArray(raw)) throw new Error("rls-disagreements.json must hold an array");
  return raw.map((item: unknown, index): PinnedDisagreement => {
    if (typeof item !== "object" || item === null) throw new Error(`entry ${index} is not an object`);
    const entry = new Map(Object.entries(item));
    const recordType = entry.get("recordType");
    const shape = entry.get("shape");
    const role = entry.get("role");
    const action = entry.get("action");
    const route = entry.get("route");
    const database = entry.get("database");
    if (
      typeof recordType !== "string" || !isRecordType(recordType) || !isShapeName(shape) ||
      typeof role !== "string" || !isRole(role) || !isDbAction(action) ||
      typeof route !== "string" || typeof database !== "string"
    ) {
      throw new Error(`entry ${index} is malformed`);
    }
    return { recordType, shape, role, action, route, database, explanation: parseExplanation(entry, index) };
  });
}
