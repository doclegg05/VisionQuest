/**
 * Writes docs/permissions/who-can-do-what.md from the typed permission table.
 *
 *   node --import tsx scripts/permissions/write-who-can-do-what.ts
 *
 * Run it after any change under src/lib/permissions/ that touches the table,
 * its labels or the findings' plain words. src/lib/permissions/render-doc.test.ts
 * fails until the page is regenerated.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { renderWhoCanDoWhat } from "../../src/lib/permissions/render-doc";

const target = path.join(process.cwd(), "docs", "permissions", "who-can-do-what.md");
mkdirSync(path.dirname(target), { recursive: true });
writeFileSync(target, renderWhoCanDoWhat());
process.stdout.write(`wrote ${path.relative(process.cwd(), target)}\n`);
