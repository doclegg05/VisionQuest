import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const scripts = fileURLToPath(new URL("../../", import.meta.url));

// Spaces and a hash require URL escaping even on Linux. Stay inside the
// checkout for Prisma resolution, with no inherited credentials or .env.local.
function runCli(t, name, ...args) {
  const cwd = mkdtempSync(join(scripts, "..", ".cron cli #"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, "lib"));
  for (const file of [name, "lib/cron-health.mjs", "lib/sage-rag-utils.mjs"]) {
    copyFileSync(join(scripts, file), join(cwd, file));
  }
  const child = spawnSync(process.execPath, [name, ...args], {
    cwd, env: {}, encoding: "utf8", timeout: 15_000,
  });
  assert.ifError(child.error);
  return child;
}

test("the monitor key dry run prints the owner steps when launched directly", (t) => {
  const result = runCli(t, "cron-monitor-key.mjs", "--dry-run");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^DRY RUN:/);
  assert.match(result.stdout, /CRON_CHECK_DATABASE_URL --env cron-health/);
});

test("the health CLI exits 2 when no connection is configured", (t) => {
  const result = runCli(t, "cron-health-check.mjs");
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stderr, /did not run: set CRON_CHECK_DATABASE_URL/);
});
