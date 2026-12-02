#!/usr/bin/env node
// Runs one database integration step and fails unless its real suite ran.
//
//   node scripts/ci/check-db-suite.mjs --min <n> -- <command...>
//
// The database suites skip themselves when their *_TEST_ENABLED flag is
// missing, on purpose, because `npm test` loads them without a database. So a
// dedicated step that lost its flag line stays green having tested nothing.
// This wrapper adds Node's TAP reporter through NODE_OPTIONS (reporter flags
// placed after the file globs are ignored, and Node 24 prints the spec
// reporter even through a pipe), streams the output, and then requires:
//   - the command exited 0;
//   - no SKIPPED placeholder ran;
//   - no test or suite line carries a TAP "# SKIP" or "# TODO" directive (a
//     suite skipped as a whole counts as 0 tests and 0 skipped in the summary,
//     so only its own line shows it);
//   - the summary reports no skipped, todo, failed or cancelled tests;
//   - at least <n> tests passed.
import { spawn } from "node:child_process";

import { judgeDbSuite, parseTapSummary } from "./test-report.mjs";

function usage(message) {
  console.error(`check-db-suite: ${message}\nusage: check-db-suite.mjs --min <n> -- <command...>`);
  process.exit(2);
}

function parseArgs(argv) {
  const split = argv.indexOf("--");
  const own = split === -1 ? argv : argv.slice(0, split);
  const command = split === -1 ? [] : argv.slice(split + 1);
  const minAt = own.indexOf("--min");
  const min = minAt === -1 ? NaN : Number(own[minAt + 1]);
  if (!Number.isInteger(min) || min < 1) usage("--min must be a whole number of at least 1");
  if (command.length === 0) usage("no command after --");
  return { min, command };
}

const { min, command } = parseArgs(process.argv.slice(2));
const nodeOptions = [process.env.NODE_OPTIONS, "--test-reporter=tap"].filter(Boolean).join(" ");
const child = spawn(command[0], command.slice(1), {
  env: { ...process.env, NODE_OPTIONS: nodeOptions },
  stdio: ["inherit", "pipe", "inherit"],
});

let output = "";
child.stdout.setEncoding("utf8");
child.stdout.on("data", (chunk) => {
  output += chunk;
  process.stdout.write(chunk);
});
child.on("error", (error) => {
  console.error(`check-db-suite: could not start ${command[0]}: ${error.message}`);
  process.exit(1);
});
child.on("close", (code, signal) => {
  const label = command.join(" ");
  if (code !== 0) {
    console.log(`::error::${label} exited ${code ?? signal}`);
    process.exit(1);
  }
  const summary = parseTapSummary(output);
  const problems = judgeDbSuite(summary, { min });
  if (problems.length > 0) {
    for (const problem of problems) console.log(`::error::${label}: ${problem}`);
    process.exit(1);
  }
  console.log(`check-db-suite: ${label} ran ${summary.pass} passing tests (pinned minimum ${min}).`);
});
