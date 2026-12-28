#!/usr/bin/env node
/**
 * The benchmark runner.
 *
 *   npm run bench -- --suite=<name> [--compare] [--json]
 *   npm run bench -- --tier=gate --compare
 *   npm run bench -- --suite=<name> --update-baseline --reason="…"
 *   npm run bench -- --list
 *
 * Loads config/benchmarks/<suite>.json, checks the suite's `requires` against
 * the environment, imports the scorer, hands it `ctx`, writes
 * reports/benchmarks/latest/<suite>.json, and prints a table.
 *
 * Exit codes (contract "CLI"):
 *   0  every suite passed, watched, or was skipped — and every run without
 *      --compare, which measures rather than judges
 *   1  with --compare: a gate- or nightly-tier metric under its floor, or a
 *      suite whose scorer threw or measured nothing (a null value, or zero
 *      samples behind a floored metric)
 *   2  a usage or config error (unknown suite/tier, unparseable config,
 *      --update-baseline without --reason)
 *   3  with --compare: nothing regressed, but at least one gate- or
 *      nightly-tier suite could not reach its AI model (lib/not-run.mjs)
 *
 * Tier decides the consequence, status decides the meaning: a watch-tier
 * suite records FAIL for a human to read but never fails the run.
 *
 * The npm script runs this under `node --import tsx` so a scorer may import
 * production TypeScript directly (`import { fit } from "../../../src/lib/…"`)
 * instead of copying logic into a fixture.
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import {
  BENCH_LATEST_DIR,
  BASELINE_PATH,
  TIERS,
  discoverSuites,
  loadBaseline,
  baselineValue,
  validateSuiteConfig,
} from "./lib/discover.mjs";
import { isMainModule } from "./lib/entry.mjs";
import { checkRequires, describeUnmet, resolveEnv } from "./lib/env.mjs";
import { describeHost, hostFingerprint, withOllama } from "./lib/host.mjs";
import { NOT_RUN_REASONS, notRunReason } from "./lib/not-run.mjs";
import { redactDeep } from "./lib/redact.mjs";
import { buildResult, validateResult } from "./lib/result.mjs";
import { metricStatus } from "./lib/status.mjs";
import { compareExitCode, compareResults, failureLine, formatTable } from "./compare.mjs";

const KNOWN_FLAGS = new Set([
  "suite",
  "tier",
  "compare",
  "update-baseline",
  "reason",
  "json",
  "list",
  "help",
]);

const USAGE = `Usage:
  npm run bench -- --suite=<name> [--suite=<name> ...] [--compare] [--json]
  npm run bench -- --suite=<name>,<name> [--compare] [--json]
  npm run bench -- --tier=${TIERS.join("|")} [--compare] [--json]
  npm run bench -- --suite=<name> --update-baseline --reason="why this moved"
  npm run bench -- --list`;

/** Flags that may appear more than once; their values accumulate in order. */
const REPEATABLE_FLAGS = new Set(["suite"]);

/**
 * Parse `--key=value` and bare `--flag`; anything else is a usage error.
 * A repeatable flag always comes back as an array, even when given once, so
 * callers never have to test for both shapes.
 */
export function parseArgs(argv) {
  const flags = {};
  const unknown = [];
  for (const arg of argv) {
    const match = /^--([a-z-]+)(?:=(.*))?$/.exec(arg);
    if (!match) {
      unknown.push(arg);
      continue;
    }
    const [, key, value] = match;
    if (!KNOWN_FLAGS.has(key)) {
      unknown.push(arg);
      continue;
    }
    if (REPEATABLE_FLAGS.has(key)) {
      (flags[key] ??= []).push(value === undefined ? true : value);
      continue;
    }
    flags[key] = value === undefined ? true : value;
  }
  return { flags, unknown };
}

function repoRootFromEnv(env = process.env) {
  return env.BENCH_REPO_ROOT ? resolve(env.BENCH_REPO_ROOT) : resolve(import.meta.dirname, "..", "..");
}

