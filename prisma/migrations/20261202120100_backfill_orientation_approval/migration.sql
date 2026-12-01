-- FS10 slice A backfill. Kept apart from 20261202120000 so it never holds
-- the lock that adding a column to Student takes.
--
--   * Every existing demo student gets a `demo` row.
--   * Every other student whose stored progression state says orientation is
--     complete gets a `backfill` row: "marked complete before instructor
--     approval existed". It does not mean an instructor confirmed the steps.
--     The time is the earliest orientation_complete event, or now (UTC).
--
--   * Every demo student given a `demo` row is also marked complete in its
--     saved progression state (orientationComplete = true), so demo students
--     are approved and complete together. State that does not parse, or is
--     not a JSON object, is one the app already reads as a fresh state, so it
--     is replaced with a fresh complete one; a demo student with no
--     progression row gets one, already complete. The preflight count
--     "approval rows whose student is not marked complete" is then 0. A
--     changed row's version moves on, so an app writer holding the old one
--     retries; a new row starts at 0.
--     For demo students this sets only the flag: no points, no Onboarded
--     achievement and no orientation_complete event. That is acceptable for
--     fictional accounts.
--
-- Demo rows go first so a demo student marked complete is recorded as demo.
-- Both inserts skip students who already have a row, and the update skips
-- state that already says true, so a rerun changes nothing. The mirror trigger sets Student.orientationApprovedAt for each row.
--
-- Progression.state is JSON stored as text. The helper returns NULL for text
-- that does not parse, instead of failing the migration (pg_input_is_valid
-- is not used: production's Postgres version is not known to have it).
-- The block between the markers is read by src/lib/orientation-approval-rls.test.ts.

-- backfill:start
CREATE FUNCTION pg_temp.fs10_state_jsonb(raw text)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
AS $fn$
BEGIN
  RETURN raw::jsonb;
EXCEPTION WHEN data_exception THEN
  RETURN NULL;
END;
$fn$;

INSERT INTO "visionquest"."OrientationApproval" ("id", "studentId", "approvedById", "source", "approvedAt")
SELECT 'oa_' || replace(gen_random_uuid()::text, '-', ''), s."id", NULL, 'demo', (now() AT TIME ZONE 'UTC')
FROM "visionquest"."Student" s
WHERE s."role" = 'student'
  AND s."demoAccount" = 'student'
ON CONFLICT ("studentId") DO NOTHING;

UPDATE "visionquest"."Progression" p
SET "state" = jsonb_set(pg_temp.fs10_state_jsonb(p."state"), '{orientationComplete}', 'true'::jsonb)::text,
    "version" = p."version" + 1
FROM "visionquest"."OrientationApproval" a
WHERE a."studentId" = p."studentId"
  AND a."source" = 'demo'
  AND jsonb_typeof(pg_temp.fs10_state_jsonb(p."state")) = 'object'
  AND (pg_temp.fs10_state_jsonb(p."state") -> 'orientationComplete') IS DISTINCT FROM 'true'::jsonb;

-- Demo students whose saved state does not parse or is not an object: the app
-- already reads that as a fresh state, so replace it with a fresh complete one.
UPDATE "visionquest"."Progression" p
SET "state" = '{"orientationComplete":true}',
    "version" = p."version" + 1
FROM "visionquest"."OrientationApproval" a
WHERE a."studentId" = p."studentId"
  AND a."source" = 'demo'
  AND jsonb_typeof(pg_temp.fs10_state_jsonb(p."state")) IS DISTINCT FROM 'object';

-- Demo students with no progression row get one, already complete.
INSERT INTO "visionquest"."Progression" ("id", "studentId", "state", "version")
SELECT 'pg_' || replace(gen_random_uuid()::text, '-', ''), a."studentId", '{"orientationComplete":true}', 0
FROM "visionquest"."OrientationApproval" a
WHERE a."source" = 'demo'
ON CONFLICT ("studentId") DO NOTHING;

INSERT INTO "visionquest"."OrientationApproval" ("id", "studentId", "approvedById", "source", "approvedAt")
SELECT
  'oa_' || replace(gen_random_uuid()::text, '-', ''),
  s."id",
  NULL,
  'backfill',
  COALESCE(
    (SELECT min(e."occurredAt")
       FROM "visionquest"."ProgressionEvent" e
      WHERE e."studentId" = s."id"
        AND e."eventType" = 'orientation_complete'),
    (now() AT TIME ZONE 'UTC')
  )
FROM "visionquest"."Student" s
JOIN "visionquest"."Progression" p ON p."studentId" = s."id"
WHERE s."role" = 'student'
  AND pg_temp.fs10_state_jsonb(p."state") -> 'orientationComplete' = 'true'::jsonb
ON CONFLICT ("studentId") DO NOTHING;

DROP FUNCTION pg_temp.fs10_state_jsonb(text);
-- backfill:end
