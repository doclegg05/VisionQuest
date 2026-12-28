import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { readSourceText } from "./source-file.test-support";

import { DEFAULT_GEMINI_MODEL } from "./gemini";

/**
 * Issue #220: from 2026-10-07 the repo's GEMINI_API_KEY Actions secret held a
 * revoked key. The secret was not blank, so every Gemini-backed nightly suite
 * ran and failed every call: explain-faithfulness errored, sage-grounding and
 * sage-readability read pass_rate 0, and sage-latency passed on zero samples.
 * The model suites now reach production's model through OpenRouter, the same
 * route the Sage Evals workflow takes (src/lib/ci-sage-evals-openrouter.test.ts).
 *
 * A workflow has no unit under test, so this file is the acceptance test: it
 * reads .github/workflows/benchmarks.yml and the suite configs as text.
 */

/** The workflow without its comment lines, so prose about a key never counts as mapping it. */
const WORKFLOW = readSourceText(path.resolve(".github/workflows/benchmarks.yml"))
  .split("\n")
  .filter((line) => !line.trimStart().startsWith("#"))
  .join("\n");
const OPENROUTER_SECRET = "OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}";

const benchmarksJob = WORKFLOW.slice(WORKFLOW.indexOf("\n  benchmarks:\n"), WORKFLOW.indexOf("\n  commit-results:\n"));
const jobHeader = benchmarksJob.slice(0, benchmarksJob.indexOf("\n    steps:\n"));
const steps = benchmarksJob.split(/\n(?= {6}- )/).filter((part) => part.startsWith("      - "));
const stepName = (step: string) => step.match(/- name: ([^\n]*)/)?.[1] ?? step.slice(0, 60);
const suiteSteps = steps.filter((step) => /npm run bench -- /.test(step));
const modelSteps = suiteSteps.filter((step) => step.includes(OPENROUTER_SECRET));
const findStep = (name: string) => steps.find((step) => stepName(step) === name) ?? "";

type SuiteConfig = { suite: string; tier: string; requires?: string[] };
const SUITES: SuiteConfig[] = readdirSync(path.resolve("config/benchmarks"))
  .filter((name) => name.endsWith(".json") && name !== "result.schema.json")
  .map((name) => JSON.parse(readFileSync(path.resolve("config/benchmarks", name), "utf8")) as SuiteConfig)
  .filter((config) => typeof config.suite === "string");

function suitesRequiring(requirement: string, tiers: string[]): string[] {
  return SUITES.filter((config) => tiers.includes(config.tier) && (config.requires ?? []).includes(requirement))
    .map((config) => config.suite)
    .sort();
}

describe("Benchmarks workflow: model suites go through OpenRouter", () => {
  it("finds the three steps that run suites, two of them with the OpenRouter key", () => {
    assert.deepEqual(suiteSteps.map(stepName), [
      "Nightly-tier benchmarks",
      "Nightly-tier model benchmarks",
      "Watch-tier benchmarks",
    ]);
    assert.deepEqual(modelSteps.map(stepName), ["Nightly-tier model benchmarks", "Watch-tier benchmarks"]);
  });

  it("maps the OpenRouter key on those two steps and nowhere else in the file", () => {
    for (const step of modelSteps) {
      assert.ok(step.includes(`          ${OPENROUTER_SECRET}`), `"${stepName(step)}" must map OPENROUTER_API_KEY in its own env`);
    }
    assert.equal(WORKFLOW.split(OPENROUTER_SECRET).length - 1, modelSteps.length, "one mapping per model step");
    // Each mapping names the key twice (variable and secret); any other mention is a mapping elsewhere.
    assert.equal(WORKFLOW.split("OPENROUTER_API_KEY").length - 1, 2 * modelSteps.length, "no mapping outside the model steps");
  });

  it("keeps the production read-only URL out of every process that holds the OpenRouter key", () => {
    // scripts/lib/sage-eval-provider.mjs refuses --provider=openrouter while any
    // non-local database URL, BENCH_PROD_READONLY_URL included, is in the
    // environment: OpenRouter gets synthetic data only.
    assert.doesNotMatch(jobHeader, /BENCH_PROD_READONLY_URL/, "not at job level");
    const withProdUrl = steps.filter((step) => /BENCH_PROD_READONLY_URL/.test(step)).map(stepName);
    assert.deepEqual(withProdUrl, ["Nightly-tier benchmarks"]);
  });

  it("runs every nightly OpenRouter suite in the model step, after the tier step", () => {
    // The tier step has no OpenRouter key, so it writes `skipped` for these
    // suites; the model step must run after it to write their real results.
    const step = findStep("Nightly-tier model benchmarks");
    const listed = (step.match(/--suite=([a-z0-9,-]+)/)?.[1] ?? "").split(",").filter(Boolean).sort();
    assert.deepEqual(listed, suitesRequiring("openrouter", ["nightly"]));
    assert.match(step, /--compare/);
    assert.ok(steps.indexOf(step) > steps.indexOf(findStep("Nightly-tier benchmarks")));
    assert.match(step, /^ {8}id: nightly_models$/m);
  });

  it("files the regression issue and fails the run when either nightly step fails", () => {
    for (const name of ["Open or update the regression issue", "Fail the run when a nightly benchmark regressed"]) {
      const condition = findStep(name).match(/^ {8}if: (.+)$/m)?.[1] ?? "";
      assert.match(condition, /steps\.nightly\.outcome == 'failure'/, name);
      assert.match(condition, /steps\.nightly_models\.outcome == 'failure'/, name);
    }
  });

  it("maps no Gemini key anywhere", () => {
    assert.doesNotMatch(WORKFLOW, /GEMINI_API_KEY/);
  });

  it("measures production's model", () => {
    const model = jobHeader.match(/^ {6}OPENROUTER_MODEL: (\S+)$/m)?.[1];
    assert.equal(model, `google/${DEFAULT_GEMINI_MODEL}`);
  });
});

