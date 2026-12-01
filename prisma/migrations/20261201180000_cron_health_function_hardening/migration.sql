-- MON2 review fixes for monitoring.cron_health() (PR #312 merged before its
-- reviews; this migration carries the fixes). 20261201120000_cron_health_monitor_role
-- is on main and may already be applied, so it is left as it is and the
-- function is replaced here. The output columns and their types are
-- unchanged, so CREATE OR REPLACE works without DROP FUNCTION.
--
-- What changes, and why:
--   1. search_path = pg_catalog, pg_temp (was ''). With pg_temp not listed,
--      Postgres searches it FIRST for type names, and PUBLIC can create
--      temporary objects, so a caller could create pg_temp.text as a domain
--      whose check runs its own function, as postgres, inside this function.
--      The PostgreSQL documentation for SECURITY DEFINER functions gives this
--      form, with pg_temp named last. Every type and cast is also written with
--      its schema (::pg_catalog.text), so no type is looked up by bare name.
--   2. A job's latest run is the one with the highest runid (ORDER BY
--      d.runid DESC LIMIT 1, an index scan on the primary key). Ordering by
--      start_time DESC NULLS LAST ranked a run that failed before it started
--      ("job startup timeout", "connection failed": no start_time) below an
--      older success, so a job that could not get a connection read as OK.
--   3. Each read of cron.job, cron.job_run_details and net._http_response is
--      guarded first by has_schema_privilege(to_regnamespace(...), 'USAGE')
--      in an outer IF (to_regclass() raises "permission denied for schema"
--      without USAGE, rather than returning null), then by
--      has_table_privilege(to_regclass(...), 'SELECT'): the table exists AND
--      the owner can read it (to_regclass is null for a missing table, and
--      has_table_privilege of null is null, so COALESCE(..., false)). An
--      unreadable schema or table gives a *_unavailable row, as a missing one
--      does, and the check script exits 2, "did not run", for
--      cron_unavailable. CI's owner is a superuser, for whom every privilege
--      check is true, so the unreadable branches are not tested there.
--
-- The schema, the role, the revokes and the grants are stated again so this
-- migration stands on its own; each statement is idempotent. It applies with
-- and without the cron and net schemas: PL/pgSQL plans a statement the first
-- time it runs, and every cron.* and net.* read sits behind its guard.
--
-- Changing the output columns later cannot be done with CREATE OR REPLACE:
-- it needs DROP FUNCTION monitoring.cron_health(), the CREATE, and the REVOKE
-- and GRANT statements below again, in a new migration.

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
  section pg_catalog.text,
  name pg_catalog.text,
  schedule pg_catalog.text,
  active pg_catalog.bool,
  last_status pg_catalog.text,
  last_start pg_catalog.timestamptz,
  last_message pg_catalog.text,
  row_count pg_catalog.int8,
  latest_at pg_catalog.timestamptz,
  oldest_at pg_catalog.timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $fn$
#variable_conflict use_column
DECLARE
  v_cron_readable pg_catalog.bool := false;
  v_http_readable pg_catalog.bool := false;
