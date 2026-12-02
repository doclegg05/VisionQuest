/**
 * Checks, and with --write updates, src/lib/permissions/rls-disagreements.json
 * against the current permission table and RLS model.
 *
 *   node --import tsx scripts/permissions/write-rls-disagreements.ts           # check only
 *   node --import tsx scripts/permissions/write-rls-disagreements.ts --write   # add new entries
 *
 * --write adds new entries with no findings, so a rule (P21, P22) or a person
 * must explain them, and keeps unchanged entries as they are. It refuses, and
 * writes nothing, when any pinned entry's route or database answer changed or
 * an entry vanished: that is exactly the regression the snapshot exists to
 * show. Edit those entries by hand after reviewing the change, then rerun.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { checkSnapshot, disagreements, mergeForWrite, parseSnapshot } from "../../src/lib/permissions/rls-compare";

const target = path.join(process.cwd(), "src", "lib", "permissions", "rls-disagreements.json");
const pinned = existsSync(target) ? parseSnapshot(JSON.parse(readFileSync(target, "utf8"))) : [];
const current = disagreements();

if (!process.argv.includes("--write")) {
  const problems = checkSnapshot(pinned, current);
  for (const problem of problems) process.stdout.write(`${problem}\n`);
  process.stdout.write(`${problems.length} problem(s) in ${pinned.length} pinned entries\n`);
  process.exit(problems.length > 0 ? 1 : 0);
}

const { next, refused } = mergeForWrite(pinned, current);
if (refused.length > 0) {
  for (const key of refused) process.stdout.write(`${key}\n`);
  process.stdout.write("refused: pinned answers changed or vanished; review and edit those entries by hand\n");
  process.exit(1);
}

const lines = next.map(({ findings, ...entry }) => `  ${JSON.stringify(findings.length > 0 ? { ...entry, findings } : entry)}`);
writeFileSync(target, `[\n${lines.join(",\n")}\n]\n`);
const unexplained = checkSnapshot(next, current).length;
process.stdout.write(`wrote ${next.length} entries; ${unexplained} still need a finding\n`);
