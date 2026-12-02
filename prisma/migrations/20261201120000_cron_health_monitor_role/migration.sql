-- MON2 (docs/plans/2026-12-01-review-findings-specs.md): give the nightly
-- Cron Health check a key that can read a health summary and nothing else.
--
-- Before this, the check needed the postgres role's connection string:
-- pg_cron shows a job's rows only to the role that scheduled it, and
-- visionquest."BackgroundJob" has an admin-only policy. The postgres role
-- skips row-level security and can change every student record, and the
-- GitHub repository is public, so that key never went into a secret and the
-- check has never run.
--
-- This migration adds:
--   * schema `monitoring`, owned by postgres, with no grant to PUBLIC;
--   * function monitoring.cron_health(): SECURITY DEFINER, owned by postgres,
--     search_path set to '' on the function, no arguments, no dynamic SQL,
--     every object schema-qualified. It returns only:
--       section     which kind of row: cron_job, cron_unavailable, http,
--                   http_unavailable or queue
--       name        job name (cron_job), HTTP outcome (http: a status code,
--                   timed_out, error or no_status), queue status (queue), or
--                   a fixed reason (the *_unavailable rows)
--       schedule    cron expression (cron_job)
--       active      whether pg_cron will run it (cron_job)
--       last_status pg_cron state of the latest run (cron_job)
--       last_start  start time of the latest run (cron_job)
--       last_message the latest run's return_message ONLY when it is a row
--                   count or a fixed pg_cron phrase; anything else becomes
--                   "error, text withheld" or "text withheld". An error text
--                   can quote a value from a row (a duplicate key, an invalid
--                   input), and a value can be a student identifier.
--       row_count   responses per outcome (http) or jobs per status (queue)
--       latest_at   newest response for that outcome (http)
--       oldest_at   oldest pending job's createdAt (queue, status pending)
--     It never returns a job's command, a URL, a request or response body, an
--     error_msg, a payload, or any row from a student table;
--   * role vq_cron_monitor: NOLOGIN, no password, no attribute beyond the
--     defaults, member of no role. Its only grants are USAGE on `monitoring`
--     and EXECUTE on monitoring.cron_health(). EXECUTE is revoked from PUBLIC
--     and, where Supabase's API roles exist, from them.
--
-- The owner gives the role a login and a password afterwards (owner step OW3;
-- docs/plans/pg-cron-setup-runbook.md, "Monitor role, 2026-12"). No password
-- or connection string is in this repository.
--
-- Production has `cron` and `net`; local dev and the CI database do not.
-- PL/pgSQL plans a statement the first time it runs, not at CREATE FUNCTION,
-- so the function is created on both. At call time each read of cron.* and
-- net.* sits behind a to_regclass() check and returns a *_unavailable row
-- instead when the table is absent. src/lib/cron-health-monitor.db.test.ts
-- proves both: it calls the function before and after building stand-ins.
--
-- Row-level security is unchanged everywhere. Safe to re-run: every statement
-- is idempotent.

CREATE SCHEMA IF NOT EXISTS monitoring;
REVOKE ALL ON SCHEMA monitoring FROM PUBLIC;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'vq_cron_monitor') THEN
    CREATE ROLE vq_cron_monitor NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION monitoring.cron_health()
RETURNS TABLE (
  section text,
  name text,
  schedule text,
  active boolean,
  last_status text,
  last_start timestamptz,
  last_message text,
  row_count bigint,
  latest_at timestamptz,
  oldest_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $fn$
#variable_conflict use_column
BEGIN
  IF pg_catalog.to_regclass('cron.job') IS NULL OR pg_catalog.to_regclass('cron.job_run_details') IS NULL THEN
    RETURN QUERY SELECT 'cron_unavailable'::text, 'cron.job is absent'::text,
      NULL::text, NULL::boolean, NULL::text, NULL::timestamptz, NULL::text, NULL::bigint, NULL::timestamptz, NULL::timestamptz;
  ELSE
    RETURN QUERY
    SELECT 'cron_job'::text,
           pg_catalog.left(j.jobname::text, 64),
           pg_catalog.left(j.schedule::text, 64),
           j.active,
           pg_catalog.left(r.status::text, 32),
           r.start_time,
           CASE
             WHEN r.return_message IS NULL THEN NULL
             WHEN r.return_message ~ '^([0-9]{1,9} rows?|DO|CALL|(SELECT|UPDATE|DELETE) [0-9]{1,9}|INSERT 0 [0-9]{1,9})$'
               THEN r.return_message::text
             WHEN r.return_message IN ('job startup timeout', 'connection failed', 'server closed the connection unexpectedly')
               THEN r.return_message::text
             WHEN r.return_message LIKE 'ERROR:%' THEN 'error, text withheld'
             ELSE 'text withheld'
           END
           , NULL::bigint, NULL::timestamptz, NULL::timestamptz
    FROM cron.job AS j
    LEFT JOIN LATERAL (
      SELECT d.status, d.start_time, d.return_message
      FROM cron.job_run_details AS d
      WHERE d.jobid = j.jobid
      ORDER BY d.start_time DESC NULLS LAST
      LIMIT 1
    ) AS r ON true;
  END IF;

  IF pg_catalog.to_regclass('net._http_response') IS NULL THEN
    RETURN QUERY SELECT 'http_unavailable'::text, 'net._http_response is absent'::text,
      NULL::text, NULL::boolean, NULL::text, NULL::timestamptz, NULL::text, NULL::bigint, NULL::timestamptz, NULL::timestamptz;
  ELSE
    RETURN QUERY
    SELECT 'http'::text, o.outcome, NULL::text, NULL::boolean, NULL::text, NULL::timestamptz, NULL::text,
           pg_catalog.count(*)::bigint, pg_catalog.max(o.created), NULL::timestamptz
    FROM (
      SELECT CASE
               WHEN h.timed_out THEN 'timed_out'
               WHEN h.status_code IS NOT NULL AND h.status_code <> 200 THEN pg_catalog.left(h.status_code::text, 3)
               WHEN h.error_msg IS NOT NULL THEN 'error'
               WHEN h.status_code = 200 THEN '200'
               ELSE 'no_status'
             END AS outcome,
             h.created
      FROM net._http_response AS h
      WHERE h.created > pg_catalog.now() - interval '6 hours'
    ) AS o
    GROUP BY o.outcome;
  END IF;

  RETURN QUERY
  SELECT 'queue'::text, q.status, NULL::text, NULL::boolean, NULL::text, NULL::timestamptz, NULL::text,
         pg_catalog.count(*)::bigint, NULL::timestamptz,
         pg_catalog.min(q.created_at) FILTER (WHERE q.status = 'pending')
  FROM (
    SELECT CASE WHEN b.status ~ '^[a-z_]{1,32}$' THEN b.status ELSE 'other' END AS status,
           b."createdAt" AT TIME ZONE 'UTC' AS created_at
    FROM visionquest."BackgroundJob" AS b
  ) AS q
  GROUP BY q.status;
END;
$fn$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'postgres') THEN
    ALTER SCHEMA monitoring OWNER TO postgres;
    ALTER FUNCTION monitoring.cron_health() OWNER TO postgres;
  END IF;
END
$$;

REVOKE ALL ON FUNCTION monitoring.cron_health() FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION monitoring.cron_health() FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION monitoring.cron_health() FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    REVOKE ALL ON FUNCTION monitoring.cron_health() FROM service_role;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA monitoring TO vq_cron_monitor;
GRANT EXECUTE ON FUNCTION monitoring.cron_health() TO vq_cron_monitor;
