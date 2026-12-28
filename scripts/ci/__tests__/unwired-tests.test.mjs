import { test } from "node:test";
import assert from "node:assert/strict";

import {
  extractRunCommands,
  expandNpmScripts,
  filesReached,
  findUnwired,
  parseUnwiredList,
  scriptsInvoked,
} from "../unwired-tests.mjs";

test("extractRunCommands reads inline and block run values and skips comments", () => {
  const yaml = [
    "jobs:",
    "  a:",
    "    steps:",
    "      # run: node --test scripts/commented.test.mjs",
    "      - run: npm ci",
    "      - name: block",
    "        run: |",
    "          npm test",
    "          node --test scripts/x.test.mjs",
    "        env:",
    "          FOO: bar",
    "      - name: folded",
    "        run: >-",
    "          npx playwright test",
    "          e2e/a.spec.ts",
    "",
    "          --reporter=line",
    "      - run: echo e2e/not-a-run-comment.spec.ts # trailing",
  ].join("\n");
  const runs = extractRunCommands(yaml);
  assert.deepEqual(extractRunCommands(yaml.replaceAll("\n", "\r\n")), runs);
  assert.equal(runs.length, 4);
  assert.equal(runs[0], "npm ci");
  assert.match(runs[1], /npm test\nnode --test scripts\/x\.test\.mjs/);
  // A folded block is one command: its line breaks are spaces.
  assert.match(runs[2], /^npx playwright test e2e\/a\.spec\.ts/);
  assert.deepEqual([...filesReached([runs[2]], ["e2e/a.spec.ts", "e2e/b.spec.ts"])], ["e2e/a.spec.ts"]);
  assert.ok(!runs.join("\n").includes("commented"));
  assert.ok(!runs.join("\n").includes("FOO"));
});

test("expandNpmScripts follows npm test and npm run chains, once each", () => {
  const scripts = {
    test: 'tsx --test "src/**/*.test.ts"',
    all: "npm run a && npm run --silent b",
    a: "node --test scripts/a.test.mjs",
    b: "npm run a",
    unused: "node --test scripts/unused.test.mjs",
  };
  const out = expandNpmScripts(["npm test", "npm run all -- --flag"], scripts);
  assert.ok(out.includes(scripts.test));
  assert.ok(out.includes(scripts.a));
  assert.ok(!out.includes(scripts.unused));
  assert.equal(out.filter((c) => c === scripts.a).length, 1);
});

test("scriptsInvoked finds scripts run by node, tsx and node --import tsx", () => {
  const found = scriptsInvoked([
    "node scripts/ci/check.mjs --x",
    "npx tsx scripts/seed.ts",
    "node --import tsx scripts/bench/run.mjs",
    "node --test scripts/a.test.mjs",
  ]);
  assert.deepEqual(found.sort(), ["scripts/bench/run.mjs", "scripts/ci/check.mjs", "scripts/seed.ts"]);
});

const FILES = [
  "src/a/b.test.ts",
  "src/a/deep/c.test.ts",
  "src/a/d.db.test.ts",
  "src/api/x/route.test.ts",
  "src/api/x/y/route.test.ts",
  "e2e/one.spec.ts",
  "e2e/two.spec.ts",
  "scripts/a.test.mjs",
];

test("a quoted glob uses globstar: ** reaches every depth", () => {
  const reached = filesReached(['tsx --test "src/**/*.test.ts"'], FILES);
  assert.ok(reached.has("src/a/b.test.ts"));
  assert.ok(reached.has("src/a/deep/c.test.ts"));
});

test("an unquoted glob is expanded by the shell: ** matches one directory level", () => {
  const reached = filesReached(["tsx --test src/api/**/*.test.ts"], FILES);
  assert.ok(reached.has("src/api/x/route.test.ts"));
  assert.ok(!reached.has("src/api/x/y/route.test.ts"));
});

test("a database test reached only through a glob does not count", () => {
  const byGlob = filesReached(['tsx --test "src/**/*.test.ts"'], FILES);
  assert.ok(!byGlob.has("src/a/d.db.test.ts"));
  const byName = filesReached(["tsx --test src/a/d.db.test.ts"], FILES);
  assert.ok(byName.has("src/a/d.db.test.ts"));
});

test("a script that names a file inside a code literal reaches it", () => {
  const source = "run(node, ['--test', 'src/a/d.db.test.ts'], { env });\nspawn(x, [\"e2e/one.spec.ts\", \"--reporter=json\"]);";
  assert.deepEqual([...filesReached([source], FILES)].sort(), ["e2e/one.spec.ts", "src/a/d.db.test.ts"]);
});

test("playwright test with no file argument reaches every e2e spec; a variable reaches none", () => {
  assert.equal(filesReached(["playwright test"], FILES).size, 2);
  assert.equal(filesReached(['npx playwright test "$spec" --workers=1'], FILES).size, 0);
  const listed = filesReached(["npx playwright test e2e/one.spec.ts --reporter=line"], FILES);
  assert.deepEqual([...listed], ["e2e/one.spec.ts"]);
});

test("parseUnwiredList reads path and reason, ignores comments, rejects a missing reason", () => {
  const list = parseUnwiredList("# header\n\ne2e/two.spec.ts\tneeds the dev database\n");
  assert.deepEqual(list, new Map([["e2e/two.spec.ts", "needs the dev database"]]));
  assert.throws(() => parseUnwiredList("e2e/two.spec.ts\n"), /reason/);
});

test("findUnwired reports unwired files, stale list entries and listed files that are reached", () => {
  const reached = new Set(["src/a/b.test.ts", "e2e/one.spec.ts"]);
  const list = new Map([
    ["e2e/two.spec.ts", "reason"],
    ["e2e/one.spec.ts", "reason"],
    ["gone.test.mjs", "reason"],
  ]);
  const result = findUnwired({ files: ["src/a/b.test.ts", "e2e/one.spec.ts", "e2e/two.spec.ts", "scripts/a.test.mjs"], reached, list });
  assert.deepEqual(result.unwired, ["scripts/a.test.mjs"]);
  assert.deepEqual(result.listedButReached, ["e2e/one.spec.ts"]);
  assert.deepEqual(result.listedButMissing, ["gone.test.mjs"]);
});

test("findUnwired is clean when every file is reached or listed", () => {
  const result = findUnwired({
    files: ["a.test.mjs", "b.test.mjs"],
    reached: new Set(["a.test.mjs"]),
    list: new Map([["b.test.mjs", "needs a GPU host"]]),
  });
  assert.deepEqual(result, { unwired: [], listedButReached: [], listedButMissing: [] });
});
