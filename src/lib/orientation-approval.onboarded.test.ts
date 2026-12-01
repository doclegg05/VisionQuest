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

const ROOTS = ["src", "scripts", "e2e"];
const files = ROOTS.flatMap((root) => sourceFiles(join(process.cwd(), root)));
const rel = (path: string) => relative(process.cwd(), path);
const read = (path: string) => readFileSync(path, "utf8");

const LIBRARY = "src/lib/orientation-approval.ts";
const ENGINE = "src/lib/progression/engine.ts";

/** The event name in any quote style: "x", 'x' or `x`. */
const EVENT_NAME = /(["'`])orientation_complete\1/;
/** `x.orientationComplete = ...`, `x.orientationComplete ||= ...` and the like; not `==` or `===`. */
const FLAG_ASSIGNMENT = /\.orientationComplete\s*(?:[-+*/%&|^]|\|\||&&|\?\?)?=(?!=)/;

/** Files under src/, scripts/ and e2e/ (tests excepted) that match, other than `except`. */
function matching(pattern: RegExp, except: readonly string[] = []): string[] {
  return files.filter((path) => pattern.test(read(path))).map(rel).filter((path) => !except.includes(path));
}

describe("only the orientation approval awards the milestone (FS10)", () => {
  it("scans src/, scripts/ and e2e/", () => {
    for (const root of ROOTS) assert.ok(files.some((path) => rel(path).startsWith(`${root}/`)), `no files read under ${root}/`);
  });

  it("uses addOrientationMilestone only from the approval library", () => {
    assert.deepEqual(matching(/\baddOrientationMilestone\b/, [ENGINE]), [LIBRARY]);
  });

  it("uses repairOrientationComplete only from the approval library", () => {
    assert.deepEqual(matching(/\brepairOrientationComplete\b/, [ENGINE]), [LIBRARY]);
  });

  it("sets the orientationComplete flag only in the progression engine", () => {
    assert.deepEqual(matching(FLAG_ASSIGNMENT, [ENGINE]), []);
  });

  // A file that awards events and names this one is a writer; a report that
  // counts the events (class-progress.ts) only reads them.
  it("awards the orientation_complete event only from the approval library", () => {
    const writers = files
      .filter((path) => {
        const source = read(path);
        return /\bawardEvent\s*\(/.test(source) && EVENT_NAME.test(source);
      })
      .map(rel);
    assert.deepEqual(writers, [LIBRARY]);
  });

  describe("the patterns", () => {
    it("finds the event name in every quote style", () => {
      for (const quoted of [`"orientation_complete"`, `'orientation_complete'`, "`orientation_complete`"]) {
        assert.ok(EVENT_NAME.test(`awardEvent({ eventType: ${quoted} })`), quoted);
      }
      assert.equal(EVENT_NAME.test(`"orientation_complete'`), false, "mismatched quotes are not a string");
    });

    it("finds an assignment to the flag, not a comparison", () => {
      for (const code of ["state.orientationComplete = true;", "s.orientationComplete=x", "s.orientationComplete ||= true", "s.orientationComplete ??= x"]) {
        assert.ok(FLAG_ASSIGNMENT.test(code), code);
      }
      for (const code of ["if (s.orientationComplete === true)", "s.orientationComplete == x", "{ orientationComplete: true }"]) {
        assert.equal(FLAG_ASSIGNMENT.test(code), false, code);
      }
    });
  });

  it("has no completion route and nothing posts to it", () => {
    assert.equal(existsSync(join(process.cwd(), "src/app/api/orientation/complete")), false);
    // The browser harness answers the old URL only to count posts to it, so
    // e2e/orientation-ending.spec.ts can show the wizard sends none.
    const callers = matching(/\/api\/orientation\/complete\b/, ["e2e/harness/orientation-ending.tsx"]);
    assert.deepEqual(callers, []);
  });
});