BEGIN
  -- to_regclass() raises "permission denied for schema" when the owner lacks
  -- USAGE on the schema, so the schema is checked first, in an outer IF:
  -- SQL does not promise left-to-right evaluation of AND.
  IF COALESCE(pg_catalog.has_schema_privilege(pg_catalog.to_regnamespace('cron'), 'USAGE'), false) THEN
    v_cron_readable :=
      COALESCE(pg_catalog.has_table_privilege(pg_catalog.to_regclass('cron.job'), 'SELECT'), false)
      AND COALESCE(pg_catalog.has_table_privilege(pg_catalog.to_regclass('cron.job_run_details'), 'SELECT'), false);
  END IF;
  IF COALESCE(pg_catalog.has_schema_privilege(pg_catalog.to_regnamespace('net'), 'USAGE'), false) THEN
    v_http_readable := COALESCE(pg_catalog.has_table_privilege(pg_catalog.to_regclass('net._http_response'), 'SELECT'), false);
  END IF;

  IF NOT v_cron_readable THEN
    RETURN QUERY SELECT 'cron_unavailable'::pg_catalog.text, 'cron.job is absent or unreadable'::pg_catalog.text,
      NULL::pg_catalog.text, NULL::pg_catalog.bool, NULL::pg_catalog.text, NULL::pg_catalog.timestamptz,
      NULL::pg_catalog.text, NULL::pg_catalog.int8, NULL::pg_catalog.timestamptz, NULL::pg_catalog.timestamptz;
  ELSE
    RETURN QUERY
    SELECT 'cron_job'::pg_catalog.text,
           pg_catalog.left(j.jobname::pg_catalog.text, 64),
           pg_catalog.left(j.schedule::pg_catalog.text, 64),
           j.active,
           pg_catalog.left(r.status::pg_catalog.text, 32),
           r.start_time,
           CASE
             WHEN r.return_message IS NULL THEN NULL::pg_catalog.text
             WHEN r.return_message ~ '^([0-9]{1,9} rows?|DO|CALL|(SELECT|UPDATE|DELETE) [0-9]{1,9}|INSERT 0 [0-9]{1,9})$'
               THEN r.return_message::pg_catalog.text
             WHEN r.return_message IN ('job startup timeout', 'connection failed', 'server closed the connection unexpectedly')
               THEN r.return_message::pg_catalog.text
             WHEN r.return_message LIKE 'ERROR:%' THEN 'error, text withheld'::pg_catalog.text
             ELSE 'text withheld'::pg_catalog.text
           END,
           NULL::pg_catalog.int8, NULL::pg_catalog.timestamptz, NULL::pg_catalog.timestamptz
    FROM cron.job AS j
    LEFT JOIN LATERAL (
      SELECT d.status, d.start_time, d.return_message
      FROM cron.job_run_details AS d
      WHERE d.jobid = j.jobid
      ORDER BY d.runid DESC
      LIMIT 1
    ) AS r ON true;
  END IF;

  IF NOT v_http_readable THEN
    RETURN QUERY SELECT 'http_unavailable'::pg_catalog.text, 'net._http_response is absent or unreadable'::pg_catalog.text,
      NULL::pg_catalog.text, NULL::pg_catalog.bool, NULL::pg_catalog.text, NULL::pg_catalog.timestamptz,
      NULL::pg_catalog.text, NULL::pg_catalog.int8, NULL::pg_catalog.timestamptz, NULL::pg_catalog.timestamptz;
  ELSE
    RETURN QUERY
    SELECT 'http'::pg_catalog.text, o.outcome, NULL::pg_catalog.text, NULL::pg_catalog.bool, NULL::pg_catalog.text,
           NULL::pg_catalog.timestamptz, NULL::pg_catalog.text,
           pg_catalog.count(*)::pg_catalog.int8, pg_catalog.max(o.created), NULL::pg_catalog.timestamptz
    FROM (
      SELECT CASE
               WHEN h.timed_out THEN 'timed_out'::pg_catalog.text
               WHEN h.status_code IS NOT NULL AND h.status_code <> 200 THEN pg_catalog.left(h.status_code::pg_catalog.text, 3)
               WHEN h.error_msg IS NOT NULL THEN 'error'::pg_catalog.text
               WHEN h.status_code = 200 THEN '200'::pg_catalog.text
               ELSE 'no_status'::pg_catalog.text
             END AS outcome,
             h.created
      FROM net._http_response AS h
      WHERE h.created > pg_catalog.now() - '6 hours'::pg_catalog.interval
    ) AS o
    GROUP BY o.outcome;
  END IF;

  RETURN QUERY
  SELECT 'queue'::pg_catalog.text, q.status, NULL::pg_catalog.text, NULL::pg_catalog.bool, NULL::pg_catalog.text,
         NULL::pg_catalog.timestamptz, NULL::pg_catalog.text,
         pg_catalog.count(*)::pg_catalog.int8, NULL::pg_catalog.timestamptz,
         pg_catalog.min(q.created_at) FILTER (WHERE q.status = 'pending')
  FROM (
    SELECT CASE WHEN b.status ~ '^[a-z_]{1,32}$' THEN b.status::pg_catalog.text ELSE 'other'::pg_catalog.text END AS status,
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
