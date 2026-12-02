/**
 * Verdict logic for scripts/cron-health-check.mjs — pure, no database.
 *
 * Rows in (cron.job, the latest cron.job_run_details row per job, BackgroundJob
 * aggregates) → { ok, problems[] } out. Tested in src/lib/cron-health.test.ts.
 *
 * A job is healthy when it is present in cron.job, active, has at least one
 * run, and its most recent run did not fail. An in-progress latest run
 * (pg_cron reports starting/running/sending/connecting before a terminal
 * status) is not a failure.
 *
 * cron.job_run_details cannot see HTTP outcomes: net.http_post/http_get are
 * asynchronous, so a run is recorded succeeded whether the app answered 200,
 * 401, 404, or 500. The outcome lives in net._http_response for pg_net's ttl
 * (default 6 hours). Any non-200, errored, or timed-out row in that window is
 * a problem; an absent or unreadable table is reported but is not a failure
 * on its own.
 */

/**
 * The twelve jobs the scheduled layer must carry
 * (docs/plans/pg-cron-setup-runbook.md; connect-nudges added 2026-09-05,
 * migration 20260905140000_add_connect_nudges_cron, schedule "30 * * * *" —
 * hourly on the half hour, per that migration's own header). Found missing
 * from this list by scripts/bench/suites/scheduled-layer-drift.mjs
 * (config/benchmarks/scheduled-layer-drift.json) the same day the migration
 * landed: exactly the "registered but the health check doesn't know it
 * exists" drift class the 2026-09-01 review found with the four baseline
 * jobs. evidence-gap-detection and goal-stale-detection added 2026-10-15,
 * migration 20261015120000_add_stall_detector_cron (daily, 10:35 and 10:45
 * UTC). alert-sync and job-board-scrape added 2026-10-16, migration
 * 20261016100000_add_alert_sync_and_job_scrape_cron (daily 10:25 UTC; Mondays
 * 10:05 UTC).
 */
export const EXPECTED_CRON_JOBS = Object.freeze([
  "appointment-reminders",
  "job-processor",
  "daily-coaching",
  "cron-health-monitor",
  "sage-daily-briefing",
  "sage-memory-consolidate",
  "sage-wager-resolve",
  "connect-nudges",
  "evidence-gap-detection",
  "goal-stale-detection",
  "alert-sync",
  "job-board-scrape",
]);

const IN_PROGRESS_STATUSES = new Set(["starting", "running", "sending", "connecting"]);

/** pg_net's default ttl for net._http_response rows; the window the check reads. */
export const HTTP_RESPONSE_WINDOW_HOURS = 6;

const HTTP_NOT_QUERIED = Object.freeze({ available: false, reason: "not queried" });

function toIso(value) {
  if (value == null) return "unknown";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
}

/**
 * @typedef {object} LastRun
 * @property {string} status pg_cron run status (succeeded, failed, starting, running, ...)
 * @property {string} startTime ISO timestamp
 * @property {string | null} returnMessage
 */

/**
 * @typedef {object} HttpResponseRow
 * @property {number | bigint} id
 * @property {number | null} status_code
 * @property {string | null} error_msg
 * @property {boolean | null} timed_out
 * @property {Date | string} created
 */

/**
 * @typedef {object} HttpOutcomeGroup one row of monitoring.cron_health()'s "http" section
 * @property {string} outcome "200", another status code, "timed_out", "error" or "no_status"
 * @property {number} count
 * @property {Date | string | null} latestAt
 *
 * @typedef {{ available: true, windowHours: number, rows?: ReadonlyArray<HttpResponseRow>, groups?: ReadonlyArray<HttpOutcomeGroup> } | { available: false, reason: string }} HttpResponsesInput
 * @typedef {{ available: true, windowHours: number, total: number, failed: number } | { available: false, reason: string }} HttpResponsesSummary
 */

/**
 * @typedef {object} CronJobReportRow
 * @property {string} jobname
 * @property {boolean} present
 * @property {boolean} active
 * @property {string | null} schedule
 * @property {LastRun | null} lastRun
 * @property {string | null} problem
 */

/**
 * @param {object} input
 * @param {ReadonlyArray<{ jobname: string, schedule: string, active: boolean }>} input.jobs rows from cron.job
 * @param {ReadonlyArray<{ jobname: string, status: string, start_time: Date | string | null, return_message: string | null }>} input.latestRuns one row per job, the most recent run
 * @param {ReadonlyArray<string>} [input.expected] job names to check (defaults to EXPECTED_CRON_JOBS)
 * @param {HttpResponsesInput} [input.httpResponses] net._http_response rows in the window, or why they could not be read
 * @returns {{ ok: boolean, problems: string[], jobs: CronJobReportRow[], httpResponses: HttpResponsesSummary }}
 */
