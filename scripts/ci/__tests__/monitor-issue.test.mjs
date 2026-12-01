import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  MONITOR_LABEL,
  createGitHubClient,
  decideOutcome,
  issueTitle,
  main,
} from '../monitor-issue.mjs';

const RUN_URL = 'https://github.com/owner/repo/actions/runs/42';
const FAKE_TOKEN = 'fake-token-for-monitor-tests';

function baseEnv(overrides = {}) {
  return {
    GITHUB_TOKEN: FAKE_TOKEN,
    GITHUB_REPOSITORY: 'owner/repo',
    GITHUB_SERVER_URL: 'https://github.com',
    GITHUB_API_URL: 'https://api.github.com',
    GITHUB_RUN_ID: '42',
    GITHUB_WORKFLOW: 'Sage uptime',
    GITHUB_EVENT_NAME: 'schedule',
    MONITOR_RESULTS: 'failure',
    SOME_OTHER_ENV: 'student-id-s123456',
    ...overrides,
  };
}

// In-memory stand-in for the GitHub issues API. Records every call.
function fakeClient(initialIssues = []) {
  const issues = initialIssues.map((issue) => ({ comments: [], ...issue }));
  const calls = [];
  let nextNumber = 100;
  return {
    issues,
    calls,
    async ensureLabel(name) {
      calls.push(['ensureLabel', name]);
    },
    async listOpenIssues(label) {
      calls.push(['listOpenIssues', label]);
      return issues
        .filter((issue) => issue.state === 'open' && issue.labels.includes(label))
        .map(({ number, title }) => ({ number, title }));
    },
    async createIssue({ title, body, labels }) {
      calls.push(['createIssue', title]);
      const issue = { number: nextNumber++, title, body, labels, state: 'open', comments: [] };
      issues.push(issue);
      return { number: issue.number };
    },
    async createComment(number, body) {
      calls.push(['createComment', number]);
      issues.find((issue) => issue.number === number).comments.push(body);
    },
    async closeIssue(number) {
      calls.push(['closeIssue', number]);
      issues.find((issue) => issue.number === number).state = 'closed';
    },
  };
}

function captureLog() {
  const lines = [];
  const log = (line) => lines.push(String(line));
  return { lines, log };
}

test('a failed run with no open issue opens one labelled issue that names the workflow and links the run', async () => {
  const client = fakeClient();
  const { log } = captureLog();
  const code = await main({ env: baseEnv(), client, log });

  assert.equal(code, 0);
  assert.equal(client.issues.length, 1);
  const [issue] = client.issues;
  assert.equal(issue.title, issueTitle('Sage uptime'));
  assert.match(issue.title, /Sage uptime/);
  assert.deepEqual(issue.labels, [MONITOR_LABEL]);
  assert.ok(issue.body.includes(RUN_URL), 'body links the run');
  assert.ok(issue.body.includes('Sage uptime'), 'body names the workflow');
  assert.ok(!issue.body.includes('student-id-s123456'), 'body carries no environment values');
  assert.ok(!issue.body.includes(FAKE_TOKEN));
  assert.ok(client.calls.some(([name]) => name === 'ensureLabel'));
});

test('a failed run with an open issue adds one comment and never opens a second issue', async () => {
  const client = fakeClient();
  const { log } = captureLog();
  await main({ env: baseEnv({ GITHUB_RUN_ID: '41' }), client, log });
  await main({ env: baseEnv(), client, log });
  await main({ env: baseEnv({ GITHUB_RUN_ID: '43' }), client, log });

  assert.equal(client.issues.length, 1, 'still one issue');
  const [issue] = client.issues;
  assert.equal(issue.comments.length, 2, 'one comment per later failed run');
  assert.ok(issue.comments[0].includes(RUN_URL));
  assert.equal(client.calls.filter(([name]) => name === 'createIssue').length, 1);
});

