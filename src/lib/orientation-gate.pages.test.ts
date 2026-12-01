import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import ts from "typescript";
import { OPEN_STUDENT_PAGES, isOrientationLocked, lockedStudentHome, welcomePageExit } from "./orientation-gate";
import { shouldEnterWelcome, type WelcomeRoutingFacts } from "./progression/welcome-routing";

// ---------------------------------------------------------------------------
// FS10: the student pages a locked student may open, and where the rest send
// them. Every page in the (student) group is either on OPEN_STUDENT_PAGES or
// awaits requireOrientationApproval() before anything else. The group may
// hold nothing that renders or answers without a page running first.
// ---------------------------------------------------------------------------

const GROUP = path.join(process.cwd(), "src/app/(student)");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    return statSync(full).isDirectory() ? files(full) : [full];
  });
}

function urlOf(pageFile: string): string {
  const rel = path.relative(GROUP, path.dirname(pageFile));
  return rel === "" ? "/" : `/${rel.split(path.sep).join("/")}`;
}

function defaultExport(sf: ts.SourceFile): ts.FunctionDeclaration | undefined {
  return sf.statements.find(
    (s): s is ts.FunctionDeclaration =>
      ts.isFunctionDeclaration(s) &&
      (ts.getModifiers(s)?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword) ?? false),
  );
}

function firstStatementAwaitsGuard(fn: ts.FunctionDeclaration): boolean {
  const first = fn.body?.statements[0];
  if (!first) return false;
  const expr = ts.isExpressionStatement(first)
    ? first.expression
    : ts.isVariableStatement(first)
      ? first.declarationList.declarations[0]?.initializer
      : undefined;
  return (
    expr !== undefined &&
    ts.isAwaitExpression(expr) &&
    ts.isCallExpression(expr.expression) &&
    expr.expression.expression.getText() === "requireOrientationApproval"
  );
}

describe("FS10 page gate: the (student) group", () => {
  const all = files(GROUP).filter((f) => !/\.test\.tsx?$/.test(f));
  const pages = all.filter((f) => path.basename(f) === "page.tsx");

  it("finds the group's pages", () => {
    assert.ok(pages.length >= 20, `found ${pages.length}`);
  });

  it("names only pages that exist on the open list", () => {
    const urls = new Set(pages.map(urlOf));
    for (const open of OPEN_STUDENT_PAGES) assert.ok(urls.has(open), open);
  });

  it("puts the guard first in every page that is not open", () => {
    const unguarded: string[] = [];
    for (const page of pages) {
      if (OPEN_STUDENT_PAGES.includes(urlOf(page))) continue;
      const sf = ts.createSourceFile(page, readFileSync(page, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const fn = defaultExport(sf);
      if (!fn || !firstStatementAwaitsGuard(fn)) unguarded.push(urlOf(page));
    }
    assert.deepEqual(unguarded, [], "await requireOrientationApproval() must be the first statement");
  });

  it("holds no route handler, template, parallel route, metadata function or server action", () => {
    const offenders: string[] = [];
    for (const file of all) {
      const rel = path.relative(GROUP, file);
      const base = path.basename(file);
      if (/^route\.[jt]sx?$/.test(base)) offenders.push(`${rel}: route handler`);
      if (/^(template|default)\.[jt]sx?$/.test(base)) offenders.push(`${rel}: template or parallel default`);
      if (rel.split(path.sep).some((segment) => segment.startsWith("@"))) offenders.push(`${rel}: parallel route`);
      if (!/\.[jt]sx?$/.test(base)) continue;
      const source = readFileSync(file, "utf8");
      if (/export\s+(async\s+)?function\s+generateMetadata|export\s+const\s+metadata\b/u.test(source)) {
        offenders.push(`${rel}: metadata`);
      }
      if (/^\s*["']use server["']/mu.test(source)) offenders.push(`${rel}: server action`);
    }
    assert.deepEqual(offenders, []);
  });
});

// The redirects a student can meet, written as the pages make them, so every
// combination of the welcome facts can be walked.
function nextHop(page: string, facts: WelcomeRoutingFacts, locked: boolean): string | null {
  if (page === "/welcome") return welcomePageExit(facts, locked);
  if (OPEN_STUDENT_PAGES.includes(page)) return null;
  if (locked) return lockedStudentHome(facts); // requireOrientationApproval
  if (page === "/dashboard" && shouldEnterWelcome(facts)) return "/welcome";
  return null;
}

describe("FS10 redirects end within two hops", () => {
  const combos: WelcomeRoutingFacts[] = [];
  for (const welcomeCompletedAt of [null, new Date("2026-12-01")]) {
    for (const goalCount of [0, 1]) {
      for (const conversationCount of [0, 1]) {
        for (const orientationCompletedCount of [0, 2]) {
          combos.push({ welcomeCompletedAt, goalCount, conversationCount, orientationCompletedCount });
        }
      }
    }
  }
  const starts = ["/dashboard", "/welcome", "/orientation", "/goals", "/chat", "/help", "/settings"];

  for (const locked of [true, false]) {
    it(`settles every start for a${locked ? " locked" : "n approved"} student`, () => {
      for (const facts of combos) {
        for (const start of starts) {
          let page = start;
          let hops = 0;
          for (let next = nextHop(page, facts, locked); next !== null; next = nextHop(page, facts, locked)) {
            page = next;
            hops += 1;
            assert.ok(hops <= 2, `${start} loops for ${JSON.stringify(facts)} locked=${locked}`);
          }
          if (locked) assert.ok(["/welcome", "/orientation", "/help", "/settings"].includes(page), `${start} ended on ${page}`);
          if (locked) assert.notEqual(page, "/dashboard");
        }
      }
    });
  }

  it("never sends a locked student home", () => {
    assert.equal(isOrientationLocked({ role: "student" }), true);
    for (const facts of combos) assert.notEqual(welcomePageExit(facts, true), "/dashboard");
  });
});
