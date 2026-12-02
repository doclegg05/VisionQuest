/**
 * Reads the row-level-security policies the migrations leave in place, so
 * tests can check claims about them without a database (RH1).
 *
 * Replays every migration in folder order: a DROP POLICY removes, a CREATE
 * POLICY sets. `policySignature` normalizes a table's final policies (policy
 * names and the table's own name removed, whitespace collapsed, sorted) so two
 * tables with the same rules compare equal.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

export type PolicyMap = ReadonlyMap<string, readonly string[]>;

const STATEMENT =
  /DROP POLICY IF EXISTS "([^"]+)" ON "visionquest"\."(\w+)"|CREATE POLICY "([^"]+)" ON "visionquest"\."(\w+)"([\s\S]*?);/g;

/** Final policy bodies per table, keyed by table name. */
export function readFinalPolicies(root: string): PolicyMap {
  const dir = path.join(root, "prisma", "migrations");
  const folders = readdirSync(dir)
    .filter((name) => existsSync(path.join(dir, name, "migration.sql")))
    .sort();
  const byKey = new Map<string, { table: string; body: string }>();
  for (const folder of folders) {
    const sql = readFileSync(path.join(dir, folder, "migration.sql"), "utf8").replace(/--[^\n]*/g, "");
    for (const match of sql.matchAll(STATEMENT)) {
      if (match[1] && match[2]) {
        byKey.delete(`${match[2]}|${match[1]}`);
      } else if (match[3] && match[4]) {
        byKey.set(`${match[4]}|${match[3]}`, { table: match[4], body: match[5] ?? "" });
      }
    }
  }
  const result = new Map<string, string[]>();
  for (const { table, body } of byKey.values()) {
    const normalized = body
      .replace(new RegExp(`"visionquest"\\."${table}"`, "g"), "SELF")
      .replace(new RegExp(`"${table}"\\.`, "g"), "SELF.")
      .replace(/\s+/g, " ")
      .trim();
    result.set(table, [...(result.get(table) ?? []), normalized]);
  }
  return result;
}

/** The table's policies as one comparable string, or "" when it has none. */
export function policySignature(policies: PolicyMap, table: string): string {
  return [...(policies.get(table) ?? [])].sort().join("\n");
}

/** `"visionquest"."T"`, `visionquest."T"` or `visionquest.T`, case-insensitive keywords. */
const RLS_SWITCH = /ALTER TABLE (?:IF EXISTS )?(?:ONLY )?"?visionquest"?\."?(\w+)"? (ENABLE|DISABLE) ROW LEVEL SECURITY/gi;

/** Tables whose row-level security the migrations leave switched on. */
export function readRlsEnabledTables(root: string): ReadonlySet<string> {
  const dir = path.join(root, "prisma", "migrations");
  const folders = readdirSync(dir)
    .filter((name) => existsSync(path.join(dir, name, "migration.sql")))
    .sort();
  const enabled = new Set<string>();
  for (const folder of folders) {
    const sql = readFileSync(path.join(dir, folder, "migration.sql"), "utf8").replace(/--[^\n]*/g, "");
    for (const match of sql.matchAll(RLS_SWITCH)) {
      const table = match[1];
      if (!table) continue;
      if (match[2]?.toUpperCase() === "ENABLE") enabled.add(table);
      else enabled.delete(table);
    }
  }
  return enabled;
}
