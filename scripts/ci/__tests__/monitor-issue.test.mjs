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
const NOW = Date.parse('2026-12-01T12:00:00Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const iso = (ms) => new Date(ms).toISOString();

function baseEnv(overrides = {}) {
  return {
    GITHUB_TOKEN: FAKE_TOKEN,
    GITHUB_REPOSITORY: 'owner/repo',
    GITHUB_SERVER_URL: 'https://github.com',
    GITHUB_API_URL: 'https://api.github.com',
    GITHUB_RUN_ID: '42',
    GITHUB_WORKFLOW: 'Sage uptime',
    GITHUB_EVENT_NAME: 'schedule',
    GITHUB_REF: 'refs/heads/main',
    MONITOR_RESULTS: 'failure',
    SOME_OTHER_ENV: 'student-id-s123456',
    ...overrides,
  };
}

// In-memory stand-in for the GitHub issues API. Records every call.
function fakeClient(initialIssues = [], { defaultBranch = 'main' } = {}) {
  const issues = initialIssues.map((issue) => ({
    labels: [MONITOR_LABEL],
    state: 'open',
    createdAt: iso(NOW - 30 * DAY),
    closedAt: null,
    stateReason: null,
    comments: [],
    ...issue,
  }));
  const calls = [];
  let nextNumber = 100;
  const byNumber = (number) => issues.find((issue) => issue.number === number);
  const view = ({ number, title, labels, createdAt, closedAt, stateReason, comments }) => ({
    number,
    title,
    labels: [...labels],
    createdAt,
    closedAt,
    stateReason: stateReason ?? null,
    commentCount: comments.length,
  });
  return {
    issues,
    calls,
    async getDefaultBranch() {
      calls.push(['getDefaultBranch']);
      return defaultBranch ?? undefined;
    },
    async listOpenIssues() {
      calls.push(['listOpenIssues']);
      return issues.filter((issue) => issue.state === 'open').map(view);
    },
    async listRecentlyClosedIssues(sinceIso) {
      calls.push(['listRecentlyClosedIssues', sinceIso]);
      return issues.filter((issue) => issue.state === 'closed').map(view);
    },
    async newestCommentAt(number) {
      calls.push(['newestCommentAt', number]);
      const comments = byNumber(number).comments;
      return comments.length ? comments.at(-1).createdAt : null;
    },
    async ensureLabel(name) {
      calls.push(['ensureLabel', name]);
    },
    async addLabel(number, name) {
      calls.push(['addLabel', number]);
      byNumber(number).labels.push(name);
    },
    async createIssue({ title, body, labels }) {
      calls.push(['createIssue', title]);
      const issue = { number: nextNumber++, title, body, labels, state: 'open', createdAt: iso(NOW), closedAt: null, comments: [] };
      issues.push(issue);
      return { number: issue.number };
    },
    async createComment(number, body) {
      calls.push(['createComment', number]);
      byNumber(number).comments.push({ body, createdAt: iso(NOW) });
    },
    async closeIssue(number) {
      calls.push(['closeIssue', number]);
      Object.assign(byNumber(number), { state: 'closed', closedAt: iso(NOW), stateReason: 'completed' });
    },
    async reopenIssue(number) {
      calls.push(['reopenIssue', number]);
      Object.assign(byNumber(number), { state: 'open', closedAt: null, stateReason: null });
    },
  };
}

function harness() {
  const lines = [];
  const summary = [];
  return {
    lines,
    summary,
    log: (line) => lines.push(String(line)),
    writeSummary: (line) => summary.push(String(line)),
  };
}

const run = (env, client, h = harness()) =>
  main({ env: baseEnv(env), client, log: h.log, writeSummary: h.writeSummary, now: NOW });

const writes = (client) => client.calls.filter(([name]) => !/^(list|get|newest)/.test(name));

test('a failed run with no issue opens one labelled issue that names the workflow and links the run', async () => {
  const client = fakeClient();
  const code = await run({}, client);

  assert.equal(code, 0);
  assert.equal(client.issues.length, 1);
  const [issue] = client.issues;
  assert.equal(issue.title, issueTitle('Sage uptime'));
  assert.deepEqual(issue.labels, [MONITOR_LABEL]);
  assert.ok(issue.body.includes(RUN_URL), 'body links the run');
  assert.ok(issue.body.includes('Sage uptime'), 'body names the workflow');
  assert.match(issue.body, /failed or was cancelled/);
  assert.ok(!issue.body.includes('student-id-s123456'), 'body carries no environment values');
  assert.ok(!issue.body.includes(FAKE_TOKEN));
});

test('a failed run with an open issue whose last activity is old adds one comment and no second issue', async () => {
  const client = fakeClient([{ number: 7, title: issueTitle('Sage uptime'), createdAt: iso(NOW - 2 * DAY) }]);
  await run({}, client);

  assert.equal(client.issues.length, 1, 'still one issue');
  assert.equal(client.issues[0].comments.length, 1);
  assert.ok(client.issues[0].comments[0].body.includes(RUN_URL));
  assert.equal(client.calls.filter(([name]) => name === 'createIssue').length, 0);
});

test('throttle: a comment newer than the window means no new comment', async () => {
  const client = fakeClient([
    {
      number: 7,
      title: issueTitle('Sage uptime'),
      comments: [{ body: 'Still failing: x', createdAt: iso(NOW - 2 * HOUR) }],
    },
  ]);
  const code = await run({}, client);
  assert.equal(code, 0);
  assert.equal(client.issues[0].comments.length, 1, 'no new comment');
  assert.equal(client.issues.length, 1);
});

test('throttle: an issue opened inside the window with no comments gets no comment', async () => {
  const client = fakeClient([{ number: 7, title: issueTitle('Sage uptime'), createdAt: iso(NOW - HOUR) }]);
  await run({}, client);
  assert.equal(client.issues[0].comments.length, 0);
});

test('throttle: a comment older than the window means exactly one comment', async () => {
  const client = fakeClient([
    {
      number: 7,
      title: issueTitle('Sage uptime'),
      comments: [{ body: 'Still failing: x', createdAt: iso(NOW - 7 * HOUR) }],
    },
  ]);
  await run({}, client);
  assert.equal(client.issues[0].comments.length, 2);
});

test('throttle: the window comes from MONITOR_COMMENT_MIN_HOURS', async () => {
  const issue = { number: 7, title: issueTitle('Sage uptime'), comments: [{ body: 'x', createdAt: iso(NOW - 2 * HOUR) }] };
  const client = fakeClient([issue]);
  await run({ MONITOR_COMMENT_MIN_HOURS: '1' }, client);
  assert.equal(client.issues[0].comments.length, 2, 'a 1-hour window lets a 2-hour-old comment through');
});

test('repeated red runs never open a second issue', async () => {
  const client = fakeClient();
  await run({ GITHUB_RUN_ID: '41' }, client);
  await run({}, client);
  await run({ GITHUB_RUN_ID: '43' }, client);
  assert.equal(client.issues.length, 1);
  assert.equal(client.calls.filter(([name]) => name === 'createIssue').length, 1);
});

test('a passing run closes the open issue with one comment linking the passing run', async () => {
  const client = fakeClient([{ number: 7, title: issueTitle('Sage uptime') }]);
  const code = await run({ MONITOR_RESULTS: 'success' }, client);

  assert.equal(code, 0);
  const [issue] = client.issues;
  assert.equal(issue.state, 'closed');
  assert.equal(issue.comments.length, 1);
  assert.ok(issue.comments[0].body.includes(RUN_URL));
});

test('a passing run with no open issue changes nothing', async () => {
  const client = fakeClient();
  await run({ MONITOR_RESULTS: 'success,skipped' }, client);
  assert.deepEqual(writes(client), []);
});

test('reopen: a red run after a recent close reopens that issue with one comment and opens none', async () => {
  const client = fakeClient([
    { number: 5, title: issueTitle('Sage uptime'), state: 'closed', closedAt: iso(NOW - 20 * DAY) },
    { number: 7, title: issueTitle('Sage uptime'), state: 'closed', closedAt: iso(NOW - 8 * HOUR) },
  ]);
  await run({}, client);

  assert.equal(client.issues.length, 2, 'no new issue');
  const recent = client.issues.find((issue) => issue.number === 7);
  assert.equal(recent.state, 'open');
  assert.equal(recent.comments.length, 1);
  assert.ok(recent.comments[0].body.includes(RUN_URL));
  assert.equal(client.issues.find((issue) => issue.number === 5).state, 'closed');
});

test('reopen: an issue closed more than 7 days ago is not reopened', async () => {
  const client = fakeClient([
    { number: 5, title: issueTitle('Sage uptime'), state: 'closed', closedAt: iso(NOW - 8 * DAY) },
  ]);
  await run({}, client);
  assert.equal(client.issues.length, 2, 'a new issue');
  assert.equal(client.issues[0].state, 'closed');
});

test('reopen: a recently closed issue of another workflow is not reopened', async () => {
  const client = fakeClient([
    { number: 5, title: issueTitle('Sage uptime nightly'), state: 'closed', closedAt: iso(NOW - HOUR) },
  ]);
  await run({}, client);
  assert.equal(client.issues[0].state, 'closed');
  assert.equal(client.issues.length, 2);
});

test('workflows whose titles share a prefix each act only on their own issue', async () => {
  const client = fakeClient([
    { number: 8, title: issueTitle('Sage uptime nightly'), createdAt: iso(NOW - 2 * DAY) },
  ]);
  await run({ MONITOR_RESULTS: 'success' }, client);
  assert.equal(client.issues[0].state, 'open', 'a green "Sage uptime" leaves "Sage uptime nightly" open');

  await run({}, client);
  assert.equal(client.issues.length, 2, 'Sage uptime gets its own issue');
  assert.equal(client.issues[0].comments.length, 0);

  const other = fakeClient([{ number: 9, title: issueTitle('Sage'), createdAt: iso(NOW - 2 * DAY) }]);
  await run({ MONITOR_RESULTS: 'success' }, other);
  assert.equal(other.issues[0].state, 'open', 'a green "Sage uptime" leaves "Sage" open');
});

test('an issue with the right title and no label is found, reused and relabelled', async () => {
  const client = fakeClient([
    { number: 7, title: issueTitle('Sage uptime'), labels: [], createdAt: iso(NOW - 2 * DAY) },
  ]);
  await run({}, client);
  assert.equal(client.issues.length, 1);
  assert.equal(client.issues[0].comments.length, 1);
  assert.deepEqual(client.issues[0].labels, [MONITOR_LABEL]);
});

test('a pull request or push run does nothing', async () => {
  for (const event of ['pull_request', 'pull_request_target', 'push']) {
    const client = fakeClient();
    const h = harness();
    const code = await run({ GITHUB_EVENT_NAME: event }, client, h);
    assert.equal(code, 0);
    assert.deepEqual(client.calls, [], `${event} makes no API call`);
    assert.ok(h.lines.some((line) => line.includes(event)), 'says why it did nothing');
  }
});

test('a dispatch on a non-default branch does nothing, red or green', async () => {
  for (const results of ['failure', 'success,skipped']) {
    const client = fakeClient([{ number: 7, title: issueTitle('Sage uptime') }]);
    const h = harness();
    const code = await run(
      { GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/feature/x', MONITOR_RESULTS: results },
      client,
      h,
    );
    assert.equal(code, 0);
    assert.deepEqual(writes(client), [], `${results} on a branch writes nothing`);
    assert.equal(client.issues[0].state, 'open');
    assert.ok(h.lines.some((line) => line.includes('refs/heads/feature/x')));
  }
});

test('the branch guard uses the repository default branch, not a fixed name', async () => {
  const client = fakeClient([], { defaultBranch: 'trunk' });
  await run({ GITHUB_REF: 'refs/heads/main' }, client);
  assert.deepEqual(writes(client), []);
  await run({ GITHUB_REF: 'refs/heads/trunk' }, client);
  assert.equal(client.issues.length, 1);
});

test('workflow_dispatch on the default branch is acted on like a scheduled run', async () => {
  const client = fakeClient();
  await run({ GITHUB_EVENT_NAME: 'workflow_dispatch' }, client);
  assert.equal(client.issues.length, 1);
});

test('an API error exits non-zero, warns, and writes one summary line', async () => {
  const client = fakeClient();
  client.listOpenIssues = async () => {
    throw new Error('GitHub API GET /repos/owner/repo/issues answered 503');
  };
  const h = harness();
  const code = await run({}, client, h);

  assert.equal(code, 1);
  assert.match(h.lines.join('\n'), /::warning::.*503/);
  assert.equal(h.summary.length, 1);
  assert.match(h.summary[0], /Sage uptime/);
  assert.match(h.summary[0], /503/);
});

test('an error message carrying the token is redacted in the log and the summary', async () => {
  const client = fakeClient();
  client.listOpenIssues = async () => {
    throw new Error(`proxy refused Authorization: Bearer ${FAKE_TOKEN}`);
  };
  const h = harness();
  const code = await run({}, client, h);

  assert.equal(code, 1);
  const everything = [...h.lines, ...h.summary].join('\n');
  assert.ok(!everything.includes(FAKE_TOKEN), 'token never printed');
  assert.match(everything, /\[redacted\]/);
});

test('a label that cannot be created does not stop the issue', async () => {
  const client = fakeClient();
  client.ensureLabel = async () => {
    throw new Error('GitHub API POST /repos/owner/repo/labels answered 403');
  };
  const h = harness();
  const code = await run({}, client, h);
  assert.equal(code, 0);
  assert.equal(client.issues.length, 1);
  assert.match(h.lines.join('\n'), /::warning::.*label/);
});

test('missing token is a failure with a warning and a summary line', async () => {
  const h = harness();
  const code = await main({ env: baseEnv({ GITHUB_TOKEN: '' }), log: h.log, writeSummary: h.writeSummary, now: NOW });
  assert.equal(code, 1);
  assert.match(h.lines.join('\n'), /::warning::.*GITHUB_TOKEN/);
  assert.equal(h.summary.length, 1);
});

test('flapping: a green run closes an issue with recent activity without a comment', async () => {
  const client = fakeClient([
    { number: 7, title: issueTitle('Sage uptime'), comments: [{ body: 'Still failing: x', createdAt: iso(NOW - 10 * 60 * 1000) }] },
  ]);
  const code = await run({ MONITOR_RESULTS: 'success' }, client);
  assert.equal(code, 0);
  assert.equal(client.issues[0].state, 'closed', 'the state change still happens');
  assert.equal(client.issues[0].comments.length, 1, 'no new comment');
});

test('flapping: a red run reopens an issue with recent activity without a comment', async () => {
  const client = fakeClient([
    {
      number: 7,
      title: issueTitle('Sage uptime'),
      state: 'closed',
      closedAt: iso(NOW - 5 * 60 * 1000),
      stateReason: 'completed',
      comments: [{ body: 'Passing again: x', createdAt: iso(NOW - 5 * 60 * 1000) }],
    },
  ]);
  await run({}, client);
  assert.equal(client.issues.length, 1, 'no new issue');
  assert.equal(client.issues[0].state, 'open', 'the state change still happens');
  assert.equal(client.issues[0].comments.length, 1, 'no new comment');
});

test('flapping: alternating runs inside the window add no comments after the first', async () => {
  const client = fakeClient();
  for (const results of ['failure', 'success', 'failure', 'success', 'failure']) {
    await run({ MONITOR_RESULTS: results }, client);
  }
  assert.equal(client.issues.length, 1);
  assert.equal(client.issues[0].state, 'open');
  assert.equal(client.issues[0].comments.length, 0, 'the issue body was the last word in the window');
});

test('a repository whose default branch cannot be read is a monitor failure', async () => {
  const client = fakeClient([{ number: 7, title: issueTitle('Sage uptime') }], { defaultBranch: null });
  const h = harness();
  const code = await run({}, client, h);
  assert.equal(code, 1);
  assert.match(h.lines.join('\n'), /::warning::.*default branch/);
  assert.equal(h.summary.length, 1);
  assert.match(h.summary[0], /default branch/);
  assert.deepEqual(writes(client), []);
});

test('a 404 on the repository through the real client is a monitor failure', async () => {
  const client = realClient(async () => new Response('{"message":"Not Found"}', { status: 404 }));
  const h = harness();
  const code = await run({}, client, h);
  assert.equal(code, 1);
  assert.equal(h.summary.length, 1);
  assert.ok(![...h.lines, ...h.summary].join('\n').includes('Not Found'), 'no response body');
});

test('an issue a person closed as not planned is not reopened and nothing new is opened', async () => {
  const client = fakeClient([
    { number: 5, title: issueTitle('Sage uptime'), state: 'closed', closedAt: iso(NOW - 3 * DAY), stateReason: 'completed' },
    { number: 7, title: issueTitle('Sage uptime'), state: 'closed', closedAt: iso(NOW - DAY), stateReason: 'not_planned' },
  ]);
  const h = harness();
  const code = await run({}, client, h);
  assert.equal(code, 0);
  assert.deepEqual(writes(client), []);
  assert.equal(client.issues.length, 2);
  assert.ok(client.issues.every((issue) => issue.state === 'closed'));
  assert.equal(h.lines.filter((line) => /not planned/.test(line)).length, 1, 'one line says why');
});

test('a not-planned close older than a later completed close does not block the reopen', async () => {
  const client = fakeClient([
    { number: 5, title: issueTitle('Sage uptime'), state: 'closed', closedAt: iso(NOW - 3 * DAY), stateReason: 'not_planned' },
    { number: 7, title: issueTitle('Sage uptime'), state: 'closed', closedAt: iso(NOW - DAY), stateReason: 'completed' },
  ]);
  await run({}, client);
  assert.equal(client.issues.find((issue) => issue.number === 7).state, 'open');
  assert.equal(client.issues.find((issue) => issue.number === 5).state, 'closed');
});

function fullPages(pagesFull) {
  const pages = [];
  const fetchImpl = async (url) => {
    const page = Number(new URL(url).searchParams.get('page'));
    pages.push(page);
    const size = page <= pagesFull ? 100 : 3;
    return Response.json(Array.from({ length: size }, (_, i) => ({ number: page * 1000 + i, title: `t${i}`, labels: [] })));
  };
  return { pages, fetchImpl };
}

test('the open-issue lookup warns when it reaches its page limit', async () => {
  const { pages, fetchImpl } = fullPages(Infinity);
  const h = harness();
  const client = createGitHubClient({ token: FAKE_TOKEN, repository: 'owner/repo', fetchImpl, log: h.log });
  const issues = await client.listOpenIssues();
  assert.equal(issues.length, 1000);
  assert.deepEqual(pages, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'stops at page 10');
  assert.equal(h.lines.filter((line) => /::warning::.*may be incomplete/.test(line)).length, 1);
});

test('the open-issue lookup does not warn when the last page is partial', async () => {
  const { pages, fetchImpl } = fullPages(9);
  const h = harness();
  const client = createGitHubClient({ token: FAKE_TOKEN, repository: 'owner/repo', fetchImpl, log: h.log });
  await client.listOpenIssues();
  assert.equal(pages.length, 10);
  assert.deepEqual(h.lines, []);
});

test('main passes its log to the real client', async () => {
  const { fetchImpl } = fullPages(Infinity);
  const routed = async (url, init) =>
    new URL(url).pathname === '/repos/owner/repo' ? Response.json({ default_branch: 'main' }) : fetchImpl(url, init);
  const h = harness();
  const env = baseEnv({ MONITOR_RESULTS: 'success' });
  const code = await main({ env, log: h.log, writeSummary: h.writeSummary, now: NOW, fetchImpl: routed });
  assert.equal(code, 0);
  assert.ok(h.lines.some((line) => /may be incomplete/.test(line)));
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

// ---- The real client, over a fake fetch ----

function realClient(fetchImpl, timeoutMs) {
  return createGitHubClient({ token: FAKE_TOKEN, repository: 'owner/repo', apiUrl: 'https://api.github.com', fetchImpl, timeoutMs });
}

test('the real client sends the token only in the authorization header and gives each call a timeout', async () => {
  const seen = [];
  const client = realClient(async (url, init) => {
    seen.push({ url, init });
    return Response.json({ default_branch: 'main' });
  });
  assert.equal(await client.getDefaultBranch(), 'main');
  assert.equal(seen[0].init.headers.authorization, `Bearer ${FAKE_TOKEN}`);
  assert.ok(!seen[0].url.includes(FAKE_TOKEN));
  assert.ok(seen[0].init.signal instanceof AbortSignal, 'every call carries an abort signal');
});

test('the real client times out a hung request', async () => {
  const client = realClient(
    (url, init) =>
      new Promise((_, reject) => {
        const keepAlive = setTimeout(() => {}, 1_000);
        init.signal.addEventListener('abort', () => {
          clearTimeout(keepAlive);
          reject(init.signal.reason);
        });
      }),
    20,
  );
  await assert.rejects(client.getDefaultBranch(), /GET \/repos\/owner\/repo did not answer \(TimeoutError\)/);
});

test('the real client reports a thrown fetch without echoing anything else', async () => {
  const client = realClient(async () => {
    throw new TypeError('fetch failed');
  });
  await assert.rejects(client.listOpenIssues(), /GET \/repos\/owner\/repo\/issues did not answer \(TypeError\)/);
});

test('the real client reports bad JSON without echoing the body', async () => {
  const client = realClient(async () => new Response('<html>secret page body</html>', { status: 200 }));
  await assert.rejects(client.getDefaultBranch(), (error) => {
    assert.match(error.message, /invalid JSON/);
    assert.ok(!error.message.includes('secret page body'));
    return true;
  });
});

test('the real client treats 422 "already exists" on label creation as success', async () => {
  const methods = [];
  const client = realClient(async (url, init) => {
    methods.push(init.method);
    if (init.method === 'GET') return new Response('{}', { status: 404 });
    return Response.json({ message: 'Validation Failed', errors: [{ code: 'already_exists' }] }, { status: 422 });
  });
  await client.ensureLabel(MONITOR_LABEL);
  assert.deepEqual(methods, ['GET', 'POST']);
});

test('the real client does not treat other errors on label creation as success', async () => {
  const client = realClient(async (url, init) =>
    init.method === 'GET' ? new Response('{}', { status: 404 }) : new Response('{}', { status: 403 }),
  );
  await assert.rejects(client.ensureLabel(MONITOR_LABEL), /answered 403/);
});

test('an unavailable API through the real client exits non-zero with a summary and no token', async () => {
  const client = realClient(async () => new Response('{"message":"Service Unavailable"}', { status: 503 }));
  const h = harness();
  const code = await run({}, client, h);
  assert.equal(code, 1);
  const everything = [...h.lines, ...h.summary].join('\n');
  assert.match(everything, /503/);
  assert.ok(!everything.includes(FAKE_TOKEN));
  assert.ok(!everything.includes('Service Unavailable'), 'no response body');
});

test('the real client builds the calls the monitor needs', async () => {
  const seen = [];
  const client = realClient(async (url, init) => {
    const path = url.replace('https://api.github.com', '');
    seen.push(`${init.method} ${path}`);
    if (path.includes('/labels/')) return new Response('{}', { status: 404 });
    if (path.startsWith('/repos/owner/repo/issues?state=open')) {
      return Response.json([
        { number: 3, title: 'x', labels: [{ name: MONITOR_LABEL }], created_at: 'c', closed_at: null, comments: 101 },
        { number: 4, title: 'y', pull_request: {}, labels: [] },
      ]);
    }
    if (path.startsWith('/repos/owner/repo/issues?state=closed')) return Response.json([]);
    if (path.startsWith('/repos/owner/repo/issues/3/comments?')) {
      return Response.json([{ created_at: 'a' }, { created_at: 'b' }]);
    }
    return Response.json({ number: 9 }, { status: 201 });
  });

  assert.deepEqual(await client.listOpenIssues(), [
    { number: 3, title: 'x', labels: [MONITOR_LABEL], createdAt: 'c', closedAt: null, stateReason: null, commentCount: 101 },
  ]);
  assert.equal(await client.newestCommentAt(3, 101), 'b');
  await client.listRecentlyClosedIssues('2026-11-24T12:00:00.000Z');
  await client.ensureLabel(MONITOR_LABEL);
  await client.addLabel(9, MONITOR_LABEL);
  await client.createIssue({ title: 't', body: 'b', labels: [MONITOR_LABEL] });
  await client.createComment(9, 'c');
  await client.closeIssue(9);
  await client.reopenIssue(9);

  assert.deepEqual(seen, [
    'GET /repos/owner/repo/issues?state=open&per_page=100&page=1',
    'GET /repos/owner/repo/issues/3/comments?per_page=100&page=2',
    'GET /repos/owner/repo/issues?state=closed&sort=updated&direction=desc&since=2026-11-24T12%3A00%3A00.000Z&per_page=100&page=1',
    'GET /repos/owner/repo/labels/monitor-red',
    'POST /repos/owner/repo/labels',
    'POST /repos/owner/repo/issues/9/labels',
    'POST /repos/owner/repo/issues',
    'POST /repos/owner/repo/issues/9/comments',
    'PATCH /repos/owner/repo/issues/9',
    'PATCH /repos/owner/repo/issues/9',
  ]);
});

// ---- The workflow files ----

const WORKFLOWS = {
  'sage-uptime.yml': { uptime: null },
  'cron-health.yml': { 'cron-health': null },
  'benchmarks.yml': {
    benchmarks: ['contents: read', 'issues: write'],
    'commit-results': ['contents: write', 'pull-requests: write', 'checks: write'],
  },
};

function jobBlocks(text) {
  const jobsText = text.slice(text.indexOf('\njobs:'));
  const parts = jobsText.split(/^ {2}(?=[a-z][a-z0-9-]*:\s*$)/m).slice(1);
  return Object.fromEntries(parts.map((part) => [part.slice(0, part.indexOf(':')), part]));
}

function jobPermissions(block) {
  const match = block.match(/^ {4}permissions:\n((?: {6}.+\n)+)/m);
  return match ? match[1].trim().split('\n').map((line) => line.trim()) : null;
}

for (const [file, otherJobs] of Object.entries(WORKFLOWS)) {
  test(`${file}: the monitor job waits on every job, runs on the default branch only, and holds only what it needs`, () => {
    const text = readFileSync(resolve(import.meta.dirname, '../../../.github/workflows', file), 'utf8').replaceAll('\r\n', '\n');
    const jobs = jobBlocks(text);
    const monitor = jobs.monitor;
    assert.ok(monitor, 'has a monitor job');

    const needs = monitor.match(/needs: \[([^\]]+)\]/)[1].split(',').map((name) => name.trim());
    assert.deepEqual(needs.sort(), Object.keys(otherJobs).sort(), 'the monitor waits on every other job');
    assert.deepEqual(Object.keys(jobs).sort(), [...Object.keys(otherJobs), 'monitor'].sort());

    assert.match(
      monitor,
      /if: always\(\) && \(github\.event_name == 'schedule' \|\| \(github\.event_name == 'workflow_dispatch' && github\.ref == format\('refs\/heads\/\{0\}', github\.event\.repository\.default_branch\)\)\)$/m,
    );
    assert.match(monitor, /^ {4}continue-on-error: true$/m);
    assert.match(monitor, /^ {4}concurrency:\n {6}group: monitor-\$\{\{ github\.workflow \}\}\n {6}cancel-in-progress: false$/m);
    assert.deepEqual(jobPermissions(monitor), ['contents: read', 'issues: write']);
    assert.match(monitor, /MONITOR_RESULTS: \$\{\{ join\(needs\.\*\.result, ','\) \}\}/);
    assert.match(monitor, /MONITOR_COMMENT_MIN_HOURS: "6"/);
    assert.match(monitor, /node scripts\/ci\/monitor-issue\.mjs/);

    for (const [job, permissions] of Object.entries(otherJobs)) {
      assert.deepEqual(jobPermissions(jobs[job]), permissions, `${job} keeps its permissions`);
    }
    assert.match(text, /^permissions:\n {2}contents: read\n(?! {2})/m, 'workflow-level permissions unchanged');
  });
}
