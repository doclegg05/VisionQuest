/**
 * Checks, and with --write updates, src/lib/permissions/rls-disagreements.json
 * against the current permission table and RLS model.
 *
 *   node --import tsx scripts/permissions/write-rls-disagreements.ts           # check only
 *   node --import tsx scripts/permissions/write-rls-disagreements.ts --write   # add new entries
 *
 * --write adds each new entry marked "unreviewed": true, which no rule clears.
 * A person then replaces the marker with "rule": "P21" or "P22" (the check
 * confirms the rule really gives that id for the entry) or with "findings".
 * It keeps unchanged entries as they are, and refuses, writing nothing, when a
 * pinned entry's route or database answer changed or an entry vanished: that
 * is exactly the regression the snapshot exists to show. Both modes exit
 * non-zero while anything is unreviewed or unexplained.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { checkSnapshot, disagreements, mergeForWrite, parseSnapshot, serializeEntry } from "../../src/lib/permissions/rls-compare";

const target = path.join(process.cwd(), "src", "lib", "permissions", "rls-disagreements.json");
const pinned = existsSync(target) ? parseSnapshot(JSON.parse(readFileSync(target, "utf8"))) : [];
const current = disagreements();

function report(problems: readonly string[], total: number): never {
  for (const problem of problems) process.stdout.write(`${problem}\n`);
  process.stdout.write(`${problems.length} problem(s) in ${total} pinned entries\n`);
  process.exit(problems.length > 0 ? 1 : 0);
}

if (!process.argv.includes("--write")) report(checkSnapshot(pinned, current), pinned.length);

const { next, refused } = mergeForWrite(pinned, current);
if (refused.length > 0) {
  for (const key of refused) process.stdout.write(`${key}\n`);
  process.stdout.write("refused: pinned answers changed or vanished; review and edit those entries by hand\n");
  process.exit(1);
}

writeFileSync(target, `[\n${next.map((entry) => `  ${serializeEntry(entry)}`).join(",\n")}\n]\n`);
process.stdout.write(`wrote ${next.length} entries\n`);
report(checkSnapshot(next, current), next.length);
