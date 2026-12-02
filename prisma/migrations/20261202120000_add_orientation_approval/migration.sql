-- FS10 slice A: the record of an instructor's orientation approval, and the
-- mirror column the session reads.
--
--   * OrientationApproval: one row per student. vq_app may SELECT and INSERT
--     only; UPDATE, DELETE and TRUNCATE are revoked. An app insert must be an
--     `instructor` row naming the caller as approver, for a student the caller
--     manages (admin: any student), never the caller themselves.
--   * Student.orientationApprovedAt: a mirror of the approval time, set only
--     by the orientation_approval_mirror trigger. A guard trigger on Student
--     refuses any change to it from a role under row-level security, which is
--     every app request.
--   * The approval time is set by a trigger on every insert made under
--     row-level security, so an app request cannot supply it. Migrations and
--     the admin client are not under row-level security and may supply one
--     (the backfill in 20261202120100 does).
--
-- The backfill lives in its own migration so it never holds the lock that
-- ADD COLUMN takes on Student.

SET lock_timeout = '5s';

-- CreateEnum
CREATE TYPE "visionquest"."OrientationApprovalSource" AS ENUM ('instructor', 'backfill', 'seed', 'demo');

-- AlterTable
ALTER TABLE "visionquest"."Student" ADD COLUMN "orientationApprovedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "visionquest"."OrientationApproval" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "approvedById" TEXT,
    "source" "visionquest"."OrientationApprovalSource" NOT NULL,
    "approvedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrientationApproval_pkey" PRIMARY KEY ("id"),
    -- An instructor row names its approver; a backfill, seed or demo row names none.
    CONSTRAINT "OrientationApproval_approver_matches_source"
      CHECK (("source" = 'instructor') = ("approvedById" IS NOT NULL)),
    -- Nobody approves their own orientation.
    CONSTRAINT "OrientationApproval_not_self"
      CHECK ("approvedById" IS NULL OR "approvedById" <> "studentId")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrientationApproval_studentId_key" ON "visionquest"."OrientationApproval"("studentId");

-- CreateIndex
CREATE INDEX "OrientationApproval_approvedById_idx" ON "visionquest"."OrientationApproval"("approvedById");

-- AddForeignKey
ALTER TABLE "visionquest"."OrientationApproval" ADD CONSTRAINT "OrientationApproval_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "visionquest"."Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey. NO ACTION: an approver cannot be deleted while any approval
-- names them. The check runs per row at the end of the statement, in row
-- order, so deleting a teacher and the students they approved in one
-- statement can still fail. A cleanup must delete the OrientationApproval rows
-- for its accounts first, then the accounts.
ALTER TABLE "visionquest"."OrientationApproval" ADD CONSTRAINT "OrientationApproval_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "visionquest"."Student"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- ---------------------------------------------------------------------
-- Privileges. The baseline's default privileges grant SELECT, INSERT,
-- UPDATE and DELETE on every new table, so the revoke is required.
-- ---------------------------------------------------------------------
GRANT SELECT, INSERT ON "visionquest"."OrientationApproval" TO vq_app;
REVOKE UPDATE, DELETE, TRUNCATE ON "visionquest"."OrientationApproval" FROM vq_app;

ALTER TABLE "visionquest"."OrientationApproval" ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------
-- Policies. SELECT: admin, the student's own row, or a teacher-role session
-- for a student it manages. INSERT: only an instructor row with the caller
-- as approver, for someone else, by an admin or by a teacher who manages the
-- student. No UPDATE or DELETE policy exists, and the privileges are revoked.
-- ---------------------------------------------------------------------
DROP POLICY IF EXISTS "orientation_approval_select" ON "visionquest"."OrientationApproval";
CREATE POLICY "orientation_approval_select" ON "visionquest"."OrientationApproval"
  FOR SELECT TO vq_app
  USING (
    current_setting('app.current_role', true) = 'admin'
    OR "studentId" = current_setting('app.current_user_id', true)
    OR (
      current_setting('app.current_role', true) = 'teacher'
      AND "studentId" IN (SELECT visionquest.managed_student_ids(current_setting('app.current_user_id', true)))
    )
  );

