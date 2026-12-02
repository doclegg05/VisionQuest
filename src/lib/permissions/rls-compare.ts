/**
 * Compares the permission table (routes) with the RLS model (database), so
 * every place they disagree is pinned and explained (RH1).
 *
 * `disagreements()` lists each (record type, shape, role, action) where the
 * two answers differ. The committed snapshot, rls-disagreements.json, pins
 * both answers for every entry. Two kinds of entry are explained by rule
 * (`ruleFinding`): the database adds only the actor's own rows (P21), or the
 * database is wider than the route for the teacher role on its own and its
 * classes' rows, or for admin on all rows (P22). Every other entry names its
 * findings by hand; the file therefore holds exactly what needs judgement.
 *
 * `checkSnapshot` is what table.test.ts runs: a new, changed or vanished
 * entry, or an entry with neither a rule nor a hand finding, is a problem. A
 * changed cell fails even where an explanation already exists.
 * scripts/permissions/write-rls-disagreements.ts checks by default; with
 * --write it adds new entries but refuses to touch a changed or vanished one,
 * which someone must edit by hand after review.
 */
import { FINDING_IDS, type FindingId } from "./findings";
import { RECORD_TABLES, type ClassifiedModel } from "./records";
import { DB_ACTIONS, RLS_SHAPES, type DbAction, type RlsCell, type RlsShapeName } from "./rls-model";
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

/** A pinned entry. `findings` is empty when a rule explains the entry. */
export interface PinnedDisagreement extends Disagreement {
  readonly findings: readonly FindingId[];
}

/** A cell as a comparable string of its grant kinds. */
export function describeCell(cell: Cell | RlsCell): string {
  const parts = cell.map((grant) =>
    grant.kind === "invite" ? `invite:${grant.reach}:${[...grant.roles].sort().join("+")}` : grant.kind,
  );
  return [...new Set(parts)].sort().join(",") || "none";
}

/** The shape that answers for `table` when read as `recordType`, or null when it is not probed. */
export function shapeFor(recordType: RecordType, table: ClassifiedModel): RlsShapeName | null {
  const entry = RLS_TABLES[table];
  if (entry.status === "not-probed") return null;
  if (entry.status === "shape") return entry.shape;
  return entry.shapes[recordType] ?? null;
}

/** The database's effective cell for one action. An update needs USING and WITH CHECK; USING covers CHECK in every shape. */
function databaseCell(shapeName: RlsShapeName, role: Role, action: DbAction): RlsCell {
  const rules = RLS_SHAPES[shapeName].rules[role];
  if (action === "update") return rules.updateCheck;
  return rules[action];
}

/** The distinct shapes behind one record type. */
function shapesOf(recordType: RecordType): RlsShapeName[] {
  const tables: readonly ClassifiedModel[] = RECORD_TABLES[recordType];
  const shapes = tables.flatMap((table) => {
    const shape = shapeFor(recordType, table);
    return shape ? [shape] : [];
  });
  return [...new Set(shapes)];
}

function compare(recordType: RecordType, shape: RlsShapeName, role: Role, action: DbAction): Disagreement | null {
  const route = describeCell(cellFor(role, recordType, action));
  const database = describeCell(databaseCell(shape, role, action));
  return route === database ? null : { recordType, shape, role, action, route, database };
}

export function disagreementKey(entry: Pick<Disagreement, "recordType" | "shape" | "role" | "action">): string {
  return `${entry.recordType}|${entry.shape}|${entry.role}|${entry.action}`;
}

export function disagreements(): Disagreement[] {
  const pairs = RECORD_TYPES.flatMap((recordType) => shapesOf(recordType).map((shape) => ({ recordType, shape })));
  const combos = pairs.flatMap((pair) => ROLES.flatMap((role) => DB_ACTIONS.map((action) => ({ ...pair, role, action }))));
  return combos.flatMap(({ recordType, shape, role, action }) => {
    const found = compare(recordType, shape, role, action);
    return found ? [found] : [];
  });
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

/** Parses the committed snapshot (untyped JSON) into explained entries, or throws naming the bad entry. */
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
    const findings = entry.get("findings");
    const listed: unknown[] = findings === undefined ? [] : Array.isArray(findings) ? findings : [null];
    if (
      typeof recordType !== "string" || !isRecordType(recordType) ||
      !isShapeName(shape) || typeof role !== "string" || !isRole(role) || !isDbAction(action) ||
      typeof route !== "string" || typeof database !== "string"
    ) {
      throw new Error(`entry ${index} is malformed`);
    }
    const ids = listed.filter(isFindingId);
    if (ids.length !== listed.length) throw new Error(`entry ${index} names an unknown finding`);
    return { recordType, shape, role, action, route, database, findings: ids };
  });
}

/** Grant kinds of a described cell, with "all" covering every other kind. */
function kindsOf(described: string): string[] {
  const kinds = described.split(",").filter((kind) => kind !== "none");
  return kinds.includes("all") ? ["all"] : kinds;
}

/**
 * The finding a rule assigns, or null when the entry needs judgement:
 *   P21  the database adds exactly the actor's own rows, and the route allows
 *        nothing the database refuses;
 *   P22  the route allows nothing the database refuses, and the database adds
 *        only the teacher role's own or its classes' rows (teacher), or all
 *        rows (admin).
 */
export function ruleFinding(entry: Disagreement): FindingId | null {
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

/** Problems between the pinned snapshot and the current disagreements; empty when they agree. */
export function checkSnapshot(pinned: readonly PinnedDisagreement[], current: readonly Disagreement[]): string[] {
  const byKey = new Map(pinned.map((entry) => [disagreementKey(entry), entry]));
  const currentKeys = new Set(current.map(disagreementKey));
  const problems: string[] = [];
  for (const entry of current) {
    const old = byKey.get(disagreementKey(entry));
    const pin = `${disagreementKey(entry)} route=${entry.route} database=${entry.database}`;
    if (!old) problems.push(`new: ${pin}`);
    else if (old.route !== entry.route || old.database !== entry.database) {
      problems.push(`changed: ${pin} (pinned route=${old.route} database=${old.database})`);
    } else if (old.findings.length === 0 && !ruleFinding(entry)) problems.push(`unexplained: ${pin}`);
  }
  for (const entry of pinned) {
    if (!currentKeys.has(disagreementKey(entry))) problems.push(`gone: ${disagreementKey(entry)}`);
  }
  return problems;
}

/**
 * What --write may do: add new entries (with no findings, so a rule or a
 * person must explain them) and keep unchanged ones. A changed or vanished
 * entry is refused, never rewritten, so a regression cannot be pinned over.
 */
export function mergeForWrite(
  pinned: readonly PinnedDisagreement[],
  current: readonly Disagreement[],
): { readonly next: PinnedDisagreement[]; readonly refused: string[] } {
  const byKey = new Map(pinned.map((entry) => [disagreementKey(entry), entry]));
  const currentKeys = new Set(current.map(disagreementKey));
  const refused = [
    ...current
      .filter((entry) => {
        const old = byKey.get(disagreementKey(entry));
        return old !== undefined && (old.route !== entry.route || old.database !== entry.database);
      })
      .map((entry) => `changed: ${disagreementKey(entry)}`),
    ...pinned.filter((entry) => !currentKeys.has(disagreementKey(entry))).map((entry) => `gone: ${disagreementKey(entry)}`),
  ];
  const next = current.map((entry) => ({ ...entry, findings: byKey.get(disagreementKey(entry))?.findings ?? [] }));
  return { next, refused };
}
