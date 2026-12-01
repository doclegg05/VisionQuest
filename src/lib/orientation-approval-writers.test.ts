/**
 * FS10: nothing in the application writes Student.orientationApprovedAt.
 *
 * The column mirrors OrientationApproval and only the database trigger
 * `orientation_approval_mirror` sets it. A guard trigger already refuses an
 * app write at run time; this test refuses one at review time, so a write is
 * never written in the first place. Reads are fine: the session's account
 * select, a `where` filter, `row.orientationApprovedAt`.
 *
 * How a write is told from a read. Every .ts, .tsx, .js and .mjs file under
 * src/, scripts/ and e2e/ (tests excepted) is parsed with the TypeScript compiler,
 * and each mention of the name is classified by where it sits:
 *   - an object key under a write argument (data, create, update, ...) is a
 *     write, whatever its value;
 *   - an object key whose value is the literal `true` is a select: read;
 *   - an object key under a read argument (where, select, orderBy, ...) is a
 *     read;
 *   - any other object key is a write, because a plain object can reach
 *     `data` through a variable, unless its value is the same column read
 *     from somewhere (`{ orientationApprovedAt: row.orientationApprovedAt }`),
 *     which passes a read value on;
 *   - `x.orientationApprovedAt` or `x["orientationApprovedAt"]` is a read,
 *     unless it is the target of an assignment;
 *   - any string or template that names the column is treated as raw SQL
 *     that may write it, whatever verb is near it, because a query can split
 *     the verb and the name across literals or interpolate the name. Only
 *     the files in STRING_ALLOW_LIST may name it in a string, and each of
 *     them only reads it.
 * The scan covers src/, scripts/ and e2e/. A separate check refuses an
 * UPDATE or INSERT naming the column in any migration but the two FS10 ones.
 * What this cannot see: a key built at run time (a computed name, or an
 * object spread from somewhere this file cannot follow). The trigger covers
 * those.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import ts from "typescript";

const COLUMN = "orientationApprovedAt";
const ROOTS = ["src", "scripts", "e2e"];

/**
 * Files that may name the column in a string. Each must only read it:
 * the FS10 preflight's counts are SELECTs run in a read-only transaction.
 */
const STRING_ALLOW_LIST = new Set(["scripts/lib/fs10-preflight.mjs"]);

/** The two migrations that create and fill the column; no other may write it. */
const FS10_MIGRATIONS = new Set(["20261202120000_add_orientation_approval", "20261202120100_backfill_orientation_approval"]);
const EXTENSIONS = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs"]);

/** Prisma argument keys whose contents are written. */
const WRITE_KEYS = new Set(["data", "create", "update", "upsert", "createMany", "updateMany", "connectOrCreate", "set"]);

/** Prisma argument keys whose contents only filter, pick or sort. */
const READ_KEYS = new Set([
  "where", "select", "omit", "orderBy", "distinct", "cursor", "having", "by",
  "AND", "OR", "NOT", "some", "every", "none", "is", "isNot", "_count", "_min", "_max",
]);

interface Finding {
  line: number;
  kind: "object key" | "assignment" | "raw SQL";
}

function propertyName(name: ts.PropertyName): string | null {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) return name.text;
  return null;
}

/** Every object key above `node`, nearest first, up to the enclosing function. */
function enclosingKeys(node: ts.Node): string[] {
  const keys: string[] = [];
  let current: ts.Node | undefined = node.parent;
  while (current && !ts.isFunctionLike(current) && !ts.isSourceFile(current)) {
    if (ts.isPropertyAssignment(current)) {
      const key = propertyName(current.name);
      if (key !== null) keys.push(key);
    }
    current = current.parent;
  }
  return keys;
}

/** `x.orientationApprovedAt` or `x?.orientationApprovedAt`: the column's value, already read. */
function readsSameColumn(value: ts.Expression): boolean {
  return ts.isPropertyAccessExpression(value) && value.name.text === COLUMN;
}

