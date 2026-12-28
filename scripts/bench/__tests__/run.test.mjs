// End-to-end tests for the runner CLI, driven against a throwaway repo root
// (BENCH_REPO_ROOT) so no test ever writes into the real reports/ tree.
//
// The exit-code table under test (contract "CLI"):
//   0  pass / watch / skipped, and any failure outside --compare
//   1  a gate- or nightly-tier fail or error, with --compare
//   2  a config or usage error
//   3  with --compare, the only failures are suites that could not reach a model
import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const HERE = dirname(fileURLToPath(import.meta.url));
const RUN = join(HERE, "..", "run.mjs");
const COMPARE = join(HERE, "..", "compare.mjs");

function makeRepo() {
  const root = mkdtempSync(join(tmpdir(), "bench-run-"));
  mkdirSync(join(root, "config", "benchmarks", "fixtures"), { recursive: true });
  mkdirSync(join(root, "scripts", "bench", "suites"), { recursive: true });
  mkdirSync(join(root, "reports", "benchmarks", "latest"), { recursive: true });
  writeFileSync(join(root, "reports", "benchmarks", "baseline.json"), "{}\n");
  return root;
}

function addSuite(root, name, { tier = "gate", metrics, scorer, fixture = [1, 2, 3], requires = [] }) {
  writeFileSync(
    join(root, "config", "benchmarks", "fixtures", `${name}.json`),
    JSON.stringify(fixture)
  );
  writeFileSync(join(root, "scripts", "bench", "suites", `${name}.mjs`), scorer);
  writeFileSync(
    join(root, "config", "benchmarks", `${name}.json`),
    JSON.stringify(
      {
        suite: name,
        title: `${name} suite`,
        area: "example",
        tier,
        scorer: `scripts/bench/suites/${name}.mjs`,
        fixture: `config/benchmarks/fixtures/${name}.json`,
        requires,
        metrics,
      },
      null,
      2
    )
  );
}

function bench(root, args, extraEnv = {}) {
  return spawnSync(process.execPath, [RUN, ...args], {
    encoding: "utf8",
    env: { ...process.env, BENCH_REPO_ROOT: root, ...extraEnv },
  });
}

function readResult(root, name) {
  return JSON.parse(readFileSync(join(root, "reports", "benchmarks", "latest", `${name}.json`), "utf8"));
}

function readBaseline(root) {
  return JSON.parse(readFileSync(join(root, "reports", "benchmarks", "baseline.json"), "utf8"));
}

const passingScorer = `
export async function run(ctx) {
  if (!Array.isArray(ctx.fixture)) throw new Error("fixture not loaded");
  return { metrics: [{ id: "accuracy", value: 1, n: ctx.fixture.length }] };
}
`;

const failingScorer = `
export async function run() {
  return { metrics: [{ id: "accuracy", value: 0.1, n: 10 }] };
}
`;

const throwingScorer = `
export async function run() {
  throw new Error("scorer exploded");
}
`;

const metrics = [{ id: "accuracy", unit: "ratio", direction: "higher", floor: 0.9, tolerance: 0.02 }];

