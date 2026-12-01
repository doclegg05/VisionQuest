#!/usr/bin/env node
// Turns a scheduled workflow's result into one GitHub issue (MON1).
//
// Red run: keep the issue titled `Monitor red: <workflow>` open. With no open
// issue, reopen the newest one with that title closed in the last 7 days
// (unless a person closed it as not planned, which stops the monitor), or
// open a new one labelled `monitor-red`. Green run: close the open issue.
// Each red or green run changes the state, but adds a comment linking the run
// only when the issue's newest comment is older than
// MONITOR_COMMENT_MIN_HOURS (default 6), so a flapping check stays quiet.
//
// The issue is found by its exact title. The label is for people and is put
// back when it is missing; it is never the key.
//
// The issue text names the workflow and links the run, nothing else. No log
// text, no step output, no environment values: a log can carry a student
// identifier.
//
// It acts on `schedule` and `workflow_dispatch` runs of the repository's
// default branch only. When it cannot do its job (an API error or timeout, a
// default branch it cannot read) it prints a `::warning::`,
// writes one line to the step summary and exits 1. The workflow runs it in a
// `continue-on-error` job, so the monitor shows failed while the run keeps
// its own result.
//
// Inputs, all from the environment:
//   GITHUB_TOKEN        sent only in the API's authorization header
//   GITHUB_REPOSITORY, GITHUB_SERVER_URL, GITHUB_API_URL, GITHUB_RUN_ID,
//   GITHUB_WORKFLOW, GITHUB_EVENT_NAME, GITHUB_REF, GITHUB_STEP_SUMMARY
//   MONITOR_RESULTS            `${{ join(needs.*.result, ',') }}`
//   MONITOR_COMMENT_MIN_HOURS  hours between comments on one issue

import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const MONITOR_LABEL = 'monitor-red';
const LABEL_COLOR = 'b60205';
const LABEL_DESCRIPTION = 'A scheduled workflow is failing (scripts/ci/monitor-issue.mjs)';
const ACTED_ON_EVENTS = new Set(['schedule', 'workflow_dispatch']);
const RED_RESULTS = new Set(['failure', 'cancelled']);
const DEFAULT_COMMENT_MIN_HOURS = 6;
const REOPEN_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15_000;
const PER_PAGE = 100;
const MAX_PAGES = 10;
const REQUIRED_ENV = ['GITHUB_TOKEN', 'GITHUB_REPOSITORY', 'GITHUB_RUN_ID', 'GITHUB_WORKFLOW', 'GITHUB_REF'];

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

function toIssue(raw) {
  return {
    number: raw.number,
    title: raw.title,
    labels: (raw.labels ?? []).map((label) => (typeof label === 'string' ? label : label.name)),
    createdAt: raw.created_at,
    closedAt: raw.closed_at,
    stateReason: raw.state_reason ?? null,
    commentCount: raw.comments,
  };
}

