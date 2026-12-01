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
import ts from "typescript";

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
/**
 * Seeds and the demo approve fixture students with the milestone in the same
 * breath (slice C). They must not load `@/lib/db`, which LIBRARY imports, so
 * that one helper lives beside it and LIBRARY re-exports it.
 */
const FIXTURE = "src/lib/orientation-approval-fixture.ts";
const WRITERS = [LIBRARY, FIXTURE].sort();
const ENGINE = "src/lib/progression/engine.ts";

/** The event name in any quote style: "x", 'x' or `x`. */
const EVENT_NAME = /(["'`])orientation_complete\1/;
/** `x.orientationComplete = ...`, `x.orientationComplete ||= ...` and the like; not `==` or `===`. */
const FLAG_ASSIGNMENT = /\.orientationComplete\s*(?:[-+*/%&|^]|\|\||&&|\?\?)?=(?!=)/;

/**
 * An object that sets `orientationComplete` the way a progression write does:
 * an object literal that spreads something (`{ ...state, orientationComplete:
 * true }`), or one handed to `Object.assign`. A value that only passes the
 * same field on (`x.orientationComplete`, `x?.orientationComplete`) is a read.
 * Report objects that build their own shape with no spread are not writes.
 * Returns the 1-based lines.
 */
export function flagObjectWrites(source: string, fileName = "file.ts"): number[] {
  const kind = fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : fileName.endsWith(".ts") ? ts.ScriptKind.TS : ts.ScriptKind.JS;
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind);
  const lines: number[] = [];
  const passesOn = (value: ts.Expression) =>
    ts.isPropertyAccessExpression(value) && value.name.text === "orientationComplete";
  const visit = (node: ts.Node): void => {
    if (ts.isObjectLiteralExpression(node)) {
      const spreads = node.properties.some(ts.isSpreadAssignment);
      const parent = node.parent;
      const assignArg =
        ts.isCallExpression(parent) && parent.expression.getText(file) === "Object.assign" && parent.arguments.includes(node);
      if (spreads || assignArg) {
        for (const property of node.properties) {
          const named = (ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property)) &&
            property.name.getText(file).replace(/["']/g, "") === "orientationComplete";
          if (!named) continue;
          if (ts.isPropertyAssignment(property) && passesOn(property.initializer)) continue;
          lines.push(file.getLineAndCharacterOfPosition(property.getStart(file)).line + 1);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return lines;
}

/** Files under src/, scripts/ and e2e/ (tests excepted) that match, other than `except`. */
function matching(pattern: RegExp, except: readonly string[] = []): string[] {
  return files.filter((path) => pattern.test(read(path))).map(rel).filter((path) => !except.includes(path));
}

describe("only the orientation approval awards the milestone (FS10)", () => {
  it("scans src/, scripts/ and e2e/", () => {
    for (const root of ROOTS) assert.ok(files.some((path) => rel(path).startsWith(`${root}/`)), `no files read under ${root}/`);
  });

  it("uses addOrientationMilestone only from the approval library", () => {
    assert.deepEqual(matching(/\baddOrientationMilestone\b/, [ENGINE]).sort(), WRITERS);
  });

  it("uses repairOrientationComplete only from the approval library", () => {
    assert.deepEqual(matching(/\brepairOrientationComplete\b/, [ENGINE]).sort(), WRITERS);
  });

  it("sets the orientationComplete flag only in the progression engine", () => {
    assert.deepEqual(matching(FLAG_ASSIGNMENT, [ENGINE]), []);
  });

  it("sets the flag through a spread or Object.assign only in the progression engine", () => {
    const writers = files
      .filter((path) => rel(path) !== ENGINE && read(path).includes("orientationComplete"))
      .flatMap((path) => flagObjectWrites(read(path), rel(path)).map((line) => `${rel(path)}:${line}`));
    assert.deepEqual(writers, []);
  });

  // A file that awards events and names this one is a writer; a report that
  // counts the events (class-progress.ts) only reads them.
  it("awards the orientation_complete event only from the approval library", () => {
    const writers = files
      .filter((path) => {
        const source = read(path);
        // awardEvent, or a ProgressionEvent row written directly.
        return /\bawardEvent\s*\(|\bprogressionEvent\.(?:create|createMany|upsert)\s*\(/.test(source) && EVENT_NAME.test(source);
      })
      .map(rel)
      .sort();
    assert.deepEqual(writers, WRITERS);
  });

  describe("the patterns", () => {
    it("finds the event name in every quote style", () => {
      for (const quoted of [`"orientation_complete"`, `'orientation_complete'`, "`orientation_complete`"]) {
        assert.ok(EVENT_NAME.test(`awardEvent({ eventType: ${quoted} })`), quoted);
      }
      assert.equal(EVENT_NAME.test(`"orientation_complete'`), false, "mismatched quotes are not a string");
    });

    it("finds the flag set through a spread or Object.assign, not a read passed on", () => {
      const writes = [
        "const next = { ...state, orientationComplete: true };",
        "const next = { ...state, orientationComplete: done };",
        "const next = { ...state, orientationComplete };",
        "Object.assign(state, { orientationComplete: true });",
        "const next = { ...state, \"orientationComplete\": true };",
      ];
      for (const code of writes) assert.equal(flagObjectWrites(code).length, 1, code);
      const reads = [
        "const next = { ...state, orientationComplete: previous.orientationComplete };",
        "const next = { ...state, orientationComplete: row?.orientationComplete };",
        "const report = { id, orientationComplete: student.orientationApprovedAt !== null };",
        "Object.assign(target, { other: true });",
      ];
      for (const code of reads) assert.deepEqual(flagObjectWrites(code), [], code);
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