DROP POLICY IF EXISTS "orientation_approval_insert" ON "visionquest"."OrientationApproval";
CREATE POLICY "orientation_approval_insert" ON "visionquest"."OrientationApproval"
  FOR INSERT TO vq_app
  WITH CHECK (
    "source" = 'instructor'
    AND "approvedById" = current_setting('app.current_user_id', true)
    AND "studentId" <> current_setting('app.current_user_id', true)
    AND (
      current_setting('app.current_role', true) = 'admin'
      OR (
        current_setting('app.current_role', true) = 'teacher'
        AND "studentId" IN (SELECT visionquest.managed_student_ids(current_setting('app.current_user_id', true)))
      )
    )
  );

-- Coordinators read as the teacher role. These RESTRICTIVE policies, from
-- `node scripts/rls-teacher-branches.mjs --emit-write-blocks`, refuse their
-- writes (src/lib/rls-tree-reader-coverage.test.ts requires all three).
-- OrientationApproval (own rows: "studentId")
DROP POLICY IF EXISTS "orientation_approval_tree_reader_no_insert" ON "visionquest"."OrientationApproval";
CREATE POLICY "orientation_approval_tree_reader_no_insert" ON "visionquest"."OrientationApproval" AS RESTRICTIVE FOR INSERT TO vq_app
  WITH CHECK (NOT (SELECT visionquest.is_tree_reader(current_setting('app.current_user_id', true))) OR "studentId" = current_setting('app.current_user_id', true));
DROP POLICY IF EXISTS "orientation_approval_tree_reader_no_update" ON "visionquest"."OrientationApproval";
CREATE POLICY "orientation_approval_tree_reader_no_update" ON "visionquest"."OrientationApproval" AS RESTRICTIVE FOR UPDATE TO vq_app
  USING (NOT (SELECT visionquest.is_tree_reader(current_setting('app.current_user_id', true))) OR "studentId" = current_setting('app.current_user_id', true))
  WITH CHECK (NOT (SELECT visionquest.is_tree_reader(current_setting('app.current_user_id', true))) OR "studentId" = current_setting('app.current_user_id', true));
DROP POLICY IF EXISTS "orientation_approval_tree_reader_no_delete" ON "visionquest"."OrientationApproval";
CREATE POLICY "orientation_approval_tree_reader_no_delete" ON "visionquest"."OrientationApproval" AS RESTRICTIVE FOR DELETE TO vq_app
  USING (NOT (SELECT visionquest.is_tree_reader(current_setting('app.current_user_id', true))) OR "studentId" = current_setting('app.current_user_id', true));

-- ---------------------------------------------------------------------
-- The approval time. Under row-level security (every app request) the
-- caller's value is replaced with the current time. Stored as UTC, like
-- every timestamp Prisma writes.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION visionquest.orientation_approval_set_approved_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = visionquest, pg_temp
AS $fn$
BEGIN
  IF row_security_active('visionquest."OrientationApproval"'::regclass) THEN
    NEW."approvedAt" := (now() AT TIME ZONE 'UTC');
  END IF;
  RETURN NEW;
END;
$fn$;

REVOKE ALL ON FUNCTION visionquest.orientation_approval_set_approved_at() FROM PUBLIC;

DROP TRIGGER IF EXISTS "orientation_approval_set_approved_at" ON "visionquest"."OrientationApproval";
CREATE TRIGGER "orientation_approval_set_approved_at"
  BEFORE INSERT ON "visionquest"."OrientationApproval"
  FOR EACH ROW EXECUTE FUNCTION visionquest.orientation_approval_set_approved_at();

-- ---------------------------------------------------------------------
-- A `demo` approval belongs only to a demo student: one whose demoAccount
-- is 'student'. Checked on insert and on any change of source or student,
-- whoever writes it, so no path can let a real student in as a demo one.
--
-- Only the admin client and migrations insert `demo` rows: the app role's
-- policy admits `instructor` rows only. The function runs with the caller's
-- rights (not SECURITY DEFINER) on purpose: those callers are outside
-- row-level security and can read Student, and an app-role caller who could
-- not see the student is refused by this check as well as by the policy.
-- Running as the owner would add a privileged read for no caller who needs it.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION visionquest.orientation_approval_demo_source_check()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = visionquest, pg_temp
AS $fn$
BEGIN
  IF NEW."source" = 'demo' AND NOT EXISTS (
    SELECT 1 FROM visionquest."Student" s
     WHERE s."id" = NEW."studentId" AND s."demoAccount" = 'student'
  ) THEN
    RAISE EXCEPTION 'a demo orientation approval is only for a demo student'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$fn$;

