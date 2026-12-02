import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import ts from "typescript";
import { getTool } from "./registry";
import { OPEN_DURING_ORIENTATION_ROUTES } from "./orientation-gate";

// ---------------------------------------------------------------------------
// FS10: which API routes a student whose orientation is not approved may call.
//
// The gate works by declaration: `withAuth(handler, OPEN_DURING_ORIENTATION)`
// or a registry tool flagged `openDuringOrientation`. This walk reads every
// route file under src/app/api, classifies each exported handler by what it
// calls, and holds the declarations to OPEN_DURING_ORIENTATION_ROUTES in both
// directions. A route that reads the session by hand, outside the wrappers,
// fails the walk unless it is reviewed below.
// ---------------------------------------------------------------------------

const API_DIR = path.join(process.cwd(), "src/app/api");
const METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);
const ROUTE_FILE = /^route\.(?:ts|tsx|js|jsx)$/u;

type Kind = "open" | "closed" | "staff" | "public";
type WrapperRole = "auth" | "registry" | "staff" | "public";

/** Every wrapper a route may call, by the module that exports it and its exported name. */
const WRAPPERS: Readonly<Record<string, Readonly<Record<string, WrapperRole>>>> = {
  "@/lib/api-error": { withAuth: "auth", withTeacherAuth: "staff", withAdminAuth: "staff", withErrorHandler: "public" },
  "@/lib/coordinator-auth": { withCoordinatorAuth: "staff" },
  "@/lib/registry/middleware": { withRegistry: "registry", withRegistryPublic: "public" },
};

/**
 * Imports that read the session, a cookie or a request header by hand. A file
 * that imports one is reviewed below, whatever wrapper it also uses.
 */
const HAND_READ_IMPORTS: Readonly<Record<string, ReadonlySet<string> | "any">> = {
  "@/lib/auth": new Set(["getSession", "verifyToken", "clearSession"]),
  // Where verifyToken is really exported.
  "@/lib/session-token": new Set(["verifyToken"]),
  "next/headers": new Set(["cookies", "headers"]),
  "@/lib/rls-headers": "any",
};

/**
 * Route files that read the session, a cookie or a header by hand, reviewed
 * one by one. None of them serves a student anything the gate should close.
 */
const REVIEWED_HAND_READERS: ReadonlyMap<string, string> = new Map([
  ["/api/auth/google", "starts Google sign-in; reads only its own OAuth state cookie"],
  ["/api/auth/google/callback", "finishes sign-in; there is no session yet"],
  ["/api/auth/session", "DELETE is sign-out: it clears the cookie and reads no data"],
  ["/api/forms/orientation-packet", "refuses every role but teacher and admin"],
  ["/api/teacher/classes/export-packets", "refuses every role but staff and coordinators"],
  ["/api/intake/webhook", "reads the session only to let staff skip the webhook secret"],
]);

/**
 * Every handler outside the session wrappers, reviewed one by one. The gate
 * cannot see these, so instead of guessing how a route might read data, the
 * walk allows only the ones listed here: a new unwrapped route fails until
 * someone reviews it, however it reads its data.
 */
