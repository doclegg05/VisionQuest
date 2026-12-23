import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { runSuite } from "../../run.mjs";
import { describeHost } from "../../lib/host.mjs";
import { runScriptForJsonReport } from "./run-cli.mjs";

/**
 * Issue #339: from 2026-12-16 OpenRouter refused every nightly model call for
 * lack of credit. The harness said so with exit 3, this helper turned that
 * into a plain error, and the nightly reported a regression. These run the two
 * kinds of real suite, one that spawns the harness and one that calls the
 * model in this process, with every OpenRouter request answered by a stub.
 */
const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..", "..", "..");
const STUB = pathToFileURL(path.join(REPO_ROOT, "scripts/lib/test-fixtures/stub-openrouter-fetch.mjs")).href;
const LOOPBACK_DB = "postgresql://none@127.0.0.1:1/none";
const STUB_ENV = {
  OPENROUTER_API_KEY: "stub-key",
  // Loopback values, so nothing can fill them from a .env.local that points at the hosted database.
  DATABASE_URL: LOOPBACK_DB,
  DIRECT_URL: LOOPBACK_DB,
  ADMIN_DATABASE_URL: LOOPBACK_DB,
  BENCH_PROD_READONLY_URL: LOOPBACK_DB,
  NODE_OPTIONS: `--import=${STUB}`,
};
const saved = { env: {}, fetch: globalThis.fetch };

before(() => {
  for (const [name, value] of Object.entries(STUB_ENV)) {
    saved.env[name] = process.env[name];
    process.env[name] = value;
  }
});

after(() => {
  globalThis.fetch = saved.fetch;
  delete process.env.STUB_OPENROUTER_STATUS;
  for (const [name, value] of Object.entries(saved.env)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

/** Runs one real suite with OpenRouter answering `status` to every call, here and in any child process. */
async function runWithOpenRouter(suite, status) {
  process.env.STUB_OPENROUTER_STATUS = String(status);
  await import(`${STUB}?status=${status}&suite=${suite}`);
  const config = JSON.parse(readFileSync(path.join(REPO_ROOT, "config/benchmarks", `${suite}.json`), "utf8"));
  return runSuite({
    config,
    repoRoot: REPO_ROOT,
    baseline: {},
    host: describeHost(),
    commit: null,
    env: process.env,
    out: () => undefined,
  });
}

for (const suite of ["sage-readability", "explain-faithfulness"]) {
  test(`${suite} says it did not run when the account is out of credit`, async () => {
    const result = await runWithOpenRouter(suite, 402);
    assert.equal(result.status, "error", "never skipped: a skip would turn the night green");
    assert.equal(result.notRun, "credits", result.error);
    assert.match(result.error.split("\n")[0], /out of credit/);
  });

  for (const [name, status] of [["cannot be reached", "network"], ["answers every call with a 503", 503]]) {
    test(`${suite} says it did not run when OpenRouter ${name}`, async () => {
      const result = await runWithOpenRouter(suite, status);
      assert.equal(result.status, "error");
      assert.equal(result.notRun, "unavailable", result.error);
    });
  }
}

test("a script that crashes is still a broken benchmark, not one that did not run", async () => {
  await assert.rejects(runScriptForJsonReport("scripts/no-such-script.mjs"), (error) => {
    assert.equal(error.notRun, undefined);
    assert.match(error.message, /no-such-script\.mjs exited non-zero/);
    return true;
  });
});
