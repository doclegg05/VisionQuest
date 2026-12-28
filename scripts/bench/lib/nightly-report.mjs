/**
 * What the nightly benchmark run says about itself: the "Benchmark
 * regression" issue, and the one line a red run ends with.
 *
 * It lives here rather than inline in .github/workflows/benchmarks.yml so it
 * can be tested. The workflow only passes in the results and the two nightly
 * steps' exit codes, and posts what comes back.
 *
 * The exit codes decide whether there is an issue to file; the results only
 * say what to write in it. The results directory starts out holding last
 * night's committed files, so a run that died early would otherwise be judged
 * on numbers it never measured.
 */

import { BLOCKING_TIERS } from "../compare.mjs";
import { EXIT_NOT_RUN, NOT_RUN_REASONS, notRunReason } from "./not-run.mjs";
import { redactDeep } from "./redact.mjs";

const TITLE = "Benchmark regression";
const UNEXPLAINED = "A benchmark step failed with no failing metric recorded. Check the run log.";
const CREDIT_STEPS = "docs/runbooks/sage-eval-budget.md";

const firstLine = (text) => String(text ?? "").split("\n")[0];

/** One bullet per failed metric, or one for a suite whose scorer broke. */
function regressionLines(results) {
  return results.flatMap((result) => {
    if (result.status === "error") {
      return [`- **${result.suite}**: the benchmark broke: ${firstLine(result.error)}`];
    }
    return (result.metrics ?? [])
      .filter((metric) => metric.status === "fail")
      .map(
        (metric) =>
          `- **${result.suite}.${metric.id}**: ${metric.value} against floor ${metric.floor}` +
          (metric.baseline != null ? ` (baseline ${metric.baseline})` : "")
      );
  });
}

/** `reason: suite, suite` for each reason that stopped at least one suite. */
function notRunSentences(results) {
  return Object.entries(NOT_RUN_REASONS).flatMap(([reason, words]) => {
    const suites = results.filter((result) => notRunReason(result) === reason).map((result) => result.suite);
    return suites.length > 0 ? [`${words}: ${suites.join(", ")}`] : [];
  });
}

/**
 * @param {{ results: any[], exitCodes: string[], runUrl: string, commit: string, now?: Date }} input
 *   `exitCodes` are the nightly steps' own exit codes as the workflow recorded
 *   them; "" is a step that died before it could record one.
 * @returns {{ verdict: string, issue: { title: string, body: string, comment: string } | null }}
 */
export function nightlyReport({ results, exitCodes, runUrl, commit, now = new Date() }) {
  const blocking = results.filter((result) => BLOCKING_TIERS.includes(result.tier));
  const notRun = blocking.filter((result) => result.status === "error" && notRunReason(result));
  const regressions = regressionLines(blocking.filter((result) => !notRun.includes(result)));
  const reasons = notRunSentences(notRun);

  const explained = (code) =>
    code === "0" ||
    (code === "1" && regressions.length > 0) ||
    (code === String(EXIT_NOT_RUN) && reasons.length > 0);
  const unexplained = !exitCodes.every(explained);

  const didNotRun = `The AI tests did not run. ${reasons.map((reason) => `${reason}.`).join(" ")}`;
  if (!unexplained && !exitCodes.includes("1")) {
    return redactDeep({
      verdict: `${didNotRun} Every benchmark that did run passed. What to do: ${CREDIT_STEPS}`,
      issue: null,
    });
  }

  const found = [
    ...regressions,
    ...(unexplained ? ["", UNEXPLAINED] : []),
    ...(reasons.length > 0
      ? [
          "",
          "These did not run, so they are not regressions:",
          "",
          ...reasons.map((reason) => `- ${reason}`),
        ]
      : []),
  ].join("\n").trim();

  const body = [
    regressions.length > 0 ? "The nightly benchmark run reported a regression." : "The nightly benchmark run failed.",
    "",
    found,
    "",
    `Run: ${runUrl}`,
    `Commit: ${commit}`,
    "",
    "Flake protocol (design §6): a gate-tier benchmark that fails is re-run at most once; a second failure is real.",
    "Updating a floor or a baseline needs a recorded reason. See docs/runbooks/benchmarks.md.",
  ].join("\n");

  const verdict = [
    regressions.length > 0 ? "A nightly-tier benchmark crossed its floor or broke. See the Benchmark regression issue." : null,
    unexplained ? UNEXPLAINED : null,
    reasons.length > 0 ? didNotRun : null,
  ].filter(Boolean).join(" ");

  return redactDeep({
    verdict,
    issue: {
      title: TITLE,
      body,
      comment: `Still failing as of ${now.toISOString()}.\n\n${found}\n\nRun: ${runUrl}`,
    },
  });
}