function keyIsWrite(node: ts.PropertyAssignment | ts.ShorthandPropertyAssignment): boolean {
  const keys = enclosingKeys(node);
  if (keys.some((key) => WRITE_KEYS.has(key))) return true;
  if (ts.isPropertyAssignment(node) && node.initializer.kind === ts.SyntaxKind.TrueKeyword) return false;
  if (keys.length > 0 && READ_KEYS.has(keys[0])) return false;
  return !(ts.isPropertyAssignment(node) && readsSameColumn(node.initializer));
}

function isAssignmentTarget(node: ts.Node): boolean {
  const parent = node.parent;
  return (
    ts.isBinaryExpression(parent) &&
    parent.left === node &&
    parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
    parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment
  );
}

/**
 * A string literal that is really a key or an access, not text sent anywhere:
 * `{ "orientationApprovedAt": x }` and `row["orientationApprovedAt"]`, which
 * the object-key and access rules already classify.
 */
function isKeyOrAccess(node: ts.Node): boolean {
  const parent = node.parent;
  return (
    (ts.isPropertyAssignment(parent) && parent.name === node) ||
    (ts.isElementAccessExpression(parent) && parent.argumentExpression === node)
  );
}

/** Every place in `source` that writes the column. */
export function findWrites(source: string, fileName = "file.ts"): Finding[] {
  const kind = fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : fileName.endsWith(".ts") ? ts.ScriptKind.TS : ts.ScriptKind.JS;
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind);
  const findings: Finding[] = [];
  const stringsAllowed = STRING_ALLOW_LIST.has(fileName);
  const at = (node: ts.Node, kindName: Finding["kind"]) =>
    findings.push({ line: file.getLineAndCharacterOfPosition(node.getStart()).line + 1, kind: kindName });

  const visit = (node: ts.Node): void => {
    if (
      (ts.isPropertyAssignment(node) && propertyName(node.name) === COLUMN) ||
      (ts.isShorthandPropertyAssignment(node) && node.name.text === COLUMN)
    ) {
      if (keyIsWrite(node)) at(node, "object key");
    } else if (
      (ts.isPropertyAccessExpression(node) && node.name.text === COLUMN) ||
      (ts.isElementAccessExpression(node) &&
        ts.isStringLiteralLike(node.argumentExpression) &&
        node.argumentExpression.text === COLUMN)
    ) {
      if (isAssignmentTarget(node)) at(node, "assignment");
    } else if (
      (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
      node.text.includes(COLUMN) &&
      !isKeyOrAccess(node) &&
      !stringsAllowed
    ) {
      at(node, "raw SQL");
    } else if (ts.isTemplateExpression(node) && !stringsAllowed) {
      const text = [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join(" ");
      if (text.includes(COLUMN)) at(node, "raw SQL");
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return findings;
}

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry.startsWith(".")) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (EXTENSIONS.has(extname(entry)) && !/\.(test|spec)\.[cm]?[jt]sx?$/.test(entry)) out.push(path);
  }
  return out;
}

