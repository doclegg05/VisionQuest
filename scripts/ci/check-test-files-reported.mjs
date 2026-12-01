#!/usr/bin/env node
// Fails when a unit test file produced no result in a full run.
//
//   node scripts/ci/check-test-files-reported.mjs --reported <file.json> [--expected <list.txt>]
//
// <file.json> is what reported-files-reporter.mjs wrote during `npm test`. The
// expected list defaults to every tracked file `npm test`'s globs cover:
// git ls-files ':(glob)src/**/*.test.ts' ':(glob)src/**/*.test.tsx'. The
// :(glob) form matters: git's default pathspec reads `src/**/` as needing a
// directory under src/, so it misses src/proxy.test.ts and its neighbours.
// --expected takes a newline-separated list instead, for tests.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

import { findUnreportedFiles } from "./test-report.mjs";

const UNIT_TEST_PATHSPECS = [":(glob)src/**/*.test.ts", ":(glob)src/**/*.test.tsx"];

function option(name) {
  const at = process.argv.indexOf(name);
  return at === -1 ? undefined : process.argv[at + 1];
}

function lines(text) {
  return text.split("\n").map((line) => line.trim()).filter(Boolean);
}

function readReported(file) {
  if (!existsSync(file)) {
    console.error(`::error::check-test-files-reported: the unit run wrote no report at ${file}`);
    process.exit(1);
  }
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    if (!Array.isArray(parsed)) throw new Error("not a JSON array");
    return parsed;
  } catch (error) {
    console.error(`::error::check-test-files-reported: cannot read ${file}: ${error.message}`);
    process.exit(1);
  }
}

const reportedPath = option("--reported");
if (!reportedPath) {
  console.error("usage: check-test-files-reported.mjs --reported <file.json> [--expected <list.txt>]");
  process.exit(2);
}
const expectedPath = option("--expected");
const expected = expectedPath
  ? lines(readFileSync(expectedPath, "utf8"))
  : lines(execFileSync("git", ["ls-files", "--", ...UNIT_TEST_PATHSPECS], { encoding: "utf8" }));
const missing = findUnreportedFiles(expected, readReported(reportedPath));

if (missing.length > 0) {
  console.log(`::error::${missing.length} of ${expected.length} test files produced no result:`);
  for (const file of missing) console.log(`  ${file}`);
  process.exit(1);
}
console.log(`All ${expected.length} test files reported.`);
