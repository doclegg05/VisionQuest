import { readdir } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { prismaAdmin } from "@/lib/db";
import { errorForLog } from "@/lib/log-error";
import { logger } from "@/lib/logger";
import { MIGRATION_NAME_PATTERN, type OpsMigrations } from "./schema";

/**
 * Applied against pending migrations, in counts, plus the newest applied
 * folder name. Reads `_prisma_migrations` through the admin client with fixed
 * queries that take no caller input: Prisma keeps the ledger in the first
 * schema the datasource lists (`visionquest`), an older setup in `public`
 * (same lookup as src/lib/demo/closeout.server.ts).
 *
 * "Pending" needs the list of migrations this build ships. The standalone
 * server runs from `.next/standalone`, two levels below the repository, so the
 * folder is looked for there as well as in the working directory. When it
 * cannot be read, `pending` is null and only the ledger's own counts are given.
 */
function migrationDirCandidates(): string[] {
  const cwd = process.cwd();
  return [path.join(cwd, "prisma", "migrations"), path.join(cwd, "..", "..", "prisma", "migrations")];
}

interface LedgerRow { name: string; finished: boolean }

async function shippedMigrations(): Promise<string[] | null> {
  for (const dir of migrationDirCandidates()) {
    try {
      const names = (await readdir(dir)).filter((name) => MIGRATION_NAME_PATTERN.test(name));
      if (names.length > 0) return names.sort();
    } catch {
      // Not in this location; the next candidate is tried, and none found means pending is unknown.
    }
  }
  return null;
}

const ledgerRowSchema = z.object({ name: z.string(), finished: z.boolean() });

/** Boundary parse of the ledger query's rows; a row of any other shape is skipped. */
function toLedgerRows(rows: unknown): LedgerRow[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row: unknown) => {
    const parsed = ledgerRowSchema.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
}

async function readLedger(): Promise<LedgerRow[] | null> {
  const found = await prismaAdmin.$queryRaw<Array<{ in_app_schema: boolean; in_public: boolean }>>`SELECT coalesce(has_table_privilege(to_regclass('visionquest._prisma_migrations'), 'SELECT'), false) AS in_app_schema, coalesce(has_table_privilege(to_regclass('public._prisma_migrations'), 'SELECT'), false) AS in_public`;
  if (found[0]?.in_app_schema === true) {
    return toLedgerRows(await prismaAdmin.$queryRaw`SELECT migration_name AS name, (finished_at IS NOT NULL) AS finished FROM visionquest."_prisma_migrations" WHERE rolled_back_at IS NULL`);
  }
  if (found[0]?.in_public === true) {
    return toLedgerRows(await prismaAdmin.$queryRaw`SELECT migration_name AS name, (finished_at IS NOT NULL) AS finished FROM public."_prisma_migrations" WHERE rolled_back_at IS NULL`);
  }
  return null;
}

const UNAVAILABLE: OpsMigrations = { state: "unavailable", applied: null, pending: null, failed: null, newestApplied: null };

/** Pure: counts from the ledger rows and the shipped folder names. */
export function summarizeMigrations(ledger: LedgerRow[], shipped: string[] | null): OpsMigrations {
  const applied = new Set(ledger.filter((row) => row.finished).map((row) => row.name));
  const failed = new Set(ledger.filter((row) => !row.finished && !applied.has(row.name)).map((row) => row.name));
  const known = shipped ? new Set(shipped) : null;
  const pending = shipped ? shipped.filter((name) => !applied.has(name)).length : null;
  const newestApplied = [...applied]
    .filter((name) => MIGRATION_NAME_PATTERN.test(name) && (known === null || known.has(name)))
    .sort()
    .at(-1) ?? null;
  const state = failed.size > 0 ? "failed" : pending ? "pending" : "ok";
  return { state, applied: applied.size, pending, failed: failed.size, newestApplied };
}

export async function readMigrationStatus(): Promise<OpsMigrations> {
  try {
    const [ledger, shipped] = await Promise.all([readLedger(), shippedMigrations()]);
    return ledger === null ? UNAVAILABLE : summarizeMigrations(ledger, shipped);
  } catch (error) {
    logger.warn("Ops status could not read migrations", { error: errorForLog(error) });
    return UNAVAILABLE;
  }
}
