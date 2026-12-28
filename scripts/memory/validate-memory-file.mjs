#!/usr/bin/env node
// Guards .claude/MEMORY.md so it stays a short, current handoff file, and the
// two lists it points at so they stay free of repeated and closed items.
//
// CLAUDE.md imports MEMORY.md, so every session pays for every byte of it.
// The line limit alone let it reach 100 KB in 253 lines (2026-12-22).
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const MAX_LINES = 300;
const MAX_KB = 25;
const ITEM_FILES = ["docs/open-items.md", "docs/known-issues.md"];
const MAX_STATUS_LINES = 20;
const MAX_LAST_SESSION_LINES = 4;
const REQUIRED_HEADINGS = [
  "## Project Overview",
  "## Current Status",
  "## Last Session",
  "## Open Items",
  "## History and Decisions",
  "## Architecture Notes",
  "## Known Issues",
];
const SESSION_HEADING =
  /^## (Prior Session|Also |Previous Session|Session Before That)/;

function sectionBody(lines, heading) {
  const start = lines.indexOf(heading);
  if (start === -1) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith("## "));
  return end === -1 ? rest : rest.slice(0, end);
}

function nonBlank(lines) {
  return lines.filter((l) => l.trim() !== "").length;
}

function checkHeadings(lines) {
  const errors = [];
  const positions = REQUIRED_HEADINGS.map((h) => lines.indexOf(h));
  REQUIRED_HEADINGS.forEach((h, i) => {
    if (positions[i] === -1) errors.push(`missing heading: ${h}`);
  });
  const found = positions.filter((p) => p !== -1);
  const sorted = [...found].sort((a, b) => a - b);
  if (found.some((p, i) => p !== sorted[i])) {
    errors.push(`headings are out of order, expected: ${REQUIRED_HEADINGS.join(", ")}`);
  }
  return errors;
}

/** Problems in any list of items: closed ones, and the same one twice. */
export function checkItemFile(text) {
  const errors = [];
  const firstSeen = new Map();
  text.split("\n").forEach((line, i) => {
    if (/^\s*- \[x\]/i.test(line) || line.includes("~~")) {
      errors.push(`closed item on line ${i + 1}, move it to docs/decisions/closed-items.md`);
    }
    if (!line.startsWith("- ")) return;
    const item = line.trim();
    if (firstSeen.has(item)) errors.push(`line ${i + 1} repeats line ${firstSeen.get(item)}, keep one`);
    else firstSeen.set(item, i + 1);
  });
  return errors;
}

export function checkMemoryFile(text) {
  const lines = text.split(/\r?\n/);
  const errors = [];
  if (lines.length > MAX_LINES) {
    errors.push(`file has ${lines.length} lines, the limit is ${MAX_LINES}`);
  }
  const kb = Buffer.byteLength(text, "utf8") / 1024;
  if (kb > MAX_KB) {
    errors.push(
      `file is ${kb.toFixed(1)} KB, the limit is ${MAX_KB} KB because every session loads it; move items to ${ITEM_FILES.join(" or ")}`,
    );
  }
  errors.push(...checkHeadings(lines));
  for (const line of lines) {
    if (SESSION_HEADING.test(line)) {
      errors.push(`session heading belongs in .claude/handoffs/: ${line}`);
    }
  }
  const status = nonBlank(sectionBody(lines, "## Current Status"));
  if (status > MAX_STATUS_LINES) {
    errors.push(`Current Status has ${status} lines, the limit is ${MAX_STATUS_LINES}`);
  }
  const last = nonBlank(sectionBody(lines, "## Last Session"));
  if (last > MAX_LAST_SESSION_LINES) {
    errors.push(`Last Session has ${last} lines, the limit is ${MAX_LAST_SESSION_LINES}`);
  }
  errors.push(...checkItemFile(text));
  return errors;
}

function main() {
  const memoryFile = process.argv[2] || ".claude/MEMORY.md";
  const checks = [[memoryFile, checkMemoryFile]];
  if (!process.argv[2]) checks.push(...ITEM_FILES.map((file) => [file, checkItemFile]));
  let failed = false;
  for (const [file, check] of checks) {
    const errors = check(fs.readFileSync(file, "utf8"));
    for (const e of errors) console.error(`${file}: ${e}`);
    if (errors.length > 0) failed = true;
    else console.log(`${file}: ok`);
  }
  if (failed) process.exit(1);
}

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href;
if (isMain) main();
