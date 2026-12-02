// RH2: the two scripts the "Ops status" workflow runs. The environment guard
// refuses to go on unless `ops-status` allows main only; the body check
// prints production's answer only when it matches the allowed shape.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { evaluatePolicy } from '../../ops/check-environment-policy.mjs';
import { validStatusBody, GOOD_STATUS_BODY } from '../../ops/check-status-body.mjs';

const MAIN_ONLY = {
  environment: { name: 'ops-status', deployment_branch_policy: { protected_branches: false, custom_branch_policies: true } },
  policies: { total_count: 1, branch_policies: [{ name: 'main', type: 'branch' }] },
};

test('the guard passes only custom branch policies naming main alone', () => {
  assert.equal(evaluatePolicy(MAIN_ONLY), null);
});

test('the guard refuses every other environment state, with a message', () => {
  const cases = {
    'no rule (all branches)': { ...MAIN_ONLY, environment: { name: 'ops-status', deployment_branch_policy: null } },
    'protected branches': { ...MAIN_ONLY, environment: { name: 'ops-status', deployment_branch_policy: { protected_branches: true, custom_branch_policies: false } } },
    'two branches': { ...MAIN_ONLY, policies: { total_count: 2, branch_policies: [{ name: 'main' }, { name: 'dev' }] } },
    'a wildcard': { ...MAIN_ONLY, policies: { total_count: 1, branch_policies: [{ name: 'ma*' }] } },
    'a tag rule': { ...MAIN_ONLY, policies: { total_count: 1, branch_policies: [{ name: 'main', type: 'tag' }] } },
    'no policies': { ...MAIN_ONLY, policies: { total_count: 0, branch_policies: [] } },
  };
  for (const [label, input] of Object.entries(cases)) {
    assert.match(evaluatePolicy(input) ?? '', /The ops-status environment's rule is wrong: /, label);
  }
});

test('the guard says when it could not read the rule, with the HTTP status, apart from a wrong rule', () => {
  assert.match(evaluatePolicy({ ...MAIN_ONLY, readFailure: 'HTTP 403' }), /could not read the ops-status environment's rule \(HTTP 403\)/);
  assert.match(evaluatePolicy({ environment: null, policies: null, readFailure: 'HTTP 404' }), /could not read .*\(HTTP 404\)/);
  assert.match(evaluatePolicy({ environment: null, policies: null, readFailure: 'a network error' }), /could not read .*\(a network error\)/);
  assert.doesNotMatch(evaluatePolicy({ environment: null, policies: null, readFailure: 'HTTP 403' }), /rule is wrong/);
});

test('the body check accepts the allowed shape and refuses anything else', () => {
  assert.equal(validStatusBody(GOOD_STATUS_BODY), true);
  const data = GOOD_STATUS_BODY.data;
  const bad = [
    null, 'text', [], { ...GOOD_STATUS_BODY, extra: 1 },
    { ...GOOD_STATUS_BODY, error: 'x' },
    { ...GOOD_STATUS_BODY, data: { ...data, host: 'db.internal' } },
    { ...GOOD_STATUS_BODY, data: { ...data, commit: 'ABC1234' } },
    { ...GOOD_STATUS_BODY, data: { ...data, migrations: { ...data.migrations, newestApplied: 'someone@example.com' } } },
    { ...GOOD_STATUS_BODY, data: { ...data, queue: { ...data.queue, pending: -1 } } },
    { ...GOOD_STATUS_BODY, data: { ...data, settings: { missing: ['postgresql://x'] } } },
    { ...GOOD_STATUS_BODY, data: { ...data, scheduledJobs: { state: 'ok', jobs: [{ ...data.scheduledJobs.jobs[0], note: 'x' }] } } },
  ];
  for (const body of bad) assert.equal(validStatusBody(body), false, JSON.stringify(body));
});

function runCheck(contents) {
  const dir = mkdtempSync(join(tmpdir(), 'ops-body-'));
  try {
    const file = join(dir, 'status.json');
    writeFileSync(file, contents);
    return spawnSync(process.execPath, [resolve(import.meta.dirname, '../../ops/check-status-body.mjs'), file], { encoding: 'utf8' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('the body check prints a valid body and exits 0', () => {
  const run = runCheck(JSON.stringify(GOOD_STATUS_BODY));
  assert.equal(run.status, 0);
  assert.deepEqual(JSON.parse(run.stdout), GOOD_STATUS_BODY);
});

test('the body check prints only a fixed message for anything else', () => {
  const secret = 'postgresql://planted-value';
  for (const contents of [`{"success":true,"leak":"${secret}"}`, `not json ${secret}`]) {
    const run = runCheck(contents);
    assert.equal(run.status, 1);
    assert.ok(!run.stdout.includes('planted') && !run.stderr.includes('planted'));
    assert.match(run.stdout + run.stderr, /did not match the allowed shape/);
  }
});
