import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

/**
 * Playwright loads e2e specs as CommonJS, so any module a spec reaches that
 * pulls in an ES-module-only package stops the whole e2e job before one test
 * runs ("exports is not defined in ES module scope"). This walks every spec
 * under e2e/, follows relative and `@/` imports into src/, and fails if any
 * of them reaches a package on the list below. The e2e/harness/*.tsx entry
 * points are not walked: specs hand them to esbuild by path, which bundles
 * them for the browser, so Playwright never loads them. Keep icon and component
 * imports out of the modules specs read: split the data into its own file.
 */

const ROOT = process.cwd();
const ESM_ONLY_PACKAGES = ["@phosphor-icons/react"];
const SOURCE_EXTENSIONS = [".ts", ".tsx", ".mts", ".js", ".mjs"];
const IMPORT_PATTERN = /(?:import|export)\s[^"';]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|import\s*["']([^"']+)["']/g;

function listSpecs(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return listSpecs(full);
    return name.endsWith(".spec.ts") ? [full] : [];
  });
}

function importSpecifiers(file: string): string[] {
  const source = readFileSync(file, "utf8");
  return [...source.matchAll(IMPORT_PATTERN)].map((match) => match[1] ?? match[2] ?? match[3]);
}

function resolveLocal(fromFile: string, specifier: string): string | null {
  let base: string;
  if (specifier.startsWith("@/")) base = path.join(ROOT, "src", specifier.slice(2));
  else if (specifier.startsWith(".")) base = path.resolve(path.dirname(fromFile), specifier);
  else return null;
  const candidates = [base, ...SOURCE_EXTENSIONS.map((ext) => base + ext), ...SOURCE_EXTENSIONS.map((ext) => path.join(base, `index${ext}`))];
  return candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile()) ?? null;
}

function isBanned(specifier: string): boolean {
  return ESM_ONLY_PACKAGES.some((name) => specifier === name || specifier.startsWith(`${name}/`));
}

/** Returns "entry -> ... -> package" chains for every banned import reached. */
function bannedChains(entries: string[]): string[] {
  const parent = new Map<string, string | null>(entries.map((entry) => [entry, null]));
  const queue = [...entries];
  const chains: string[] = [];
  const chainTo = (file: string): string[] => {
    const up = parent.get(file);
    return up ? [...chainTo(up), path.relative(ROOT, file)] : [path.relative(ROOT, file)];
  };
  while (queue.length > 0) {
    const file = queue.shift() as string;
    for (const specifier of importSpecifiers(file)) {
      if (isBanned(specifier)) chains.push([...chainTo(file), specifier].join(" -> "));
      const next = resolveLocal(file, specifier);
      if (next && !parent.has(next)) {
        parent.set(next, file);
        queue.push(next);
      }
    }
  }
  return chains;
}

describe("e2e import guard", () => {
  it("finds the e2e specs", () => {
    assert.ok(listSpecs(path.join(ROOT, "e2e")).length > 10);
  });

  it("no e2e spec reaches an ES-module-only package Playwright cannot load", () => {
    const chains = bannedChains(listSpecs(path.join(ROOT, "e2e")));
    assert.deepEqual(chains, [], `Playwright cannot load these import chains:\n${chains.join("\n")}`);
  });

  it("would catch a spec that imports the icon package through src/", () => {
    // Pins the walker itself: WelcomeFlow imports the icons, so a spec that
    // imported it would be reported.
    const welcome = path.join(ROOT, "src", "app", "(student)", "welcome", "WelcomeFlow.tsx");
    assert.ok(bannedChains([welcome]).some((chain) => chain.endsWith("@phosphor-icons/react")));
  });
});
