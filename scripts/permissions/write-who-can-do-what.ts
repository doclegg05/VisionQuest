/**
 * Writes docs/permissions/who-can-do-what.md and
 * docs/permissions/why-each-role-needs-access.md from the typed permission data.
 *
 *   node --import tsx scripts/permissions/write-who-can-do-what.ts
 *
 * Run it after any change under src/lib/permissions/ that touches the table,
 * labels, reasons, limits or the findings' plain words.
 * src/lib/permissions/table.test.ts fails until the pages are regenerated.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { renderWhoCanDoWhat, renderWhyEachRole } from "../../src/lib/permissions/render-doc";

const dir = path.join(process.cwd(), "docs", "permissions");
mkdirSync(dir, { recursive: true });
const pages: Array<[string, string]> = [
  ["who-can-do-what.md", renderWhoCanDoWhat()],
  ["why-each-role-needs-access.md", renderWhyEachRole()],
];
for (const [name, text] of pages) {
  writeFileSync(path.join(dir, name), text);
  process.stdout.write(`wrote docs/permissions/${name}\n`);
}
