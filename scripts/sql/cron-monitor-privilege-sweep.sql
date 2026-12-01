-- Privilege sweep for vq_cron_monitor (MON2). Run as postgres in the Supabase
-- SQL editor BEFORE the role is given a login; CI runs the same file
-- (src/lib/cron-health-monitor.db.test.ts). It lists what the role could
-- reach beyond its two grants, including anything granted to PUBLIC:
--   owner-rights function  a SECURITY DEFINER function it can execute,
--                          outside pg_catalog, information_schema, monitoring
--   table access           a table or view it can SELECT, INSERT, UPDATE or
--                          DELETE, outside those schemas
--   schema create          a schema it can create objects in
-- Expected: no rows, except pg_cron's cron.job and cron.job_run_details with
-- row_filtered = true. pg_cron grants SELECT on those to PUBLIC and filters
-- each row to the role that scheduled the job, so the role sees none.
-- Any other row: stop, and bring it back before giving the role a login.
SELECT 'owner-rights function' AS finding,
       n.nspname || '.' || p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ')' AS object,
       NULL::pg_catalog.bool AS row_filtered
FROM pg_catalog.pg_proc AS p
JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
WHERE p.prosecdef
  AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'monitoring')
  AND pg_catalog.has_function_privilege('vq_cron_monitor', p.oid, 'EXECUTE')
UNION ALL
SELECT 'table access', n.nspname || '.' || c.relname, c.relrowsecurity
FROM pg_catalog.pg_class AS c
JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
WHERE c.relkind IN ('r', 'v', 'm', 'p', 'f')
  AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'monitoring')
  AND pg_catalog.has_table_privilege('vq_cron_monitor', c.oid, 'SELECT,INSERT,UPDATE,DELETE')
UNION ALL
SELECT 'schema create', n.nspname, NULL::pg_catalog.bool
FROM pg_catalog.pg_namespace AS n
WHERE n.nspname NOT LIKE 'pg\_temp\_%'
  AND n.nspname NOT LIKE 'pg\_toast%'
  AND pg_catalog.has_schema_privilege('vq_cron_monitor', n.oid, 'CREATE')
ORDER BY 1, 2
