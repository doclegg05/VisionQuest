#!/usr/bin/env node
// Counts the places under src/ that compare a role string inline (RH1).
//
//   node scripts/permissions/count-inline-role-comparisons.mjs [--list] [--include-tests]
//
// A match is an expression whose name ends in "role" or "Role" compared with
// === or !== against a quoted role name, in either order, for example
// `session.role === "admin"` or `"teacher" !== actorRole`. Role names are the
// six Student.role values (src/lib/permissions/vocabulary.ts). Chat message
// roles such as "user" and "assistant" are not role names, so they never
// count. Test files are left out unless --include-tests is passed.
//
// RH3 replaces these comparisons with the policy function; this count is the
// starting number its lint rule drives to zero.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROLE_NAMES = ["student", "teacher", "admin", "coordinator", "program_coordinator", "cdc"];

const names = ROLE_NAMES.join("|");
const lhs = String.raw`[\w.?\]\[]*[rR]ole\b`;
const PATTERN = new RegExp(
  String.raw`${lhs}\s*[!=]==\s*["'](?:${names})["']|["'](?:${names})["']\s*[!=]==\s*${lhs}`,
  "g",
);

export function countInText(text) {
  return [...text.matchAll(PATTERN)].map((match) => match[0]);
}

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : walk(full);
    return /\.(ts|tsx|mjs|js)$/.test(entry.name) ? [full] : [];
  });
}

export function countInTree(root, { includeTests = false } = {}) {
  const perFile = [];
  for (const file of walk(path.join(root, "src"))) {
    if (!includeTests && /\.(test|spec)\.[tj]sx?$/.test(file)) continue;
    const matches = countInText(readFileSync(file, "utf8"));
    if (matches.length > 0) perFile.push({ file: path.relative(root, file), matches });
  }
  return perFile.sort((a, b) => a.file.localeCompare(b.file));
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const perFile = countInTree(root, { includeTests: process.argv.includes("--include-tests") });
  const total = perFile.reduce((sum, entry) => sum + entry.matches.length, 0);
  if (process.argv.includes("--list")) {
    for (const entry of perFile) console.log(`${entry.matches.length}\t${entry.file}`);
  }
  console.log(`inline role comparisons: ${total} in ${perFile.length} files`);
}