const REVIEWED_PUBLIC_ROUTES: ReadonlyMap<string, string> = new Map([
  // Sign-in, recovery and sign-out.
  ["POST /api/auth/login", "sign-in"],
  ["POST /api/auth/mfa/challenge", "sign-in, second step"],
  ["GET /api/auth/google", "starts Google sign-in"],
  ["GET /api/auth/google/callback", "finishes Google sign-in"],
  ["POST /api/auth/forgot-password", "account recovery"],
  ["POST /api/auth/reset-password", "account recovery"],
  ["POST /api/auth/reset-password/questions", "account recovery"],
  ["POST /api/auth/register-teacher", "staff registration with a key"],
  ["DELETE /api/auth/session", "sign-out: clears the cookie, reads no data"],
  ["POST /api/staff-invites/accept", "a staff invitation, by token"],
  ["POST /api/staff-invites/accept/code", "a staff invitation code"],
  // Internal cron routes: a bearer secret, never a session.
  ["POST /api/internal/alerts/sync", "cron"],
  ["POST /api/internal/appointments/reminders", "cron"],
  ["GET /api/internal/coaching/daily", "cron"],
  ["POST /api/internal/cron-health", "cron"],
  ["POST /api/internal/evidence-gap-detection", "cron"],
  ["POST /api/internal/goal-stale-detection", "cron"],
  ["POST /api/internal/jobs/browse-refresh", "cron"],
  ["POST /api/internal/jobs/process", "cron"],
  ["POST /api/internal/jobs/scrape", "cron"],
  ["POST /api/internal/memory/consolidate", "cron"],
  ["POST /api/internal/nudges/run", "cron"],
  ["POST /api/internal/rag/backfill", "cron"],
  ["GET /api/internal/sage/briefing", "cron"],
  ["POST /api/internal/sage/briefing", "cron"],
  ["POST /api/internal/wagers/resolve", "cron"],
  // Health, browser reports, webhooks.
  ["GET /api/health", "monitoring; names no person"],
  ["POST /api/csp-report", "browser policy reports"],
  ["POST /api/sms/inbound", "the SMS provider's webhook, by signature"],
  ["POST /api/intake/webhook", "the intake form's webhook, by secret"],
  // Connect: an employer's page, by token.
  ["POST /api/connect/employer/[token]/hired", "employer, by token"],
  ["POST /api/connect/employer/[token]/interested", "employer, by token"],
  ["POST /api/connect/employer/[token]/not-now", "employer, by token"],
  ["GET /api/connect/employer/[token]/packet", "employer, by token"],
  // Public pages' data.
  ["GET /api/verify/document", "public document verification"],
  ["POST /api/intake/submit", "the public intake form"],
  ["POST /api/demo/instructor", "starts a demo instructor session"],
  ["POST /api/demo/student", "starts a demo student session"],
  // Staff-only by a hand check (reviewed in REVIEWED_HAND_READERS too).
  ["GET /api/forms/orientation-packet", "refuses every role but teacher and admin"],
  ["GET /api/teacher/classes/export-packets", "refuses every role but staff and coordinators"],
  // Answers only with a refusal.
  ["GET /api/teacher/connect/batch-workforce-wv", "answers 405: the download is the POST, under withTeacherAuth"],
  ["GET /api/dev-login", "retired: answers 404 and reads nothing"],
]);

/** Modules a route must import by their alias, never by a relative path, so the checks above see them. */
const ALIASED_ONLY = /(?:^|\/)(?:auth|db|rls-headers|session-token)(?:\.[cm]?[jt]sx?)?$/u;

/** Shapes the walk cannot see through: a dynamic import, require, or a relative import of a guarded module. */
function forbiddenShapes(sf: ts.SourceFile): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) found.push("dynamic import()");
      if (ts.isIdentifier(node.expression) && node.expression.text === "require") found.push("require()");
    }
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const from = node.moduleSpecifier.text;
      if (from.startsWith(".") && ALIASED_ONLY.test(from)) found.push(`relative import of ${from}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

interface Handler {
  key: string;
  kind: Kind;
}

interface Imported {
  module: string;
  name: string;
}

function urlPattern(file: string): string {
  return ["/api", ...path.dirname(file).split(path.sep).filter((s) => s !== ".")].join("/");
}

function parseSource(file: string, source: string): ts.SourceFile {
  const kind = /x$/u.test(file) ? ts.ScriptKind.TSX : file.endsWith(".js") ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  return ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, kind);
}

function parse(file: string): ts.SourceFile {
  return parseSource(file, readFileSync(path.join(API_DIR, file), "utf8"));
}

/** Local name → the module and exported name it was imported as. */
function importsOf(sf: ts.SourceFile): Map<string, Imported> {
  const out = new Map<string, Imported>();
  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) continue;
    const from = stmt.moduleSpecifier.text;
    const clause = stmt.importClause;
    if (!clause) continue;
    if (clause.name) out.set(clause.name.text, { module: from, name: "default" });
    const bindings = clause.namedBindings;
    if (bindings && ts.isNamespaceImport(bindings)) out.set(bindings.name.text, { module: from, name: "*" });
    if (bindings && ts.isNamedImports(bindings)) {
      for (const el of bindings.elements) out.set(el.name.text, { module: from, name: (el.propertyName ?? el.name).text });
    }
  }
  return out;
}

function classifyCall(call: ts.CallExpression, key: string, imports: Map<string, Imported>): Kind {
  assert.ok(ts.isIdentifier(call.expression), `${key}: a handler must call a wrapper by its imported name`);
  const imported = imports.get(call.expression.text);
  const role = imported ? WRAPPERS[imported.module]?.[imported.name] : undefined;
  assert.ok(role, `${key}: ${call.expression.text} is not a wrapper imported from its own module`);
  if (role === "staff" || role === "public") return role;
  if (role === "auth") {
    const option = call.arguments[1];
    if (!option) return "closed";
    const optionImport = ts.isIdentifier(option) ? imports.get(option.text) : undefined;
    assert.ok(
      optionImport?.module === "@/lib/orientation-gate" && optionImport.name === "OPEN_DURING_ORIENTATION",
      `${key}: withAuth's second argument must be OPEN_DURING_ORIENTATION from @/lib/orientation-gate`,
    );
    return "open";
  }
  const id = call.arguments[0];
  assert.ok(id && ts.isStringLiteral(id), `${key}: withRegistry needs a literal tool id`);
  const tool = getTool(id.text);
  assert.ok(tool, `${key}: unknown registry tool ${id.text}`);
  return tool.openDuringOrientation === true ? "open" : "closed";
}