export function evaluateCronHealth({ jobs, latestRuns, expected = EXPECTED_CRON_JOBS, httpResponses }) {
  const jobByName = new Map(jobs.map((job) => [job.jobname, job]));
  const runByName = new Map(latestRuns.map((run) => [run.jobname, run]));

  const reportRows = expected.map((jobname) => {
    const job = jobByName.get(jobname) ?? null;
    const run = runByName.get(jobname) ?? null;
    const lastRun = run
      ? {
          status: run.status,
          startTime: toIso(run.start_time),
          returnMessage: run.return_message ?? null,
        }
      : null;
    return {
      jobname,
      present: job !== null,
      active: job?.active ?? false,
      schedule: job?.schedule ?? null,
      lastRun,
      problem: describeProblem({ jobname, job, lastRun }),
    };
  });

  const http = summarizeHttpResponses(httpResponses);
  const problems = [
    ...reportRows.flatMap((row) => (row.problem ? [row.problem] : [])),
    ...(http.problem ? [http.problem] : []),
  ];
  return { ok: problems.length === 0, problems, jobs: reportRows, httpResponses: http.summary };
}

/** @param {HttpResponseRow} row */
function classifyHttpFailure(row) {
  if (row.timed_out) return "timed_out";
  if (row.status_code != null && row.status_code !== 200) return `status ${row.status_code}`;
  if (row.error_msg) return "error";
  return null;
}

/**
 * The failures in the window, one entry per kind with its count and latest
 * time. Takes either raw rows (one per response) or the grouped rows
 * monitoring.cron_health() returns (one per outcome), and classifies both the
 * same way: timed out, then a non-200 status, then an error message.
 *
 * @param {Extract<HttpResponsesInput, { available: true }>} input
 * @returns {{ total: number, failures: Array<{ kind: string, count: number, created: string }> }}
 */
function httpFailures(input) {
  if (input.groups) {
    const failures = input.groups
      .filter((group) => group.outcome !== "200" && group.outcome !== "no_status")
      .map((group) => ({
        kind: group.outcome === "timed_out" || group.outcome === "error" ? group.outcome : `status ${group.outcome}`,
        count: group.count,
        created: toIso(group.latestAt),
      }));
    return { total: input.groups.reduce((sum, group) => sum + group.count, 0), failures };
  }
  const failures = input.rows
    .map((row) => ({ kind: classifyHttpFailure(row), count: 1, created: toIso(row.created) }))
    .filter((failure) => failure.kind !== null);
  return { total: input.rows.length, failures };
}

/**
 * One aggregate line for every failed response in the window: kinds counted
 * in order of first appearance, plus the latest failure time. Never a URL,
 * header, or body.
 *
 * @param {HttpResponsesInput | undefined} input
 * @returns {{ summary: HttpResponsesSummary, problem: string | null }}
 */
function summarizeHttpResponses(input) {
  if (!input) return { summary: HTTP_NOT_QUERIED, problem: null };
  if (!input.available) return { summary: { available: false, reason: input.reason }, problem: null };

  const { total, failures } = httpFailures(input);
  const failed = failures.reduce((sum, failure) => sum + failure.count, 0);
  const summary = { available: true, windowHours: input.windowHours, total, failed };
  if (failed === 0) return { summary, problem: null };

  const countsByKind = failures.reduce(
    (counts, failure) => new Map(counts).set(failure.kind, (counts.get(failure.kind) ?? 0) + failure.count),
    new Map()
  );
  const kinds = [...countsByKind].map(([kind, count]) => `${kind} x${count}`).join(", ");
  const latest = failures.map((failure) => failure.created).sort().at(-1);
  const problem = `net._http_response: ${failed} of ${total} responses in the last ${input.windowHours}h failed: ${kinds}; latest failure ${latest}`;
  return { summary, problem };
}

function describeProblem({ jobname, job, lastRun }) {
  if (!job) return `${jobname}: missing from cron.job`;
  if (!job.active) return `${jobname}: registered but inactive`;
  if (!lastRun) return `${jobname}: never run`;
  if (lastRun.status === "succeeded" || IN_PROGRESS_STATUSES.has(lastRun.status)) return null;
  const message = lastRun.returnMessage ?? "(no return_message)";
  return `${jobname}: latest run ${lastRun.status} at ${lastRun.startTime}: ${message}`;
}

