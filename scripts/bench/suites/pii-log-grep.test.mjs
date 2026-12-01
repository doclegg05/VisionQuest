import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  captureTestLog,
  eslintMetric,
  findLoggerLines,
  grepLoggerLines,
  tallyPiiMessages,
} from "./pii-log-grep.mjs";

// `n` is the sample size behind a value (config/benchmarks/result.schema.json).
// For the eslint metric that is the files eslint checked, not the violations
// it found: a clean tree is many files with zero violations, and reporting it
// as zero samples would read as "checked nothing".

const PII_MESSAGE = "No student identifier in logger payloads.";

function eslintReport(files) {
  return JSON.stringify(
    files.map(({ filePath, messages = [] }) => ({ filePath, messages })),
  );
}

test("tallyPiiMessages counts every file eslint checked, clean ones included", () => {
  const tally = tallyPiiMessages(
    eslintReport([{ filePath: "/repo/a.ts" }, { filePath: "/repo/b.ts" }, { filePath: "/repo/c.ts" }]),
  );
  assert.equal(tally.filesLinted, 3);
  assert.deepEqual(tally.violations, []);
});

test("tallyPiiMessages keeps only the PII selector's messages", () => {
  const tally = tallyPiiMessages(
    eslintReport([
      {
        filePath: "/repo/a.ts",
        messages: [
          { ruleId: "no-restricted-syntax", message: PII_MESSAGE, line: 4 },
          { ruleId: "no-restricted-syntax", message: "Something else entirely.", line: 9 },
          { ruleId: "no-unused-vars", message: PII_MESSAGE, line: 12 },
        ],
      },
      { filePath: "/repo/b.ts" },
    ]),
  );
  assert.equal(tally.filesLinted, 2);
  assert.deepEqual(tally.violations, [{ file: "/repo/a.ts", line: 4, message: PII_MESSAGE }]);
});

test("eslintMetric reports files linted as its sample size", () => {
  const metric = eslintMetric({ violations: [], filesLinted: 1719 });
  assert.equal(metric.id, "pii_eslint_violations");
  assert.equal(metric.value, 0);
  assert.equal(metric.n, 1719);
});

test("eslintMetric reads an eslint tooling failure as zero samples, never as a clean tree", () => {
  // The runner turns a floored gate metric over zero samples into an error.
  const metric = eslintMetric({ toolingError: "eslint did not finish within 300000ms (killed by SIGKILL)" });
  assert.equal(metric.n, 0);
  assert.match(metric.details.toolingError, /did not finish/);
});

// CI hands this suite the log of the `npm test` run it already did, through
// BENCH_TEST_LOG. A log that is missing, empty or not a test run must fail
// the suite: reading it as "no logger lines, no hits" would pass a privacy
// gate that checked nothing. The identifier below is made up; it has the cuid
// shape the suite tracks and belongs to no student.
const MADE_UP_STUDENT_CUID = "clmadeup0000000000000042";

const SPEC_SUMMARY = [
  "ℹ tests 3",
  "ℹ suites 1",
  "ℹ pass 3",
  "ℹ fail 0",
  "ℹ cancelled 0",
  "ℹ skipped 0",
  "ℹ todo 0",
  "ℹ duration_ms 41.5",
].join("\n");

function writeLog(text) {
  const dir = mkdtempSync(path.join(tmpdir(), "pii-log-grep-"));
  const file = path.join(dir, "unit-test.log");
  writeFileSync(file, text);
  return file;
}

test("a supplied test log is read, and an identifier planted in a logger line is found", async () => {
  const file = writeLog(
    [
      "▶ archive",
      "  ✔ downloads every file (3.1ms)",
      `2026-12-01T12:00:02.000Z [ERROR] Archive: failed to download file {"studentId":"${MADE_UP_STUDENT_CUID}"}`,
      SPEC_SUMMARY,
    ].join("\n"),
  );
  const text = await captureTestLog({ BENCH_TEST_LOG: file });
  const lines = findLoggerLines(text);
  assert.equal(lines.length, 1);
  const hits = grepLoggerLines(lines, new Set([MADE_UP_STUDENT_CUID]));
  assert.deepEqual(
    hits.map((hit) => [hit.kind, hit.value]),
    [["student_fixture_id", MADE_UP_STUDENT_CUID]],
  );
});