test('a passing run closes the open issue with one comment linking the passing run', async () => {
  const client = fakeClient([
    { number: 7, title: issueTitle('Sage uptime'), labels: [MONITOR_LABEL], state: 'open' },
  ]);
  const { log } = captureLog();
  const code = await main({ env: baseEnv({ MONITOR_RESULTS: 'success' }), client, log });

  assert.equal(code, 0);
  const [issue] = client.issues;
  assert.equal(issue.state, 'closed');
  assert.equal(issue.comments.length, 1);
  assert.ok(issue.comments[0].includes(RUN_URL));
  assert.equal(client.calls.filter(([name]) => name === 'createIssue').length, 0);
});

test('a passing run with no open issue changes nothing', async () => {
  const client = fakeClient();
  const { log } = captureLog();
  await main({ env: baseEnv({ MONITOR_RESULTS: 'success,skipped' }), client, log });
  assert.equal(client.issues.length, 0);
  assert.deepEqual(
    client.calls.filter(([name]) => name !== 'listOpenIssues'),
    [],
  );
});

test("another workflow's open issue is left alone", async () => {
  const client = fakeClient([
    { number: 8, title: issueTitle('Cron Health'), labels: [MONITOR_LABEL], state: 'open' },
  ]);
  const { log } = captureLog();
  await main({ env: baseEnv({ MONITOR_RESULTS: 'success' }), client, log });
  assert.equal(client.issues[0].state, 'open');
  assert.equal(client.issues[0].comments.length, 0);

  await main({ env: baseEnv(), client, log });
  assert.equal(client.issues.length, 2, 'Sage uptime gets its own issue');
  assert.equal(client.issues[0].comments.length, 0);
});

test('a pull request run does nothing', async () => {
  for (const event of ['pull_request', 'pull_request_target', 'push']) {
    const client = fakeClient();
    const { lines, log } = captureLog();
    const code = await main({ env: baseEnv({ GITHUB_EVENT_NAME: event }), client, log });
    assert.equal(code, 0);
    assert.deepEqual(client.calls, [], `${event} makes no API call`);
    assert.ok(lines.some((line) => line.includes(event)), 'says why it did nothing');
  }
});

test('workflow_dispatch runs are acted on like scheduled runs', async () => {
  const client = fakeClient();
  const { log } = captureLog();
  await main({ env: baseEnv({ GITHUB_EVENT_NAME: 'workflow_dispatch' }), client, log });
  assert.equal(client.issues.length, 1);
});

test('an API error exits 0 and logs the problem without the token', async () => {
  const client = fakeClient();
  client.listOpenIssues = async () => {
    throw new Error('GitHub API GET /repos/owner/repo/issues answered 503');
  };
  const { lines, log } = captureLog();
  const code = await main({ env: baseEnv(), client, log });

  assert.equal(code, 0);
  const joined = lines.join('\n');
  assert.match(joined, /::warning::/);
  assert.match(joined, /503/);
  assert.ok(!joined.includes(FAKE_TOKEN));
});

test('the real client turns an unavailable API into a logged warning and exit 0', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url, auth: init.headers.authorization });
    return new Response('{"message":"Service Unavailable"}', { status: 503 });
  };
  const env = baseEnv();
  const client = createGitHubClient({
    token: env.GITHUB_TOKEN,
    repository: env.GITHUB_REPOSITORY,
    apiUrl: env.GITHUB_API_URL,
    fetchImpl,
  });
  const { lines, log } = captureLog();
  const code = await main({ env, client, log });

  assert.equal(code, 0);
  assert.ok(seen.length >= 1);
  assert.equal(seen[0].auth, `Bearer ${FAKE_TOKEN}`, 'the token goes only to the API');
  assert.ok(seen[0].url.startsWith('https://api.github.com/repos/owner/repo/'));
  const joined = lines.join('\n');
  assert.match(joined, /::warning::/);
  assert.ok(!joined.includes(FAKE_TOKEN));
});

