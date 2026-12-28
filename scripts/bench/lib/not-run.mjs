/**
 * A suite that could not reach its AI model measured nothing. That is an
 * `error`, never a pass and never `skipped`, but it is not a regression
 * either: nothing in this repository moved. Issue #339: OpenRouter ran out of
 * credit on 2026-12-16 and the nightly filed six nights of "regressions".
 *
 * One convention carries the fact from the call to the report: the error has
 * `notRun`, one of the keys below. The eval provider's own abort errors
 * (scripts/lib/sage-eval-provider.mjs) set it, `run-cli.mjs` sets it from a
 * child's exit code, the runner copies it onto the result, and compare, the
 * nightly report and the dashboard read it there.
 */

/** Why a model could not be reached, in words that go straight into a report. */
export const NOT_RUN_REASONS = Object.freeze({
  credits: "The AI account is out of credit or over its spending limit",
  unavailable: "The AI provider was down, could not be reached, or refused the key or the model",
});

/** `bench --compare` and `bench:compare`: nothing regressed, but a suite could not reach its model. */
export const EXIT_NOT_RUN = 3;

/** What `reportEvalFailure` makes an eval script exit with. */
const EVAL_EXIT_REASONS = Object.freeze({ 3: "credits", 4: "unavailable" });

/**
 * The `notRun` of an error or a result, or null. Only a known reason counts,
 * so a scorer cannot excuse itself from the regression report by accident.
 *
 * @param {any} source
 * @returns {"credits" | "unavailable" | null}
 */
export function notRunReason(source) {
  const reason = source?.notRun;
  return typeof reason === "string" && Object.hasOwn(NOT_RUN_REASONS, reason) ? reason : null;
}

/** The reason an eval script's exit code stands for, or null for an ordinary failure. */
export function notRunFromExit(code) {
  return EVAL_EXIT_REASONS[code] ?? null;
}