describe("Benchmark suite configs: which model each scheduled suite needs", () => {
  const scheduled = ["gate", "nightly", "watch"];

  it("runs the Sage model suites through OpenRouter", () => {
    assert.deepEqual(suitesRequiring("openrouter", scheduled), [
      "explain-faithfulness",
      "sage-career",
      "sage-grounding",
      "sage-readability",
    ]);
  });

  it("leaves only sage-latency on Gemini, where it reports skipped", () => {
    // Its floor is production's direct-to-Google p95 bar (config/sage-slo.json),
    // and a round trip through OpenRouter is a different measurement. With no
    // Gemini key mapped it reports skipped until a key is restored.
    assert.deepEqual(suitesRequiring("gemini", scheduled), ["sage-latency"]);
  });
});

/** A step's block scalar (`run: |` or `script: |`) with its indentation removed, as the runner sees it. */
function blockOf(step: string, key: "run" | "script"): string {
  const lines = step.split("\n");
  const start = lines.findIndex((line) => line.trim() === `${key}: |`);
  assert.notEqual(start, -1, `"${stepName(step)}" has a ${key} block`);
  const indent = lines[start].search(/\S/) + 2;
  const body = lines.slice(start + 1);
  const end = body.findIndex((line) => line.trim() !== "" && line.search(/\S/) < indent);
  return (end === -1 ? body : body.slice(0, end)).map((line) => line.slice(indent)).join("\n");
}

/**
 * Issue #339: OpenRouter ran out of credit and the nightly filed it as a
 * regression, six nights running. These run the workflow's own shell and
 * script blocks, because the fix is only real if the exit code gets from the
 * suite step to the report and the report's words get to the red run.
 */
