import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { findUnreportedFiles, judgeDbSuite, parseTapSummary } from "../test-report.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const ciDir = path.join(here, "..");
const fixture = (name) => path.join(here, "fixtures", `${name}.fixture.mjs`);
// A nested `node --test` must not inherit this runner's reporter or its
// NODE_TEST_CONTEXT, which makes it answer in the child wire format, not TAP.
const { NODE_TEST_CONTEXT: _context, ...parentEnv } = process.env;
const ENV = { ...parentEnv, NODE_OPTIONS: "" };

function run(script, args) {
  return spawnSync(process.execPath, [path.join(ciDir, script), ...args], { encoding: "utf8", env: ENV });
}

const PLACEHOLDER_TAP = `TAP version 13
# Subtest: rls policies (integration) — SKIPPED
    # Subtest: requires RLS_TEST_ENABLED=true
    ok 1 - requires RLS_TEST_ENABLED=true
    1..1
ok 1 - rls policies (integration) — SKIPPED
1..1
# tests 1
# suites 1
# pass 1
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 86.5
`;

test("parseTapSummary reads the summary counts and the SKIPPED placeholder names", () => {
  const summary = parseTapSummary(PLACEHOLDER_TAP);
  assert.equal(summary.tests, 1);
  assert.equal(summary.pass, 1);
  assert.equal(summary.fail, 0);
  assert.equal(summary.skipped, 0);
  assert.deepEqual(summary.placeholders, ["rls policies (integration) — SKIPPED"]);
});

test("parseTapSummary returns null when the run printed no TAP summary", () => {
  assert.equal(parseTapSummary("▶ suite\n  ✔ test (0.3ms)\nℹ tests 1\nℹ pass 1\n"), null);
});

test("judgeDbSuite refuses a placeholder run even when it passes", () => {
  const problems = judgeDbSuite(parseTapSummary(PLACEHOLDER_TAP), { min: 1 });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /placeholder/);
});

test("judgeDbSuite refuses fewer passing tests than the pinned minimum", () => {
  const summary = { tests: 3, pass: 3, fail: 0, skipped: 0, cancelled: 0, todo: 0, placeholders: [], directives: [] };
  assert.deepEqual(judgeDbSuite(summary, { min: 3 }), []);
  assert.match(judgeDbSuite(summary, { min: 4 }).join("\n"), /3 passing tests, fewer than the pinned minimum of 4/);
});

test("judgeDbSuite refuses skipped, todo, failed and cancelled tests and a missing summary", () => {
  const base = { tests: 5, pass: 5, fail: 0, skipped: 0, cancelled: 0, todo: 0, placeholders: [], directives: [] };
  assert.match(judgeDbSuite({ ...base, skipped: 2 }, { min: 1 }).join(), /2 skipped/);
  assert.match(judgeDbSuite({ ...base, fail: 1 }, { min: 1 }).join(), /1 failed/);
  assert.match(judgeDbSuite({ ...base, cancelled: 1 }, { min: 1 }).join(), /1 cancelled/);
  assert.match(judgeDbSuite({ ...base, todo: 1 }, { min: 1 }).join(), /1 todo/);
  assert.match(judgeDbSuite(null, { min: 1 }).join(), /no TAP summary/);
});

test("findUnreportedFiles lists expected files with no result, sorted", () => {
  assert.deepEqual(
    findUnreportedFiles(["src/b.test.ts", "src/a.test.ts", "src/c.test.tsx"], ["src/c.test.tsx"]),
    ["src/a.test.ts", "src/b.test.ts"],
  );
  assert.deepEqual(findUnreportedFiles(["src/a.test.ts"], ["src/a.test.ts", "src/extra.test.ts"]), []);
});

test("Windows test paths match the Git inventory without masking a missing file", () => {
  assert.deepEqual(
    findUnreportedFiles(["src/app/page.test.tsx", "src/lib/page.test.tsx"], ["src\\app\\page.test.tsx"]),
    ["src/lib/page.test.tsx"],
  );
});

test("check-db-suite fails a placeholder-only run and passes a real one", () => {
  const red = run("check-db-suite.mjs", ["--min", "1", "--", process.execPath, "--test", fixture("placeholder")]);
  assert.equal(red.status, 1, red.stdout + red.stderr);
  assert.match(red.stdout, /placeholder/);

  const green = run("check-db-suite.mjs", ["--min", "3", "--", process.execPath, "--test", fixture("three-real")]);
  assert.equal(green.status, 0, green.stdout + green.stderr);
  assert.match(green.stdout, /3 passing tests/);

  const short = run("check-db-suite.mjs", ["--min", "4", "--", process.execPath, "--test", fixture("three-real")]);
  assert.equal(short.status, 1, short.stdout + short.stderr);
});

