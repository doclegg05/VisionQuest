# pg_cron Setup Runbook

**Context:** Phase 1 of [supabase-optimization.md](./supabase-optimization.md).
Migrates 3 Render cron services into Supabase `pg_cron` + `pg_net`.

## Repair, 2026-09

### What was found in production

Nothing scheduled has ever run in production. `cron.job` held only the three
Sage jobs (`sage-daily-briefing`, `sage-memory-consolidate`,
`sage-wager-resolve`), and every run of theirs in the 14 days before
2026-09-01 failed with `unrecognized configuration parameter "app.base_url"`:
the custom GUC was never set, and this host cannot set it. The four baseline jobs
(`appointment-reminders`, `job-processor`, `daily-coaching`,
`cron-health-monitor`) were never registered at all. Their block in
`prisma/migrations/00000000000000_baseline/migration.sql` has never executed
with the extensions present: the original `20260421000000_add_pg_cron_jobs`
ran before `pg_cron` and `pg_net` were enabled and took its NOTICE/RETURN
branch, and the 2026-06-01 baseline squash was recorded on prod with
`migrate resolve --applied`, without running
(`docs/plans/2026-06-01-migration-baseline-runbook.md`). Prisma runs a
migration file once, so the block never retries. The block is also unsafe to
run on Supabase: it opens with `DELETE FROM cron.job`, which raises `42501
permission denied for table job` (`cron.job` is owned by `supabase_admin`),
and an unhandled error in a DO block fails the migration and every later
deploy with P3009, which is what `20260625001000_add_wager_resolve_cron`
records happening to its own first version. Restore hazard: on a fresh
database with the extensions enabled before `migrate deploy`, the order
`docs/runbooks/backup-restore.md` section 4.2 prescribes, the baseline block
raises that 42501 unhandled and the deploy fails before the repair migration
runs.

Effects: no appointment reminders, no daily coaching, no memory
consolidation, no Sage briefing, no wager resolution, no queued email (crisis
and intervention emails go through the queue), and no monitor to report any
of it. `BackgroundJob` held 153 pending rows, oldest 2026-03-27, newest
2026-05-14, last completion 2026-05-14. The code-side fix is migration
`20260902120000_reregister_baseline_cron_jobs`: the four baseline jobs plus
an upsert of the three Sage jobs, registered with the guarded pattern from
`20260708121000_add_sage_briefing_cron` (`cron.schedule()` upsert only, no
DML on `cron.job`, a per-job `insufficient_privilege` handler). Job SQL uses
`COALESCE(NULLIF(current_setting('app.base_url', true), ''),
'https://visionquest.onrender.com')` because this hosted project cannot set
the custom GUC (see step 1). Everything below is the owner's, in this order.

### 1. Base URL and Vault secret

Do not wait on `ALTER DATABASE postgres SET app.base_url`. On this project
that statement (and `ALTER ROLE postgres SET app.base_url`) returns `42501
permission denied to set parameter "app.base_url"`: the SQL Editor /
migrate role is not superuser, and Supabase does not allow unrecognized
custom GUCs. `current_setting('app.base_url')` with no missing-ok flag is
what made every Sage run fail. The repair migration therefore uses
missing-ok `current_setting` and falls back to the production origin. If a
future host can set the GUC, that value still wins.

Confirm the Vault secret exists:

```sql
SELECT name, created_at FROM vault.secrets WHERE name = 'CRON_SECRET';
```

Expected: one row. If there is none, do the original "Store CRON_SECRET in
Vault" step below before going on (production had zero `vault.secrets` rows
as of 2026-09-03). There is no `app.cron_secret` GUC: the jobs read the
secret from `vault.decrypted_secrets` by name. The two prerequisites are a
resolvable base URL (fallback in job SQL) and the Vault secret.

### 2. Decide what happens to the pending queue (D4)

