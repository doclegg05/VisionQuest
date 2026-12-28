import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

import { ACHIEVEMENT_DEFS, getAchievementsWithDefs, parseState } from "@/lib/progression/engine";

// FS4: "Big Hairy Audacious Goal" is jargon. No string the chat page can show
// a student may say it. The page shows what its own files import, and the
// achievement popup shows text /api/progression reads from ACHIEVEMENT_DEFS.
//
// What this cannot see: text built on the server and sent at run time other
// than the achievements (route error messages, notifications, anything read
// from the database, such as a goal's own words), and Sage's own replies, which
// the model writes. Sage's instructions (coaching-arcs.ts, goal-extractor.ts)
// are not shown to students and belong to another task.

const ROOT = process.cwd();
const JARGON = /hairy\s+audacious/i;

/** Whole folders whose strings the chat page can render, read file by file whatever imports them. */
const CHAT_PAGE_FOLDERS = ["src/components/chat", "src/components/progression", "src/lib/chat"];

/** Every source file under a folder, at any depth, tests left out. */
function sourceFilesUnder(folder: string): string[] {
  return readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" })
    .filter((name) => /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name))
    .map((name) => join(folder, name).replaceAll("\\", "/"))
    .sort();
}

/** What a student sees on /chat: the page, its error page, the student layout and the popup provider. */
const CHAT_PAGE_ENTRIES = [
  "src/app/(student)/chat/page.tsx",
  "src/app/(student)/chat/error.tsx",
  "src/app/(student)/layout.tsx",
  "src/components/progression/ProgressionProvider.tsx",
];

const IMPORT = /(?:import|export)\s[^"';]*?from\s+["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|import\s+["']([^"']+)["']/g;
const CANDIDATES = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

function resolveImport(fromFile: string, spec: string): string | null {
  const base = spec.startsWith("@/")
    ? join(ROOT, "src", spec.slice(2))
    : spec.startsWith(".") ? resolve(dirname(fromFile), spec) : null;
  if (!base) return null;
  const found = CANDIDATES.map((ext) => base + ext).find((path) => existsSync(path) && statSync(path).isFile());
  return found ?? null;
}

/** Every file under src/ the entries import, followed through re-exports and dynamic imports. */
function filesReachedFrom(entries: readonly string[]): string[] {
  const seen = new Set<string>();
  const pending = entries.map((entry) => join(ROOT, entry));
  while (pending.length > 0) {
    const file = pending.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const match of readFileSync(file, "utf8").matchAll(IMPORT)) {
      const target = resolveImport(file, match[1] ?? match[2] ?? match[3]);
      if (target) pending.push(target);
    }
  }
  return [...seen].map((file) => relative(ROOT, file).replaceAll("\\", "/")).sort();
}

describe('the chat page never says "Big Hairy Audacious Goal"', () => {
  const reached = filesReachedFrom(CHAT_PAGE_ENTRIES);

  it("reaches the chat, the receipt, the popup and the achievement list", () => {
    for (const file of [
      "src/components/chat/ChatWindow.tsx",
      "src/components/chat/GoalReceipt.tsx",
      "src/components/progression/ProgressionProvider.tsx",
      "src/lib/progression/engine.ts",
    ]) {
      assert.ok(reached.includes(file), `${file} is reached (${reached.length} files)`);
    }
  });

  it("in any file the page imports", () => {
    const hits = reached.filter((file) => JARGON.test(readFileSync(join(ROOT, file), "utf8")));
    assert.deepEqual(hits, []);
  });

  it("in any file of the chat, the progression overlays or src/lib/chat, at any depth", () => {
    const files = CHAT_PAGE_FOLDERS.flatMap(sourceFilesUnder);
    for (const file of ["src/components/chat/GoalReceipt.tsx", "src/components/progression/ProgressionProvider.tsx", "src/lib/chat/sse.ts"]) {
      assert.ok(files.includes(file), `${file} is scanned (${files.length} files)`);
    }
    const hits = files.filter((file) => JARGON.test(readFileSync(join(ROOT, file), "utf8")));
    assert.deepEqual(hits, []);
  });

  it("in any achievement the popup can show", () => {
    const every = parseState(JSON.stringify({ achievements: Object.keys(ACHIEVEMENT_DEFS) }));
    const shown = getAchievementsWithDefs(every);
    assert.equal(shown.length, Object.keys(ACHIEVEMENT_DEFS).length);
    for (const { key, label, desc } of shown) {
      assert.doesNotMatch(`${label} ${desc}`, JARGON, key);
    }
  });
});