test("check-db-suite fails a suite-level skip that the summary counts as zero", () => {
  // Minimum 2 is met by the two real tests, so only the skip rule can fire.
  const r = run("check-db-suite.mjs", ["--min", "2", "--", process.execPath, "--test", fixture("skipped-with-real")]);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /::error::.*"real SQL" was skipped/);
  assert.doesNotMatch(r.stdout, /fewer than the pinned minimum/);
});

test("check-db-suite fails a run with a todo test", () => {
  const r = run("check-db-suite.mjs", ["--min", "1", "--", process.execPath, "--test", fixture("todo")]);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /::error::.*"later" is marked todo/);
});

test("parseTapSummary names skip and todo directives at any indent", () => {
  const summary = parseTapSummary(`TAP version 13
ok 1 - real SQL # SKIP
    ok 2 - nested later # TODO
not ok 3 - flaky # TODO not yet
ok 4 - fine
1..4
# tests 2
# pass 1
# fail 0
# skipped 0
# todo 0
`);
  assert.deepEqual(summary.directives, [
    { name: "real SQL", directive: "SKIP" },
    { name: "nested later", directive: "TODO" },
    { name: "flaky", directive: "TODO" },
  ]);
  assert.deepEqual(judgeDbSuite(summary, { min: 1 }), [
    '"real SQL" was skipped; a database step must run every test',
    '"nested later" is marked todo; a database step must run every test',
    '"flaky" is marked todo; a database step must run every test',
  ]);
});

test("check-db-suite fails when the suite itself fails", () => {
  const r = run("check-db-suite.mjs", ["--min", "1", "--", process.execPath, "--test", fixture("failing")]);
  assert.equal(r.status, 1, r.stdout + r.stderr);
});

test("check-db-suite refuses a missing or non-numeric --min and a missing command", () => {
  assert.equal(run("check-db-suite.mjs", ["--", "true"]).status, 2);
  assert.equal(run("check-db-suite.mjs", ["--min", "x", "--", "true"]).status, 2);
  assert.equal(run("check-db-suite.mjs", ["--min", "1"]).status, 2);
});

test("the reporter plus check-test-files-reported catch a file that never reported", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "files-reported-"));
  try {
    const reported = path.join(dir, "reported.json");
    const options = [
      "--test-reporter=tap",
      "--test-reporter-destination=stdout",
      `--test-reporter=${new URL("../reported-files-reporter.mjs", import.meta.url).href}`,
      `--test-reporter-destination=${reported}`,
    ].map((option) => JSON.stringify(option)).join(" ");
    const runResult = spawnSync(
      process.execPath,
      ["--test", ...["three-real", "failing", "indirect"].map((name) => path.relative(process.cwd(), fixture(name)))],
      { encoding: "utf8", env: { ...ENV, NODE_OPTIONS: options } },
    );
    assert.equal(runResult.status, 1, `the failing fixture fails the run, and still reports\n${runResult.stderr}`);
    const files = JSON.parse(readFileSync(reported, "utf8"));
    // indirect.fixture.mjs registers its tests from a helper module; it still
    // counts as the file that reported, and the helper does not.
    assert.deepEqual(files, [
      path.relative(process.cwd(), fixture("failing")),
      path.relative(process.cwd(), fixture("indirect")),
      path.relative(process.cwd(), fixture("three-real")),
    ]);

    const expected = path.join(dir, "expected.txt");
    writeFileSync(expected, [...files, "src/lib/dropped.test.ts"].join("\n") + "\n");
    const red = run("check-test-files-reported.mjs", ["--reported", reported, "--expected", expected]);
    assert.equal(red.status, 1, red.stdout + red.stderr);
    assert.match(red.stdout + red.stderr, /src\/lib\/dropped\.test\.ts/);

    writeFileSync(expected, files.join("\n") + "\n");
    const green = run("check-test-files-reported.mjs", ["--reported", reported, "--expected", expected]);
    assert.equal(green.status, 0, green.stdout + green.stderr);
    assert.match(green.stdout, /All 3 test files reported/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("check-test-files-reported says the unit run wrote no report when the file is missing", () => {
  const r = run("check-test-files-reported.mjs", ["--reported", path.join(tmpdir(), "no-such-report.json")]);
  assert.equal(r.status, 1);
  assert.match(r.stdout + r.stderr, /the unit run wrote no report at .*no-such-report\.json/);
});