describe("Student.orientationApprovedAt has no application writer (FS10)", () => {
  it("finds no write under src/, scripts/ or e2e/", () => {
    const writes: string[] = [];
    let mentions = 0;
    for (const root of ROOTS) {
      for (const path of sourceFiles(join(process.cwd(), root))) {
        const source = readFileSync(path, "utf8");
        if (!source.includes(COLUMN)) continue;
        mentions += 1;
        for (const finding of findWrites(source, relative(process.cwd(), path))) {
          writes.push(`${relative(process.cwd(), path)}:${finding.line} (${finding.kind})`);
        }
      }
    }
    assert.deepEqual(writes, [], `only the orientation_approval_mirror trigger may write ${COLUMN}`);
    // The session's account select names it, so a scan that read nothing is broken.
    assert.ok(mentions >= 1, "the scan found no file naming the column at all");
  });

  it("no migration but the two FS10 ones names the column in an UPDATE or INSERT", () => {
    const dir = join(process.cwd(), "prisma", "migrations");
    const offenders = readdirSync(dir)
      .filter((folder) => !FS10_MIGRATIONS.has(folder) && statSync(join(dir, folder)).isDirectory())
      .filter((folder) => {
        const sqlPath = join(dir, folder, "migration.sql");
        // A folder with no migration.sql writes nothing.
        if (!existsSync(sqlPath)) return false;
        return readFileSync(sqlPath, "utf8").split(";").some((statement) => statement.includes(COLUMN) && /\b(UPDATE|INSERT)\b/i.test(statement));
      });
    assert.deepEqual(offenders, []);
  });

  describe("the classifier", () => {
    const reads: Array<[string, string]> = [
      ["a select", `prisma.student.findUnique({ where: { id }, select: { ${COLUMN}: true } });`],
      ["a select constant", `const SELECT = { id: true, ${COLUMN}: true } as const;`],
      ["a where filter", `prisma.student.count({ where: { ${COLUMN}: { not: null } } });`],
      ["a nested where", `prisma.student.findMany({ where: { OR: [{ ${COLUMN}: null }] } });`],
      ["a property read", `const approved = row.${COLUMN} !== null;`],
      ["an element read", `const approved = row["${COLUMN}"] !== null;`],
      ["a value read and passed on", `buildAlerts({ signals: { ${COLUMN}: row.${COLUMN} } });`],
    ];
    for (const [label, code] of reads) {
      it(`reads ${label}`, () => assert.deepEqual(findWrites(code), []));
    }

    const writes: Array<[string, string, Finding["kind"]]> = [
      ["an update's data", `prisma.student.update({ where: { id }, data: { ${COLUMN}: new Date() } });`, "object key"],
      ["a create's data", `prisma.student.create({ data: { id, ${COLUMN}: new Date() } });`, "object key"],
      ["an upsert", `prisma.student.upsert({ where: { id }, create: { ${COLUMN}: now }, update: {} });`, "object key"],
      ["a shorthand key", `const ${COLUMN} = new Date(); prisma.student.update({ where: { id }, data: { ${COLUMN} } });`, "object key"],
      ["a loose object", `const patch = { ${COLUMN}: new Date() };`, "object key"],
      ["a read value put into data", `prisma.student.update({ where: { id }, data: { ${COLUMN}: other.${COLUMN} } });`, "object key"],
      ["an assignment", `row.${COLUMN} = new Date();`, "assignment"],
      ["an element assignment", `row["${COLUMN}"] = new Date();`, "assignment"],
      ["raw SQL", `db.$executeRawUnsafe('UPDATE "Student" SET "${COLUMN}" = now() WHERE id = $1', id);`, "raw SQL"],
      ["a raw template", `db.$executeRaw\`UPDATE "Student" SET "${COLUMN}" = \${at} WHERE id = \${id}\`;`, "raw SQL"],
      // Any string naming the column is flagged outside the allow list: SQL can
      // split the verb and the name across literals, or interpolate the name.
      ["a raw select outside the allow list", `db.$queryRaw\`SELECT count(*) FROM "Student" WHERE "${COLUMN}" IS NOT NULL\`;`, "raw SQL"],
      ["the verb and the name in different literals", `db.$executeRawUnsafe('UPDATE "Student" SET ' + '"${COLUMN}" = now()');`, "raw SQL"],
      ["a name kept for interpolation", `const col = "${COLUMN}"; db.$executeRawUnsafe(\`UPDATE "Student" SET "\${col}" = now()\`);`, "raw SQL"],
    ];
    for (const [label, code, kind] of writes) {
      it(`flags ${label}`, () => assert.deepEqual(findWrites(code).map((f) => f.kind), [kind]));
    }

    it("lets an allow-listed file name the column in a read-only query", () => {
      const query = `export const SQL = \`SELECT count(*) FROM "Student" WHERE "${COLUMN}" IS NOT NULL\`;`;
      assert.deepEqual(findWrites(query, "scripts/lib/fs10-preflight.mjs"), []);
      assert.equal(findWrites(query, "scripts/lib/other.mjs").length, 1);
    });
  });
});