describe("Benchmarks workflow: a night that could not reach the AI model is not called a regression", () => {
  function inTempDir(check: (dir: string) => void): void {
    const dir = mkdtempSync(path.join(tmpdir(), "vq-nightly-"));
    try {
      check(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // Windows' system bash.exe can be a WSL launcher. Git Bash can see the
  // same temporary files as Node, including the stub npm used below.
  const gitBash = path.join(process.env.ProgramFiles ?? "C:/Program Files", "Git/bin/bash.exe");
  const shell = process.platform === "win32" && existsSync(gitBash) ? gitBash : "bash";
  const bash = (script: string, env: Record<string, string>, cwd?: string) =>
    spawnSync(shell, ["-e", "-c", script], { cwd, encoding: "utf8", env: { ...process.env, ...env } });

  it("records each nightly step's exit code, and still fails the step", () => {
    for (const name of ["Nightly-tier benchmarks", "Nightly-tier model benchmarks"]) {
      for (const code of [0, 1, 3]) {
        inTempDir((dir) => {
          const npm = path.join(dir, "npm");
          writeFileSync(npm, `#!/bin/sh\nexit ${code}\n`);
          chmodSync(npm, 0o755);
          const output = path.join(dir, "output");
          const script = blockOf(findStep(name), "run");
          const run = bash('export PATH="$PWD:$PATH"\n' + script, { GITHUB_OUTPUT: "output" }, dir);
          assert.equal(run.status, code, `${name} exits ${code}`);
          assert.equal(readFileSync(output, "utf8"), `exit_code=${code}\n`, name);
        });
      }
    }
  });

  it("ends the red run with the report's own words, and says so when there are none", () => {
    const script = blockOf(findStep("Fail the run when a nightly benchmark regressed"), "run");
    const told = bash(script, { VERDICT: "The AI tests did not run." });
    assert.deepEqual([told.status, told.stdout], [1, "::error::The AI tests did not run.\n"]);
    const untold = bash(script, { VERDICT: "" });
    assert.equal(untold.status, 1);
    assert.match(untold.stdout, /^::error::.*Check the run log/);
    assert.match(findStep("Fail the run when a nightly benchmark regressed"), /VERDICT: \$\{\{ steps\.report\.outputs\.verdict \}\}/);
  });

  /** Runs the issue step's script with a fake GitHub, over these result files. */
  async function runReport(results: Record<string, unknown>[], exits: [string, string], openIssues: { number: number; title: string }[] = []) {
    const step = findStep("Open or update the regression issue");
    assert.match(step, /^ {8}id: report$/m);
    assert.match(step, /NIGHTLY_EXIT: \$\{\{ steps\.nightly\.outputs\.exit_code \}\}/);
    assert.match(step, /MODELS_EXIT: \$\{\{ steps\.nightly_models\.outputs\.exit_code \}\}/);

    const calls: string[] = [];
    const outputs: Record<string, string> = {};
    const record = (name: string) => async (args: { title?: string; issue_number?: number; body?: string }) => {
      calls.push(`${name} ${args.title ?? `#${args.issue_number}`}`);
    };
    const github = {
      rest: {
        issues: {
          listForRepo: async () => ({ data: openIssues }),
          create: record("create"),
          update: record("update"),
          createComment: record("comment"),
        },
      },
    };
    const context = { serverUrl: "https://github.test", repo: { owner: "o", repo: "r" }, runId: 7, sha: "abc1234" };
    const core = { setOutput: (name: string, value: string) => void (outputs[name] = value), warning: () => undefined };

    const root = mkdtempSync(path.join(tmpdir(), "vq-nightly-"));
    const cwd = process.cwd();
    const savedEnv = { NIGHTLY_EXIT: process.env.NIGHTLY_EXIT, MODELS_EXIT: process.env.MODELS_EXIT };
    try {
      symlinkSync(path.join(cwd, "scripts"), path.join(root, "scripts"), process.platform === "win32" ? "junction" : "dir");
      const latest = path.join(root, "reports/benchmarks/latest");
      mkdirSync(latest, { recursive: true });
      for (const result of results) writeFileSync(path.join(latest, `${result.suite}.json`), JSON.stringify(result));
      process.chdir(root);
      [process.env.NIGHTLY_EXIT, process.env.MODELS_EXIT] = exits;
      // The same way actions/github-script runs it: an async function body.
      const AsyncFunction = Object.getPrototypeOf(async () => undefined).constructor;
      await new AsyncFunction("github", "context", "core", "require", blockOf(step, "script"))(
        github, context, core, createRequire(import.meta.url),
      );
    } finally {
      process.chdir(cwd);
      for (const [name, value] of Object.entries(savedEnv)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
      rmSync(root, { recursive: true, force: true });
    }
    return { calls, verdict: outputs.verdict };
  }

  const outOfCredit = { suite: "sage-grounding", tier: "nightly", status: "error", notRun: "credits", error: "Did not run.", metrics: [] };
  const breached = { suite: "rls", tier: "nightly", status: "fail", metrics: [{ id: "covered", value: 0, floor: 1, status: "fail" }] };
  const openRegression = [{ number: 339, title: "Benchmark regression" }];

  it("leaves the issues alone when the only failures did not run", async () => {
    const { calls, verdict } = await runReport([outOfCredit], ["0", "3"], openRegression);
    assert.deepEqual(calls, []);
    assert.match(verdict, /did not run.*out of credit.*sage-grounding/);
  });

  it("opens the issue for a real breach, or updates the open one", async () => {
    assert.deepEqual((await runReport([breached], ["1", "0"])).calls, ["create Benchmark regression"]);
    assert.deepEqual((await runReport([breached, outOfCredit], ["1", "3"], openRegression)).calls, ["update #339", "comment #339"]);
  });

  it("opens the issue when a step died before it could record a result", async () => {
    assert.deepEqual((await runReport([], ["", "0"])).calls, ["create Benchmark regression"]);
  });
});

/**
 * MON3: Render deploys `main` on every commit, and the nightly results merge
 * from commit-results is a commit on `main`. Render skips an auto-deploy when
 * the commit message carries one of its skip phrases
 * (https://render.com/docs/deploys#skipping-an-auto-deploy). `[skip ci]` is
 * GitHub's phrase and Render does not list it. The merge is a squash, so the
 * merge commit's message is the `commit_title` passed to pulls.merge.
 */
const RENDER_SKIP = /\[(?:skip (?:render|deploy|cd)|(?:render|deploy|cd) skip)\]/gi;
const HAS_RENDER_SKIP = new RegExp(RENDER_SKIP.source, "i");
const RAW_WORKFLOW = readSourceText(path.resolve(".github/workflows/benchmarks.yml"));
const commitResultsJob = WORKFLOW.slice(WORKFLOW.indexOf("\n  commit-results:\n"), WORKFLOW.indexOf("\n  monitor:\n"));

/** The string a `commit_title:` argument resolves to: a literal, or a `const` declared in the same job. */
function resolveCommitTitle(job: string): string {
  const arg = job.match(/\n\s*commit_title: ([^,\n]+),?\n/)?.[1]?.trim() ?? "";
  const literal = arg.match(/^"([^"]*)"$/)?.[1];
  if (literal !== undefined) return literal;
  return job.match(new RegExp(`const ${arg} = "([^"]*)";`))?.[1] ?? "";
}

describe("Benchmarks workflow: the nightly results merge does not redeploy Render (MON3)", () => {
  it("squash-merges, so commit_title becomes the merge commit's first line", () => {
    assert.match(commitResultsJob, /merge_method: "squash",/);
    assert.equal((commitResultsJob.match(/pulls\.merge\(/g) ?? []).length, 1, "one merge call");
  });

  it("puts one Render skip phrase in the merge commit title, beside [skip ci]", () => {
    const commitTitle = resolveCommitTitle(commitResultsJob);
    assert.ok(commitTitle.startsWith("chore(bench): nightly benchmark results"), `commit_title resolved to "${commitTitle}"`);
    assert.deepEqual(commitTitle.match(RENDER_SKIP), ["[skip render]"]);
    assert.ok(commitTitle.includes("[skip ci]"), "keep [skip ci] so the merge does not start the CI workflow");
  });

  it("uses a Render skip phrase nowhere else in any workflow, so no other merge skips a deploy", () => {
    const dir = path.resolve(".github/workflows");
    const hits = readdirSync(dir)
      .filter((name) => /\.ya?ml$/.test(name))
      .flatMap((name) =>
        readSourceText(path.join(dir, name))
          .split("\n")
          .filter((line) => HAS_RENDER_SKIP.test(line))
          .map((line) => `${name}: ${line.trim()}`)
      );
    assert.equal(hits.length, 1, `expected one line, got:\n${hits.join("\n")}`);
    assert.match(hits[0], /^benchmarks\.yml: const mergeTitle = "/);
    assert.doesNotMatch(RAW_WORKFLOW.split("const mergeTitle")[0], HAS_RENDER_SKIP, "not in the branch commit or the PR title");
  });
});

describe("render.yaml: the build filter ignores only the nightly results (MON3)", () => {
  const RENDER_YAML = readSourceText(path.resolve("render.yaml"));

  it("declares one buildFilter whose only entry ignores reports/benchmarks/latest/**", () => {
    const blocks = RENDER_YAML.split("\n").filter((line) => /^\s*buildFilter:\s*$/.test(line));
    assert.equal(blocks.length, 1, "one buildFilter");
    const filter = RENDER_YAML.slice(RENDER_YAML.indexOf("buildFilter:")).split("\n").slice(1);
    const body = filter.slice(0, filter.findIndex((line) => /^ {4}[a-zA-Z]/.test(line)));
    const entries = body.map((line) => line.replace(/#.*$/, "").trim()).filter(Boolean);
    assert.deepEqual(entries, ["ignoredPaths:", '- "reports/benchmarks/latest/**"']);
  });
});
