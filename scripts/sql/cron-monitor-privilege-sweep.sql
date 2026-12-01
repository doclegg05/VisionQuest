-- Privilege sweep for vq_cron_monitor (MON2). Run as postgres in the Supabase
-- SQL editor BEFORE the role is given a login (runbook "Monitor role,
-- 2026-12", step 4); CI runs the same file
-- (src/lib/cron-health-monitor.db.test.ts). It lists what the role can really
-- reach beyond its two grants, including anything granted to PUBLIC. The
-- function and table parts look only at schemas the role has USAGE on,
-- outside pg_catalog, information_schema, monitoring and temporary schemas,
-- so each row is an object the role can actually use. The schema part looks
-- at every schema, because CREATE alone, without USAGE, still lets a role
-- create objects there.
--
--   owner-rights function     a SECURITY DEFINER function it can execute
--   network or file function  an ordinary function it can execute that can
--                             reach the network, other databases or files
--                             (net.*, http*, dblink*, lo_*, pg_read_*, ...)
--   ordinary functions        one row per schema: how many other functions
--                             it can execute there (they run with its own
--                             rights), with a sample of names
--   table access              a table or view it can SELECT, INSERT, UPDATE
--                             or DELETE, and whether rows are filtered
--   schema create             a schema it can create objects in
--
-- A clean result: no "owner-rights function", "network or file function" or
-- "schema create" row; "table access" only for cron.job and
-- cron.job_run_details, both "row-filtered" (pg_cron grants SELECT on them to
-- PUBLIC and shows each role only the jobs it scheduled); "ordinary
-- functions" only for a schema that holds extension helpers such as
-- pgvector's (public or extensions). Any other row: stop, do not give the role
-- a login, and bring the row back for review.
WITH reachable_schemas AS (
  SELECT n.oid, n.nspname
  FROM pg_catalog.pg_namespace AS n
  WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'monitoring')
    AND n.nspname NOT LIKE 'pg\_temp\_%'
    AND n.nspname NOT LIKE 'pg\_toast%'
    AND pg_catalog.has_schema_privilege('vq_cron_monitor', n.oid, 'USAGE')
),
executable AS (
  SELECT s.nspname, p.proname, p.prosecdef,
         s.nspname || '.' || p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ')' AS signature,
         (s.nspname IN ('net', 'http', 'dblink')
          OR p.proname ~ '^(http|dblink|lo_|pg_read_|pg_ls_|pg_file|pg_stat_file)') AS reaches_out
  FROM pg_catalog.pg_proc AS p
  JOIN reachable_schemas AS s ON s.oid = p.pronamespace
  WHERE pg_catalog.has_function_privilege('vq_cron_monitor', p.oid, 'EXECUTE')
)
SELECT 'owner-rights function' AS finding, e.signature AS object, NULL::pg_catalog.text AS detail
FROM executable AS e WHERE e.prosecdef
UNION ALL
SELECT 'network or file function', e.signature, NULL::pg_catalog.text
FROM executable AS e WHERE NOT e.prosecdef AND e.reaches_out
UNION ALL
SELECT 'ordinary functions', e.nspname,
       pg_catalog.count(*)::pg_catalog.text || ' functions, e.g. '
         || pg_catalog.array_to_string((pg_catalog.array_agg(DISTINCT e.proname ORDER BY e.proname))[1:5], ', ')
FROM executable AS e WHERE NOT e.prosecdef AND NOT e.reaches_out
GROUP BY e.nspname
UNION ALL
SELECT 'table access', s.nspname || '.' || c.relname,
       CASE WHEN c.relrowsecurity THEN 'row-filtered' ELSE 'not row-filtered' END
FROM pg_catalog.pg_class AS c
JOIN reachable_schemas AS s ON s.oid = c.relnamespace
WHERE c.relkind IN ('r', 'v', 'm', 'p', 'f')
  AND pg_catalog.has_table_privilege('vq_cron_monitor', c.oid, 'SELECT,INSERT,UPDATE,DELETE')
UNION ALL
SELECT 'schema create', n.nspname, NULL::pg_catalog.text
FROM pg_catalog.pg_namespace AS n
WHERE n.nspname NOT LIKE 'pg\_temp\_%'
  AND n.nspname NOT LIKE 'pg\_toast%'
  AND pg_catalog.has_schema_privilege('vq_cron_monitor', n.oid, 'CREATE')
ORDER BY 1, 2