test("a TAP log is rejected, since TAP prefixes every printed line with '# ' and no logger line could match", async () => {
  const file = writeLog(
    [
      "TAP version 13",
      `# 2026-12-01T12:00:02.000Z [ERROR] Archive: failed {"studentId":"${MADE_UP_STUDENT_CUID}"}`,
      "ok 1 - archive",
      "1..1",
      "# tests 1",
      "# pass 1",
      "# fail 0",
      "# cancelled 0",
    ].join("\n"),
  );
  await assert.rejects(captureTestLog({ BENCH_TEST_LOG: file }), /BENCH_TEST_LOG.*TAP.*needs the spec reporter/);
});

test("a BENCH_TEST_LOG path that does not exist fails the suite", async () => {
  const missing = path.join(mkdtempSync(path.join(tmpdir(), "pii-log-grep-")), "never-written.log");
  await assert.rejects(captureTestLog({ BENCH_TEST_LOG: missing }), /BENCH_TEST_LOG.*does not exist/);
});

test("an empty BENCH_TEST_LOG fails the suite", async () => {
  await assert.rejects(captureTestLog({ BENCH_TEST_LOG: writeLog("") }), /BENCH_TEST_LOG.*is empty/);
  await assert.rejects(captureTestLog({ BENCH_TEST_LOG: writeLog("\n  \n") }), /BENCH_TEST_LOG.*is empty/);
});

test("a BENCH_TEST_LOG that is not a test run's output fails the suite", async () => {
  const file = writeLog("npm error Missing script: \"test\"\nnpm error A complete log of this run can be found in: x.log\n");
  await assert.rejects(captureTestLog({ BENCH_TEST_LOG: file }), /BENCH_TEST_LOG.*not the output of a test run/);
});

test("a cut-off spec log fails, even when an earlier line reads like a summary", async () => {
  // A test that spawns its own `node --test` prints that inner run's summary
  // in the middle of the outer log. The outer run then stops partway: no
  // summary of its own. The word "tests" also sits inside a test name.
  const file = writeLog(
    [
      "▶ counts tests per student",
      "  ✔ tests 3 rows (1.2ms)",
      "ℹ tests 2",
      "ℹ pass 2",
      "ℹ fail 0",
      "ℹ cancelled 0",
      "▶ archive",
      `2026-12-01T12:00:02.000Z [INFO] Archive started {"files":3}`,
      "  ✔ downloads every file (3.1ms)",
      "  ✔ skips no tests (0.4ms)",
    ].join("\n"),
  );
  await assert.rejects(captureTestLog({ BENCH_TEST_LOG: file }), /BENCH_TEST_LOG.*cut off/);
});

test("a spec log whose summary reports a failed test fails the suite", async () => {
  const file = writeLog(
    ["▶ archive", "  ✖ downloads every file (3.1ms)", SPEC_SUMMARY.replace("ℹ pass 3", "ℹ pass 2").replace("ℹ fail 0", "ℹ fail 1")].join("\n"),
  );
  await assert.rejects(captureTestLog({ BENCH_TEST_LOG: file }), /BENCH_TEST_LOG.*fail 1/);
});

test("a spec log whose summary reports a cancelled test fails the suite", async () => {
  const file = writeLog(["▶ archive", SPEC_SUMMARY.replace("ℹ cancelled 0", "ℹ cancelled 2")].join("\n"));
  await assert.rejects(captureTestLog({ BENCH_TEST_LOG: file }), /BENCH_TEST_LOG.*cancelled 2/);
});

test("a coloured spec summary (FORCE_COLOR=1) is accepted", async () => {
  // The spec reporter wraps each summary line in escape codes when colour is forced.
  const coloured = SPEC_SUMMARY.split("\n").map((line) => `\u001b[34m${line}\u001b[39m`).join("\n");
  const file = writeLog(["▶ archive", "  \u001b[32m✔ downloads every file\u001b[39m", coloured, ""].join("\n"));
  const text = await captureTestLog({ BENCH_TEST_LOG: file });
  assert.match(text, /tests 3/);
});
