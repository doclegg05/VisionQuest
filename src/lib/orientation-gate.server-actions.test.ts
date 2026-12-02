import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import ts from "typescript";

// ---------------------------------------------------------------------------
// FS10: no server actions anywhere under src/.
//
// A "use server" function is a callable endpoint. A client component on an
// open page (Orientation, Help, Settings, the tour) could import one, and a
// locked student could call it, yet neither the route walk
// (orientation-gate.routes.test.ts) nor the page walk
// (orientation-gate.pages.test.ts) would see it. Before the first server
// action is written, give server actions a wrapper the gate understands (the
// way withAuth takes OPEN_DURING_ORIENTATION), teach both walks about it, and
// only then narrow this test to actions that skip the wrapper.
// ---------------------------------------------------------------------------

const SRC = path.join(process.cwd(), "src");
const SOURCE_FILE = /\.(?:ts|tsx|js|jsx|mjs|cjs)$/u;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === "node_modules" ? [] : sourceFiles(full);
    return SOURCE_FILE.test(name) ? [full] : [];
  });
}

/** 1-based lines of every "use server" directive: at the top of the file or inside a function. */
function serverActionLines(fileName: string, source: string): number[] {
  const kind = /\.(?:tsx|jsx)$/u.test(fileName) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind);
  const lines: number[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isExpressionStatement(node) &&
      (ts.isStringLiteral(node.expression) || ts.isNoSubstitutionTemplateLiteral(node.expression)) &&
      node.expression.text === "use server"
    ) {
      lines.push(file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return lines;
}

describe("FS10: server actions", () => {
  it("finds no \"use server\" directive under src/", () => {
    const offenders = sourceFiles(SRC).flatMap((file) =>
      serverActionLines(file, readFileSync(file, "utf8")).map((line) => `${path.relative(process.cwd(), file)}:${line}`),
    );
    assert.deepEqual(offenders, [], "a server action the orientation gate cannot see; read this file's header first");
  });
});

describe("FS10 server-action walk: the detector fires", () => {
  it("on a file-level directive", () => {
    assert.deepEqual(serverActionLines("a.ts", `"use server";\nexport async function save() {}`), [1]);
    assert.deepEqual(serverActionLines("a.ts", `'use server'\nexport async function save() {}`), [1]);
  });

  it("on a directive inside a function, an arrow or a method", () => {
    assert.deepEqual(serverActionLines("a.tsx", `export function Form() {\n  async function save() {\n    "use server";\n  }\n  return <form action={save} />;\n}`), [3]);
    assert.deepEqual(serverActionLines("a.ts", `const save = async () => {\n  "use server";\n};`), [2]);
    assert.deepEqual(serverActionLines("a.ts", `const o = {\n  async save() {\n    "use server";\n  },\n};`), [3]);
  });

  it("not on the words in a comment, a string value or \"use client\"", () => {
    assert.deepEqual(serverActionLines("a.ts", `// "use server"\nconst note = "use server";\nlog("use server");`), []);
    assert.deepEqual(serverActionLines("a.tsx", `"use client";\nexport function A() { return null; }`), []);
  });
});
