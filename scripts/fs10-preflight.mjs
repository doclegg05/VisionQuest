#!/usr/bin/env node
/**
 * FS10 (orientation approval) preflight: counts only, read only.
 *
 * Run from the Terminal panel before deploying FS10, and again after its
 * migrations have run:
 *   node --import tsx scripts/fs10-preflight.mjs
 *
 * (`--import tsx` lets it use the app's own rule for which orientation items
 * an instructor must verify, src/lib/orientation-step-resources.ts.)
 *
 * Needs ADMIN_DATABASE_URL (the postgres-role string). Refuses to run without it.
 * Every statement runs inside one READ ONLY transaction. Output is a label and
 * an integer per line; no names, emails or ids are ever printed. Before the
 * FS10 migrations run, the count that needs the new table says so instead.
 *
 * Exit codes: 0 done, 2 no ADMIN_DATABASE_URL or a statement that is not a
 * single SELECT, 1 query failure.
 */

import { PrismaClient } from "@prisma/client";
import { loadEnvFile } from "./lib/sage-rag-utils.mjs";
import {
  APPROVAL_TABLE_PRESENT_SQL,
  PREFLIGHT_COUNTS,
  REQUIRED_ITEMS_SQL,
  formatCounts,
  instructorItemIds,
  isSelectOnly,
} from "./lib/fs10-preflight.mjs";
import { isVerificationRequiredItem } from "../src/lib/orientation-step-resources.ts";

loadEnvFile();

const url = process.env.ADMIN_DATABASE_URL;
if (!url) {
  console.error("Refusing to run: ADMIN_DATABASE_URL is not set. It must be the postgres-role connection string.");
  process.exit(2);
}
for (const sql of [APPROVAL_TABLE_PRESENT_SQL, REQUIRED_ITEMS_SQL, ...PREFLIGHT_COUNTS.map((c) => c.sql)]) {
  if (!isSelectOnly(sql)) {
    console.error("Refusing to run: a preflight statement is not a single SELECT.");
    process.exit(2);
  }
}

const prisma = new PrismaClient({ datasources: { db: { url } } });

try {
  const rows = await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("SET TRANSACTION READ ONLY");
    const [{ present }] = await tx.$queryRawUnsafe(APPROVAL_TABLE_PRESENT_SQL);
    const items = await tx.$queryRawUnsafe(REQUIRED_ITEMS_SQL);
    const itemIds = instructorItemIds(items, isVerificationRequiredItem);
    const out = [];
    for (const { label, sql, needsApprovalTable, usesInstructorItems } of PREFLIGHT_COUNTS) {
      if (needsApprovalTable && !present) {
        out.push({ label, n: null });
        continue;
      }
      const result = usesInstructorItems ? await tx.$queryRawUnsafe(sql, itemIds) : await tx.$queryRawUnsafe(sql);
      out.push({ label, n: Number(result[0].n) });
    }
    return out;
  });
  console.log(formatCounts(rows));
} catch (error) {
  console.error(`Preflight failed: ${error instanceof Error ? error.constructor.name : "unknown error"}`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