// One request with a timeout. Errors name the method, the path and the
// status only: no response body, no token.
function createRequester({ token, repository, apiUrl, fetchImpl, timeoutMs }) {
  const base = `${apiUrl.replace(/\/$/, '')}/repos/${repository}`;
  return async function call(method, path, body, { allow = [] } = {}) {
    const where = `${method} /repos/${repository}${path.split('?')[0]}`;
    let response;
    try {
      response = await fetchImpl(`${base}${path}`, {
        method,
        headers: {
          accept: 'application/vnd.github+json',
          authorization: `Bearer ${token}`,
          'x-github-api-version': '2022-11-28',
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw new Error(`GitHub API ${where} did not answer (${error?.name ?? 'Error'})`);
    }
    if (allow.includes(response.status)) return { status: response.status };
    if (method === 'GET' && response.status === 404) return null;
    if (!response.ok) throw new Error(`GitHub API ${where} answered ${response.status}`);
    if (response.status === 204) return null;
    try {
      return await response.json();
    } catch {
      throw new Error(`GitHub API ${where} answered ${response.status} with invalid JSON`);
    }
  };
}

async function listAllIssues(call, query, log) {
  const issues = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const batch = (await call('GET', `/issues?${query}&per_page=${PER_PAGE}&page=${page}`)) ?? [];
    issues.push(...batch.filter((issue) => !issue.pull_request).map(toIssue));
    if (batch.length < PER_PAGE) return issues;
  }
  log(`::warning::monitor-issue: read the limit of ${MAX_PAGES * PER_PAGE} issues, so the title lookup may be incomplete.`);
  return issues;
}

/** The GitHub calls the monitor makes. Tests pass a fake with the same methods. */
export function createGitHubClient({
  token,
  repository,
  apiUrl = 'https://api.github.com',
  fetchImpl = fetch,
  timeoutMs = REQUEST_TIMEOUT_MS,
  log = console.log,
}) {
  const call = createRequester({ token, repository, apiUrl, fetchImpl, timeoutMs });
  const listIssues = (query) => listAllIssues(call, query, log);

  return {
    async getDefaultBranch() {
      return (await call('GET', ''))?.default_branch;
    },
    listOpenIssues: () => listIssues('state=open'),
    listRecentlyClosedIssues(sinceIso) {
      return listIssues(`state=closed&sort=updated&direction=desc&since=${encodeURIComponent(sinceIso)}`);
    },
    async newestCommentAt(number, commentCount) {
      if (!commentCount) return null;
      const lastPage = Math.ceil(commentCount / PER_PAGE);
      const comments = (await call('GET', `/issues/${number}/comments?per_page=${PER_PAGE}&page=${lastPage}`)) ?? [];
      return comments.at(-1)?.created_at ?? null;
    },
    async ensureLabel(name) {
      if (await call('GET', `/labels/${encodeURIComponent(name)}`)) return;
      // 422 means another run created it first.
      await call('POST', '/labels', { name, color: LABEL_COLOR, description: LABEL_DESCRIPTION }, { allow: [422] });
    },
    async addLabel(number, name) {
      await call('POST', `/issues/${number}/labels`, { labels: [name] });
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
    async reopenIssue(number) {
      await call('PATCH', `/issues/${number}`, { state: 'open' });
    },
  };
}

function readCommentWindowMs(raw) {
  const hours = Number(raw);
  return (Number.isFinite(hours) && hours >= 0 ? hours : DEFAULT_COMMENT_MIN_HOURS) * 60 * 60 * 1000;
}

/** Label problems never stop the report: the title, not the label, finds the issue. */
async function labelBestEffort(ctx, fn) {
  try {
    await fn();
    return true;
  } catch (error) {
    ctx.log(`::warning::monitor-issue: could not set the ${MONITOR_LABEL} label (${ctx.redact(error)}).`);
    return false;
  }
}

async function restoreLabel(ctx, issue) {
  if (issue.labels.includes(MONITOR_LABEL)) return;
  await labelBestEffort(ctx, async () => {
    await ctx.client.ensureLabel(MONITOR_LABEL);
    await ctx.client.addLabel(issue.number, MONITOR_LABEL);
  });
}

/**
 * One comment per window per issue, whatever it says: "still failing",
 * "failing again" and "passing again" all count, so a check that flaps every
 * few minutes changes the issue's state each time but comments rarely.
 */
async function commentIfQuiet(ctx, issue, text) {
  const newest = (await ctx.client.newestCommentAt(issue.number, issue.commentCount)) ?? issue.createdAt;
  if (newest && ctx.now - Date.parse(newest) < ctx.commentWindowMs) {
    ctx.log(`monitor-issue: #${issue.number} had activity within the comment window, no comment added.`);
    return;
  }
  await ctx.client.createComment(issue.number, `${text}: ${ctx.runUrl}`);
}

async function findRecentlyClosed(ctx) {
  const cutoff = ctx.now - REOPEN_WINDOW_MS;
  const closed = await ctx.client.listRecentlyClosedIssues(new Date(cutoff).toISOString());
  return closed
    .filter((issue) => issue.title === ctx.title && issue.closedAt && Date.parse(issue.closedAt) >= cutoff)
    .sort((a, b) => Date.parse(b.closedAt) - Date.parse(a.closedAt))[0];
}

async function openNew(ctx) {
  const labelled = await labelBestEffort(ctx, () => ctx.client.ensureLabel(MONITOR_LABEL));
  const body = [
    `The scheduled workflow **${ctx.workflow}** failed or was cancelled.`,
    '',
    `Run: ${ctx.runUrl}`,
    '',
    'Later runs comment here at most once per comment window. The next passing run closes this issue.',
  ].join('\n');
  const created = await ctx.client.createIssue({ title: ctx.title, body, labels: labelled ? [MONITOR_LABEL] : [] });
  ctx.log(`monitor-issue: opened #${created.number} for ${ctx.workflow}.`);
}

async function reportRed(ctx, open) {
  if (open) {
    await restoreLabel(ctx, open);
    await commentIfQuiet(ctx, open, 'Still failing');
    return ctx.log(`monitor-issue: ${ctx.workflow} failed again, #${open.number} stays open.`);
  }
  const recent = await findRecentlyClosed(ctx);
  if (!recent) return openNew(ctx);
  if (recent.stateReason === 'not_planned') {
    return ctx.log(`monitor-issue: #${recent.number} was closed as not planned, so it stays closed and no issue is opened.`);
  }
  await ctx.client.reopenIssue(recent.number);
  await commentIfQuiet(ctx, recent, 'Failing again');
  await restoreLabel(ctx, recent);
  return ctx.log(`monitor-issue: reopened #${recent.number} for ${ctx.workflow}.`);
}

async function report(ctx) {
  const open = (await ctx.client.listOpenIssues())
    .filter((issue) => issue.title === ctx.title)
    .sort((a, b) => a.number - b.number)[0];
  if (ctx.outcome === 'red') return reportRed(ctx, open);
  if (!open) return ctx.log(`monitor-issue: ${ctx.workflow} passed and has no open issue.`);
  await commentIfQuiet(ctx, open, 'Passing again');
  await ctx.client.closeIssue(open.number);
  return ctx.log(`monitor-issue: closed #${open.number}, ${ctx.workflow} passed.`);
}

function makeRedactor(token) {
  return (error) => {
    const raw = error instanceof Error ? error.message : String(error);
    return token ? raw.replaceAll(token, '[redacted]') : raw;
  };
}

function appendSummary(env) {
  return (line) => {
    if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${line}\n`);
  };
}

function clientOptions(env) {
  return { token: env.GITHUB_TOKEN, repository: env.GITHUB_REPOSITORY, apiUrl: env.GITHUB_API_URL || undefined };
}

function skipReason(env, outcome) {
  if (!ACTED_ON_EVENTS.has(env.GITHUB_EVENT_NAME)) return `${env.GITHUB_EVENT_NAME || 'unknown'} event`;
  if (outcome === 'none') return 'no job succeeded or failed';
  return null;
}

/** Returns 0 when it reported or had nothing to report, 1 when it could not do its job. */
export async function main({ env = process.env, client, log = console.log, writeSummary, now = Date.now(), fetchImpl } = {}) {
  const redact = makeRedactor(env.GITHUB_TOKEN);
  const summary = writeSummary ?? appendSummary(env);
  const fail = (reason) => {
    log(`::warning::monitor-issue: ${reason}. The run's own result stands.`);
    try {
      summary(`Monitor issue not updated for ${env.GITHUB_WORKFLOW || 'this workflow'}: ${reason}.`);
    } catch (error) {
      log(`::warning::monitor-issue: could not write the step summary (${redact(error)}).`);
    }
    return 1;
  };

  try {
    const outcome = decideOutcome(env.MONITOR_RESULTS);
    const skip = skipReason(env, outcome);
    if (skip) {
      log(`monitor-issue: ${skip}, nothing to report.`);
      return 0;
    }
    const missing = REQUIRED_ENV.find((name) => !env[name]);
    if (missing) return fail(`${missing} is not set`);

    const github = client ?? createGitHubClient({ ...clientOptions(env), log, ...(fetchImpl ? { fetchImpl } : {}) });
    const defaultBranch = await github.getDefaultBranch();
    if (!defaultBranch) return fail(`could not read the default branch of ${env.GITHUB_REPOSITORY}`);
    if (env.GITHUB_REF !== `refs/heads/${defaultBranch}`) {
      log(`monitor-issue: ${env.GITHUB_REF} is not the default branch, nothing to report.`);
      return 0;
    }
    const server = (env.GITHUB_SERVER_URL || 'https://github.com').replace(/\/$/, '');
    await report({
      client: github,
      outcome,
      now,
      log,
      redact,
      workflow: env.GITHUB_WORKFLOW,
      title: issueTitle(env.GITHUB_WORKFLOW),
      runUrl: `${server}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`,
      commentWindowMs: readCommentWindowMs(env.MONITOR_COMMENT_MIN_HOURS),
    });
    return 0;
  } catch (error) {
    return fail(`could not update the monitor issue (${redact(error)})`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main();
}
