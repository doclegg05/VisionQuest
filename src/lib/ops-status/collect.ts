import { Prisma } from "@prisma/client";
import { prismaAdmin } from "@/lib/db";
import { shortCommit } from "@/lib/deployed-commit";
import { errorForLog } from "@/lib/log-error";
import { logger } from "@/lib/logger";
import { getSageAvailability } from "@/lib/sage-availability";
import { readMigrationStatus } from "./migrations";
import { EXPECTED_SETTINGS, OPS_CRON_JOBS, type OpsJob, type OpsStatus } from "./schema";

/**
 * Everything `GET /api/ops/status` reports. Reads through `prismaAdmin`
 * because the ledger, pg_cron's tables and BackgroundJob are not visible to
 * the app role (cron.job rows show only to the scheduling role; BackgroundJob
 * and FailedExtraction are RLS-protected). Every query is fixed: no caller
 * input reaches one. Tables read: `_prisma_migrations` (visionquest or
 * public), `cron.job`, `cron.job_run_details`, `visionquest."BackgroundJob"`
 * (count by status) and `visionquest."FailedExtraction"` (count of open).
 * Nothing read is copied into the answer except counts, states, times, and
 * names that match a fixed list or the migration-folder pattern.
 */

const IN_PROGRESS = new Set(["starting", "running", "sending", "connecting"]);
const JOB_NAMES = Prisma.join([...OPS_CRON_JOBS]);

function resultOf(status: unknown): OpsJob["lastResult"] {
  if (status === "succeeded" || status === "failed") return status;
  return typeof status === "string" && IN_PROGRESS.has(status) ? "running" : "other";
}

function isoOrNull(value: unknown): string | null {
  const date = value instanceof Date ? value : typeof value === "string" ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
}

async function readScheduledJobs(): Promise<OpsStatus["scheduledJobs"]> {
  try {
    const [jobs, runs] = await Promise.all([
      prismaAdmin.$queryRaw<Array<{ jobname: unknown; active: unknown }>>(Prisma.sql`SELECT jobname, active FROM cron.job WHERE jobname IN (${JOB_NAMES})`),
      prismaAdmin.$queryRaw<Array<{ jobname: unknown; status: unknown; start_time: unknown }>>(Prisma.sql`SELECT DISTINCT ON (j.jobname) j.jobname, d.status, d.start_time FROM cron.job j JOIN cron.job_run_details d ON d.jobid = j.jobid WHERE j.jobname IN (${JOB_NAMES}) ORDER BY j.jobname, d.start_time DESC`),
    ]);
    const jobByName = new Map(jobs.map((job) => [job.jobname, job]));
    const runByName = new Map(runs.map((run) => [run.jobname, run]));
    return {
      state: "ok",
      jobs: OPS_CRON_JOBS.map((name) => {
        const job = jobByName.get(name);
        const run = runByName.get(name);
        return {
          name,
          registered: job !== undefined,
          active: job ? job.active === true : null,
          lastRunAt: run ? isoOrNull(run.start_time) : null,
          lastResult: run ? resultOf(run.status) : "never",
        };
      }),
    };
  } catch (error) {
    logger.warn("Ops status could not read scheduled jobs", { error: errorForLog(error) });
    return { state: "unavailable", jobs: [] };
  }
}

async function readQueue(): Promise<Pick<OpsStatus, "queue" | "deadLetters">> {
  try {
    const [pending, processing, failedJobs, openFailedExtractions] = await Promise.all([
      prismaAdmin.backgroundJob.count({ where: { status: "pending" } }),
      prismaAdmin.backgroundJob.count({ where: { status: "processing" } }),
      prismaAdmin.backgroundJob.count({ where: { status: "failed" } }),
      prismaAdmin.failedExtraction.count({ where: { status: "open" } }),
    ]);
    return {
      queue: { state: "ok", pending, processing },
      deadLetters: { state: "ok", failedJobs, openFailedExtractions },
    };
  } catch (error) {
    logger.warn("Ops status could not count the queue", { error: errorForLog(error) });
    return {
      queue: { state: "unavailable", pending: null, processing: null },
      deadLetters: { state: "unavailable", failedJobs: null, openFailedExtractions: null },
    };
  }
}

async function sageConnected(): Promise<boolean> {
  try {
    return (await getSageAvailability()).connected === true;
  } catch {
    return false;
  }
}

export function missingSettings(env: NodeJS.ProcessEnv): OpsStatus["settings"]["missing"] {
  return EXPECTED_SETTINGS.filter((name) => (env[name] ?? "").trim().length === 0);
}

export interface CollectInput { env: NodeJS.ProcessEnv; commit: string | null }

export async function collectOpsStatus({ env, commit }: CollectInput): Promise<OpsStatus> {
  const [migrations, scheduledJobs, queues, connected] = await Promise.all([
    readMigrationStatus(), readScheduledJobs(), readQueue(), sageConnected(),
  ]);
  return {
    commit: shortCommit(commit),
    checkedAt: new Date().toISOString(),
    migrations,
    scheduledJobs,
    ...queues,
    sage: { connected },
    settings: { missing: missingSettings(env) },
  };
}