function currentCommit(repoRoot) {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

/** Load a suite's fixture. A non-JSON path (a directory of data, say) is
 * handed to the scorer as `fixturePath` only. */
function loadFixture(repoRoot, fixture) {
  if (typeof fixture !== "string" || fixture.length === 0) {
    return { fixture: null, fixturePath: null };
  }
  const fixturePath = resolve(repoRoot, fixture);
  if (!fixture.endsWith(".json") || !existsSync(fixturePath)) {
    return { fixture: null, fixturePath };
  }
  return { fixture: JSON.parse(readFileSync(fixturePath, "utf8")), fixturePath };
}

/**
 * Run one suite and return its result object.
 *
 * @param {{ config: any, repoRoot: string, baseline: any, host: any, commit: string|null, env: NodeJS.ProcessEnv, out: (line: string) => void }} input
 */
export async function runSuite({ config, repoRoot, baseline, host, commit, env, out }) {
  const startedAt = new Date();
  const started = Date.now();
  const common = {
    suite: config.suite,
    tier: config.tier,
    startedAt: startedAt.toISOString(),
    commit,
    host,
  };

  const requirements = checkRequires(config.requires, env);
  if (!requirements.met) {
    return buildResult({
      ...common,
      durationMs: Date.now() - started,
      metrics: config.metrics.map((metric) => ({
        id: metric.id,
        value: null,
        unit: metric.unit,
        ...(metric.displayUnit !== undefined ? { displayUnit: metric.displayUnit } : {}),
        ...(metric.reason !== undefined ? { reason: metric.reason } : {}),
        ...(metric.direction ? { direction: metric.direction } : {}),
        status: "skipped",
      })),
      status: "skipped",
      skipped: describeUnmet(requirements),
    });
  }

  const scorerPath = resolve(repoRoot, config.scorer);
  let output;
  try {
    const { fixture, fixturePath } = loadFixture(repoRoot, config.fixture);
    const scorer = await import(pathToFileURL(scorerPath).href);
    if (typeof scorer.run !== "function") {
      throw new Error(`${config.scorer} does not export run(ctx)`);
    }
    /**
     * The scorer contract. The first six keys are the shared contract every
     * suite author codes against; `suite`, `config`, `repoRoot`, `commit` and
     * `host` are additive conveniences.
     */
    const ctx = {
      suite: config.suite,
      config,
      fixture,
      fixturePath,
      env: resolveEnv(env),
      log: (...args) => out(`  [${config.suite}] ${args.join(" ")}`),
      now: () => new Date(),
      repoRoot,
      commit,
      host,
    };
    output = await scorer.run(ctx);
    if (!output || !Array.isArray(output.metrics)) {
      throw new Error("run(ctx) must resolve to { metrics: [...] }");
    }
  } catch (error) {
    const detail = error?.stack ? `${error.message}\n${error.stack}` : String(error?.message ?? error);
    const notRun = notRunReason(error);
    return buildResult({
      ...common,
      durationMs: Date.now() - started,
      metrics: [],
      status: "error",
      // The plain reason goes first: every reader quotes only the first line.
      error: notRun ? `${NOT_RUN_REASONS[notRun]}.\n${detail}` : detail,
      ...(notRun ? { notRun } : {}),
    });
  }

  const returned = new Map(output.metrics.map((metric) => [metric.id, metric]));
  const missing = config.metrics.filter((metric) => !returned.has(metric.id)).map((m) => m.id);
  const extra = output.metrics
    .map((metric) => metric.id)
    .filter((id) => !config.metrics.some((metric) => metric.id === id));
  for (const id of extra) {
    out(`  [${config.suite}] warning: metric "${id}" is not declared in the config and was dropped`);
  }
  if (missing.length > 0) {
    return buildResult({
      ...common,
      durationMs: Date.now() - started,
      metrics: [],
      status: "error",
      error:
        `the scorer returned no value for declared metric(s): ${missing.join(", ")} — ` +
        "a declared metric that never reports would otherwise pass silently",
    });
  }

  const metrics = config.metrics.map((metric) => {
    const measured = returned.get(metric.id);
    const committed = baselineValue(baseline, config.suite, metric.id);
    // A scorer that skipped itself returns a placeholder (0, or null), not a
    // measurement. Dropping it makes status.mjs call the metric `skipped`, and
    // no reader can show it or write it into the baseline as the number the
    // next real run is held to.
    const value = isSelfSkipped(measured) ? null : (measured.value ?? null);
    return {
      id: metric.id,
      value,
      unit: metric.unit,
      // `displayUnit` and `reason` are the config's words; the runner carries
      // them through untouched for the dashboard and never interprets them.
      ...(metric.displayUnit !== undefined ? { displayUnit: metric.displayUnit } : {}),
      ...(metric.reason !== undefined ? { reason: metric.reason } : {}),
      ...(metric.direction ? { direction: metric.direction } : {}),
      n: measured.n ?? null,
      floor: metric.floor ?? null,
      tolerance: metric.tolerance ?? null,
      ...(metric.exact !== undefined ? { exact: metric.exact } : {}),
      baseline: committed,
      status: metricStatus(metric, value, committed),
      ...(measured.details !== undefined ? { details: measured.details } : {}),
    };
  });

  const measuredNothing = measuredNothingError(config.tier, metrics);
  if (measuredNothing) {
    return buildResult({
      ...common,
      durationMs: Date.now() - started,
      provider: output.provider ?? null,
      model: output.model ?? null,
      metrics: [],
      status: "error",
      error: measuredNothing,
    });
  }

  return buildResult({
    ...common,
    durationMs: Date.now() - started,
    provider: output.provider ?? null,
    model: output.model ?? null,
    metrics,
    // buildResult folds the metrics, so an all-skipped suite is already
    // `skipped`; this only says why, the way an unmet `requires` does.
    ...selfSkipNote(metrics),
  });
}

/**
 * True when the scorer declared this metric skipped. Only the boolean counts:
 * anything else under `details.skipped` is the scorer's evidence, not a
 * declaration, and the metric is judged as usual.
 */
function isSelfSkipped(metric) {
  return metric.details?.skipped === true;
}

/** The scorer's own reasons, when it skipped every metric it was asked for. */
function selfSkipNote(metrics) {
  if (metrics.length === 0 || !metrics.every(isSelfSkipped)) return {};
  const reasons = [
    ...new Set(metrics.map((metric) => metric.details.reason).filter((reason) => typeof reason === "string")),
  ];
  return { skipped: reasons.join("; ") || "the scorer skipped every metric" };
}

/**
 * Why a gate- or nightly-tier run measured nothing, or null when it measured
 * something. On those tiers a broken measurement must be an error, because it
 * would otherwise pass every floor while the suite reports green.
 *
 * - A null value from a scorer that actually RAN is a broken measurement,
 *   unless the scorer declared the skip itself (details.skipped === true).
 * - Zero samples is the same thing with a number on it (issue #220):
 *   sage-latency's provider failed every call, and p95 = 0 ms over no samples
 *   passed its 6000 ms floor every night.
 *
 * Both rules are for a scorer that tried and got nothing. One that says
 * plainly it did not try is reporting a skip, and its metric is `skipped`.
 *
 * `status.mjs` stays untouched: it answers about one metric, and this is a
 * fact about the run.
 */
function measuredNothingError(tier, metrics) {
  if (!["gate", "nightly"].includes(tier)) return null;
  const nulled = metrics
    .filter((metric) => metric.value === null && !isSelfSkipped(metric))
    .map((metric) => metric.id);
  if (nulled.length > 0) {
    return (
      `the scorer ran but returned no value for ${tier}-tier metric(s): ${nulled.join(", ")} — ` +
      "a null on a floored metric would pass every floor while measuring nothing"
    );
  }
  const unsampled = metrics
    .filter((metric) => metric.floor !== null && metric.n === 0 && !isSelfSkipped(metric))
    .map((metric) => metric.id);
  if (unsampled.length > 0) {
    // The error result carries no metrics, so every value rides in the
    // message, sampled or not: nudge-sweep's blocked-sweep count has its own
    // sample and is the one number that says why the others have none. One
    // line, because the nightly regression issue quotes only the first.
    const reported = metrics.map((metric) => `${metric.id}=${metric.value} (n=${metric.n})`);
    return (
      `the scorer ran but measured zero samples for ${tier}-tier metric(s): ${unsampled.join(", ")} — ` +
      "a value over no samples would pass its floor while measuring nothing. " +
      `Every value it reported: ${reported.join(", ")}`
    );
  }
  return null;
}

/**
 * Write one result file, refusing to write anything the schema rejects.
 *
 * Every string in the result is redacted first, not only the fields a scorer
 * is expected to fill. A scorer is handed live connection strings through
 * `ctx.env`, and `throw new Error(\`connect failed:
 * ${ctx.env.prodReadonlyUrl}\`)` is the natural thing to write; it can as
 * easily land in `provider`, `model` or a metric's `reason`. The result file
 * is then committed to main, uploaded as an artifact, printed in a step
 * summary and quoted into a public issue. Redaction happens BEFORE schema
 * validation so nothing unredacted is ever held in the object that gets
 * written.
 *
 * Returns the redacted copy; the caller prints and compares that copy, so
 * `--json` output is redacted too.
 */
function writeResult(repoRoot, result, out) {
  const redacted = redactDeep(result);

  const errors = validateResult(redacted);
  if (errors.length > 0) {
    throw new Error(
      `result for "${redacted.suite}" does not match config/benchmarks/result.schema.json:\n  ` +
        errors.join("\n  ")
    );
  }
  const path = join(resolve(repoRoot, BENCH_LATEST_DIR), `${redacted.suite}.json`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(redacted, null, 2)}\n`);
  out(`  wrote ${join(BENCH_LATEST_DIR, `${redacted.suite}.json`)}`);
  return redacted;
}

/**
 * Rewrite the baseline rows for the suites just measured. Refused without a
 * reason by the caller — the reason is what makes a moved floor auditable.
 */
function updateBaseline({ repoRoot, results, baseline, reason, out }) {
  const next = { ...baseline };
  for (const result of results) {
    if (result.status === "skipped" || result.status === "error") {
      out(`  baseline: skipping ${result.suite} (${result.status})`);
      continue;
    }
    const rows = { ...(next[result.suite] ?? {}) };
    for (const metric of result.metrics) {
      if (metric.value === null) continue;
      rows[metric.id] = {
        value: metric.value,
        commit: result.commit,
        measuredAt: result.startedAt,
        provider: result.provider,
        model: result.model,
        host: hostFingerprint(result.host),
        reason,
      };
    }
    next[result.suite] = rows;
  }
  const path = resolve(repoRoot, BASELINE_PATH);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(sortSuiteKeys(next), null, 2)}\n`);
  out(`  wrote ${BASELINE_PATH}`);
}