/**
 * Aggregate-only report lines. Nothing here carries a payload or a student
 * identifier — counts, names, schedules, timestamps, and the return_message
 * text monitoring.cron_health() lets through (row counts and fixed phrases;
 * anything else arrives as "text withheld").
 *
 * @param {object} input
 * @param {ReturnType<typeof evaluateCronHealth>} input.evaluation
 * @param {{ countsByStatus: ReadonlyArray<{ status: string, count: number }>, oldestPendingCreatedAt: Date | string | null }} input.backgroundJobs
 * @param {{ role: string }} input.connection the role only: Actions logs on this
 *   repository are public, so no host or database name is ever printed
 * @param {string} input.generatedAt ISO timestamp
 * @returns {string[]}
 */
export function formatCronHealthReport({ evaluation, backgroundJobs, connection, generatedAt }) {
  const header = `cron-health-check ${generatedAt} role=${connection.role}`;
  const width = Math.max(...evaluation.jobs.map((row) => row.jobname.length));

  const jobLines = evaluation.jobs.map((row) => {
    const name = row.jobname.padEnd(width);
    if (!row.present) return `  ${name}  MISSING`;
    const state = row.active ? "active" : "INACTIVE";
    const last = row.lastRun ? `last=${row.lastRun.status} ${row.lastRun.startTime}` : "last=never";
    return `  ${name}  present ${state} schedule="${row.schedule}" ${last}`;
  });

  const counts = backgroundJobs.countsByStatus.map((row) => `${row.status}=${row.count}`).join(" ");
  const oldest = backgroundJobs.oldestPendingCreatedAt ? toIso(backgroundJobs.oldestPendingCreatedAt) : "none";
  const backgroundLine = `BackgroundJob: ${counts || "(no rows)"}; oldest pending createdAt=${oldest}`;

  const http = evaluation.httpResponses;
  const httpLine = http.available
    ? `net._http_response (last ${http.windowHours}h): ${http.total} responses, ${http.total - http.failed} ok, ${http.failed} failed`
    : `net._http_response: unavailable (${http.reason})`;

  const problemLines =
    evaluation.problems.length === 0
      ? []
      : [`PROBLEMS (${evaluation.problems.length}):`, ...evaluation.problems.map((problem) => `  - ${problem}`)];

  const verdict = evaluation.ok ? "VERDICT: OK" : "VERDICT: FAIL";

  return [header, ...jobLines, backgroundLine, httpLine, ...problemLines, verdict];
}

/**
 * The one database object the check reads (MON2). It runs with its owner's
 * rights and returns only the summary below, so the check can hold a key for
 * a role whose only grant is EXECUTE on it. Defined in
 * prisma/migrations/20261201120000_cron_health_monitor_role, replaced by
 * 20261201180000_cron_health_function_hardening.
 */
export const HEALTH_SUMMARY_FUNCTION = "monitoring.cron_health()";

/**
 * pg_cron cannot be read, so no job can be judged: the check did not run
 * (exit 2), as before MON2. Reporting twelve missing jobs instead would read
 * as twelve broken jobs.
 */
export class CronUnavailableError extends Error {
  /** @param {string} reason the function's fixed reason text */
  constructor(reason) {
    super(`pg_cron is not readable: ${reason}`);
    this.name = "CronUnavailableError";
  }
}

const SUMMARY_SECTIONS = new Set(["cron_job", "cron_unavailable", "http", "http_unavailable", "queue"]);

/** bigint from Postgres count(*) to a plain number; null stays 0. */
function toCount(value) {
  return value == null ? 0 : Number(value);
}

/**
 * Rows from monitoring.cron_health() to evaluateCronHealth()'s input plus the
 * queue summary. Each row carries a `section`: cron_job (one per job),
 * cron_unavailable, http (one per outcome), http_unavailable, queue (one per
 * status). A section it does not know is refused, so a function that starts
 * returning something new cannot slip into the report unread. A
 * cron_unavailable row throws CronUnavailableError.
 *
 * @param {ReadonlyArray<Record<string, any>>} rows
 * @returns {{ jobs: Array<{ jobname: string, schedule: string, active: boolean }>, latestRuns: Array<{ jobname: string, status: string, start_time: Date | string | null, return_message: string | null }>, httpResponses: HttpResponsesInput, backgroundJobs: { countsByStatus: Array<{ status: string, count: number }>, oldestPendingCreatedAt: Date | string | null } }}
 */
