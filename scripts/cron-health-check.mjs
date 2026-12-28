#!/usr/bin/env node

/**
 * Read-only health check for the scheduled layer: the twelve Supabase pg_cron
 * jobs and the BackgroundJob queue they drain.
 *
 * Reads one function, monitoring.cron_health() (MON2), which runs with its
 * owner's rights and returns only a summary: per job its name, schedule,
 * active flag and latest run (state, time, and a message only when it is a
 * row count or a fixed phrase); HTTP outcome counts from net._http_response
 * for the last 6 hours (pg_net's default ttl), the only place a wrong
 * CRON_SECRET or an app error shows, because net.http_post/http_get are
 * asynchronous; and BackgroundJob counts by status with the oldest pending
 * time. No payloads, no URLs, no student identifiers.
 *
 * Connection: CRON_CHECK_DATABASE_URL, falling back to DATABASE_URL. In CI it
 * is the vq_cron_monitor role, whose only grant is EXECUTE on that function.
 * Nothing printed names the host or the database: Actions logs on this
 * repository are public.
 *
 * Exit codes:
 *   0  every expected job is present, active, has run, and last succeeded,
 *      and every net._http_response row in the window is a 200
 *   1  at least one job is missing, inactive, never ran, or last failed, or
 *      a response in the window was non-200, errored, or timed out
 *   2  the check did not run: no connection string, or the queries failed
 *      (an absent or unreadable net._http_response is reported, not fatal)
 *
 * Usage:
 *   npm run cron:health
 *   CRON_CHECK_DATABASE_URL='<vq_cron_monitor connection string>' npm run cron:health
 *
 * Query and verdict logic live in scripts/lib/cron-health.mjs (tested in
 * src/lib/cron-health.test.ts and src/lib/cron-health-summary.test.ts). Background: docs/plans/pg-cron-setup-runbook.md.
 */

import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";
import { loadEnvFile } from "./lib/sage-rag-utils.mjs";
import { describeCheckError, fetchHealthSummary, formatCronHealthReport } from "./lib/cron-health.mjs";

const EXIT_OK = 0;
const EXIT_PROBLEMS = 1;
const EXIT_NOT_RUN = 2;

loadEnvFile();

export function resolveConnectionUrl(env) {
  const url = env.CRON_CHECK_DATABASE_URL || env.DATABASE_URL || "";
  return url.trim() || null;
}

/**
 * Importable core: reads monitoring.cron_health() through the given
 * connection string and returns the verdict (no printing, no process.exit).
 * Used by the CLI below and by scripts/bench/suites/cron-health.mjs, so the
 * benchmark measures the same evaluateCronHealth() verdict.
 *
 * Throws on a query failure (function missing, no EXECUTE, bad connection
 * string); callers decide how to report that, and must pass the error
 * through describeCheckError() before printing it.
 *
 * @param {string} url a connection string for vq_cron_monitor (or postgres)
 * @returns {Promise<{ evaluation: ReturnType<typeof import("./lib/cron-health.mjs").evaluateCronHealth>, backgroundJobs: object, connection: { role: string } }>}
 */
export async function runCronHealthCheck(url) {
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  try {
    const { evaluation, backgroundJobs, role } = await fetchHealthSummary(prisma);
    return { evaluation, backgroundJobs, connection: { role } };
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  const url = resolveConnectionUrl(process.env);
  if (!url) {
    console.error(
      "cron-health-check did not run: set CRON_CHECK_DATABASE_URL (or DATABASE_URL) to the vq_cron_monitor connection string."
    );
    return EXIT_NOT_RUN;
  }

  try {
    const { evaluation, backgroundJobs, connection } = await runCronHealthCheck(url);
    const lines = formatCronHealthReport({
      evaluation,
      backgroundJobs,
      connection,
      generatedAt: new Date().toISOString(),
    });
    for (const line of lines) console.log(line);
    return evaluation.ok ? EXIT_OK : EXIT_PROBLEMS;
  } catch (error) {
    console.error(`cron-health-check did not run: ${describeCheckError(error, url)}`);
    return EXIT_NOT_RUN;
  }
}

// Only auto-run when executed directly — importing this module for
// runCronHealthCheck() (contract tests, the benchmark suite) must never
// start a live CLI run or call process.exit.
const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().then((code) => {
    process.exitCode = code;
  });
}
