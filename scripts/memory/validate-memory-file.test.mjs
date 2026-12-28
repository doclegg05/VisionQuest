import { test } from "node:test";
import assert from "node:assert/strict";
import { checkItemFile, checkMemoryFile } from "./validate-memory-file.mjs";

const HEADINGS = [
  "## Project Overview",
  "## Current Status",
  "## Last Session",
  "## Open Items",
  "## History and Decisions",
  "## Architecture Notes",
  "## Known Issues",
];

function build(headings = HEADINGS, extra = []) {
  const lines = ["# Project Memory", ""];
  for (const h of headings) lines.push(h, `- a fact for ${h}`, "");
  return [...lines, ...extra].join("\n");
}

test("valid fixture has no errors", () => {
  assert.deepEqual(checkMemoryFile(build()), []);
});

test("Windows line endings preserve headings and section limits", () => {
  const windows = build().replaceAll("\n", "\r\n");
  assert.deepEqual(checkMemoryFile(windows), []);
  const longSession = windows.replace("## Last Session\r\n", "## Last Session\r\n" + "- line\r\n".repeat(4));
  assert.ok(checkMemoryFile(longSession).some((e) => e.includes("Last Session has 5 lines")));
});

test("over 300 lines fails", () => {
  const filler = Array.from({ length: 300 }, (_, i) => `filler ${i}`);
  const errors = checkMemoryFile(build(HEADINGS, filler));
  assert.ok(errors.some((e) => e.includes("300")));
});

test("prior session heading fails", () => {
  const errors = checkMemoryFile(
    build(HEADINGS, ["## Prior Session (2026-01-01)", "- x"]),
  );
  assert.ok(errors.some((e) => e.includes("session heading")));
});

test("closed item fails", () => {
  const errors = checkMemoryFile(build(HEADINGS, ["- [x] done"]));
  assert.ok(errors.some((e) => e.includes("closed item")));
});

test("struck text fails", () => {
  const errors = checkMemoryFile(build(HEADINGS, ["- ~~old~~ note"]));
  assert.ok(errors.some((e) => e.includes("closed item")));
});

test("missing heading fails", () => {
  const errors = checkMemoryFile(
    build(HEADINGS.filter((h) => h !== "## Known Issues")),
  );
  assert.ok(errors.some((e) => e.includes("Known Issues")));
});

test("headings out of order fail", () => {
  const swapped = [...HEADINGS];
  [swapped[3], swapped[4]] = [swapped[4], swapped[3]];
  const errors = checkMemoryFile(build(swapped));
  assert.ok(errors.some((e) => e.includes("order")));
});

test("long Current Status fails", () => {
  const status = Array.from({ length: 21 }, (_, i) => `- line ${i}`);
  const text = build().replace(
    "## Current Status\n",
    `## Current Status\n${status.join("\n")}\n`,
  );
  const errors = checkMemoryFile(text);
  assert.ok(errors.some((e) => e.includes("Current Status")));
});

test("long Last Session fails", () => {
  const body = Array.from({ length: 5 }, (_, i) => `- line ${i}`);
  const text = build().replace(
    "## Last Session\n",
    `## Last Session\n${body.join("\n")}\n`,
  );
  const errors = checkMemoryFile(text);
  assert.ok(errors.some((e) => e.includes("Last Session")));
});

test("over 25 KB fails even with few lines", () => {
  const errors = checkMemoryFile(build(HEADINGS, [`- ${"x".repeat(26 * 1024)}`]));
  assert.ok(errors.some((e) => e.includes("25 KB")));
});

test("size counts bytes, not characters", () => {
  const errors = checkMemoryFile(build(HEADINGS, [`- ${"—".repeat(9 * 1024)}`]));
  assert.ok(errors.some((e) => e.includes("25 KB")));
});

const ITEM = "- [ ] **Scrape retry** attaches a new run to the old job";

test("the same item twice fails and names both lines", () => {
  const errors = checkItemFile(["# Open items", "", ITEM, "- [ ] something else entirely", ITEM].join("\n"));
  assert.equal(errors.length, 1);
  assert.match(errors[0], /line 5 repeats line 3/);
  assert.ok(checkMemoryFile(build(HEADINGS, [ITEM, ITEM])).some((e) => e.includes("repeats")));
});

test("different items and repeated headings pass", () => {
  assert.deepEqual(checkItemFile(["## A", ITEM, "", "## A", `${ITEM} again`].join("\n")), []);
});

test("a closed item in an item file fails", () => {
  assert.ok(checkItemFile("- [x] done").some((e) => e.includes("closed item")));
});
