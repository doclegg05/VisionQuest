#!/usr/bin/env node
// Turns a scheduled workflow's result into one GitHub issue (MON1).
//
// Red run: open an issue labelled `monitor-red` titled with the workflow's
// name, or add one comment to the issue already open for that workflow.
// Green run: close that issue with one comment linking the passing run.
//
// The issue text names the workflow and links the run, nothing else. No log
// text, no step output, no environment values: a log can carry a student
// identifier.
//
// It acts on `schedule` and `workflow_dispatch` runs only. It always exits 0:
// a broken monitor must not hide or replace the result of the job it reports
// on, so any problem is printed as a `::warning::` in the job log instead.
//
// Inputs, all from the environment GitHub Actions sets:
//   GITHUB_TOKEN        sent only to the GitHub API, never printed
//   GITHUB_REPOSITORY   owner/repo
//   GITHUB_SERVER_URL, GITHUB_API_URL, GITHUB_RUN_ID, GITHUB_WORKFLOW,
//   GITHUB_EVENT_NAME
//   MONITOR_RESULTS     `${{ join(needs.*.result, ',') }}` from the workflow

import { pathToFileURL } from 'node:url';

export const MONITOR_LABEL = 'monitor-red';
const LABEL_COLOR = 'b60205';
const ACTED_ON_EVENTS = new Set(['schedule', 'workflow_dispatch']);
const RED_RESULTS = new Set(['failure', 'cancelled']);

export function issueTitle(workflow) {
  return `Monitor red: ${workflow}`;
}

/** 'red' if any job failed or was cancelled, 'green' if one succeeded, else 'none'. */
export function decideOutcome(results) {
  const list = String(results ?? '')
    .split(',')
    .map((result) => result.trim())
    .filter(Boolean);
  if (list.some((result) => RED_RESULTS.has(result))) return 'red';
  if (list.includes('success')) return 'green';
  return 'none';
}

/** The GitHub calls the monitor makes. Tests pass a fake with the same methods. */
export function createGitHubClient({ token, repository, apiUrl = 'https://api.github.com', fetchImpl = fetch }) {
  const base = `${apiUrl.replace(/\/$/, '')}/repos/${repository}`;

  async function call(method, path, body) {
    const response = await fetchImpl(`${base}${path}`, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'x-github-api-version': '2022-11-28',
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (method === 'GET' && response.status === 404) return null;
    if (!response.ok) {
      // Status and path only: the response body is not echoed into the log.
      throw new Error(`GitHub API ${method} /repos/${repository}${path.split('?')[0]} answered ${response.status}`);
    }
    return response.status === 204 ? null : response.json();
  }

  return {
    async listOpenIssues(label) {
      const issues = await call('GET', `/issues?state=open&labels=${encodeURIComponent(label)}&per_page=100`);
      return (issues ?? [])
        .filter((issue) => !issue.pull_request)
        .map(({ number, title }) => ({ number, title }));
    },
    async ensureLabel(name) {
      const existing = await call('GET', `/labels/${encodeURIComponent(name)}`);
      if (existing) return;
      await call('POST', '/labels', {
        name,
        color: LABEL_COLOR,
        description: 'A scheduled workflow is failing (scripts/ci/monitor-issue.mjs)',
      });
    },
    async createIssue({ title, body, labels }) {
      const issue = await call('POST', '/issues', { title, body, labels });
      return { number: issue.number };
    },
    async createComment(number, body) {
      await call('POST', `/issues/${number}/comments`, { body });
    },
    async closeIssue(number) {
      await call('PATCH', `/issues/${number}`, { state: 'closed', state_reason: 'completed' });
    },
  };
}

function readRun(env) {
  const server = (env.GITHUB_SERVER_URL || 'https://github.com').replace(/\/$/, '');
  return {
    workflow: env.GITHUB_WORKFLOW,
    runUrl: `${server}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`,
  };
}

async function report({ client, outcome, workflow, runUrl, log }) {
  const title = issueTitle(workflow);
  const open = (await client.listOpenIssues(MONITOR_LABEL)).find((issue) => issue.title === title);

  if (outcome === 'green') {
    if (!open) return log(`monitor-issue: ${workflow} passed and has no open issue.`);
    await client.createComment(open.number, `Passing again: ${runUrl}`);
    await client.closeIssue(open.number);
    return log(`monitor-issue: closed #${open.number}, ${workflow} passed.`);
  }

  if (open) {
    await client.createComment(open.number, `Still failing: ${runUrl}`);
    return log(`monitor-issue: commented on #${open.number}, ${workflow} failed again.`);
  }

  // The label must exist before the issue: the next run finds the issue by it.
  await client.ensureLabel(MONITOR_LABEL);
  const body = [
    `The scheduled workflow **${workflow}** failed.`,
    '',
    `Run: ${runUrl}`,
    '',
    'Later failed runs add a comment here. The next passing run closes this issue.',
  ].join('\n');
  const created = await client.createIssue({ title, body, labels: [MONITOR_LABEL] });
  return log(`monitor-issue: opened #${created.number} for ${workflow}.`);
}

/** Never throws and always returns 0. */
export async function main({ env = process.env, client, log = console.log } = {}) {
  try {
    const event = env.GITHUB_EVENT_NAME;
    if (!ACTED_ON_EVENTS.has(event)) {
      log(`monitor-issue: ${event || 'unknown'} event, nothing to report.`);
      return 0;
    }
    const outcome = decideOutcome(env.MONITOR_RESULTS);
    if (outcome === 'none') {
      log('monitor-issue: no job succeeded or failed, nothing to report.');
      return 0;
    }
    for (const name of ['GITHUB_TOKEN', 'GITHUB_REPOSITORY', 'GITHUB_RUN_ID', 'GITHUB_WORKFLOW']) {
      if (!env[name]) {
        log(`::warning::monitor-issue: ${name} is not set, so no issue was opened or closed.`);
        return 0;
      }
    }
    const github =
      client ??
      createGitHubClient({ token: env.GITHUB_TOKEN, repository: env.GITHUB_REPOSITORY, apiUrl: env.GITHUB_API_URL });
    await report({ client: github, outcome, ...readRun(env), log });
  } catch (error) {
    const raw = error instanceof Error ? error.message : String(error);
    const message = env.GITHUB_TOKEN ? raw.replaceAll(env.GITHUB_TOKEN, '[redacted]') : raw;
    log(`::warning::monitor-issue: could not update the monitor issue (${message}). The job's own result stands.`);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main();
}
