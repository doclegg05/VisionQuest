/**
 * Counts the places under src/ that decide on a role inline (RH1), one tally
 * per family. What each family is, and what is not counted, is in
 * src/lib/permissions/role-comparisons.ts.
 *
 *   node --import tsx scripts/permissions/count-inline-role-comparisons.ts [--list] [--include-tests]
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import {
  FAMILIES,
  LINT_FAMILIES,
  ZERO,
  addTallies,
  countInText,
  matchesInText,
  type Tally,
} from "../../src/lib/permissions/role-comparisons";

const root = process.cwd();
const includeTests = process.argv.includes("--include-tests");
const list = process.argv.includes("--list");

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : walk(full);
    return /\.(ts|tsx|mjs|js)$/.test(entry.name) ? [full] : [];
  });
}

const files = walk(path.join(root, "src"))
  .filter((file) => includeTests || !/\.(test|spec)\.[tj]sx?$/.test(file))
  // The permission module names roles by design; it is what RH3 moves code onto.
  .filter((file) => !file.includes(`${path.sep}lib${path.sep}permissions${path.sep}`));

let total: Tally = ZERO;
for (const file of files) {
  const text = readFileSync(file, "utf8");
  const tally = countInText(text);
  total = addTallies(total, tally);
  if (!list) continue;
  for (const family of FAMILIES) {
    for (const match of matchesInText(text, family)) {
      process.stdout.write(`${family}\t${path.relative(root, file)}\t${match}\n`);
    }
  }
}

for (const family of FAMILIES) {
  const target = LINT_FAMILIES.includes(family) ? "RH3 lint drives to zero" : "moves onto the table in RH3/RH4";
  process.stdout.write(`${family}: ${total[family]} (${target})\n`);
}
process.stdout.write(
  `files scanned: ${files.length}${includeTests ? " (tests included)" : " (tests left out)"}\n` +
    "not counted: comparisons against a variable, role strings in object keys, role names passed as arguments\n" +
    "counted although not authorization: data filters made of role lists, a case on a non-role switch\n",
);
