/**
 * FS10: one fact for "onboarded". The instructor's approval is the only thing
 * that awards the orientation milestone (the Onboarded achievement, its points
 * and `orientationComplete`). The student's own completion call and the
 * instructor's automatic call after a last confirm are gone, with the route
 * they posted to.
 *
 * Read from source: a second writer would look like any other progression
 * update, so a test of one route cannot see it.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";

const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".mjs"]);

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry.startsWith(".")) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (SOURCE_EXTENSIONS.has(extname(entry)) && !/\.(test|spec)\.[cm]?[jt]sx?$/.test(entry)) out.push(path);
  }
  return out;
}

const files = [...sourceFiles(join(process.cwd(), "src")), ...sourceFiles(join(process.cwd(), "scripts"))];
const rel = (path: string) => relative(process.cwd(), path);

describe("only the orientation approval awards the milestone (FS10)", () => {
  it("calls the milestone functions only from the approval library", () => {
    const callers = files
      .filter((path) => /\b(?:addOrientationMilestone|repairOrientationComplete)\b/.test(readFileSync(path, "utf8")))
      .map(rel)
      .filter((path) => path !== "src/lib/progression/engine.ts");
    assert.deepEqual(callers, ["src/lib/orientation-approval.ts"]);
  });

  // A file that awards events and names this one is a writer; a report that
  // counts the events (class-progress.ts) only reads them.
  it("awards the orientation_complete event only from the approval library", () => {
    const writers = files
      .filter((path) => {
        const source = readFileSync(path, "utf8");
        return /\bawardEvent\s*\(/.test(source) && source.includes('"orientation_complete"');
      })
      .map(rel);
    assert.deepEqual(writers, ["src/lib/orientation-approval.ts"]);
  });

  it("has no completion route and nothing posts to it", () => {
    assert.equal(existsSync(join(process.cwd(), "src/app/api/orientation/complete")), false);
    const callers = files.filter((path) => readFileSync(path, "utf8").includes("/api/orientation/complete")).map(rel);
    assert.deepEqual(callers, []);
  });
});