/**
 * Suite names in codepoint order (never localeCompare — the file is read on
 * every machine) so the file has one canonical shape and a diff shows only
 * what moved. Deliberately shallow: everything BELOW a suite name is written
 * back exactly as it was parsed, so updating one suite leaves every other
 * suite's rows byte-identical. A deep re-sort would rewrite rows nobody
 * measured, and a baseline diff must only ever show numbers that actually
 * changed.
 */
function sortSuiteKeys(baseline) {
  return Object.fromEntries(
    Object.keys(baseline)
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
      .map((key) => [key, baseline[key]])
  );
}

function printResultsTable(results, out) {
  const rows = [];
  for (const result of results) {
    if (result.metrics.length === 0) {
      rows.push({
        suite: result.suite,
        tier: result.tier,
        metric: "—",
        unit: null,
        value: null,
        baseline: null,
        floor: null,
        status: result.status,
        note: result.error ? result.error.split("\n")[0] : (result.skipped ?? ""),
        notRun: notRunReason(result),
      });
      continue;
    }
    for (const metric of result.metrics) {
      rows.push({
        suite: result.suite,
        tier: result.tier,
        metric: metric.id,
        unit: metric.unit,
        value: metric.value,
        baseline: metric.baseline ?? null,
        floor: metric.floor ?? null,
        status: metric.status,
        note: result.status === "skipped" ? (result.skipped ?? "") : "",
      });
    }
  }
  out(formatTable(rows));
}