Once `job-processor` is registered it fires every ten minutes and drains
`BackgroundJob`. The 153 pending rows include mail queued in March through
May 2026; draining sends it. After this migration deploys, the three Sage
jobs also start succeeding (they are upserted onto the fallback URL). If
expiring, run the script before merge, or rely on `--before` leaving new
rows alone (they are created after the cutoff). Two options:

**Expire them.** Dry run first, from a machine with the repo checked out:

```bash
ADMIN_DATABASE_URL='<postgres-role connection string>' npm run jobs:expire-stale -- --before=2026-06-01 --reason="queue never drained; pg_cron job-processor was never registered (review F1)"
```

It prints counts by job type and the exact error text, changes nothing. Then
the same command with `--apply` appended. Matching `pending` rows become
`failed` with `error = expired by operator on <today>: <reason>`. Rows are
never printed, only counts by type. The connection string must be the
`postgres` role (the same value as Render's `ADMIN_DATABASE_URL`, or the
Supabase dashboard's direct connection string): `BackgroundJob` is
RLS-protected and `vq_app` sees zero rows.

**Or let it drain.** Skip this step. The first successful `job-processor`
runs process everything pending, 20 rows per run, so roughly 80 minutes for
153. Rows that fail three times land in `failed` on their own. Pending rows
that already have `attempts >= 3` are never claimed either way.

### 3. Deploy the migration

Before deploying, confirm the migration ledger has nothing half-applied:

```sql
SELECT migration_name, started_at, finished_at, rolled_back_at
FROM visionquest._prisma_migrations
WHERE finished_at IS NULL;
```

Expected: zero rows. A row with `finished_at IS NULL AND rolled_back_at IS
NULL` is the only ledger state that blocks `migrate deploy`; the prod-only
`20260724140000_add_interest_profiler_provenance` row is inert for this
deploy. The ledger lives in the `visionquest` schema, not `public`
(`docs/plans/2026-06-01-migration-baseline-runbook.md`).

Merge and deploy the branch carrying
`20260902120000_reregister_baseline_cron_jobs`. Render runs
`prisma migrate deploy` on start and all seven jobs upsert. Do not deploy
before the Vault secret exists: `job-processor` starts within ten minutes of
registration, and a missing `CRON_SECRET` makes every HTTP call 401 while
`cron.job_run_details` still shows succeeded.

### 4. Verify all twelve jobs

```sql
SELECT jobname, schedule, active
FROM cron.job
WHERE jobname IN (
  'appointment-reminders',
  'job-processor',
  'daily-coaching',
  'cron-health-monitor',
  'sage-daily-briefing',
  'sage-memory-consolidate',
  'sage-wager-resolve',
  'connect-nudges',
  'evidence-gap-detection',
  'goal-stale-detection',
  'alert-sync',
  'job-board-scrape'
)
ORDER BY jobname;
```

Expected: 12 rows, all `active = true`. The repair migration registers the
four baseline jobs and re-registers the three Sage jobs, which their own
migrations first added (`20260625001000`, `20260701140000`,
`20260708121000`); `connect-nudges` comes from `20260905140000_add_connect_nudges_cron`,
the two stall detectors from `20261015120000_add_stall_detector_cron` (see
"Stall detectors, 2026-10" below), and `alert-sync` and `job-board-scrape`
from `20261016100000_add_alert_sync_and_job_scrape_cron` (see "Alert sweep
and job scrape, 2026-10" below). After an hour, the latest run of each:

```sql
SELECT DISTINCT ON (j.jobname)
       j.jobname, d.status, d.return_message, d.start_time
FROM cron.job j
JOIN cron.job_run_details d ON d.jobid = j.jobid
ORDER BY j.jobname, d.start_time DESC;
```

Expected: `status = 'succeeded'` for every job that has had a scheduled slot
(`daily-coaching` runs at 13:00 UTC, the Sage jobs daily or weekly,
`alert-sync` at 10:25 UTC, the stall detectors at 10:35 and 10:45 UTC, and
`job-board-scrape` on Mondays at 10:05 UTC, so their rows appear when their
slot passes). A `return_message` of `unrecognized
configuration parameter "app.base_url"` means the job command is still the
pre-repair `current_setting('app.base_url')` form; confirm this migration
finished on the ledger and that `cron.job.command` contains `current_setting('app.base_url', true)`.

`succeeded` only means the SQL ran. `net.http_post` and `net.http_get` are
asynchronous, so a run is recorded `succeeded` whether the app answered
200, 401, 404, or 500; a Vault `CRON_SECRET` that does not match Render's
shows every job green while nothing runs. Check the HTTP responses:

```sql
SELECT id, status_code, error_msg, timed_out, created
FROM net._http_response
ORDER BY created DESC
LIMIT 20;
```

Expected: `status_code = 200` on every row. pg_net keeps these rows only for
its `ttl` setting (`pg_net.ttl`, default 6 hours), so look within that
window of a run.

Then run the health check in step 5, with `CRON_CHECK_DATABASE_URL` set, as
part of this verification. The migration's `insufficient_privilege` guards
raise NOTICE, which Prisma does not surface, so a permission failure on one
job would look like a clean deploy and never retry; the health check is what
catches it.

### 5. Run the health check

```bash
CRON_CHECK_DATABASE_URL='<vq_cron_monitor connection string>' npm run cron:health
```

Exit 0: all twelve expected jobs (including the later `connect-nudges` job,
the two stall detectors, `alert-sync` and `job-board-scrape`) are present, active, have run, and last succeeded, and every
`net._http_response` row in the last 6 hours is a 200. Exit 1: problems,
listed one per line. Exit 2: the check did not run (no connection string, or
the queries failed). If `net._http_response` is absent or not readable the
report says so and that alone does not fail the check. Since MON2 the check
reads only `monitoring.cron_health()`, so it needs the monitor role's key, not
the postgres role's; see "Monitor role, 2026-12" below.

`.github/workflows/cron-health.yml` runs the same check nightly and on
demand. It needs the `CRON_CHECK_DATABASE_URL` secret of the `cron-health`
environment (a repository secret until MON2); without it the workflow
emits an error annotation and a step summary saying the check did not run,
then exits 2. Before the September 23 release this branch exited 0; those
green workflow runs are not evidence of scheduled-layer health.

### Known gaps after the repair

- The Manual Smoke Test cleanup and both Rollback options below use
  `DELETE FROM cron.job` / `UPDATE cron.job`, which fail with the same 42501
  from the SQL Editor. `cron.unschedule('<jobname>')` and
  `cron.alter_job(<jobid>, active := false)` are the forms that work.
- Restore hazard: the baseline block raises 42501 unhandled on a fresh
  database with `pg_cron`/`pg_net` enabled before `migrate deploy` (see
  "What was found"); `docs/runbooks/backup-restore.md` section 4.2 still
  prescribes that order.
- pg_cron does not purge `cron.job_run_details`: the twelve jobs write about 220
  rows a day, unbounded. Supabase recommends a scheduled
  `DELETE FROM cron.job_run_details WHERE end_time < now() - interval '7 days'`.
  Whether `postgres` may DELETE from that table on Supabase is unverified;
  try it once in the SQL Editor before scheduling it.
- The `insufficient_privilege` guards report through NOTICE only; see step 4.

## Stall detectors, 2026-10

The two jobs that feed the teacher intervention queue's stall signals
(issue #39; review finding F6) were routes with no scheduler, so they never
ran in production:

| Job | Schedule | Route | Writes |
|-----|----------|-------|--------|
| `evidence-gap-detection` | `35 10 * * *` (10:35 UTC daily) | `POST /api/internal/evidence-gap-detection` | `evidence_gap` alerts, one per unmet required class item; the queue's `evidenceGapCount` |
| `goal-stale-detection` | `45 10 * * *` (10:45 UTC daily) | `POST /api/internal/goal-stale-detection` | `goal_stale` alerts, by the queue's level-aware rule |

They used to live under `/api/cron`, where `src/proxy.ts` answers a bearer
call with no Origin header with 403. Migration
`20261015120000_add_stall_detector_cron` registers both with the guarded
pattern above, and its header explains the times: before classrooms open in
Eastern time, before `sage-daily-briefing` at 11:00 UTC, and on minutes no
other job uses. Each request waits up to 2 minutes (`timeout_milliseconds`),
because each route holds one database transaction of up to 90 seconds.

Prerequisites are the same as for the repair: `pg_cron` and `pg_net` enabled
(without them the migration skips with a NOTICE) and the Vault `CRON_SECRET`
row matching Render's `CRON_SECRET`. The `app.base_url` GUC is not needed;
the job SQL falls back to the production origin (step 1 above).

After the deploy, confirm both rows exist:

```sql
SELECT jobname, schedule, active
FROM cron.job
WHERE jobname IN ('evidence-gap-detection', 'goal-stale-detection');
```

Expected: 2 rows, `active = true`. After 10:45 UTC, `npm run cron:health`
with `CRON_CHECK_DATABASE_URL` set checks both, along with their HTTP
responses. To run one before its slot, call it the way the job does:

```bash
curl -X POST https://visionquest.onrender.com/api/internal/evidence-gap-detection -H "Authorization: Bearer $CRON_SECRET"
```

A 200 response is `{ success: true, data }`, where `data` reports
`studentsScanned`, `requirementsChecked`, `newAlerts` and `resolvedAlerts`.
The goal-stale route's `data` reports `scanned` and `newAlerts`.

## Alert sweep and job scrape, 2026-10

Two of the four routes review F6 left unscheduled now run on pg_cron
(approved 2026-10-16; reasoning in
`docs/plans/2026-10-15-unscheduled-internal-routes.md`). The other two do
not: `/api/internal/reports` was deleted, and
`/api/internal/jobs/browse-refresh` stays a manual call
(`scripts/run-browse-refresh.mjs`) until VQ-R-015 is decided, because its
pool always pulls the hardcoded big-tech company boards.

| Job | Schedule | Route | Does |
|-----|----------|-------|------|
| `alert-sync` | `25 10 * * *` (10:25 UTC daily) | `POST /api/internal/alerts/sync` | Rebuilds every active student's `StudentAlert` rows, so the inactivity ladder, overdue tasks and missed appointments appear for students who stopped coming. Sends no nudges: no instructor nudges and no student reminders, in-app or email. Activity-triggered syncs still send both. |
| `job-board-scrape` | `5 10 * * 1` (Mondays 10:05 UTC) | `POST /api/internal/jobs/scrape` | Refreshes and expires `JobListing` rows for every class with auto-refresh on. |

Migration `20261016100000_add_alert_sync_and_job_scrape_cron` registers both
with the guarded pattern above. Each request waits up to 5 minutes
(`timeout_milliseconds := 300000`).

### How a failure shows up

Both routes answer 500 and send a Sentry event tagged with the job name
(`jobname:alert-sync` or `jobname:job-board-scrape`) when anything fails.
Watch Sentry for these jobs, not the health checks:

- `cron.job_run_details` records every run as succeeded whatever the app
  answered (pg_net is asynchronous), and `cron-health-monitor` reads only
  that table.
- The nightly `npm run cron:health` (06:41 UTC) reads `net._http_response`,
  which pg_net keeps for six hours, so it never sees a 10:25 or Monday 10:05
  response. Run `npm run cron:health` by hand within six hours of a run to
  check its status code. The same gap applies to `daily-coaching`,
  `sage-daily-briefing` and the stall detectors.

The alert sweep counts `synced` and `failed`. One student's failure is
logged with a one-way key and the rest still sync.

The scrape counts `totalJobs`, `scrapedConfigs`, `skippedConfigs` (a run
queued or processing in the last two hours), `failedConfigs` (the scrape
threw, or every source the class uses failed) and `unconfiguredConfigs`
(every source the class uses needs an API key that is not set). Only
`failedConfigs` makes it a 500. Until the CareerOneStop and Talroo keys
exist, most classes land in `unconfiguredConfigs`, and each of those still
records a failed run in the teacher's scrape history.

A run that crashed mid-scrape stays `processing`. After two hours it no
longer blocks the weekly scrape or the teacher's Refresh button.

### Before trusting the schedule

Neither route has been timed in production. Time one manual call of each:

```bash
curl -X POST https://visionquest.onrender.com/api/internal/alerts/sync -H "Authorization: Bearer $CRON_SECRET"
```

```bash
curl -X POST https://visionquest.onrender.com/api/internal/jobs/scrape -H "Authorization: Bearer $CRON_SECRET"
```

Both responses carry `data.durationMs`, on a 200 and on a 500 that some
students or classes failed. If either is above about 240000, that route
needs a deadline before it stays on the schedule, or pg_net will record
timeouts.

After the deploy, `npm run cron:health` reports `job-board-scrape` as never
run until its first Monday slot, so the nightly Cron Health workflow fails
until then. That red is expected; `alert-sync` clears after its first 10:25
run.

Prerequisites are the same as for the stall detectors: `pg_cron` and
`pg_net` enabled and the Vault `CRON_SECRET` row matching Render's.

## Monitor role, 2026-12

**Do not follow any earlier copy of these steps that types a password into the
SQL editor. Use `scripts/cron-monitor-key.mjs` as step 5 says; no one types or
sees the password.**

Task MON2 of `docs/plans/2026-12-01-review-findings-build-plan.md`; owner step
OW3 there. Migrations `20261201120000_cron_health_monitor_role` (PR #312) and
`20261201180000_cron_health_function_hardening` (its review fixes).

The nightly check used to need the postgres role's connection string, because
pg_cron shows a job's rows only to the role that scheduled it and
`visionquest."BackgroundJob"` has an admin-only policy. That role skips
row-level security and can change every student record, and this repository
is public, so the key was never stored and the check never ran.

`monitoring.cron_health()` runs with the rights of its owner, `postgres`,
takes no input, and returns only a summary: each job's name, schedule, active
flag and latest run (the highest `runid`, so a run that failed before it
started counts; its state, start time, and a message only when it is a row
count or a fixed pg_cron phrase, otherwise "error, text withheld" or "text
withheld"), HTTP outcome counts from `net._http_response` for the last six
hours, and `BackgroundJob` counts by status with the oldest pending time. When
pg_cron's tables are missing or unreadable the check exits 2, "did not run".
The role `vq_cron_monitor` has no login until step 6. Its only grants are
USAGE on `monitoring` and EXECUTE on that function.

**Where this key must never go: a repository-level secret, or
`BENCH_PROD_READONLY_URL`. Both can be read by a workflow on any pushed branch
of this public repository. It goes only in the `cron-health` environment's
`CRON_CHECK_DATABASE_URL`.**

A failed job's full `return_message` is not in the nightly report. Read it in
the SQL editor as postgres:
`SELECT status, return_message, start_time FROM cron.job_run_details WHERE jobid = (SELECT jobid FROM cron.job WHERE jobname = '<job>') ORDER BY runid DESC LIMIT 5;`

### Before the deploy that applies the first migration

In the SQL editor, as postgres:

```sql
SELECT nspname, pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname = 'monitoring';
```

Expected: no row. A row before the migration has run means something else
already owns a `monitoring` schema; stop and bring it back.

If either migration fails during the deploy, every later `prisma migrate
deploy` is blocked until the failure is marked rolled back. Fix the cause
first, then, from the main checkout in your own terminal, with the admin
connection string from `/Users/brittlegg/MacDev/companies/education/VisionQuest/.env.local`
(`ADMIN_DATABASE_URL`):

```bash
( set -a; . ./.env.local; set +a; DATABASE_URL="$ADMIN_DATABASE_URL" DIRECT_URL="$ADMIN_DATABASE_URL" npx prisma migrate resolve --rolled-back 20261201120000_cron_health_monitor_role )
```

The parentheses run it in a subshell, so none of the file's secrets stay
exported in your shell after this one command. Use
`20261201180000_cron_health_function_hardening` instead if that is the one
that failed. Then redeploy.

### Owner steps, after both migrations are live

Do these in order.

1. Check that no repository-level secret holds a key:

   ```bash
   gh secret list --repo doclegg05/VisionQuest
   ```

   `CRON_CHECK_DATABASE_URL` must not be listed. If it is, delete it:
   `gh secret delete CRON_CHECK_DATABASE_URL --repo doclegg05/VisionQuest`.

2. Limit the `cron-health` environment to `main` before anything is stored in
   it. `cron-health.yml` on `main` names this environment, and a run that
   names a missing environment creates it with no branch rule, so the first
   scheduled run after #312 may already have created it that way. These
   commands set the rule whether or not it exists:

   ```bash
   gh api -X PUT repos/doclegg05/VisionQuest/environments/cron-health -F 'deployment_branch_policy[protected_branches]=false' -F 'deployment_branch_policy[custom_branch_policies]=true'
   gh api -X POST repos/doclegg05/VisionQuest/environments/cron-health/deployment-branch-policies -f name=main -f type=branch
   gh api repos/doclegg05/VisionQuest/environments/cron-health --jq .deployment_branch_policy
   gh api repos/doclegg05/VisionQuest/environments/cron-health/deployment-branch-policies --jq '.branch_policies[].name'
   ```

   The third prints `{"custom_branch_policies":true,"protected_branches":false}`
   and the fourth prints `main` and nothing else. (The POST answers with an
   error if the `main` rule already exists; that is fine.)

3. Confirm the hardened function is live, in the SQL editor:

   ```sql
   SELECT array_to_string(proconfig, ',') FROM pg_proc WHERE oid = 'monitoring.cron_health()'::regprocedure;
   SELECT section, name FROM monitoring.cron_health();
   ```

   The first prints `search_path=pg_catalog, pg_temp`. The second returns one
   `cron_job` row per job, `http` rows and `queue` rows.

4. Run the privilege sweep, before the role has a login: open
   `scripts/sql/cron-monitor-privilege-sweep.sql`, paste the whole file into
   the SQL editor, and run it as postgres. It lists what `vq_cron_monitor`
   can really reach beyond its two grants, including anything granted to
   `PUBLIC`, looking only at schemas the role can use.

   A clean result has:
   - no `owner-rights function`, `network or file function` or `schema
     create` row;
   - `table access` rows for `cron.job` and `cron.job_run_details` only, both
     `row-filtered` (pg_cron grants SELECT on them to `PUBLIC` and shows each
     role only the jobs it scheduled, which for this role is none);
   - `ordinary functions` rows only for a schema that holds extension helpers,
     such as `public` or `extensions` (pgvector's functions; they run with the
     role's own rights and read no table it cannot read).

   If any other row appears, stop here. Do not run steps 5 to 7, so the role
   keeps no login. Copy the rows (they hold object names only) into the MON2
   follow-up issue or bring them back to a session, and decide on a `REVOKE`
   before going on.

5. In your own terminal, from the main checkout, preview the steps:

   ```bash
   node scripts/cron-monitor-key.mjs --dry-run
   ```

   The output must begin with `DRY RUN:` and name the `cron-health` environment.
   Older copies could exit successfully with no output on Windows or in a
   folder with spaces. If the preview is blank, update the checkout and retry.
   Once the preview matches, run the setup:

   ```bash
   node scripts/cron-monitor-key.mjs
   ```

   It generates a random password, prints one `ALTER ROLE vq_cron_monitor WITH
   LOGIN PASSWORD 'SCRAM-SHA-256$4096:...' VALID UNTIL '<a year out>';`
   statement, asks for the Session pooler host (Connect panel, Session pooler;
   GitHub runners have no IPv6, so not the direct connection) and the project
   ref, and stores the connection string with `gh secret set
   CRON_CHECK_DATABASE_URL --env cron-health --repo doclegg05/VisionQuest`,
   passing it on standard input. The quoted value in the statement is the
   SCRAM verifier Postgres stores, not the password, so it is safe to paste.
   The password and the connection string are never shown or saved anywhere
   else.

6. Paste that one statement into the SQL editor and run it.

7. Then, in the SQL editor:

   ```sql
   ALTER ROLE vq_cron_monitor CONNECTION LIMIT 2;
   ALTER ROLE vq_cron_monitor SET statement_timeout = '15s';
   ALTER ROLE vq_cron_monitor SET idle_in_transaction_session_timeout = '30s';
   ALTER ROLE vq_cron_monitor SET default_transaction_read_only = on;
   SELECT rolcanlogin, rolconnlimit, rolvaliduntil, rolconfig FROM pg_roles WHERE rolname = 'vq_cron_monitor';
   ```

   The last line shows `true`, `2`, a date about a year out, and the three
   settings. `default_transaction_read_only` is a default that a session can
   turn off with one `SET`; it is not a control. What keeps the role from
   writing is that it holds no write grant.

8. Run the check and read its result:

   ```bash
   gh workflow run "Cron Health" --repo doclegg05/VisionQuest --ref main
   gh run list --workflow "Cron Health" --repo doclegg05/VisionQuest --limit 1 --json conclusion --jq '.[0].conclusion'
   ```

   `success` means every job is healthy. `failure` with a report means the
   check ran and found problems, which is the check working. `permission
   denied for function cron_health` or a password error means steps 5 to 7
   did not all run; run the script again and paste its new statement.

The password expires on the `VALID UNTIL` date. Run steps 5 and 6 again before
then. To withdraw the key: `ALTER ROLE vq_cron_monitor NOLOGIN;` then
`gh secret delete CRON_CHECK_DATABASE_URL --env cron-health --repo doclegg05/VisionQuest`.

## Prerequisites

The cron block (originally migration `20260421000000_add_pg_cron_jobs`, now
folded into `prisma/migrations/00000000000000_baseline/migration.sql`, and
re-run by `20260902120000_reregister_baseline_cron_jobs`) is a **no-op**
until these Dashboard steps are completed. Do them BEFORE deploying the code
change.

### 1. Enable extensions

Supabase Dashboard → **Database → Extensions**. Search for and enable:

- `pg_cron`
- `pg_net`

Both take effect immediately; no restart required.

### 2. Store CRON_SECRET in Vault

Retrieve the current `CRON_SECRET` from Render (Web Service → Environment).
Then in Supabase **SQL Editor**:

```sql
SELECT vault.create_secret(
  '<paste-cron-secret-value-here>',
  'CRON_SECRET'
);
```

Verify:

```sql
SELECT name, created_at FROM vault.secrets WHERE name = 'CRON_SECRET';
```

### 3. Optional `app.base_url` GUC (usually impossible here)

Prefer the fallback in job SQL. On this hosted project, both of these fail
with `42501 permission denied to set parameter "app.base_url"`:

```sql
ALTER DATABASE postgres SET app.base_url = 'https://visionquest.onrender.com';
ALTER ROLE postgres SET app.base_url = 'https://visionquest.onrender.com';
```

If a future host allows the GUC, set it; jobs already prefer
`current_setting('app.base_url', true)` when it is non-empty.

## Deploy the Migration

Once the three prerequisites are complete, deploy the code change that
includes `prisma/migrations/20260902120000_reregister_baseline_cron_jobs`
(the original `20260421000000_add_pg_cron_jobs` is folded into the baseline
and cannot re-run; see Repair, 2026-09). Render auto-runs
`prisma migrate deploy` on start.

Post-deploy, verify in SQL Editor:

```sql
SELECT jobname, schedule, active
FROM cron.job
WHERE jobname IN (
  'appointment-reminders',
  'job-processor',
  'daily-coaching',
  'cron-health-monitor',
  'sage-daily-briefing',
  'sage-memory-consolidate',
  'sage-wager-resolve',
  'connect-nudges',
  'evidence-gap-detection',
  'goal-stale-detection',
  'alert-sync',
  'job-board-scrape'
)
ORDER BY jobname;
```

Expected: 12 rows, all `active = true`. The three Sage jobs come from their
own migrations (`20260625001000`, `20260701140000`, `20260708121000`); the
four baseline names come from `20260902120000_reregister_baseline_cron_jobs`;
`connect-nudges` from `20260905140000_add_connect_nudges_cron`; the two
stall detectors from `20261015120000_add_stall_detector_cron`; and
`alert-sync` and `job-board-scrape` from
`20261016100000_add_alert_sync_and_job_scrape_cron`.

## Manual Smoke Test

Trigger each job once from SQL Editor and check the response:

```sql
-- Fire job-processor immediately
SELECT cron.schedule('smoke-job-processor', '* * * * *',
  $cmd$ SELECT net.http_post(
    url := COALESCE(NULLIF(current_setting('app.base_url', true), ''), 'https://visionquest.onrender.com') || '/api/internal/jobs/process',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'CRON_SECRET' LIMIT 1),
      'Content-Type', 'application/json'
    )
  ); $cmd$
);
```

Wait ~1 minute, then inspect results:

```sql
-- HTTP response recorded by pg_net
SELECT id, status_code, content, error_msg, created
FROM net._http_response
ORDER BY id DESC
LIMIT 5;

-- pg_cron run log
SELECT jobid, runid, status, return_message, start_time, end_time
FROM cron.job_run_details
ORDER BY runid DESC
LIMIT 5;
```

Expected: `status_code = 200` on the pg_net response, `status = 'succeeded'`
on the cron run.

Clean up the smoke job:

```sql
DELETE FROM cron.job WHERE jobname = 'smoke-job-processor';
```

Repeat for `appointments/reminders` and `coaching/daily`.

## Remove Render Cron Services

Once all 4 pg_cron jobs have completed at least one successful run (check
`cron.job_run_details`), the Render cron services are safe to remove. They
are already deleted from `render.yaml` as part of this phase's commit —
Render will tear them down on the next deploy.

You can also delete them manually in the Render Dashboard (Services tab)
if you want them gone before the next deploy.

## Rollback

If something goes wrong:

### Option A — disable pg_cron jobs, restore Render services

```sql
UPDATE cron.job SET active = false
WHERE jobname IN (
  'appointment-reminders',
  'job-processor',
  'daily-coaching',
  'cron-health-monitor'
);
```

Then `git revert` the commit that removed the Render cron services and
redeploy. Render will recreate them.

### Option B — full removal of cron jobs

```sql
DELETE FROM cron.job WHERE jobname IN (
  'appointment-reminders',
  'job-processor',
  'daily-coaching',
  'cron-health-monitor'
);
```

The migration is idempotent on replay, so this is safe even if you want to
re-apply later.

## Ongoing Monitoring

- **Sentry**: the `cron-health-monitor` job posts any failures from the
  prior hour to `/api/internal/cron-health`, which logs them to Sentry with
  tag `jobname` for filtering.
- **SQL**: for ad-hoc checks, query `cron.job_run_details`. pg_cron does not
  purge it; see the retention gap under "Repair, 2026-09", Known gaps.