export function fromHealthSummaryRows(rows) {
  const unknown = rows.find((row) => !SUMMARY_SECTIONS.has(row.section));
  if (unknown) throw new Error(`monitoring.cron_health() returned an unknown section: ${String(unknown.section).slice(0, 32)}`);
  const of = (section) => rows.filter((row) => row.section === section);
  const cronGone = of("cron_unavailable")[0];
  if (cronGone) throw new CronUnavailableError(String(cronGone.name));

  const jobRows = of("cron_job");
  const jobs = jobRows.map((row) => ({ jobname: row.name, schedule: row.schedule, active: row.active === true }));
  const latestRuns = jobRows
    .filter((row) => row.last_status != null)
    .map((row) => ({ jobname: row.name, status: row.last_status, start_time: row.last_start, return_message: row.last_message }));

  const httpGone = of("http_unavailable")[0];
  /** @type {HttpResponsesInput} */
  const httpResponses = httpGone
    ? { available: false, reason: httpGone.name }
    : {
        available: true,
        windowHours: HTTP_RESPONSE_WINDOW_HOURS,
        groups: of("http").map((row) => ({ outcome: row.name, count: toCount(row.row_count), latestAt: row.latest_at })),
      };

  const queueRows = of("queue");
  const backgroundJobs = {
    countsByStatus: queueRows.map((row) => ({ status: row.name, count: toCount(row.row_count) })),
    oldestPendingCreatedAt: queueRows.find((row) => row.name === "pending")?.oldest_at ?? null,
  };
  return { jobs, latestRuns, httpResponses, backgroundJobs };
}

/**
 * Reads the summary through any client with Prisma's tagged $queryRaw. Two
 * fixed statements, no parameters: the current role (printed, so a wrong key
 * is visible) and the summary function.
 *
 * @param {{ $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) => Promise<any[]> }} client
 */
export async function fetchHealthSummary(client) {
  const roleRows = await client.$queryRaw`SELECT current_user::text AS role`;
  const rows = await client.$queryRaw`SELECT * FROM monitoring.cron_health()`;
  const { backgroundJobs, ...input } = fromHealthSummaryRows(rows);
  return { evaluation: evaluateCronHealth(input), backgroundJobs, role: roleRows[0]?.role ?? "(unknown)" };
}

/** Every piece of the connection string a message could echo back, longest first. */
function connectionParts(url) {
  try {
    const parsed = new URL(url);
    const user = decodeURIComponent(parsed.username);
    const ref = user.includes(".") ? user.slice(user.lastIndexOf(".") + 1) : "";
    return [parsed.hostname, parsed.port, user, ref, decodeURIComponent(parsed.password), parsed.password, parsed.pathname.replace(/^\//, "")]
      .filter((part) => part.length > 0)
      .sort((a, b) => b.length - a.length);
  } catch {
    return [];
  }
}

const WITHHELD = "(withheld)";
/** Hosts and addresses a message can carry even when they are not in the URL. */
const ADDRESS_PATTERNS = Object.freeze([
  /[\w.-]*\.supabase\.com?\b/gi,
  /\b\d{1,3}(?:\.\d{1,3}){3}\b/g,
  /[0-9a-f]*:[0-9a-f:]*::[0-9a-f:]*|[0-9a-f]*::[0-9a-f:]*|\b(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}\b/gi,
]);

/**
 * One line from a query or connection error with no host, port, user,
 * project ref, password, database name or IP address in it: the Postgres
 * message when there is one, otherwise the first line after Prisma's
 * "Invalid ... invocation" banner. Known parts are removed by plain string
 * replacement, so a password that starts or ends with punctuation goes too;
 * any *.supabase.co(m) host and any IPv4 or IPv6 address are removed whatever
 * they name. Actions logs on this repository are public.
 *
 * @param {unknown} error
 * @param {string} url the connection string, so its parts can be removed
 */
export function describeCheckError(error, url) {
  const message = error instanceof Error ? error.message : String(error);
  const pgMessage = message.match(/Message: `([^`]*)`/)?.[1];
  const firstLine = message
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line && !/^Invalid `prisma/.test(line));
  const line = (pgMessage ?? firstLine ?? "unknown error").replace(/\s*(at|in database)\s+[`"][^`"]*[`"]/g, "");
  const withoutAddresses = ADDRESS_PATTERNS.reduce((text, pattern) => text.replace(pattern, WITHHELD), line);
  return connectionParts(url).reduce((text, part) => text.split(part).join(WITHHELD), withoutAddresses);
}
