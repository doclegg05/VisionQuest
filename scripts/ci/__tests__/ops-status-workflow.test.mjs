// RH2: the "Ops status" workflow prints production's status body into a
// public Actions log, so its shape is pinned here: dispatch only, main only,
// the ops-status environment, the token through env: and never in a run:
// line, and every action pinned to a full commit hash.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const dir = resolve(import.meta.dirname, '../../../.github/workflows');
const read = (file) => readFileSync(resolve(dir, file), 'utf8').replaceAll('\r\n', '\n');

function jobBlocks(text) {
  const jobsText = text.slice(text.indexOf('\njobs:'));
  const parts = jobsText.split(/^ {2}(?=[a-z][a-z0-9-]*:\s*$)/m).slice(1);
  return Object.fromEntries(parts.map((part) => [part.slice(0, part.indexOf(':')), part]));
}

/** The text of every run: step, block scalars included. */
function runScripts(text) {
  const lines = text.split('\n');
  const scripts = [];
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(/^(\s*)(?:- )?run:\s*(.*)$/);
    if (!match) continue;
    const indent = match[1].length;
    const body = [match[2]];
    while (i + 1 < lines.length && (lines[i + 1].trim() === '' || lines[i + 1].search(/\S/) > indent)) body.push(lines[++i]);
    scripts.push(body.join('\n'));
  }
  return scripts;
}

const ops = read('ops-status.yml');

test('ops-status.yml is named "Ops status" and runs on dispatch only', () => {
  assert.match(ops, /^name: Ops status$/m);
  assert.match(ops, /^on:\n {2}workflow_dispatch:\s*\n(?! {2}\S)/m);
  assert.doesNotMatch(ops, /schedule:|pull_request|push:/);
});

test('its one job uses the ops-status environment, on main only, with read-only permissions', () => {
  const jobs = jobBlocks(ops);
  assert.deepEqual(Object.keys(jobs), ['status']);
  assert.match(jobs.status, /^ {4}environment: ops-status$/m);
  assert.match(jobs.status, /^ {4}if: github\.ref == 'refs\/heads\/main'$/m);
  assert.match(ops, /^permissions:\n {2}contents: read\n(?! {2})/m);
  assert.match(jobs.status, /^ {4}permissions:\n {6}contents: read\n {6}actions: read\n(?! {6})/m, 'the job adds actions: read and nothing else');
  assert.doesNotMatch(ops, /write/);
});

test('the comments do not claim the guard runs before the token reaches the runner', () => {
  assert.doesNotMatch(ops, /before any step holds the token/);
  assert.match(ops, /the environment's main-only rule is the control/);
});

test('the token arrives through env: from the environment secret, and never in a run: line', () => {
  assert.match(ops, /^ {10}OPS_READ_TOKEN: \$\{\{ secrets\.OPS_READ_TOKEN \}\}$/m);
  assert.equal(ops.match(/secrets\./g).length, 1, 'the secret is referenced once');
  const scripts = runScripts(ops);
  assert.ok(scripts.length > 0);
  for (const script of scripts) {
    assert.doesNotMatch(script, /\$\{\{/, 'no expression is interpolated into a run: line');
    assert.doesNotMatch(script, /echo[^\n]*OPS_READ_TOKEN/, 'the token is never echoed');
    assert.doesNotMatch(script, /https?:\/\/[^\s"']*OPS_READ_TOKEN/, 'the token is never in a URL');
    assert.doesNotMatch(script, /set -x|--verbose|-v\b/, 'no tracing that would print headers');
  }
});

test('the header is read from stdin so the token is not in curl\'s arguments, and a failed call prints no body', () => {
  const script = runScripts(ops).join('\n');
  assert.match(script, /printf 'Authorization: Bearer %s\\n' "\$OPS_READ_TOKEN" \| curl [^\n]*-H @-/);
  assert.match(script, /curl --fail /);
  assert.match(script, /https:\/\/visionquest\.onrender\.com\/api\/ops\/status/);
});

test('every action in the workflow is pinned to a full commit hash with its version', () => {
  const uses = ops.match(/^\s*(?:- )?uses: .+$/gm) ?? [];
  assert.ok(uses.length > 0);
  for (const line of uses) assert.match(line, /uses: [\w.-]+\/[\w./-]+@[0-9a-f]{40} # v\d/, line);
  assert.match(ops, /uses: actions\/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4\.2\.2/);
});

/** The job's steps, in order, each as its own text block. */
function steps(text) {
  const job = jobBlocks(text).status;
  return job.slice(job.indexOf('\n    steps:\n')).split(/^ {6}- /m).slice(1);
}

test('the environment guard runs before any step that holds the token, right after a credential-free checkout', () => {
  const list = steps(ops);
  const guard = list.findIndex((step) => step.includes('node scripts/ops/check-environment-policy.mjs'));
  const firstToken = list.findIndex((step) => step.includes('OPS_READ_TOKEN'));
  assert.equal(guard, 1, 'the guard is the second step');
  assert.ok(firstToken > guard, 'no step before the guard holds the token');
  assert.match(list[0], /uses: actions\/checkout@/);
  assert.match(list[0], /sparse-checkout: scripts\/ops/);
  assert.match(list[0], /persist-credentials: false/);
  assert.doesNotMatch(list[0], /OPS_READ_TOKEN|secrets\./);
  assert.match(list[guard], /GITHUB_TOKEN: \$\{\{ github\.token \}\}/);
  assert.doesNotMatch(list[guard], /OPS_READ_TOKEN|secrets\./);
});

test('the body is printed only through the shape check, never straight from curl', () => {
  const list = steps(ops);
  const read = list.find((step) => step.includes('OPS_READ_TOKEN'));
  assert.match(read, /> status\.json$/m, 'curl writes to a file, not the log');
  assert.doesNotMatch(read, /\bjq\b|\bcat\b/);
  assert.match(list.at(-1), /run: node scripts\/ops\/check-status-body\.mjs status\.json/);
  assert.doesNotMatch(ops, /\bjq \.|cat status\.json/);
});

// Another open pull request edits the monitor job's `if:` line, so that one
// line is left out of the comparison; everything else must stay as on main.
const MONITOR_ON_MAIN = `monitor:
    needs: [uptime]
    runs-on: ubuntu-latest
    timeout-minutes: 3
    continue-on-error: true
    concurrency:
      group: monitor-\${{ github.workflow }}
      cancel-in-progress: false
    permissions:
      contents: read
      issues: write
    steps:
      - uses: actions/checkout@v4
        with:
          sparse-checkout: scripts/ci
          persist-credentials: false
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - run: node scripts/ci/monitor-issue.mjs
        env:
          GITHUB_TOKEN: \${{ github.token }}
          MONITOR_RESULTS: \${{ join(needs.*.result, ',') }}
          MONITOR_COMMENT_MIN_HOURS: "6"
`;

test('sage-uptime.yml keeps its monitor job unchanged', () => {
  const block = jobBlocks(read('sage-uptime.yml')).monitor;
  const withoutIf = block.split('\n').filter((line) => !/^ {4}if: /.test(line)).join('\n');
  assert.equal(withoutIf, MONITOR_ON_MAIN);
});

test('sage-uptime.yml\'s uptime job passes a read-only token for the commit compare', () => {
  const uptime = jobBlocks(read('sage-uptime.yml')).uptime;
  assert.match(uptime, /node scripts\/readiness\/uptime\.mjs/);
  assert.match(uptime, /GITHUB_TOKEN: \$\{\{ github\.token \}\}/);
});
