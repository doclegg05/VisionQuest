/**
 * bench suite: cron-health (config/benchmarks/cron-health.json)
 *
 * Wraps the exact verdict logic the nightly cron-health.yml workflow gates
 * on — `evaluateCronHealth()` in scripts/lib/cron-health.mjs, run via the
 * importable core `runCronHealthCheck()` this session added to
 * scripts/cron-health-check.mjs — rather than a second copy of that logic.
 * `expected_jobs_healthy` is the fraction of the 8 EXPECTED_CRON_JOBS
 * (scripts/lib/cron-health.mjs) that are present, active, and last
 * succeeded; `pending_background_jobs` is the current BackgroundJob
 * "pending" count, reported as info because its disposition is an owner
 * call (D4 in .claude/MEMORY.md), not a floor this suite can set.
 *
 * Needs prod-readonly: ctx.env.prodReadonlyUrl (BENCH_PROD_READONLY_URL) —
 * the runner will not even call run() without it. As a convenience for
 * direct/manual invocation only (the runner's own `requires` gate does not
 * know about this), CRON_CHECK_DATABASE_URL is also accepted directly from
 * process.env.
 *
 * Since MON2 (PR #312) runCronHealthCheck() reads only
 * monitoring.cron_health(). This suite has no supported production key
 * today, so against production it reports skipped. The monitor key
 * (vq_cron_monitor) belongs only in the `cron-health` environment's
 * CRON_CHECK_DATABASE_URL, which only `main` can read, and must never be
 * stored in BENCH_PROD_READONLY_URL, a repository-level secret any pushed
 * branch of this public repository can read. No postgres-role connection
 * string may ever be stored as a repository-level secret. Whether to retire
 * this suite's production path is the owner's decision, not made yet.
 */

import { EXPECTED_CRON_JOBS } from "../../lib/cron-health.mjs";
import { runCronHealthCheck } from "../../cron-health-check.mjs";
import { selfTest } from "../lib/self-test.mjs";

/**
 * Pure mapping from evaluateCronHealth()'s output to this suite's two
 * metrics, tested without a database in cron-health.test.mjs.
 *
 * @param {ReturnType<typeof import("../../lib/cron-health.mjs").evaluateCronHealth>} evaluation
 * @param {{ countsByStatus: ReadonlyArray<{ status: string, count: number }>, oldestPendingCreatedAt: unknown }} backgroundJobs
 * @param {ReadonlyArray<string>} expected the EXPECTED_CRON_JOBS list (a parameter so the test can pin a small fixture list rather than depend on the repo's current job count)
 */
export function toMetrics(evaluation, backgroundJobs, expected) {
  const healthyCount = evaluation.jobs.filter((job) => job.problem === null).length;
  const pendingCount = backgroundJobs.countsByStatus.find((row) => row.status === "pending")?.count ?? 0;

  return {
    metrics: [
      {
        id: "expected_jobs_healthy",
        value: healthyCount / expected.length,
        n: expected.length,
        details: {
          jobs: evaluation.jobs.map((job) => ({
            jobname: job.jobname,
            present: job.present,
            active: job.active,
            problem: job.problem,
          })),
          httpResponses: evaluation.httpResponses,
          problems: evaluation.problems,
        },
      },
      {
        id: "pending_background_jobs",
        value: pendingCount,
        details: {
          countsByStatus: backgroundJobs.countsByStatus,
          oldestPendingCreatedAt: backgroundJobs.oldestPendingCreatedAt,
        },
      },
    ],
  };
}

/** @param {object} ctx @returns {Promise<{ metrics: Array<object> }>} */
export async function run(ctx) {
  const url = ctx.env.prodReadonlyUrl || process.env.CRON_CHECK_DATABASE_URL?.trim() || null;
  if (!url) {
    throw new Error(
      "cron-health requires prod-readonly: set BENCH_PROD_READONLY_URL (or CRON_CHECK_DATABASE_URL)."
    );
  }

  const { evaluation, backgroundJobs } = await runCronHealthCheck(url);
  return toMetrics(evaluation, backgroundJobs, EXPECTED_CRON_JOBS);
}

await selfTest(import.meta.url, run);
