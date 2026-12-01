import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { describe, it } from "node:test";

/**
 * FS10: approveOrientationForFixture writes an approval with no approver.
 * Anything that can import it can approve any student, so its callers are
 * pinned: the three seeds and the three demo paths. The removal helper is
 * pinned to the e2e day-one reset and the e2e seed (which keeps its waiting
 * student unapproved). Test files are not callers.
 */

const ROOTS = ["src", "scripts", "e2e"];
const EXTENSIONS = new Set([".ts", ".tsx", ".js", ".mjs", ".jsx"]);
const HELPER_FILE = "src/lib/orientation-approval-fixture.ts";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    if (entry === "node_modules" || entry.startsWith(".")) return [];
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return EXTENSIONS.has(extname(entry)) && !/\.(test|spec)\.[cm]?[jt]sx?$/u.test(entry) ? [path] : [];
  });
}

const files = ROOTS.flatMap((root) => sourceFiles(join(process.cwd(), root))).map((path) => relative(process.cwd(), path));
const callersOf = (name: string) =>
  files.filter((file) => file !== HELPER_FILE && new RegExp(`\\b${name}\\b`, "u").test(readFileSync(file, "utf8"))).sort();

describe("who may approve a fixture student", () => {
  it("pins approveOrientationForFixture to the seeds and the demo", () => {
    assert.deepEqual(callersOf("approveOrientationForFixture"), [
      "scripts/bench/seed-cohort.ts",
      "scripts/developer-preview-seed.ts",
      "scripts/seed-e2e-users.ts",
      "src/lib/demo/bootstrap.ts",
      "src/lib/demo/create-student.ts",
      "src/lib/demo/reset.ts",
    ]);
  });

  it("pins removeOrientationApprovalForFixture to the e2e day-one reset and the e2e seed", () => {
    assert.deepEqual(callersOf("removeOrientationApprovalForFixture"), ["e2e/helpers/db.ts", "scripts/seed-e2e-users.ts"]);
  });

  it("lets nothing else import the helper file", () => {
    const importers = files.filter((file) => /orientation-approval-fixture["']/u.test(readFileSync(file, "utf8")));
    assert.deepEqual(importers.sort(), [...new Set([...callersOf("approveOrientationForFixture"), "e2e/helpers/db.ts"])].sort());
  });
});
