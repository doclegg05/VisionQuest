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
 * an integer per line, then two yes-or-no lines on whether the migration can
 * set its function's owner; no names, emails or ids are ever printed. Before
 * the FS10 migrations run, the counts that need the new table say so instead.
 *
 * Exit codes: 0 done, 2 no ADMIN_DATABASE_URL or a statement that is not a
 * single SELECT, 1 query failure.
 */

import { PrismaClient } from "@prisma/client";
import { loadEnvFile } from "./lib/sage-rag-utils.mjs";
import {
  APPROVAL_TABLE_PRESENT_SQL,
  MARKED_COMPLETE_NOTE,
  OWNER_CHECK_NOTE,
  OWNER_CHECK_SQL,
  PREFLIGHT_COUNTS,
  REQUIRED_ITEMS_SQL,
  formatCounts,
  formatOwnerCheck,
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
for (const sql of [APPROVAL_TABLE_PRESENT_SQL, REQUIRED_ITEMS_SQL, OWNER_CHECK_SQL, ...PREFLIGHT_COUNTS.map((c) => c.sql)]) {
  if (!isSelectOnly(sql)) {
    console.error("Refusing to run: a preflight statement is not a single SELECT.");
    process.exit(2);
  }
}

const prisma = new PrismaClient({ datasources: { db: { url } } });

try {
  const { rows, owner } = await prisma.$transaction(async (tx) => {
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
    const [ownerRow] = await tx.$queryRawUnsafe(OWNER_CHECK_SQL);
    return { rows: out, owner: ownerRow };
  });
  console.log(formatCounts(rows));
  console.log(MARKED_COMPLETE_NOTE);
  console.log(formatOwnerCheck(owner));
  console.log(OWNER_CHECK_NOTE);
} catch (error) {
  console.error(`Preflight failed: ${error instanceof Error ? error.constructor.name : "unknown error"}`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
