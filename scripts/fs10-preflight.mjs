#!/usr/bin/env node
/**
 * FS10 (orientation approval) preflight: counts only, read only.
 *
 * Run from the Terminal panel, in the FS10 branch's checkout, before the
 * merge, and again after the migrations have run:
 *   node --import tsx scripts/fs10-preflight.mjs
 *
 * It reads .env.local at the root of the checkout it runs from (found from
 * this file's own location, not the current directory), and only that file:
 * no connection string is taken from the shell, so none goes on a command
 * line. The file needs an ADMIN_DATABASE_URL= line. When it also has a
 * DIRECT_URL= line, the migration-owner check runs through that connection
 * as well, since Render migrates with DIRECT_URL.
 *
 * (`--import tsx` lets it use the app's own rule for which orientation items
 * an instructor must verify, src/lib/orientation-step-resources.ts.)
 *
 * Every statement runs inside a READ ONLY transaction. Output is a label and
 * an integer per line, then two yes-or-no lines per connection on whether the
 * migration can set its function's owner; no names, emails, ids or connection
 * strings are ever printed. Before the FS10 migrations run, the counts that
 * need the new table say so instead.
 *
 * Exit codes: 0 done, 2 no ADMIN_DATABASE_URL line or a statement that is not
 * a single SELECT, 1 query failure.
 */

import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import {
  APPROVAL_TABLE_PRESENT_SQL,
  MARKED_COMPLETE_NOTE,
  OWNER_CHECK_NOTE,
  OWNER_CHECK_SQL,
  PREFLIGHT_COUNTS,
  connectionsFromEnvText,
  formatOwnerCheckSkipped,
  REQUIRED_ITEMS_SQL,
  formatCounts,
  formatOwnerCheck,
  instructorItemIds,
  isSelectOnly,
} from "./lib/fs10-preflight.mjs";
import { isVerificationRequiredItem } from "../src/lib/orientation-step-resources.ts";

const ENV_PATH = fileURLToPath(new URL("../.env.local", import.meta.url));
const connections = connectionsFromEnvText(existsSync(ENV_PATH) ? readFileSync(ENV_PATH, "utf8") : "");
const url = connections.ADMIN_DATABASE_URL;
if (!url) {
  console.error(
    "Refusing to run: .env.local at the root of this checkout has no ADMIN_DATABASE_URL= line. Add the postgres-role connection string there.",
  );
  process.exit(2);
}
for (const sql of [APPROVAL_TABLE_PRESENT_SQL, REQUIRED_ITEMS_SQL, OWNER_CHECK_SQL, ...PREFLIGHT_COUNTS.map((c) => c.sql)]) {
  if (!isSelectOnly(sql)) {
    console.error("Refusing to run: a preflight statement is not a single SELECT.");
    process.exit(2);
  }
}

const prisma = new PrismaClient({ datasources: { db: { url } } });

/** The owner check alone, through another connection, in its own read-only transaction. */
async function ownerCheckThrough(directUrl) {
  const client = new PrismaClient({ datasources: { db: { url: directUrl } } });
  try {
    return await client.$transaction(async (tx) => {
      await tx.$executeRawUnsafe("SET TRANSACTION READ ONLY");
      const [row] = await tx.$queryRawUnsafe(OWNER_CHECK_SQL);
      return row;
    });
  } finally {
    await client.$disconnect();
  }
}

async function directOwnerLines() {
  if (!connections.DIRECT_URL) return formatOwnerCheckSkipped("DIRECT_URL", "missing");
  try {
    return formatOwnerCheck(await ownerCheckThrough(connections.DIRECT_URL), "DIRECT_URL");
  } catch (error) {
    return formatOwnerCheckSkipped("DIRECT_URL", "failed", error instanceof Error ? error.constructor.name : undefined);
  }
}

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
  console.log(formatOwnerCheck(owner, "ADMIN_DATABASE_URL"));
  console.log(await directOwnerLines());
  console.log(OWNER_CHECK_NOTE);
} catch (error) {
  console.error(`Preflight failed: ${error instanceof Error ? error.constructor.name : "unknown error"}`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
