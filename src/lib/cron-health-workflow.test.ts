import assert from "node:assert/strict";
import { readSourceText } from "./source-file.test-support";
import { test } from "node:test";

const workflow = readSourceText(new URL("../../.github/workflows/cron-health.yml", import.meta.url));

test("an unconfigured scheduled-layer monitor fails rather than reporting green", () => {
  const missingSecret = workflow.match(/if \[ -z "\$CRON_CHECK_DATABASE_URL" \]; then([\s\S]*?)\n\s*fi/);
  assert.ok(missingSecret, "missing-secret branch must remain explicit");
  assert.match(missingSecret[1], /::error::/);
  assert.match(missingSecret[1], /health check: NOT RUN/);
  assert.match(missingSecret[1], /exit 2/);
  assert.doesNotMatch(missingSecret[1], /exit 0/);
});

test("the health workflow preserves checker failures and does not process jobs", () => {
  assert.match(workflow, /npm run cron:health/);
  assert.match(workflow, /exit "\$status"/);
  assert.doesNotMatch(workflow, /run-job-processor|jobs:expire-stale|workflow_dispatch:[\s\S]*curl.*\/jobs\/process/);
});

// MON2: the key lives in a GitHub environment only `main` can use, the
// actions run at a fixed commit, and nothing printed names the database.
const cronHealthJob = workflow.slice(workflow.indexOf("  cron-health:"), workflow.indexOf("  monitor:"));

test("the health check reads its key from the cron-health environment, not a repository secret", () => {
  assert.match(cronHealthJob, /\n {4}environment: cron-health\n/);
  assert.match(cronHealthJob, /CRON_CHECK_DATABASE_URL: \$\{\{ secrets\.CRON_CHECK_DATABASE_URL \}\}/);
  assert.doesNotMatch(workflow, /postgres-role connection string/);
});

test("the health check pins each action to a full commit hash with its version beside it", () => {
  const uses = [...cronHealthJob.matchAll(/uses: (\S+)(.*)/g)];
  assert.deepEqual(
    uses.map(([, ref, comment]) => `${ref}${comment}`),
    [
      "actions/checkout@34e114876b0b11c390a56381ad16ebd13914f8d5 # v4.3.1",
      "actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0",
    ],
  );
});

test("the step summary prints the check's own output and never the connection string or a host", () => {
  assert.doesNotMatch(cronHealthJob, /echo[^\n]*\$CRON_CHECK_DATABASE_URL/);
  assert.doesNotMatch(cronHealthJob, /\b(host|hostname|PGHOST|PGDATABASE)\b/i);
});

// Review of PR #312: the job holding the key runs no install script, keeps no
// Git token on disk, and runs only for `main`.
test("the health check installs without scripts, keeps no checkout token, and runs only on main", () => {
  assert.match(cronHealthJob, /\n {4}if: github\.ref == 'refs\/heads\/main'\n/);
  assert.match(cronHealthJob, /- run: npm ci --ignore-scripts\n/);
  assert.match(cronHealthJob, /uses: actions\/checkout@\S+ # v4\.3\.1\n {8}with:\n {10}persist-credentials: false\n/);
  assert.match(cronHealthJob, /run: npx prisma generate/);
});