function isExported(stmt: ts.Statement): boolean {
  return ts.canHaveModifiers(stmt) && (ts.getModifiers(stmt)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false);
}

function handlersIn(file: string): Handler[] {
  return handlersOf(parse(file), urlPattern(file));
}

function handlersOf(sf: ts.SourceFile, pattern: string): Handler[] {
  const imports = importsOf(sf);
  const handlers: Handler[] = [];
  for (const stmt of sf.statements) {
    assert.ok(!ts.isExportDeclaration(stmt), `${pattern}: export lists and re-exports are not read by the gate walk`);
    assert.ok(!ts.isExportAssignment(stmt), `${pattern}: a default export is not a route handler`);
    if (!isExported(stmt)) continue;
    if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        assert.ok(ts.isIdentifier(decl.name), `${pattern}: an exported binding must be a plain name, not a pattern`);
        if (!METHODS.has(decl.name.text)) continue;
        const key = `${decl.name.text} ${pattern}`;
        const init = decl.initializer;
        assert.ok(init && ts.isCallExpression(init), `${key}: a handler must be a wrapper call`);
        handlers.push({ key, kind: classifyCall(init, key, imports) });
      }
    } else if (ts.isFunctionDeclaration(stmt) && stmt.name && METHODS.has(stmt.name.text)) {
      handlers.push({ key: `${stmt.name.text} ${pattern}`, kind: "public" });
    }
  }
  assert.ok(handlers.length > 0, `${pattern}: a route file with no handler the walk can read`);
  return handlers;
}

function readsByHand(imports: Map<string, Imported>): boolean {
  for (const { module, name } of imports.values()) {
    const rule = HAND_READ_IMPORTS[module];
    if (rule === "any" || (rule && rule.has(name))) return true;
  }
  return false;
}


function routeFiles(): string[] {
  return readdirSync(API_DIR, { recursive: true, encoding: "utf8" }).filter((f) => ROUTE_FILE.test(path.basename(f)));
}

describe("FS10 orientation gate: the API routes open to a locked student", () => {
  const files = routeFiles();
  const handlers = files.flatMap(handlersIn);
  const declaredOpen = new Set(handlers.filter((h) => h.kind === "open").map((h) => h.key));
  const listed = new Set(OPEN_DURING_ORIENTATION_ROUTES);

  it("walks the app's API handlers", () => {
    assert.ok(handlers.length > 200, `expected the app's handlers, found ${handlers.length}`);
  });

  it("lists every route that declares itself open", () => {
    const unlisted = [...declaredOpen].filter((key) => !listed.has(key));
    assert.deepEqual(unlisted, [], "declared open but not on OPEN_DURING_ORIENTATION_ROUTES");
  });

  it("declares every listed route open, so the list names nothing that does not exist", () => {
    const undeclared = [...listed].filter((key) => !declaredOpen.has(key));
    assert.deepEqual(undeclared, [], "on the list but not declared open by its route");
  });

  it("has no duplicate entries", () => {
    assert.equal(listed.size, OPEN_DURING_ORIENTATION_ROUTES.length);
  });

  it("finds no route file that reads the session, a cookie or a header by hand, unreviewed", () => {
    const unreviewed = files
      .filter((file) => readsByHand(importsOf(parse(file))))
      .map(urlPattern)
      .filter((pattern) => !REVIEWED_HAND_READERS.has(pattern));
    assert.deepEqual(unreviewed, [], "a route reads the session by hand; put it under withAuth");
  });

  it("allows a handler outside the session wrappers only when it is on the reviewed public list", () => {
    const unreviewed = handlers.filter((h) => h.kind === "public" && !REVIEWED_PUBLIC_ROUTES.has(h.key)).map((h) => h.key);
    assert.deepEqual(unreviewed, [], "an unwrapped route; review it and add it to REVIEWED_PUBLIC_ROUTES");
  });

  it("finds no dynamic import, require, or relative import of the auth, database or header modules", () => {
    const offenders = files.flatMap((file) => forbiddenShapes(parse(file)).map((shape) => `${urlPattern(file)}: ${shape}`));
    assert.deepEqual(offenders, []);
  });

  it("keeps every reviewed entry real, so the review lists cannot rot", () => {
    const patterns = new Set(files.map(urlPattern));
    for (const pattern of REVIEWED_HAND_READERS.keys()) assert.ok(patterns.has(pattern), pattern);
    const publicKeys = new Set(handlers.filter((h) => h.kind === "public").map((h) => h.key));
    for (const key of REVIEWED_PUBLIC_ROUTES.keys()) assert.ok(publicKeys.has(key), `${key} is not an unwrapped handler; drop it`);
    const byPattern = new Map(files.map((file) => [urlPattern(file), file]));
    for (const pattern of REVIEWED_HAND_READERS.keys()) {
      assert.ok(readsByHand(importsOf(parse(byPattern.get(pattern)!))), `${pattern} no longer reads by hand; drop it`);
    }
  });

  it("keeps the families closed by name off the list", () => {
    const closed = [
      "/api/settings/credly",
      "/api/settings/api-key",
      "/api/student/forms",
      "/api/files",
      "/api/mood",
      "/api/chat",
      "/api/goals",
      "/api/portfolio",
      "/api/resume",
      "/api/jobs",
      "/api/documents",
      "/api/appointments",
      "/api/career",
    ];
    for (const entry of OPEN_DURING_ORIENTATION_ROUTES) {
      const pattern = entry.split(" ")[1] ?? "";
      for (const family of closed) {
        assert.ok(pattern !== family && !pattern.startsWith(`${family}/`), `${entry} is in a closed family`);
      }
    }
  });

  it("keeps the download route under withAuth", () => {
    const download = handlers.find((h) => h.key === "GET /api/forms/download");
    assert.equal(download?.kind, "open");
  });
});