REVOKE ALL ON FUNCTION visionquest.orientation_approval_demo_source_check() FROM PUBLIC;

DROP TRIGGER IF EXISTS "orientation_approval_demo_source_check" ON "visionquest"."OrientationApproval";
CREATE TRIGGER "orientation_approval_demo_source_check"
  BEFORE INSERT OR UPDATE OF "source", "studentId" ON "visionquest"."OrientationApproval"
  FOR EACH ROW EXECUTE FUNCTION visionquest.orientation_approval_demo_source_check();

-- ---------------------------------------------------------------------
-- The mirror. SECURITY DEFINER, owned by the owner of Student, so its
-- update runs as a role that is not under row-level security and the guard
-- below lets it through. Insert sets the mirror once; delete clears it.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION visionquest.orientation_approval_mirror()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = visionquest, pg_temp
AS $fn$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE visionquest."Student"
       SET "orientationApprovedAt" = NEW."approvedAt"
     WHERE id = NEW."studentId"
       AND "orientationApprovedAt" IS NULL;
    RETURN NEW;
  END IF;
  UPDATE visionquest."Student"
     SET "orientationApprovedAt" = NULL
   WHERE id = OLD."studentId";
  RETURN OLD;
END;
$fn$;

REVOKE ALL ON FUNCTION visionquest.orientation_approval_mirror() FROM PUBLIC;

-- Owned by whoever owns Student, looked up rather than named, so the
-- function's update is exempt from row-level security wherever this runs.
DO $owner$
DECLARE
  student_owner name;
BEGIN
  SELECT pg_get_userbyid(c.relowner) INTO student_owner
    FROM pg_class c
   WHERE c.oid = 'visionquest."Student"'::regclass;
  EXECUTE format('ALTER FUNCTION visionquest.orientation_approval_mirror() OWNER TO %I', student_owner);
END;
$owner$;

DROP TRIGGER IF EXISTS "orientation_approval_mirror" ON "visionquest"."OrientationApproval";
CREATE TRIGGER "orientation_approval_mirror"
  AFTER INSERT OR DELETE ON "visionquest"."OrientationApproval"
  FOR EACH ROW EXECUTE FUNCTION visionquest.orientation_approval_mirror();

-- ---------------------------------------------------------------------
-- The guard. Not SECURITY DEFINER: it must see the caller's role. Fires on
-- every insert and update of a Student row, not only UPDATE OF the column,
-- and its zz_ name sorts after any other BEFORE trigger (triggers fire in
-- name order), so no later trigger can set the column behind it.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION visionquest.student_orientation_approved_at_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = visionquest, pg_temp
AS $fn$
BEGIN
  IF NOT row_security_active('visionquest."Student"'::regclass) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW."orientationApprovedAt" IS NOT NULL THEN
      RAISE EXCEPTION 'orientationApprovedAt is set only by an orientation approval'
        USING ERRCODE = '42501';
    END IF;
  ELSIF NEW."orientationApprovedAt" IS DISTINCT FROM OLD."orientationApprovedAt" THEN
    RAISE EXCEPTION 'orientationApprovedAt is set only by an orientation approval'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$fn$;

REVOKE ALL ON FUNCTION visionquest.student_orientation_approved_at_guard() FROM PUBLIC;

DROP TRIGGER IF EXISTS "zz_student_orientation_approved_at_guard_insert" ON "visionquest"."Student";
CREATE TRIGGER "zz_student_orientation_approved_at_guard_insert"
  BEFORE INSERT ON "visionquest"."Student"
  FOR EACH ROW EXECUTE FUNCTION visionquest.student_orientation_approved_at_guard();

DROP TRIGGER IF EXISTS "zz_student_orientation_approved_at_guard_update" ON "visionquest"."Student";
CREATE TRIGGER "zz_student_orientation_approved_at_guard_update"
  BEFORE UPDATE ON "visionquest"."Student"
  FOR EACH ROW EXECUTE FUNCTION visionquest.student_orientation_approved_at_guard();
