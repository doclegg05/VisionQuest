/**
 * Compares the permission table (routes) with the RLS model (database), so
 * every place they disagree is pinned and explained (RH1).
 *
 * `disagreements()` lists each (record type, shape, role, action) where the
 * two answers differ. The committed snapshot, rls-disagreements.json, pins
 * both answers for each entry and names the findings behind it. table.test.ts
 * requires the snapshot to equal the computed list exactly, so a changed cell
 * fails even where an explanation already exists, and a new difference fails
 * until someone names its finding. Regenerate the list with
 * scripts/permissions/write-rls-disagreements.ts, which keeps existing
 * findings and leaves new entries with none.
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

export interface ExplainedDisagreement extends Disagreement {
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
export function parseSnapshot(raw: unknown): ExplainedDisagreement[] {
  if (!Array.isArray(raw)) throw new Error("rls-disagreements.json must hold an array");
  return raw.map((item: unknown, index): ExplainedDisagreement => {
    if (typeof item !== "object" || item === null) throw new Error(`entry ${index} is not an object`);
    const entry = new Map(Object.entries(item));
    const recordType = entry.get("recordType");
    const shape = entry.get("shape");
    const role = entry.get("role");
    const action = entry.get("action");
    const route = entry.get("route");
    const database = entry.get("database");
    const findings = entry.get("findings");
    if (
      typeof recordType !== "string" || !isRecordType(recordType) ||
      !isShapeName(shape) || typeof role !== "string" || !isRole(role) || !isDbAction(action) ||
      typeof route !== "string" || typeof database !== "string" || !Array.isArray(findings)
    ) {
      throw new Error(`entry ${index} is malformed`);
    }
    const ids = findings.filter(isFindingId);
    if (ids.length !== findings.length) throw new Error(`entry ${index} names an unknown finding`);
    return { recordType, shape, role, action, route, database, findings: ids };
  });
}
