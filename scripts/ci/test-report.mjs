// Pure helpers for the two CI test-report checks:
//   check-db-suite.mjs            a database step ran its real suite
//   check-test-files-reported.mjs every unit test file produced a result

const COUNT_KEYS = ["tests", "pass", "fail", "cancelled", "skipped", "todo"];

// The database suites register one always-passing test under a describe whose
// name says SKIPPED when their flag is missing (src/lib/rls.test.ts and
// siblings use "— SKIPPED", ": SKIPPED", ", SKIPPED" and "- SKIPPED").
const PLACEHOLDER = /^\s*# Subtest: (.*\bSKIPPED\b.*)$/;

// A test or suite result carrying a skip or todo directive, at any depth.
// The summary cannot be trusted for this: a suite skipped with
// describe(name, { skip: true }) prints "ok 1 - name # SKIP" and then
// "# tests 0", "# skipped 0", because its tests never registered.
const DIRECTIVE = /^\s*(?:not )?ok \d+ - (.*?) # (SKIP|TODO)\b/;

/**
 * Reads the run-level summary from Node's TAP reporter. Returns null when the
 * text holds no `# pass` line, which is what a spec-reporter run looks like.
 */
export function parseTapSummary(text) {
  const counts = {};
  const placeholders = [];
  const directives = [];
  for (const line of text.split("\n")) {
    const count = /^# (tests|pass|fail|cancelled|skipped|todo) (\d+)$/.exec(line);
    if (count) counts[count[1]] = Number(count[2]);
    const placeholder = PLACEHOLDER.exec(line);
    if (placeholder && !placeholders.includes(placeholder[1])) placeholders.push(placeholder[1]);
    const directive = DIRECTIVE.exec(line);
    if (directive) directives.push({ name: directive[1], directive: directive[2] });
  }
  if (counts.pass === undefined) return null;
  return {
    ...Object.fromEntries(COUNT_KEYS.map((key) => [key, counts[key] ?? 0])),
    placeholders,
    directives,
  };
}

/** Every reason a database step's run does not prove its suite ran. Empty means it did. */
export function judgeDbSuite(summary, { min }) {
  if (!summary) return ["the run printed no TAP summary, so its count cannot be checked"];
  const problems = [];
  for (const name of summary.placeholders) {
    problems.push(`ran the placeholder "${name}" instead of the suite; is the step's *_TEST_ENABLED flag set?`);
  }
  for (const { name, directive } of summary.directives ?? []) {
    const state = directive === "SKIP" ? "was skipped" : "is marked todo";
    problems.push(`"${name}" ${state}; a database step must run every test`);
  }
  if (summary.fail > 0) problems.push(`${summary.fail} failed`);
  if (summary.cancelled > 0) problems.push(`${summary.cancelled} cancelled`);
  if (summary.todo > 0) problems.push(`${summary.todo} todo; a database step must run every test`);
  if (summary.skipped > 0) problems.push(`${summary.skipped} skipped; a database step must run every test`);
  if (summary.pass < min) {
    problems.push(`${summary.pass} passing tests, fewer than the pinned minimum of ${min}`);
  }
  return problems;
}

/** Expected files that produced no test result, sorted. */
export function findUnreportedFiles(expected, reported) {
  // Git uses forward slashes even when the Node reporter uses Windows paths.
  const key = (file) => file.replaceAll("\\", "/");
  const seen = new Set(reported.map(key));
  return [...new Set(expected)].filter((file) => !seen.has(key(file))).sort();
}