async function main() {
  const { flags, unknown } = parseArgs(process.argv.slice(2));
  const jsonMode = flags.json === true;
  // With --json, stdout carries only JSON; everything human goes to stderr.
  const out = (line) => (jsonMode ? console.error(line) : console.log(line));

  if (flags.help) {
    console.log(USAGE);
    process.exit(0);
  }
  if (unknown.length > 0) {
    console.error(`bench: unknown argument(s): ${unknown.join(", ")}\n${USAGE}`);
    process.exit(2);
  }

  const repoRoot = repoRootFromEnv();
  const { suites, errors } = discoverSuites({ repoRoot });
  if (errors.length > 0) {
    console.error("bench: benchmark configuration errors:");
    for (const error of errors) console.error(`  ${error}`);
    process.exit(2);
  }

  if (flags.list === true) {
    const rows = suites.map((suite) => {
      const check = checkRequires(suite.config.requires, process.env);
      return [
        suite.config.suite,
        suite.config.tier ?? "—",
        (suite.config.requires ?? []).join(",") || "—",
        check.met ? "ready" : "skipped",
        suite.config.title ?? "",
      ];
    });
    const headers = ["SUITE", "TIER", "REQUIRES", "STATE", "TITLE"];
    const widths = headers.map((header, index) =>
      Math.max(header.length, ...rows.map((cells) => cells[index].length))
    );
    const line = (cells) => cells.map((cell, i) => cell.padEnd(widths[i])).join("  ").trimEnd();
    console.log(line(headers));
    console.log(line(widths.map((width) => "-".repeat(width))));
    for (const row of rows) console.log(line(row));
    process.exit(0);
  }

  // --- selection ---------------------------------------------------------
  let selected;
  if (Array.isArray(flags.suite)) {
    // `--suite=a --suite=b`, `--suite=a,b`, and any mix of the two. Order is
    // the order given, and duplicates are dropped so a repeated name does not
    // run (and overwrite its own result) twice.
    const names = [];
    for (const value of flags.suite) {
      if (typeof value !== "string") continue;
      for (const name of value.split(",").map((part) => part.trim()).filter(Boolean)) {
        if (!names.includes(name)) names.push(name);
      }
    }
    selected = [];
    for (const name of names) {
      const match = suites.find((suite) => suite.config.suite === name);
      if (!match) {
        console.error(
          `bench: no suite named "${name}" — expected config/benchmarks/${name}.json ` +
            "(run with --list to see what exists)"
        );
        process.exit(2);
      }
      selected.push(match);
    }
  } else if (typeof flags.tier === "string") {
    if (!TIERS.includes(flags.tier)) {
      console.error(`bench: unknown tier "${flags.tier}" (expected ${TIERS.join(", ")})`);
      process.exit(2);
    }
    selected = suites.filter((suite) => suite.config.tier === flags.tier);
  } else {
    console.error(`bench: pass --suite=<name> or --tier=<tier>.\n${USAGE}`);
    process.exit(2);
  }

  if (flags["update-baseline"] === true && typeof flags.reason !== "string") {
    console.error(
      "bench: --update-baseline needs --reason=\"…\". A baseline that moves without a recorded " +
        "reason is how a floor quietly stops meaning anything (design §6)."
    );
    process.exit(2);
  }

  let baseline;
  try {
    baseline = loadBaseline(repoRoot);
  } catch (error) {
    console.error(`bench: ${error.message}`);
    process.exit(2);
  }

  // --- per-suite config validation ---------------------------------------
  const configErrors = [];
  for (const suite of selected) {
    const { errors: suiteErrors } = validateSuiteConfig(suite.config, {
      path: suite.path,
      repoRoot,
      baseline,
    });
    for (const error of suiteErrors) configErrors.push(`${suite.path}: ${error}`);
  }
  if (configErrors.length > 0) {
    console.error("bench: benchmark configuration errors:");
    for (const error of configErrors) console.error(`  ${error}`);
    console.error("  (npm run bench:validate lists every suite's problems at once)");
    process.exit(2);
  }

  if (selected.length === 0) {
    out(`bench: no suites matched ${flags.tier ? `tier "${flags.tier}"` : "the selection"}.`);
    if (jsonMode) console.log("[]");
    process.exit(0);
  }

  // --- run ---------------------------------------------------------------
  const env = resolveEnv(process.env);
  const host = await withOllama(describeHost(), env.ollamaHost);
  const commit = currentCommit(repoRoot);

  const results = [];
  for (const suite of selected) {
    out(`bench: ${suite.config.suite} (${suite.config.tier})`);
    const result = await runSuite({
      config: suite.config,
      repoRoot,
      baseline,
      host,
      commit,
      env: process.env,
      out,
    });
    try {
      results.push(writeResult(repoRoot, result, out));
    } catch (error) {
      console.error(`bench: ${error.message}`);
      process.exit(2);
    }
  }

  out("");
  printResultsTable(results, out);

  if (flags["update-baseline"] === true) {
    updateBaseline({ repoRoot, results, baseline, reason: flags.reason, out });
  }

  if (jsonMode) console.log(JSON.stringify(results, null, 2));

  if (flags.compare !== true) process.exit(0);

  const { failures } = compareResults({ results, baseline });
  if (failures.length > 0) {
    out("");
    for (const failure of failures) out(failureLine(failure));
  }
  process.exit(compareExitCode(failures));
}

if (isMainModule(import.meta.url)) {
  await main();
}