test('the real client builds the calls the monitor needs', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url, method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : null });
    if (url.includes('/labels/')) return new Response('{}', { status: 404 });
    if (url.includes('/issues?')) return Response.json([{ number: 3, title: 'x' }, { number: 4, title: 'y', pull_request: {} }]);
    return Response.json({ number: 9 }, { status: 201 });
  };
  const client = createGitHubClient({ token: FAKE_TOKEN, repository: 'owner/repo', apiUrl: 'https://api.github.com', fetchImpl });

  assert.deepEqual(await client.listOpenIssues(MONITOR_LABEL), [{ number: 3, title: 'x' }]);
  await client.ensureLabel(MONITOR_LABEL);
  await client.createIssue({ title: 't', body: 'b', labels: [MONITOR_LABEL] });
  await client.createComment(9, 'c');
  await client.closeIssue(9);

  assert.match(seen[0].url, /\/repos\/owner\/repo\/issues\?state=open&labels=monitor-red&per_page=100/);
  assert.deepEqual(
    seen.slice(1).map(({ url, method }) => `${method} ${url.replace('https://api.github.com', '')}`),
    [
      'GET /repos/owner/repo/labels/monitor-red',
      'POST /repos/owner/repo/labels',
      'POST /repos/owner/repo/issues',
      'POST /repos/owner/repo/issues/9/comments',
      'PATCH /repos/owner/repo/issues/9',
    ],
  );
  assert.deepEqual(seen.at(-1).body, { state: 'closed', state_reason: 'completed' });
});

test('missing token or repository is logged, not thrown', async () => {
  const { lines, log } = captureLog();
  const code = await main({ env: baseEnv({ GITHUB_TOKEN: '' }), log });
  assert.equal(code, 0);
  assert.match(lines.join('\n'), /::warning::.*GITHUB_TOKEN/);
});

test('decideOutcome reads the needs results', () => {
  assert.equal(decideOutcome('success'), 'green');
  assert.equal(decideOutcome('success,skipped'), 'green');
  assert.equal(decideOutcome('success,failure'), 'red');
  assert.equal(decideOutcome('failure,skipped'), 'red');
  assert.equal(decideOutcome('success,cancelled'), 'red');
  assert.equal(decideOutcome('skipped'), 'none');
  assert.equal(decideOutcome(''), 'none');
  assert.equal(decideOutcome(undefined), 'none');
});

const WORKFLOWS = ['sage-uptime.yml', 'cron-health.yml', 'benchmarks.yml'];

for (const file of WORKFLOWS) {
  test(`${file} reports every job's result to the monitor on scheduled and dispatched runs only`, () => {
    const text = readFileSync(resolve(import.meta.dirname, '../../../.github/workflows', file), 'utf8');
    const monitor = text.slice(text.indexOf('\n  monitor:'));
    assert.ok(text.includes('\n  monitor:'), 'has a monitor job');
    assert.match(monitor, /needs: \[[^\]]+\]/);
    assert.match(
      monitor,
      /if: always\(\) && \(github\.event_name == 'schedule' \|\| github\.event_name == 'workflow_dispatch'\)/,
    );
    assert.match(monitor, /issues: write/);
    assert.match(monitor, /MONITOR_RESULTS: \$\{\{ join\(needs\.\*\.result, ','\) \}\}/);
    assert.match(monitor, /node scripts\/ci\/monitor-issue\.mjs/);

    const jobsBlock = text.slice(text.indexOf('\njobs:'));
    const jobs = [...jobsBlock.matchAll(/^ {2}([a-z][a-z0-9-]*):\s*$/gm)].map((match) => match[1]);
    const needs = monitor.match(/needs: \[([^\]]+)\]/)[1].split(',').map((name) => name.trim());
    assert.deepEqual(
      needs.sort(),
      jobs.filter((job) => job !== 'monitor').sort(),
      'the monitor waits on every other job',
    );
  });
}
