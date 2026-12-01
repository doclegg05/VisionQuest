import { z } from "zod";

/**
 * The only shape `GET /api/ops/status` may answer with. The body is printed
 * in a public Actions log, so every field is a state, a count, a timestamp,
 * the public commit hash, a migration folder name, or a name from one of the
 * fixed lists below. There is no free-text field, and strict objects at every
 * level refuses a key that is not listed here.
 */

/** pg_cron jobs the app expects; kept equal to scripts/lib/cron-health.mjs by a test. */
export const OPS_CRON_JOBS = [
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
] as const;

/** Settings production needs (render.yaml and src/lib/boot-probes.ts). Reported by name when unset. */
export const EXPECTED_SETTINGS = [
  "DATABASE_URL",
  "DIRECT_URL",
  "ADMIN_DATABASE_URL",
  "RLS_CONTEXT_INJECTION",
  "JWT_SECRET",
  "TEACHER_KEY",
  "API_KEY_ENCRYPTION_KEY",
  "APP_BASE_URL",
  "CRON_SECRET",
  "INTAKE_WEBHOOK_SECRET",
  "DOCUMENT_VERIFICATION_SECRET",
  "AI_LOCAL_ONLY",
  "STORAGE_ENDPOINT",
  "STORAGE_BUCKET",
  "STORAGE_ACCESS_KEY",
  "STORAGE_SECRET_KEY",
  "SENTRY_DSN",
  "RENDER_GIT_COMMIT",
] as const;

export const MIGRATION_NAME_PATTERN = /^\d{14}_[a-z0-9_]{1,100}$/;

const count = z.number().int().nonnegative();
const distinct = (list: readonly unknown[]) => new Set(list).size === list.length;
const readState = z.enum(["ok", "unavailable"]);
const isoTime = z.iso.datetime();

const migrationsSchema = z.strictObject({
  state: z.enum(["ok", "pending", "failed", "unavailable"]),
  applied: count.nullable(),
  pending: count.nullable(),
  failed: count.nullable(),
  newestApplied: z.string().regex(MIGRATION_NAME_PATTERN).nullable(),
});

const jobSchema = z.strictObject({
  name: z.enum(OPS_CRON_JOBS),
  registered: z.boolean(),
  active: z.boolean().nullable(),
  lastRunAt: isoTime.nullable(),
  lastResult: z.enum(["succeeded", "failed", "running", "other", "never"]),
});

export const opsStatusSchema = z.strictObject({
  commit: z.string().regex(/^[0-9a-f]{7}$/).nullable(),
  checkedAt: isoTime,
  migrations: migrationsSchema,
  scheduledJobs: z.strictObject({
    state: readState,
    jobs: z.array(jobSchema).max(OPS_CRON_JOBS.length).refine((jobs) => distinct(jobs.map((job) => job.name)), "duplicate job"),
  }),
  queue: z.strictObject({ state: readState, pending: count.nullable(), processing: count.nullable() }),
  deadLetters: z.strictObject({ state: readState, failedJobs: count.nullable(), openFailedExtractions: count.nullable() }),
  sage: z.strictObject({ connected: z.boolean() }),
  settings: z.strictObject({
    missing: z.array(z.enum(EXPECTED_SETTINGS)).max(EXPECTED_SETTINGS.length).refine(distinct, "duplicate setting"),
  }),
});

export const opsStatusBodySchema = z.strictObject({
  success: z.literal(true),
  data: opsStatusSchema,
  error: z.null(),
});

export type OpsStatus = z.infer<typeof opsStatusSchema>;
export type OpsJob = z.infer<typeof jobSchema>;
export type OpsMigrations = z.infer<typeof migrationsSchema>;
export type OpsCronJobName = (typeof OPS_CRON_JOBS)[number];
