/**
 * Compares the permission table (routes) with the RLS model (database), so
 * every place they disagree is listed and must be explained (RH1).
 */
import { RECORD_TABLES, type ModelName } from "./records";
import { DB_ACTIONS, RLS_SHAPES, type DbAction, type RlsCell, type RlsShapeName } from "./rls-model";
import { RLS_TABLES } from "./rls-tables";
import { cellFor } from "./table";
import { RECORD_TYPES, ROLES, type Cell, type RecordType, type Role } from "./vocabulary";

export interface Disagreement {
  readonly recordType: RecordType;
  readonly table: ModelName;
  readonly shape: RlsShapeName;
  readonly role: Role;
  readonly action: DbAction;
  readonly route: string;
  readonly database: string;
}

/** A cell as a comparable string of its grant kinds. */
export function describeCell(cell: Cell | RlsCell): string {
  const parts = cell.map((grant) =>
    grant.kind === "invite" ? `invite:${grant.reach}:${[...grant.roles].sort().join("+")}` : grant.kind,
  );
  return [...new Set(parts)].sort().join(",") || "none";
}

/** The shape that answers for `table` when read as `recordType`, or null when it is not probed. */
export function shapeFor(recordType: RecordType, table: ModelName): RlsShapeName | null {
  const entry = RLS_TABLES[table];
  if (!entry || entry.status === "not-probed") return null;
  if (entry.status === "shape") return entry.shape;
  return entry.shapes[recordType] ?? null;
}

/** The database's effective cell for one action: an update needs USING and WITH CHECK, and USING covers CHECK in every shape. */
function databaseCell(shapeName: RlsShapeName, role: Role, action: DbAction): RlsCell {
  const rules = RLS_SHAPES[shapeName].rules[role];
  switch (action) {
    case "read":
      return rules.read;
    case "create":
      return rules.create;
    case "update":
      return rules.updateCheck;
    case "delete":
      return rules.delete;
  }
}

/** Grant kinds of a described cell, with "all" covering every other kind. */
function kindsOf(described: string): string[] {
  const kinds = described.split(",").filter((kind) => kind !== "none");
  return kinds.includes("all") ? ["all"] : kinds;
}

/**
 * True when the database answers yes only on rows the actor owns where the
 * route says no (finding P21), and never no where the route says yes.
 */
export function isOwnRowsOnly(disagreement: Disagreement): boolean {
  const route = kindsOf(disagreement.route);
  const database = kindsOf(disagreement.database);
  if (route.join() === database.join()) return true;
  const routeOnly = route.filter((kind) => !database.includes(kind) && !database.includes("all"));
  const databaseOnly = database.filter((kind) => !route.includes(kind) && !route.includes("all"));
  return routeOnly.length === 0 && databaseOnly.every((kind) => kind === "self");
}

export function disagreements(): Disagreement[] {
  const found: Disagreement[] = [];
  for (const recordType of RECORD_TYPES) {
    const tables: readonly ModelName[] = RECORD_TABLES[recordType];
    for (const table of tables) {
      const shape = shapeFor(recordType, table);
      if (!shape) continue;
      for (const role of ROLES) {
        for (const action of DB_ACTIONS) {
          const route = describeCell(cellFor(role, recordType, action));
          const database = describeCell(databaseCell(shape, role, action));
          if (route !== database) found.push({ recordType, table, shape, role, action, route, database });
        }
      }
    }
  }
  return found;
}
