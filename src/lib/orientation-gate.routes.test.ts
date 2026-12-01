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
const METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);
const STAFF_WRAPPERS = new Set(["withTeacherAuth", "withAdminAuth", "withCoordinatorAuth"]);
const NO_SESSION_WRAPPERS = new Set(["withErrorHandler", "withRegistryPublic"]);
const HAND_READ = /\b(?:getSession\(|cookies\(|verifyToken\b|x-vq-)/u;

/**
 * Route files that read the session (or a cookie) by hand, reviewed one by one.
 * None of them serves a student anything the gate should close.
 */
const REVIEWED_HAND_READERS: ReadonlyMap<string, string> = new Map([
  ["/api/auth/google", "starts Google sign-in; reads only its own OAuth state cookie"],
  ["/api/auth/google/callback", "finishes sign-in; there is no session yet"],
  ["/api/forms/orientation-packet", "refuses every role but teacher and admin"],
  ["/api/teacher/classes/export-packets", "refuses every role but staff and coordinators"],
  ["/api/intake/webhook", "reads the session only to let staff skip the webhook secret"],
]);

type Kind = "open" | "closed" | "staff" | "public";
interface Handler {
  key: string;
  kind: Kind;
}

function urlPattern(file: string): string {
  return ["/api", ...path.dirname(file).split(path.sep).filter((s) => s !== ".")].join("/");
}

function calleeName(call: ts.CallExpression): string {
  return ts.isIdentifier(call.expression) ? call.expression.text : call.expression.getText();
}

function classifyCall(call: ts.CallExpression, key: string): Kind {
  const name = calleeName(call);
  if (STAFF_WRAPPERS.has(name)) return "staff";
  if (NO_SESSION_WRAPPERS.has(name)) return "public";
  if (name === "withAuth") {
    const option = call.arguments[1];
    if (!option) return "closed";
    assert.ok(
      ts.isIdentifier(option) && option.text === "OPEN_DURING_ORIENTATION",
      `${key}: withAuth's second argument must be OPEN_DURING_ORIENTATION`,
    );
    return "open";
  }
  if (name === "withRegistry") {
    const id = call.arguments[0];
    assert.ok(id && ts.isStringLiteral(id), `${key}: withRegistry needs a literal tool id`);
    const tool = getTool(id.text);
    assert.ok(tool, `${key}: unknown registry tool ${id.text}`);
    return tool.openDuringOrientation === true ? "open" : "closed";
  }
  assert.fail(`${key}: unrecognised wrapper ${name}`);
}

function handlersIn(file: string): Handler[] {
  const source = readFileSync(path.join(API_DIR, file), "utf8");
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const pattern = urlPattern(file);
  const handlers: Handler[] = [];
  for (const stmt of sf.statements) {
    const exported = ts.canHaveModifiers(stmt) && ts.getModifiers(stmt)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (!exported) continue;
    if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name) || !METHODS.has(decl.name.text)) continue;
        const key = `${decl.name.text} ${pattern}`;
        const init = decl.initializer;
        assert.ok(init && ts.isCallExpression(init), `${key}: a handler must be a wrapper call`);
        handlers.push({ key, kind: classifyCall(init, key) });
      }
    } else if (ts.isFunctionDeclaration(stmt) && stmt.name && METHODS.has(stmt.name.text)) {
      handlers.push({ key: `${stmt.name.text} ${pattern}`, kind: "public" });
    }
  }
  return handlers;
}

function withoutComments(source: string): string {
  const sf = ts.createSourceFile("x.ts", source, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  return ts.createPrinter({ removeComments: true }).printFile(sf);
}

function routeFiles(): string[] {
  return readdirSync(API_DIR, { recursive: true, encoding: "utf8" }).filter((f) => path.basename(f) === "route.ts");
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

  it("finds no handler outside the wrappers that reads the session by hand", () => {
    const unreviewed: string[] = [];
    for (const file of files) {
      const pattern = urlPattern(file);
      const kinds = handlersIn(file).map((h) => h.kind);
      if (!kinds.includes("public")) continue;
      const readsByHand = HAND_READ.test(withoutComments(readFileSync(path.join(API_DIR, file), "utf8")));
      if (readsByHand && !REVIEWED_HAND_READERS.has(pattern)) unreviewed.push(pattern);
    }
    assert.deepEqual(unreviewed, [], "a route reads the session by hand; put it under withAuth");
  });

  it("keeps every reviewed hand reader real, so the review list cannot rot", () => {
    const patterns = new Set(files.map(urlPattern));
    for (const pattern of REVIEWED_HAND_READERS.keys()) assert.ok(patterns.has(pattern), pattern);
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
