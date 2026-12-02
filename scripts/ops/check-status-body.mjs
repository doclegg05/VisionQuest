// RH2: the "Ops status" workflow prints production's status body into a
// public log, so it checks the body first and prints it only when every key
// and value has the allowed shape. Anything else prints one fixed line and
// exits 1, without echoing what came back.
//
// A plain-Node copy of src/lib/ops-status/schema.ts, because the workflow
// runs without installing dependencies. src/lib/ops-status/body-check-parity.test.ts
// keeps the two in step: same lists, same pattern, same verdict.
//
// Usage: node scripts/ops/check-status-body.mjs <status.json>
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const OPS_CRON_JOBS = Object.freeze([
  'appointment-reminders', 'job-processor', 'daily-coaching', 'cron-health-monitor',
  'sage-daily-briefing', 'sage-memory-consolidate', 'sage-wager-resolve', 'connect-nudges',
  'evidence-gap-detection', 'goal-stale-detection', 'alert-sync', 'job-board-scrape',
]);
export const EXPECTED_SETTINGS = Object.freeze([
  'DATABASE_URL', 'DIRECT_URL', 'ADMIN_DATABASE_URL', 'RLS_CONTEXT_INJECTION', 'JWT_SECRET',
  'TEACHER_KEY', 'API_KEY_ENCRYPTION_KEY', 'APP_BASE_URL', 'CRON_SECRET', 'INTAKE_WEBHOOK_SECRET',
  'DOCUMENT_VERIFICATION_SECRET', 'AI_LOCAL_ONLY', 'STORAGE_ENDPOINT', 'STORAGE_BUCKET',
  'STORAGE_ACCESS_KEY', 'STORAGE_SECRET_KEY', 'SENTRY_DSN', 'RENDER_GIT_COMMIT',
]);
export const MIGRATION_NAME_PATTERN = /^\d{14}_[a-z0-9_]{1,100}$/;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const FAILURE_MESSAGE = 'The status answer did not match the allowed shape, so it is not printed.';

export const GOOD_STATUS_BODY = Object.freeze({
  success: true,
  error: null,
  data: {
    commit: 'abc1234',
    checkedAt: '2026-12-01T00:00:00.000Z',
    migrations: { state: 'ok', applied: 1, pending: 0, failed: 0, newestApplied: '20260101000000_init' },
    scheduledJobs: { state: 'ok', jobs: [{ name: 'job-processor', registered: true, active: true, lastRunAt: '2026-12-01T00:00:00.000Z', lastResult: 'succeeded' }] },
    queue: { state: 'ok', pending: 0, processing: 0 },
    deadLetters: { state: 'ok', failedJobs: 0, openFailedExtractions: 0 },
    sage: { connected: true },
    settings: { missing: ['SENTRY_DSN'] },
  },
});

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const hasExactly = (value, keys) =>
  isObject(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
const distinct = (list) => new Set(list).size === list.length;
const isTime = (value) => typeof value === 'string' && ISO_TIME.test(value) && !Number.isNaN(Date.parse(value));
const oneOf = (list) => (value) => list.includes(value);
const nullable = (test) => (value) => value === null || test(value);
const readState = oneOf(['ok', 'unavailable']);

function validMigrations(value) {
  return hasExactly(value, ['state', 'applied', 'pending', 'failed', 'newestApplied'])
    && oneOf(['ok', 'pending', 'failed', 'unavailable'])(value.state)
    && [value.applied, value.pending, value.failed].every(nullable(isCount))
    && nullable((name) => typeof name === 'string' && MIGRATION_NAME_PATTERN.test(name))(value.newestApplied);
}

function validJob(job) {
  return hasExactly(job, ['name', 'registered', 'active', 'lastRunAt', 'lastResult'])
    && oneOf(OPS_CRON_JOBS)(job.name) && typeof job.registered === 'boolean'
    && nullable((v) => typeof v === 'boolean')(job.active) && nullable(isTime)(job.lastRunAt)
    && oneOf(['succeeded', 'failed', 'running', 'other', 'never'])(job.lastResult);
}

function validCounts(value, keys) {
  return hasExactly(value, ['state', ...keys]) && readState(value.state) && keys.every((key) => nullable(isCount)(value[key]));
}

function validData(data) {
  return hasExactly(data, ['commit', 'checkedAt', 'migrations', 'scheduledJobs', 'queue', 'deadLetters', 'sage', 'settings'])
    && nullable((v) => typeof v === 'string' && /^[0-9a-f]{7}$/.test(v))(data.commit) && isTime(data.checkedAt)
    && validMigrations(data.migrations)
    && hasExactly(data.scheduledJobs, ['state', 'jobs']) && readState(data.scheduledJobs.state)
    && Array.isArray(data.scheduledJobs.jobs) && data.scheduledJobs.jobs.length <= OPS_CRON_JOBS.length && data.scheduledJobs.jobs.every(validJob) && distinct(data.scheduledJobs.jobs.map((job) => job.name))
    && validCounts(data.queue, ['pending', 'processing'])
    && validCounts(data.deadLetters, ['failedJobs', 'openFailedExtractions'])
    && hasExactly(data.sage, ['connected']) && typeof data.sage.connected === 'boolean'
    && hasExactly(data.settings, ['missing']) && Array.isArray(data.settings.missing)
    && data.settings.missing.length <= EXPECTED_SETTINGS.length && data.settings.missing.every(oneOf(EXPECTED_SETTINGS)) && distinct(data.settings.missing);
}

export function validStatusBody(body) {
  return hasExactly(body, ['success', 'data', 'error']) && body.success === true && body.error === null && validData(body.data);
}

function main(file) {
  let body;
  try {
    body = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    body = undefined;
  }
  if (!validStatusBody(body)) {
    console.error(`::error::${FAILURE_MESSAGE}`);
    process.exitCode = 1;
    return;
  }
  console.log(JSON.stringify(body, null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main(process.argv[2] ?? '');
