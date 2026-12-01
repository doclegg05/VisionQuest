import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { describe, it } from "node:test";

/**
 * Test-support modules (`*.test-support.ts`) describe rows a stubbed database
 * answers with. The FS10 writers guard (orientation-approval-writers.test.ts)
 * skips them for that reason, which is safe only while nothing outside the
 * tests imports one. This pins that: a non-test file that imports a
 * test-support module fails here.
 */

const ROOTS = ["src", "scripts", "e2e"];
const EXTENSIONS = new Set([".ts", ".tsx", ".js", ".mjs", ".jsx"]);
const TEST_FILE = /\.(?:test|spec|test-support)\.[cm]?[jt]sx?$/u;
const IMPORTS_TEST_SUPPORT = /(?:from\s+|import\s*\(\s*|require\s*\(\s*)["'][^"']*\.test-support(?:\.[cm]?[jt]sx?)?["']/u;
/** A type-only import is erased at build time and runs nothing, so it is not counted. */
const TYPE_ONLY_IMPORT = /^\s*import\s+type\b[^;]*;?\s*$/gmu;

function importsTestSupport(source: string): boolean {
  return IMPORTS_TEST_SUPPORT.test(source.replace(TYPE_ONLY_IMPORT, ""));
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    if (entry === "node_modules" || entry.startsWith(".")) return [];
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return EXTENSIONS.has(extname(entry)) ? [path] : [];
  });
}

describe("test-support modules stay in the tests", () => {
  it("finds no non-test file that imports a test-support module", () => {
    const offenders = ROOTS.flatMap((root) => sourceFiles(join(process.cwd(), root)))
      .filter((path) => !TEST_FILE.test(path))
      .filter((path) => importsTestSupport(readFileSync(path, "utf8")))
      .map((path) => relative(process.cwd(), path));
    assert.deepEqual(offenders, []);
  });

  it("recognises the import shapes it looks for", () => {
    for (const line of [
      `import { X } from "./dashboard-fixtures.test-support";`,
      `import { X } from "@/lib/readiness/dashboard-fixtures.test-support.ts";`,
      `const m = await import("../query-counter.test-support");`,
    ]) {
      assert.equal(importsTestSupport(line), true, line);
    }
    assert.equal(importsTestSupport(`import { X } from "./support";`), false);
    assert.equal(importsTestSupport(`import type { X } from "./query-counter.test-support";`), false, "type only");
  });
});