test("--list prints the discovered suites and exits 0", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", { metrics, scorer: passingScorer });
    const out = bench(root, ["--list"]);
    assert.equal(out.status, 0, out.stderr);
    assert.match(out.stdout, /demo/);
    assert.match(out.stdout, /gate/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a passing suite exits 0 and writes a result file with the ctx-driven metric", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", { metrics, scorer: passingScorer });
    const out = bench(root, ["--suite=demo", "--compare"]);
    assert.equal(out.status, 0, out.stderr);
    const result = readResult(root, "demo");
    assert.equal(result.suite, "demo");
    assert.equal(result.status, "pass");
    assert.equal(result.metrics[0].value, 1);
    assert.equal(result.metrics[0].n, 3, "ctx.fixture was parsed and handed to the scorer");
    assert.equal(result.metrics[0].unit, "ratio");
    assert.equal(result.metrics[0].floor, 0.9);
    assert.ok(typeof result.durationMs === "number");
    assert.ok(result.host && typeof result.host.node === "string");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a gate suite under its floor fails the run with --compare and passes without it", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", { metrics, scorer: failingScorer });
    const compared = bench(root, ["--suite=demo", "--compare"]);
    assert.equal(compared.status, 1, compared.stdout + compared.stderr);
    assert.equal(readResult(root, "demo").status, "fail");
    const uncompared = bench(root, ["--suite=demo"]);
    assert.equal(uncompared.status, 0, "without --compare the runner only measures");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a watch-tier suite under its floor reports fail but never fails the run", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", { tier: "watch", metrics, scorer: failingScorer });
    const out = bench(root, ["--suite=demo", "--compare"]);
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.equal(readResult(root, "demo").status, "fail");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a nightly-tier suite under its floor does fail the run with --compare", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", { tier: "nightly", metrics, scorer: failingScorer });
    assert.equal(bench(root, ["--suite=demo", "--compare"]).status, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("unmet requires mark the suite skipped and exit 0", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", { metrics, scorer: failingScorer, requires: ["gemini"] });
    const out = bench(root, ["--suite=demo", "--compare"], { GEMINI_API_KEY: "" });
    assert.equal(out.status, 0, out.stdout + out.stderr);
    const result = readResult(root, "demo");
    assert.equal(result.status, "skipped");
    assert.match(result.skipped, /GEMINI_API_KEY/);
    assert.equal(result.metrics[0].status, "skipped");
    assert.equal(result.metrics[0].value, null);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a scorer that throws records status error and fails the run with --compare", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", { metrics, scorer: throwingScorer });
    const out = bench(root, ["--suite=demo", "--compare"]);
    assert.equal(out.status, 1);
    const result = readResult(root, "demo");
    assert.equal(result.status, "error");
    assert.match(result.error, /scorer exploded/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// Issue #339: the model account ran out of credit and the nightly called it a
// regression. A suite that could not reach its model has its own exit code.
const notRunScorer = `
export async function run() {
  throw Object.assign(new Error("402 from the provider"), { notRun: "credits" });
}
`;

test("a suite that could not reach its model exits 3 with --compare, and says it did not run", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", { tier: "nightly", metrics, scorer: notRunScorer });
    const out = bench(root, ["--suite=demo", "--compare"]);
    assert.equal(out.status, 3, out.stdout + out.stderr);
    assert.match(out.stdout, /^NOT RUN demo \(nightly\): .*out of credit/m);
    assert.doesNotMatch(out.stdout, /^FAIL|against floor/m);

    const result = readResult(root, "demo");
    assert.equal(result.status, "error", "never skipped: a skip would turn the night green");
    assert.equal(result.notRun, "credits");
    assert.match(result.error, /402 from the provider/);

    const compared = spawnSync(process.execPath, [COMPARE], { encoding: "utf8", env: { ...process.env, BENCH_REPO_ROOT: root } });
    assert.equal(compared.status, 3, "bench:compare agrees");
    assert.equal(bench(root, ["--suite=demo"]).status, 0, "without --compare the runner only measures");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a floor breach beside a suite that did not run still exits 1", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", { tier: "nightly", metrics, scorer: notRunScorer });
    addSuite(root, "slipped", { tier: "nightly", metrics, scorer: failingScorer });
    const out = bench(root, ["--tier=nightly", "--compare"]);
    assert.equal(out.status, 1, out.stdout + out.stderr);
    assert.match(out.stdout, /^NOT RUN demo/m);
    assert.match(out.stdout, /^FAIL slipped\.accuracy/m);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a reason the runner does not know is an ordinary broken scorer", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", { metrics, scorer: notRunScorer.replace("credits", "tired") });
    assert.equal(bench(root, ["--suite=demo", "--compare"]).status, 1);
    assert.equal("notRun" in readResult(root, "demo"), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a configured metric the scorer never returned is an error, not a silent pass", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", {
      metrics: [
        ...metrics,
        { id: "coverage", unit: "ratio", direction: "higher", floor: 0.6 },
      ],
      scorer: passingScorer,
    });
    const out = bench(root, ["--suite=demo", "--compare"]);
    assert.equal(out.status, 1, out.stdout + out.stderr);
    const result = readResult(root, "demo");
    assert.equal(result.status, "error");
    assert.match(result.error, /coverage/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a gate metric that comes back null with its requires met is an error, not a skip", () => {
  // `skipped` means "we could not measure this", and the runner already says
  // that for unmet `requires`. A null from a scorer that DID run is a broken
  // measurement, and on a gate tier it would otherwise slip past every floor.
  const root = makeRepo();
  try {
    addSuite(root, "demo", {
      metrics,
      scorer: `export async function run() { return { metrics: [{ id: "accuracy", value: null }] }; }`,
    });
    const out = bench(root, ["--suite=demo", "--compare"]);
    assert.equal(out.status, 1, out.stdout + out.stderr);
    const result = readResult(root, "demo");
    assert.equal(result.status, "error");
    assert.match(result.error, /accuracy/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a watch-tier null value stays informational rather than erroring", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", {
      tier: "watch",
      metrics,
      scorer: `export async function run() { return { metrics: [{ id: "accuracy", value: null }] }; }`,
    });
    const out = bench(root, ["--suite=demo", "--compare"]);
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.equal(readResult(root, "demo").metrics[0].status, "skipped");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// Issue #220: sage-latency's provider failed every call, so it measured zero
// samples and reported p95 = 0 ms, which passed its 6000 ms floor every night.
const latencyMetrics = [{ id: "p95_ms", unit: "ms", direction: "lower", floor: 6000, tolerance: 500 }];

test("a nightly metric measured over zero samples is an error, not a pass", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", {
      tier: "nightly",
      metrics: latencyMetrics,
      scorer: `export async function run() { return { metrics: [{ id: "p95_ms", value: 0, n: 0 }] }; }`,
    });
    const out = bench(root, ["--suite=demo", "--compare"]);
    assert.equal(out.status, 1, out.stdout + out.stderr);
    const result = readResult(root, "demo");
    assert.equal(result.status, "error");
    assert.match(result.error, /zero samples/);
    // The error result drops its metrics, so the values ride in the message:
    // a blocked nudge-sweep must still say what it saw.
    assert.match(result.error, /p95_ms=0\b/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a gate metric with zero samples is an error too", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", {
      metrics,
      scorer: `export async function run() { return { metrics: [{ id: "accuracy", value: 1, n: 0 }] }; }`,
    });
    const out = bench(root, ["--suite=demo", "--compare"]);
    assert.equal(out.status, 1, out.stdout + out.stderr);
    assert.equal(readResult(root, "demo").status, "error");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a zero-sample error keeps every value the scorer reported, sampled or not", () => {
  // nudge-sweep's shape when every sweep is blocked: no student got a text, so
  // the per-student metrics have no sample, while sweep_blocked has its own
  // sample of three sweeps and reads 3. The error result carries no metrics,
  // so a message listing only the unsampled values would hide the one number
  // that says why. The nightly regression issue quotes only the first line.
  const root = makeRepo();
  try {
    addSuite(root, "demo", {
      metrics: [
        { id: "sweep_blocked", unit: "count", direction: "lower", floor: 0, exact: true },
        { id: "daily_cap_exceeded", unit: "count", direction: "lower", floor: 0, exact: true },
        { id: "sweep_duration_ms", unit: "ms", direction: "lower", floor: null, reason: "tracked" },
      ],
      scorer: `export async function run() { return { metrics: [
        { id: "sweep_blocked", value: 3, n: 3 },
        { id: "daily_cap_exceeded", value: 0, n: 0 },
        { id: "sweep_duration_ms", value: 412, n: 1 },
      ] }; }`,
    });
    const out = bench(root, ["--suite=demo", "--compare"]);
    assert.equal(out.status, 1, out.stdout + out.stderr);
    const result = readResult(root, "demo");
    assert.equal(result.status, "error");
    const firstLine = result.error.split("\n")[0];
    assert.match(firstLine, /zero samples for gate-tier metric\(s\): daily_cap_exceeded\b/);
    assert.match(firstLine, /sweep_blocked=3 \(n=3\)/);
    assert.match(firstLine, /daily_cap_exceeded=0 \(n=0\)/);
    assert.match(firstLine, /sweep_duration_ms=412 \(n=1\)/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// A scorer that skips itself says so with `details.skipped: true`. consent-
// scopes and migration-drift-schema do it in the PR gate tier (no
// RLS_TEST_ENABLED, no SHADOW_DATABASE_URL) with value 0 and n 0, and that
// used to read as PASS. nudge-sweep does it with null values, which used to
// read as ERROR. Neither is true: nothing was measured.
const selfSkip = (fields) =>
  JSON.stringify({ ...fields, details: { skipped: true, reason: "opt-in is unset" } });

test("a gate metric whose scorer skipped itself records skipped, not pass", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", {
      metrics,
      scorer: `export async function run() { return { metrics: [${selfSkip({ id: "accuracy", value: 1, n: 0 })}] }; }`,
    });
    const out = bench(root, ["--suite=demo", "--compare"]);
    assert.equal(out.status, 0, out.stdout + out.stderr);
    const result = readResult(root, "demo");
    assert.equal(result.metrics[0].status, "skipped");
    // The placeholder is not a measurement, so no reader can show or judge it.
    assert.equal(result.metrics[0].value, null);
    assert.equal(result.metrics[0].details.reason, "opt-in is unset");
    assert.equal(result.status, "skipped");
    assert.equal(result.skipped, "opt-in is unset");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("compare.mjs keeps a self-skipped metric skipped when it re-reads the result", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", {
      metrics,
      scorer: `export async function run() { return { metrics: [${selfSkip({ id: "accuracy", value: 1, n: 0 })}] }; }`,
    });
    bench(root, ["--suite=demo"]);
    const out = spawnSync(process.execPath, [COMPARE], {
      encoding: "utf8",
      env: { ...process.env, BENCH_REPO_ROOT: root },
    });
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.match(out.stdout, /accuracy\s.*SKIPPED/);
    assert.doesNotMatch(out.stdout, /PASS/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a self-skipped metric with a null value is skipped, not an error", () => {
  // nudge-sweep's unseeded-cohort path: floored metrics at 0, tracked ones null.
  const root = makeRepo();
  try {
    addSuite(root, "demo", {
      metrics: [
        ...metrics,
        { id: "duration_ms", unit: "ms", direction: "lower", floor: null, reason: "tracked" },
      ],
      scorer:
        `export async function run() { return { metrics: [` +
        `${selfSkip({ id: "accuracy", value: 0, n: 0 })}, ` +
        `${selfSkip({ id: "duration_ms", value: null, n: 0 })}] }; }`,
    });
    const out = bench(root, ["--suite=demo", "--compare"]);
    assert.equal(out.status, 0, out.stdout + out.stderr);
    const result = readResult(root, "demo");
    assert.equal(result.status, "skipped");
    assert.deepEqual(
      result.metrics.map((metric) => metric.status),
      ["skipped", "skipped"]
    );
    assert.equal(result.skipped, "opt-in is unset", "two identical reasons read as one");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a watch-tier metric whose scorer skipped itself is skipped too", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", {
      tier: "watch",
      metrics,
      scorer: `export async function run() { return { metrics: [${selfSkip({ id: "accuracy", value: 1, n: 0 })}] }; }`,
    });
    const out = bench(root, ["--suite=demo", "--compare"]);
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.equal(readResult(root, "demo").metrics[0].status, "skipped");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a suite with one self-skipped metric takes its verdict from the measured ones", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", {
      metrics: [...metrics, { id: "recall", unit: "ratio", direction: "higher", floor: 0.5 }],
      scorer:
        `export async function run() { return { metrics: [` +
        `{ id: "accuracy", value: 1, n: 3 }, ` +
        `${selfSkip({ id: "recall", value: 1, n: 0 })}] }; }`,
    });
    const out = bench(root, ["--suite=demo", "--update-baseline", "--reason=first run"]);
    assert.equal(out.status, 0, out.stdout + out.stderr);
    const result = readResult(root, "demo");
    assert.equal(result.status, "pass");
    assert.equal(result.skipped, undefined, "only an all-skipped suite carries a skip note");
    assert.equal(result.metrics[1].status, "skipped");
    // A placeholder written as a baseline would become the number the next
    // real measurement is judged against.
    assert.deepEqual(Object.keys(readBaseline(root).demo), ["accuracy"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// The real scorers, through the real runner, without their opt-ins: a
// DATABASE_URL, but no RLS_TEST_ENABLED and no SHADOW_DATABASE_URL (a local
// run; CI's "Gate-tier benchmarks" step sets both, pinned by
// ci-gate-opt-ins.test.mjs). nudge-sweep's no-DATABASE_URL
// branch emits the same shape as its unseeded-cohort branch, which needs a
// database to reach. `requires` is emptied so the scorer's own guard runs.
const REAL_SELF_SKIPS = [
  // RLS_TEST_ENABLED alone must not start it: the scorer has its own switch.
  {
    suite: "consent-scopes",
    env: {
      DATABASE_URL: "postgresql://bench@127.0.0.1:1/none",
      RLS_TEST_ENABLED: "true",
      CONSENT_SCOPES_BENCH_ENABLED: "",
    },
  },
  { suite: "migration-drift-schema", env: { SHADOW_DATABASE_URL: "" } },
  { suite: "nudge-sweep", env: { DATABASE_URL: "" } },
];

for (const { suite, env } of REAL_SELF_SKIPS) {
  test(`${suite}'s own skip records skipped in the gate tier`, () => {
    const root = makeRepo();
    try {
      const real = JSON.parse(
        readFileSync(join(HERE, "..", "..", "..", "config", "benchmarks", `${suite}.json`), "utf8")
      );
      const scorerUrl = new URL(`../suites/${suite}.mjs`, import.meta.url).href;
      addSuite(root, suite, {
        metrics: real.metrics,
        scorer: `export { run } from ${JSON.stringify(scorerUrl)};`,
      });
      const out = bench(root, [`--suite=${suite}`, "--compare"], env);
      assert.equal(out.status, 0, out.stdout + out.stderr);
      const result = readResult(root, suite);
      assert.equal(result.status, "skipped", result.error ?? "");
      assert.ok(result.metrics.every((metric) => metric.status === "skipped"));
      assert.ok(result.skipped.length > 0, "the scorer's reason is carried to the suite");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}

test("only details.skipped === true counts as a skip", () => {
  // matching-quality used to put an array of skipped students there. A truthy
  // non-boolean is evidence, not a declaration, so the metric is still judged.
  const root = makeRepo();
  try {
    addSuite(root, "demo", {
      metrics,
      scorer:
        `export async function run() { return { metrics: [` +
        `{ id: "accuracy", value: 1, n: 3, details: { skipped: [{ studentId: "s1" }] } }] }; }`,
    });
    const out = bench(root, ["--suite=demo", "--compare"]);
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.equal(readResult(root, "demo").metrics[0].status, "pass");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a watch-tier zero-sample metric stays informational rather than erroring", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", {
      tier: "watch",
      metrics: latencyMetrics,
      scorer: `export async function run() { return { metrics: [{ id: "p95_ms", value: 0, n: 0 }] }; }`,
    });
    const out = bench(root, ["--suite=demo", "--compare"]);
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.notEqual(readResult(root, "demo").status, "error");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a secret in a scorer's error, skip note or details never reaches the result file", () => {
  const root = makeRepo();
  const secret = "postgresql://ro:hunter2isverylong@prod.host:5432/visionquest";
  try {
    addSuite(root, "demo", {
      tier: "watch",
      metrics,
      scorer: `export async function run(ctx) {
        throw new Error("connect failed: " + ctx.env.prodReadonlyUrl);
      }`,
    });
    const out = bench(root, ["--suite=demo"], { BENCH_PROD_READONLY_URL: secret });
    assert.equal(out.status, 0, out.stderr);
    const raw = readFileSync(
      join(root, "reports", "benchmarks", "latest", "demo.json"),
      "utf8"
    );
    assert.ok(!raw.includes("hunter2isverylong"), "the secret was written to disk");
    assert.match(raw, /\[redacted:BENCH_PROD_READONLY_URL\]/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a secret inside metric details is redacted too", () => {
  const root = makeRepo();
  const secret = "postgresql://ro:hunter2isverylong@prod.host:5432/visionquest";
  try {
    addSuite(root, "demo", {
      tier: "watch",
      metrics,
      scorer: `export async function run(ctx) {
        return { metrics: [{ id: "accuracy", value: 1, details: { note: ctx.env.prodReadonlyUrl } }] };
      }`,
    });
    const out = bench(root, ["--suite=demo"], { BENCH_PROD_READONLY_URL: secret });
    assert.equal(out.status, 0, out.stderr);
    const raw = readFileSync(
      join(root, "reports", "benchmarks", "latest", "demo.json"),
      "utf8"
    );
    assert.ok(!raw.includes("hunter2isverylong"), raw);
    assert.match(raw, /\[redacted:BENCH_PROD_READONLY_URL\]/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a secret in a top-level field reaches neither the result file nor --json output", () => {
  const root = makeRepo();
  const secret = "postgresql://ro:hunter2isverylong@prod.host:5432/visionquest";
  try {
    addSuite(root, "demo", {
      tier: "watch",
      metrics,
      scorer: `export async function run(ctx) {
        return { provider: "openrouter", model: ctx.env.prodReadonlyUrl, metrics: [{ id: "accuracy", value: 1 }] };
      }`,
    });
    const out = bench(root, ["--suite=demo", "--json"], { BENCH_PROD_READONLY_URL: secret });
    assert.equal(out.status, 0, out.stderr);
    const raw = readFileSync(join(root, "reports", "benchmarks", "latest", "demo.json"), "utf8");
    assert.ok(!raw.includes("hunter2isverylong"), raw);
    assert.equal(JSON.parse(raw).model, "[redacted:BENCH_PROD_READONLY_URL]");
    assert.ok(!out.stdout.includes("hunter2isverylong"), out.stdout);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("--tier selects every suite of that tier whose requires are met", () => {
  const root = makeRepo();
  try {
    addSuite(root, "one", { metrics, scorer: passingScorer });
    addSuite(root, "two", { tier: "watch", metrics, scorer: passingScorer });
    const out = bench(root, ["--tier=gate", "--compare"]);
    assert.equal(out.status, 0, out.stderr);
    assert.ok(existsSync(join(root, "reports", "benchmarks", "latest", "one.json")));
    assert.ok(!existsSync(join(root, "reports", "benchmarks", "latest", "two.json")));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("--json prints machine-readable results on stdout", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", { metrics, scorer: passingScorer });
    const out = bench(root, ["--suite=demo", "--json"]);
    assert.equal(out.status, 0, out.stderr);
    const parsed = JSON.parse(out.stdout);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].suite, "demo");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("--update-baseline without --reason is refused and leaves the baseline alone", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", { metrics, scorer: passingScorer });
    const out = bench(root, ["--suite=demo", "--update-baseline"]);
    assert.equal(out.status, 2);
    assert.match(out.stderr + out.stdout, /--reason/);
    assert.deepEqual(readBaseline(root), {});
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("--update-baseline --reason writes value, commit, host and reason", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", { metrics, scorer: passingScorer });
    const out = bench(root, [
      "--suite=demo",
      "--update-baseline",
      "--reason=initial measurement",
    ]);
    assert.equal(out.status, 0, out.stderr);
    const baseline = readBaseline(root);
    assert.equal(baseline.demo.accuracy.value, 1);
    assert.equal(baseline.demo.accuracy.reason, "initial measurement");
    assert.equal(typeof baseline.demo.accuracy.measuredAt, "string");
    assert.equal(typeof baseline.demo.accuracy.host, "string");
    assert.ok("commit" in baseline.demo.accuracy);
    assert.ok("provider" in baseline.demo.accuracy);
    assert.ok("model" in baseline.demo.accuracy);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("--update-baseline rewrites only the suites it ran, byte for byte", () => {
  const root = makeRepo();
  try {
    addSuite(root, "one", { metrics, scorer: passingScorer });
    addSuite(root, "two", { metrics, scorer: passingScorer });
    // Deliberately non-alphabetical keys inside the untouched row: a writer
    // that re-sorts every key would change these bytes.
    const seeded = {
      two: {
        accuracy: {
          value: 0.42,
          reason: "seeded by hand",
          measuredAt: "2026-01-01T00:00:00.000Z",
          commit: "0000000",
          host: "someone else's machine",
          provider: null,
          model: null,
        },
      },
    };
    writeFileSync(
      join(root, "reports", "benchmarks", "baseline.json"),
      `${JSON.stringify(seeded, null, 2)}\n`
    );

    const out = bench(root, ["--suite=one", "--update-baseline", "--reason=first measurement"]);
    assert.equal(out.status, 0, out.stderr);

    const after = readBaseline(root);
    assert.equal(after.one.accuracy.value, 1, "the measured suite was written");
    assert.deepEqual(after.two, seeded.two, "the untouched suite kept its values");
    assert.equal(
      JSON.stringify(after.two),
      JSON.stringify(seeded.two),
      "the untouched suite kept its key order too"
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("--suite may be repeated as well as comma-separated", () => {
  const root = makeRepo();
  try {
    addSuite(root, "one", { metrics, scorer: passingScorer });
    addSuite(root, "two", { metrics, scorer: passingScorer });
    addSuite(root, "three", { metrics, scorer: passingScorer });

    const repeated = bench(root, ["--suite=one", "--suite=two", "--json"]);
    assert.equal(repeated.status, 0, repeated.stderr);
    assert.deepEqual(
      JSON.parse(repeated.stdout).map((result) => result.suite),
      ["one", "two"]
    );

    const commas = bench(root, ["--suite=two,three", "--json"]);
    assert.equal(commas.status, 0, commas.stderr);
    assert.deepEqual(
      JSON.parse(commas.stdout).map((result) => result.suite),
      ["two", "three"]
    );

    const mixed = bench(root, ["--suite=one,two", "--suite=three", "--json"]);
    assert.equal(mixed.status, 0, mixed.stderr);
    assert.deepEqual(
      JSON.parse(mixed.stdout).map((result) => result.suite),
      ["one", "two", "three"]
    );

    const unknown = bench(root, ["--suite=one", "--suite=nope"]);
    assert.equal(unknown.status, 2, "an unknown name in any --suite still exits 2");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a baseline is read back on the next run and drives the watch verdict", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", {
      metrics: [{ id: "accuracy", unit: "ratio", direction: "higher", floor: 0.5, tolerance: 0.01 }],
      scorer: `export async function run() { return { metrics: [{ id: "accuracy", value: 0.8 }] }; }`,
    });
    writeFileSync(
      join(root, "reports", "benchmarks", "baseline.json"),
      JSON.stringify({ demo: { accuracy: { value: 0.99, reason: "seeded" } } })
    );
    const out = bench(root, ["--suite=demo", "--compare"]);
    assert.equal(out.status, 0, "a watch is not a failure");
    const result = readResult(root, "demo");
    assert.equal(result.metrics[0].status, "watch");
    assert.equal(result.metrics[0].baseline, 0.99);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("an owner-documented floorless gate metric reports info and never fails the run", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", {
      metrics: [
        {
          id: "accuracy",
          unit: "count",
          direction: "lower",
          floor: null,
          reason: "budget is an owner decision; recorded until Britt sets one",
          displayUnit: "usd",
        },
      ],
      scorer: `export async function run() { return { metrics: [{ id: "accuracy", value: 4200 }] }; }`,
    });
    const out = bench(root, ["--suite=demo", "--compare"]);
    assert.equal(out.status, 0, out.stdout + out.stderr);
    const result = readResult(root, "demo");
    assert.equal(result.status, "info");
    assert.equal(result.metrics[0].status, "info");
    assert.equal(result.metrics[0].floor, null);
    assert.equal(result.metrics[0].displayUnit, "usd", "displayUnit passes through untouched");
    assert.match(result.metrics[0].reason, /owner decision/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("usage and config errors exit 2", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", { metrics, scorer: passingScorer });
    assert.equal(bench(root, []).status, 2, "neither --suite nor --tier");
    assert.equal(bench(root, ["--suite=nope"]).status, 2, "unknown suite");
    assert.equal(bench(root, ["--tier=someday"]).status, 2, "unknown tier");

    writeFileSync(join(root, "config", "benchmarks", "bad.json"), "{ oops");
    assert.equal(bench(root, ["--suite=demo"]).status, 2, "an unparseable config stops the run");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("compare.mjs re-reads the written results and applies the same verdict", () => {
  const root = makeRepo();
  try {
    addSuite(root, "demo", { metrics, scorer: failingScorer });
    bench(root, ["--suite=demo"]);
    const compare = spawnSync(process.execPath, [COMPARE], {
      encoding: "utf8",
      env: { ...process.env, BENCH_REPO_ROOT: root },
    });
    assert.equal(compare.status, 1, compare.stdout + compare.stderr);
    assert.match(compare.stdout, /demo/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("compare.mjs exits 0 when there is nothing to compare", () => {
  const root = makeRepo();
  try {
    const compare = spawnSync(process.execPath, [COMPARE], {
      encoding: "utf8",
      env: { ...process.env, BENCH_REPO_ROOT: root },
    });
    assert.equal(compare.status, 0, compare.stdout + compare.stderr);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
