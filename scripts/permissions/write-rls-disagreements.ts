/**
 * Rewrites src/lib/permissions/rls-disagreements.json from the current
 * permission table and RLS model.
 *
 *   node --import tsx scripts/permissions/write-rls-disagreements.ts
 *
 * An entry that already exists keeps its findings, but its pinned route and
 * database answers are refreshed, so review the diff: a changed answer under
 * an old explanation is exactly what the snapshot exists to show. A new entry
 * gets no findings, and table.test.ts fails until one is named.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { disagreementKey, disagreements, parseSnapshot } from "../../src/lib/permissions/rls-compare";

const target = path.join(process.cwd(), "src", "lib", "permissions", "rls-disagreements.json");
const previous = existsSync(target) ? parseSnapshot(JSON.parse(readFileSync(target, "utf8"))) : [];
const findingsByKey = new Map(previous.map((entry) => [disagreementKey(entry), entry.findings]));

const next = disagreements().map((entry) => ({ ...entry, findings: findingsByKey.get(disagreementKey(entry)) ?? [] }));
const lines = next.map((entry) => `  ${JSON.stringify(entry)}`);
writeFileSync(target, `[\n${lines.join(",\n")}\n]\n`);

const unexplained = next.filter((entry) => entry.findings.length === 0).length;
process.stdout.write(`wrote ${next.length} entries to ${path.relative(process.cwd(), target)}; ${unexplained} need a finding\n`);
