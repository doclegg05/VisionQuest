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

const APP = path.join(process.cwd(), "src/app");
const GROUP = path.join(APP, "(student)");
const PAGE_FILE = /^page\.(?:ts|tsx|js|jsx)$/u;
const ROLE_GROUPS = ["(student)", "(teacher)", "(admin)", "(coordinator)"];

/**
 * Pages outside the four role groups, reviewed one by one. Each is public,
 * part of the way in, or refuses a student by role, so none needs the guard.
 * A new page here fails the walk until someone decides whether a locked
 * student may see it.
 */
const REVIEWED_OUTSIDE_PAGES: ReadonlyMap<string, string> = new Map([
  ["/", "sign-in"],
  ["/about-sage", "public page about Sage; no student data"],
  ["/cdc", "refuses every role but cdc and admin"],
  ["/change-password", "the forced password change, before the app"],
  ["/connect/[token]", "an employer's page, reached by token; no session"],
  ["/credentials/[slug]", "a public credential page"],
  ["/forgot-password", "account recovery, signed out"],
  ["/intake", "the public intake form"],
  ["/invite/[token]", "a staff invitation, reached by token"],
  ["/login", "redirects to sign-in"],
  ["/recovery-setup", "the recovery questions, before the app"],
  ["/reset-password", "account recovery, signed out"],
  ["/sage-notice", "the Sage notice, before the app"],
  ["/signup", "redirects to sign-in"],
  ["/teacher-register", "staff registration with a key"],
  ["/verify/document", "public document verification"],
]);

/** What a loading, error or not-found file in the group must not import: it renders without the guard. */
const DATA_IMPORT = /from\s+["'](?:@\/lib\/db|@\/lib\/auth|@prisma\/client|@\/lib\/(?:dashboard|progression|goal|sage|readiness)[^"']*)["']/u;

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
  const pages = all.filter((f) => PAGE_FILE.test(path.basename(f)));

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

  it("holds no layout but the group's own", () => {
    const layouts = all.filter((f) => /^layout\.[jt]sx?$/u.test(path.basename(f))).map((f) => path.relative(GROUP, f));
    assert.deepEqual(layouts, ["layout.tsx"]);
  });

  it("reads no data in a loading, error or not-found file, which render without the guard", () => {
    const offenders = all
      .filter((f) => /^(?:loading|error|not-found)\.[jt]sx?$/u.test(path.basename(f)))
      .filter((f) => DATA_IMPORT.test(readFileSync(f, "utf8")))
      .map((f) => path.relative(GROUP, f));
    assert.deepEqual(offenders, []);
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

describe("FS10 page gate: pages outside the role groups", () => {
  function outsidePages(dir: string, prefix: string[]): string[] {
    return readdirSync(dir).flatMap((entry) => {
      const full = path.join(dir, entry);
      if (statSync(full).isDirectory()) {
        if (prefix.length === 0 && (entry === "api" || ROLE_GROUPS.includes(entry))) return [];
        // A route group adds no segment to the URL.
        const next = /^\(.*\)$/u.test(entry) ? prefix : [...prefix, entry];
        return outsidePages(full, next);
      }
      return PAGE_FILE.test(entry) ? [`/${prefix.join("/")}`] : [];
    });
  }

  it("matches the reviewed list exactly, so a new page outside them needs a decision", () => {
    assert.deepEqual(outsidePages(APP, []).sort(), [...REVIEWED_OUTSIDE_PAGES.keys()].sort());
  });
});

// What this proves, and what it does not. The pages' redirect RULES are the
// pure functions they call (welcomePageExit, lockedStudentHome,
// shouldEnterWelcome), and nextHop strings them together the way the pages
// do. Walking every combination of the welcome facts through it proves the
// rules cannot send a student in a circle and never send a locked student
// home. It does not run Next.js: whether each page really calls these
// functions is held by the walks above and by the pages' own tests, and the
// real redirect chain is proved in a browser by e2e/first-day-journey.spec.ts.
//
// The ways in: sign-in, the Sage notice and the recovery questions each send
// the student to /dashboard when they are done (AuthPageClient, the notice's
// acknowledge, RecoverySetupForm), so each is one hop to /dashboard.
const ENTRY_POINTS: Readonly<Record<string, string>> = {
  "(sign-in)": "/dashboard",
  "/sage-notice": "/dashboard",
  "/recovery-setup": "/dashboard",
};

function nextHop(page: string, facts: WelcomeRoutingFacts, locked: boolean): string | null {
  const entry = ENTRY_POINTS[page];
  if (entry) return entry;
  if (page === "/welcome") return welcomePageExit(facts, locked);
  if (OPEN_STUDENT_PAGES.includes(page)) return null;
  if (locked) return lockedStudentHome(facts); // requireOrientationApproval, first in every closed page
  if (page === "/dashboard" && shouldEnterWelcome(facts)) return "/welcome"; // the dashboard's own redirect
  return null;
}

/** Hops from a page inside the app; an entry point adds its own one hop to /dashboard. */
const MAX_HOPS_IN_APP = 2;

describe("FS10 redirect rules: every way in settles, with no circle and no locked student at home", () => {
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
  const starts = [
    ...Object.keys(ENTRY_POINTS),
    "/dashboard",
    "/welcome",
    "/orientation",
    "/goals",
    "/chat",
    "/help",
    "/settings",
  ];

  for (const locked of [true, false]) {
    it(`settles every start for a${locked ? " locked" : "n approved"} student within ${MAX_HOPS_IN_APP} hops in the app`, () => {
      for (const facts of combos) {
        for (const start of starts) {
          const budget = MAX_HOPS_IN_APP + (ENTRY_POINTS[start] ? 1 : 0);
          let page = start;
          let hops = 0;
          for (let next = nextHop(page, facts, locked); next !== null; next = nextHop(page, facts, locked)) {
            page = next;
            hops += 1;
            assert.ok(hops <= budget, `${start} loops for ${JSON.stringify(facts)} locked=${locked}`);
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
