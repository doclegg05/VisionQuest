// Pure helpers for the two CI test-report checks:
//   check-db-suite.mjs            a database step ran its real suite
//   check-test-files-reported.mjs every unit test file produced a result

const COUNT_KEYS = ["tests", "pass", "fail", "cancelled", "skipped", "todo"];

// The database suites register one always-passing test under a describe whose
// name says SKIPPED when their flag is missing (src/lib/rls.test.ts and
// siblings use "— SKIPPED", ": SKIPPED", ", SKIPPED" and "- SKIPPED").
const PLACEHOLDER = /^\s*# Subtest: (.*\bSKIPPED\b.*)$/;

/**
 * Reads the run-level summary from Node's TAP reporter. Returns null when the
 * text holds no `# pass` line, which is what a spec-reporter run looks like.
 */
export function parseTapSummary(text) {
  const counts = {};
  const placeholders = [];
  for (const line of text.split("\n")) {
    const count = /^# (tests|pass|fail|cancelled|skipped|todo) (\d+)$/.exec(line);
    if (count) counts[count[1]] = Number(count[2]);
    const placeholder = PLACEHOLDER.exec(line);
    if (placeholder && !placeholders.includes(placeholder[1])) placeholders.push(placeholder[1]);
  }
  if (counts.pass === undefined) return null;
  return {
    ...Object.fromEntries(COUNT_KEYS.map((key) => [key, counts[key] ?? 0])),
    placeholders,
  };
}

/** Every reason a database step's run does not prove its suite ran. Empty means it did. */
export function judgeDbSuite(summary, { min }) {
  if (!summary) return ["the run printed no TAP summary, so its count cannot be checked"];
  const problems = [];
  for (const name of summary.placeholders) {
    problems.push(`ran the placeholder "${name}" instead of the suite; is the step's *_TEST_ENABLED flag set?`);
  }
  if (summary.fail > 0) problems.push(`${summary.fail} failed`);
  if (summary.cancelled > 0) problems.push(`${summary.cancelled} cancelled`);
  if (summary.skipped > 0) problems.push(`${summary.skipped} skipped; a database step must run every test`);
  if (summary.pass < min) {
    problems.push(`${summary.pass} passing tests, fewer than the pinned minimum of ${min}`);
  }
  return problems;
}

/** Expected files that produced no test result, sorted. */
export function findUnreportedFiles(expected, reported) {
  const seen = new Set(reported);
  return [...new Set(expected)].filter((file) => !seen.has(file)).sort();
}