describe("FS10 route walk: the detectors fire", () => {
  const sf = (source: string) => parseSource("route.ts", source);

  it("resolves a wrapper through its import, so an alias cannot pass as a staff wrapper", () => {
    const aliased = sf(`import { withAuth as withTeacherAuth } from "@/lib/api-error";
export const GET = withTeacherAuth(async () => new Response());`);
    assert.deepEqual(handlersOf(aliased, "/api/x"), [{ key: "GET /api/x", kind: "closed" }]);
    const fake = sf(`import { withTeacherAuth } from "@/lib/my-wrapper";
export const GET = withTeacherAuth(async () => new Response());`);
    assert.throws(() => handlersOf(fake, "/api/x"), /not a wrapper imported from its own module/);
  });

  it("refuses an open declaration that is not the gate's own constant", () => {
    const local = sf(`import { withAuth } from "@/lib/api-error";
const OPEN_DURING_ORIENTATION = { openDuringOrientation: true } as const;
export const GET = withAuth(async () => new Response(), OPEN_DURING_ORIENTATION);`);
    assert.throws(() => handlersOf(local, "/api/x"), /OPEN_DURING_ORIENTATION from @\/lib\/orientation-gate/);
  });

  it("fails on an export list, a re-export, or a file with no handler it can read", () => {
    assert.throws(() => handlersOf(sf(`const GET = () => new Response();\nexport { GET };`), "/api/x"), /export lists/);
    assert.throws(() => handlersOf(sf(`export { GET } from "./other";`), "/api/x"), /export lists/);
    assert.throws(() => handlersOf(sf(`export const runtime = "nodejs";`), "/api/x"), /no handler/);
  });

  it("finds a hand read by its import, whatever the code calls it", () => {
    for (const source of [
      `import { getSession as who } from "@/lib/auth";`,
      `import { verifyToken } from "@/lib/auth";`,
      `import { clearSession } from "@/lib/auth";`,
      `import { cookies } from "next/headers";`,
      `import { headers as h } from "next/headers";`,
      `import { anything } from "@/lib/rls-headers";`,
    ]) {
      assert.equal(readsByHand(importsOf(sf(source))), true, source);
    }
    assert.equal(readsByHand(importsOf(sf(`import { hashPassword } from "@/lib/auth";`))), false);
  });

  it("refuses a dynamic import, require, a relative import of a guarded module, and a destructured export", () => {
    assert.deepEqual(forbiddenShapes(sf(`const m = await import("@/lib/db");`)), ["dynamic import()"]);
    assert.deepEqual(forbiddenShapes(sf(`const m = require("x");`)), ["require()"]);
    assert.deepEqual(forbiddenShapes(sf(`import { prisma } from "../../../lib/db";`)), ["relative import of ../../../lib/db"]);
    assert.deepEqual(forbiddenShapes(sf(`import { getSession } from "../lib/auth.ts";`)), ["relative import of ../lib/auth.ts"]);
    assert.deepEqual(forbiddenShapes(sf(`import { x } from "./helpers";`)), []);
    assert.throws(
      () => handlersOf(sf(`import { withAuth } from "@/lib/api-error";\nexport const { GET } = { GET: withAuth(async () => new Response()) };`), "/api/x"),
      /plain name/,
    );
  });

  it("finds verifyToken where it is really exported", () => {
    assert.equal(readsByHand(importsOf(sf(`import { verifyToken } from "@/lib/session-token";`))), true);
  });
});
