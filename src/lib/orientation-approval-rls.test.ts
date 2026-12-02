/**
 * FS10 database tests: the OrientationApproval record, its policies, and the
 * Student.orientationApprovedAt mirror (migrations
 * 20261202120000_add_orientation_approval and
 * 20261202120100_backfill_orientation_approval).
 *
 * Opt-in like rls.test.ts: set RLS_TEST_ENABLED=true and point DATABASE_URL at
 * a migrated, non-production Postgres. Without both, the file registers one
 * passing placeholder and touches no database.
 *
 *   RLS_TEST_ENABLED=true DATABASE_URL=postgres://...rls-test... \
 *     node --import tsx --test src/lib/orientation-approval-rls.test.ts
 *
 * A blocked write has three shapes here, and each case asserts its own:
 *   - a WITH CHECK refusal throws 42501 "new row violates row-level security";
 *   - a missing privilege throws "permission denied" (vq_app has no UPDATE or
 *     DELETE on the table at all);
 *   - the Student guard trigger throws 42501 with its own sentence.
 * Write checks use createMany: a Prisma create under a foreign context throws
 * on the RETURNING row and proves nothing about WITH CHECK.
 */

import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PrismaClient, type Prisma } from "@prisma/client";
import { splitStatements, stripComments } from "../../scripts/rls-teacher-branches.mjs";
import { PREFLIGHT_COUNTS } from "../../scripts/lib/fs10-preflight.mjs";

/** The preflight's own check that every approval's student is marked complete. */
const NOT_MARKED_COMPLETE_SQL = PREFLIGHT_COUNTS.find((count) => count.label.startsWith("approval rows whose student is not marked complete"))?.sql;

type RlsRole = "student" | "teacher" | "admin";
type AppRole = "student" | "teacher" | "admin" | "coordinator" | "program_coordinator";
type Tx = Prisma.TransactionClient;
type Source = "instructor" | "backfill" | "seed" | "demo";

const SHOULD_RUN = process.env.RLS_TEST_ENABLED === "true" && !!process.env.DATABASE_URL;

const RLS_REFUSED = /row-level security/;
const NO_PRIVILEGE = /permission denied/;
const GUARD_REFUSED = /set only by an orientation approval/;

/** The backfill block of the second migration, as separate statements. */
function backfillStatements(): string[] {
  const sql = readFileSync(
    join(process.cwd(), "prisma", "migrations", "20261202120100_backfill_orientation_approval", "migration.sql"),
    "utf8",
  );
  const match = sql.match(/-- backfill:start\n([\s\S]*?)-- backfill:end/);
  if (!match) throw new Error("the backfill migration has no backfill:start/backfill:end block");
  return splitStatements(stripComments(match[1])).filter((statement: string) => statement.trim().length > 0);
}

/** Run `fn` as `vq_app` with the RLS GUCs set, like rls.test.ts. */
function asRoleOn(db: PrismaClient) {
  return function asRole<T>(role: RlsRole, userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL ROLE vq_app`);
      await tx.$executeRawUnsafe(`SELECT set_config('app.current_user_id', $1, true)`, userId);
      await tx.$executeRawUnsafe(`SELECT set_config('app.current_role', $1, true)`, role);
      await tx.$executeRawUnsafe(
        `SELECT set_config('app.current_student_id', $1, true)`,
        role === "student" ? userId : "",
      );
      return fn(tx);
    });
  };
}

function approval(studentId: string, approvedById: string | null, source: Source = "instructor", approvedAt?: Date) {
  return { studentId, approvedById, source, ...(approvedAt ? { approvedAt } : {}) };
}

if (!SHOULD_RUN) {
  describe("orientation approval (integration) - SKIPPED", () => {
    it("requires RLS_TEST_ENABLED=true and DATABASE_URL pointing at a test DB", () => {
      assert.ok(true);
    });
  });
} else {
  describe("orientation approval: policies, triggers and mirror (integration)", () => {
    const db = new PrismaClient();
    const asRole = asRoleOn(db);
    const suffix = `fs10-${Date.now()}`;
    const ids = { region: "", classA: "", classB: "", SA: "", SB: "", SC: "", TA: "", TB: "", K: "", P: "", A: "" };

    const user = async (key: string, role: AppRole): Promise<string> =>
      (await db.student.create({
        data: { studentId: `${key}-${suffix}`, displayName: `FS10 ${role}`, role, passwordHash: "x" },
        select: { id: true },
      })).id;

    /** Ids of every account this describe made, students last so approvers go with them. */
    const everyone = (): string[] => [ids.SA, ids.SB, ids.SC, ids.TA, ids.TB, ids.K, ids.P, ids.A];

    before(async () => {
      ids.region = (await db.region.create({ data: { name: `R ${suffix}`, code: `R-${suffix}` } })).id;
      ids.classA = (await db.spokesClass.create({ data: { name: `A ${suffix}`, code: `A-${suffix}`, regionId: ids.region } })).id;
      ids.classB = (await db.spokesClass.create({ data: { name: `B ${suffix}`, code: `B-${suffix}` } })).id;
      ids.SA = await user("sa", "student");
      ids.SB = await user("sb", "student");
      ids.SC = await user("sc", "student");
      ids.TA = await user("ta", "teacher");
      ids.TB = await user("tb", "teacher");
      ids.K = await user("k", "coordinator");
      ids.P = await user("p", "program_coordinator");
      ids.A = await user("a", "admin");
      await db.studentClassEnrollment.createMany({
        data: [
          { classId: ids.classA, studentId: ids.SA },
          { classId: ids.classA, studentId: ids.SC },
          { classId: ids.classB, studentId: ids.SB },
          // The teacher is also enrolled as a student in the class they teach,
          // so managed_student_ids(TA) includes TA: only the policy's
          // "never themselves" clause stands between TA and approving TA.
          { classId: ids.classA, studentId: ids.TA },
        ],
      });
      await db.spokesClassInstructor.createMany({
        data: [{ classId: ids.classA, instructorId: ids.TA }, { classId: ids.classB, instructorId: ids.TB }],
      });
      await db.regionCoordinator.createMany({ data: [{ regionId: ids.region, coordinatorId: ids.K }] });
    });

    after(async () => {
      await db.orientationApproval.deleteMany({
        where: { OR: [{ studentId: { in: everyone() } }, { approvedById: { in: everyone() } }] },
      });
      await db.spokesClass.deleteMany({ where: { id: { in: [ids.classA, ids.classB] } } });
      await db.student.deleteMany({ where: { id: { in: everyone() } } });
      await db.region.deleteMany({ where: { id: ids.region } });
      await db.$disconnect();
    });

    /** Remove a student's approval as the admin client (not under RLS), so cases do not depend on each other. */
    const clear = (studentId: string) => db.orientationApproval.deleteMany({ where: { studentId } });
    const mirror = async (studentId: string) =>
      (await db.student.findUniqueOrThrow({ where: { id: studentId }, select: { orientationApprovedAt: true } }))
        .orientationApprovedAt;

    // ---- privileges and structure ----

    it("gives the app role SELECT and INSERT only", async () => {
      const [row] = await db.$queryRawUnsafe<Array<Record<string, boolean>>>(
        `SELECT has_table_privilege('vq_app', 'visionquest."OrientationApproval"', 'SELECT') AS s,
                has_table_privilege('vq_app', 'visionquest."OrientationApproval"', 'INSERT') AS i,
                has_table_privilege('vq_app', 'visionquest."OrientationApproval"', 'UPDATE') AS u,
                has_table_privilege('vq_app', 'visionquest."OrientationApproval"', 'DELETE') AS d,
                has_table_privilege('vq_app', 'visionquest."OrientationApproval"', 'TRUNCATE') AS t`,
      );
      assert.deepEqual(row, { s: true, i: true, u: false, d: false, t: false });
    });

    it("the mirror function is owned by the owner of Student", async () => {
      const [row] = await db.$queryRawUnsafe<Array<{ fn_owner: string; table_owner: string; definer: boolean }>>(
        `SELECT pg_get_userbyid(p.proowner) AS fn_owner,
                (SELECT pg_get_userbyid(c.relowner) FROM pg_class c WHERE c.oid = 'visionquest."Student"'::regclass) AS table_owner,
                p.prosecdef AS definer
           FROM pg_proc p
           JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'visionquest' AND p.proname = 'orientation_approval_mirror'`,
      );
      assert.ok(row, "orientation_approval_mirror is missing");
      assert.equal(row.fn_owner, row.table_owner);
      assert.equal(row.definer, true);
    });

    it("no other trigger on Student sorts after the guard, and the guard watches every insert and update", async () => {
      const rows = await db.$queryRawUnsafe<Array<{ name: string; columns: number }>>(
        `SELECT tgname AS name, cardinality(tgattr::int2[]) AS columns
           FROM pg_trigger
          WHERE tgrelid = 'visionquest."Student"'::regclass AND NOT tgisinternal
          ORDER BY tgname COLLATE "C"`,
      );
      const names = rows.map((r) => r.name);
      assert.deepEqual(names.slice(-2), [
        "zz_student_orientation_approved_at_guard_insert",
        "zz_student_orientation_approved_at_guard_update",
      ]);
      for (const row of rows.slice(-2)) assert.equal(Number(row.columns), 0, `${row.name} must not be UPDATE OF a column list`);
    });

    // ---- a student's own context ----

    it("a student cannot approve themselves or anyone else", async () => {
      await assert.rejects(
        asRole("student", ids.SA, (tx) => tx.orientationApproval.createMany({ data: [approval(ids.SA, ids.SA)] })),
        RLS_REFUSED,
      );
      await assert.rejects(
        asRole("student", ids.SA, (tx) => tx.orientationApproval.createMany({ data: [approval(ids.SB, ids.SA)] })),
        RLS_REFUSED,
      );
      await assert.rejects(
        asRole("student", ids.SA, (tx) => tx.orientationApproval.createMany({ data: [approval(ids.SA, null, "backfill")] })),
        RLS_REFUSED,
      );
      assert.equal(await db.orientationApproval.count({ where: { studentId: { in: [ids.SA, ids.SB] } } }), 0);
    });

    it("a student cannot update or delete their approval: the app role has no such privilege", async () => {
      await db.orientationApproval.createMany({ data: [approval(ids.SC, null, "seed")] });
      try {
        await assert.rejects(
          asRole("student", ids.SC, (tx) =>
            tx.orientationApproval.updateMany({ where: { studentId: ids.SC }, data: { approvedAt: new Date(0) } }),
          ),
          NO_PRIVILEGE,
        );
        await assert.rejects(
          asRole("student", ids.SC, (tx) => tx.orientationApproval.deleteMany({ where: { studentId: ids.SC } })),
          NO_PRIVILEGE,
        );
        assert.equal(await db.orientationApproval.count({ where: { studentId: ids.SC } }), 1);
      } finally {
        await clear(ids.SC);
      }
    });

    it("a student cannot set or clear the mirror on their own row by update", async () => {
      await assert.rejects(
        asRole("student", ids.SA, (tx) =>
          tx.student.updateMany({ where: { id: ids.SA }, data: { orientationApprovedAt: new Date() } }),
        ),
        GUARD_REFUSED,
      );
      await db.orientationApproval.createMany({ data: [approval(ids.SC, null, "seed")] });
      try {
        await assert.rejects(
          asRole("student", ids.SC, (tx) =>
            tx.student.updateMany({ where: { id: ids.SC }, data: { orientationApprovedAt: null } }),
          ),
          GUARD_REFUSED,
        );
        // Every other column of their own row stays theirs to change.
        const changed = await asRole("student", ids.SC, (tx) =>
          tx.student.updateMany({ where: { id: ids.SC }, data: { displayName: "FS10 student" } }),
        );
        assert.equal(changed.count, 1);
      } finally {
        await clear(ids.SC);
      }
      assert.equal(await mirror(ids.SA), null);
    });

    it("an app session cannot insert a Student row with the mirror set", async () => {
      const newId = `fs10-new-${suffix}`;
      await assert.rejects(
        asRole("student", newId, (tx) =>
          tx.student.createMany({
            data: [{ id: newId, studentId: `new-${suffix}`, displayName: "x", orientationApprovedAt: new Date() }],
          }),
        ),
        GUARD_REFUSED,
      );
      assert.equal(await db.student.count({ where: { id: newId } }), 0);
    });

    it("an admin app session cannot write the mirror either", async () => {
      await assert.rejects(
        asRole("admin", ids.A, (tx) =>
          tx.student.updateMany({ where: { id: ids.SA }, data: { orientationApprovedAt: new Date() } }),
        ),
        GUARD_REFUSED,
      );
    });

    // ---- staff ----

    it("a coordinator cannot insert, even for a student in their region", async () => {
      const managed = await db.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT visionquest.managed_student_ids($1) AS id`,
        ids.K,
      );
      assert.ok(managed.some((r) => r.id === ids.SA), "fixture: the coordinator reads SA through the region");
      await assert.rejects(
        asRole("teacher", ids.K, (tx) => tx.orientationApproval.createMany({ data: [approval(ids.SA, ids.K)] })),
        RLS_REFUSED,
      );
      assert.equal(await db.orientationApproval.count({ where: { studentId: ids.SA } }), 0);
    });

    it("a program coordinator cannot insert, though they manage every student", async () => {
      const managed = await db.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT visionquest.managed_student_ids($1) AS id`,
        ids.P,
      );
      assert.ok(managed.some((r) => r.id === ids.SB), "fixture: the program coordinator reads every student");
      await assert.rejects(
        asRole("teacher", ids.P, (tx) => tx.orientationApproval.createMany({ data: [approval(ids.SB, ids.P)] })),
        RLS_REFUSED,
      );
      assert.equal(await db.orientationApproval.count({ where: { studentId: ids.SB } }), 0);
    });

    it("a coordinator reads approvals in their region and none outside it", async () => {
      await db.orientationApproval.createMany({ data: [approval(ids.SA, ids.TA), approval(ids.SB, ids.TB)] });
      try {
        const rows = await asRole("teacher", ids.K, (tx) =>
          tx.orientationApproval.findMany({ where: { studentId: { in: [ids.SA, ids.SB] } }, select: { studentId: true } }),
        );
        assert.deepEqual(rows, [{ studentId: ids.SA }]);
      } finally {
        await clear(ids.SA);
        await clear(ids.SB);
      }
    });

    it("a teacher cannot approve themselves even when enrolled as a student in their own class", async () => {
      const managed = await db.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT visionquest.managed_student_ids($1) AS id`,
        ids.TA,
      );
      assert.ok(managed.some((r) => r.id === ids.TA), "fixture: the teacher manages their own row");
      await assert.rejects(
        asRole("teacher", ids.TA, (tx) => tx.orientationApproval.createMany({ data: [approval(ids.TA, ids.TA)] })),
        RLS_REFUSED,
      );
      assert.equal(await db.orientationApproval.count({ where: { studentId: ids.TA } }), 0);
    });

    // The approve route uses create, so the inserted row comes back through
    // RETURNING and must pass the SELECT policy for the teacher.
    it("a teacher's create for a managed student succeeds and returns the row", async () => {
      const row = await asRole("teacher", ids.TA, (tx) =>
        tx.orientationApproval.create({
          data: { studentId: ids.SA, approvedById: ids.TA, source: "instructor" },
          select: { studentId: true, approvedById: true, source: true, approvedAt: true },
        }),
      );
      try {
        assert.equal(row.studentId, ids.SA);
        assert.equal(row.approvedById, ids.TA);
        assert.equal(row.source, "instructor");
        assert.ok(row.approvedAt instanceof Date);
      } finally {
        await clear(ids.SA);
      }
    });

    it("a teacher inserts only for a managed student, only as themselves, only as instructor", async () => {
      await assert.rejects(
        asRole("teacher", ids.TA, (tx) => tx.orientationApproval.createMany({ data: [approval(ids.SB, ids.TA)] })),
        RLS_REFUSED,
        "a student in another teacher's class",
      );
      await assert.rejects(
        asRole("teacher", ids.TA, (tx) => tx.orientationApproval.createMany({ data: [approval(ids.SA, ids.TB)] })),
        RLS_REFUSED,
        "in another teacher's name",
      );
      await assert.rejects(
        asRole("teacher", ids.TA, (tx) => tx.orientationApproval.createMany({ data: [approval(ids.SA, null, "backfill")] })),
        RLS_REFUSED,
        "a backfill row",
      );
      await assert.rejects(
        asRole("teacher", ids.TA, (tx) => tx.orientationApproval.createMany({ data: [approval(ids.TA, ids.TA)] })),
        RLS_REFUSED,
        "themselves",
      );
      const made = await asRole("teacher", ids.TA, (tx) =>
        tx.orientationApproval.createMany({ data: [approval(ids.SA, ids.TA)] }),
      );
      try {
        assert.equal(made.count, 1);
        const row = await db.orientationApproval.findUniqueOrThrow({ where: { studentId: ids.SA } });
        assert.equal(row.approvedById, ids.TA);
        assert.equal(row.source, "instructor");
      } finally {
        await clear(ids.SA);
      }
    });

    it("an admin can approve any student, but not themselves", async () => {
      const made = await asRole("admin", ids.A, (tx) =>
        tx.orientationApproval.createMany({ data: [approval(ids.SB, ids.A)] }),
      );
      try {
        assert.equal(made.count, 1);
        await assert.rejects(
          asRole("admin", ids.A, (tx) => tx.orientationApproval.createMany({ data: [approval(ids.A, ids.A)] })),
          RLS_REFUSED,
        );
      } finally {
        await clear(ids.SB);
      }
    });

    it("the app role can read the table: a student their own row, a teacher their students' rows", async () => {
      await asRole("teacher", ids.TA, (tx) => tx.orientationApproval.createMany({ data: [approval(ids.SA, ids.TA)] }));
      try {
        const own = await asRole("student", ids.SA, (tx) =>
          tx.orientationApproval.findMany({ where: { studentId: { in: everyone() } }, select: { studentId: true } }),
        );
        assert.deepEqual(own, [{ studentId: ids.SA }]);
        const other = await asRole("student", ids.SB, (tx) =>
          tx.orientationApproval.findMany({ where: { studentId: { in: everyone() } }, select: { studentId: true } }),
        );
        assert.deepEqual(other, []);
        const teacher = await asRole("teacher", ids.TA, (tx) =>
          tx.orientationApproval.findMany({ where: { studentId: { in: everyone() } }, select: { studentId: true } }),
        );
        assert.deepEqual(teacher, [{ studentId: ids.SA }]);
        const otherTeacher = await asRole("teacher", ids.TB, (tx) =>
          tx.orientationApproval.count({ where: { studentId: ids.SA } }),
        );
        assert.equal(otherTeacher, 0);
      } finally {
        await clear(ids.SA);
      }
    });

    // ---- triggers ----

    it("an app insert that supplies a past approvedAt is stored with the current time", async () => {
      const before = Date.now();
      await asRole("teacher", ids.TA, (tx) =>
        tx.orientationApproval.createMany({ data: [approval(ids.SA, ids.TA, "instructor", new Date("2020-01-01T00:00:00Z"))] }),
      );
      try {
        const row = await db.orientationApproval.findUniqueOrThrow({ where: { studentId: ids.SA } });
        // Read back as UTC by Prisma, so the trigger's UTC time lines up with the clock here.
        assert.ok(Math.abs(row.approvedAt.getTime() - before) < 60_000, `stored ${row.approvedAt.toISOString()}`);
      } finally {
        await clear(ids.SA);
      }
    });

    it("the admin client, outside row-level security, may supply the time", async () => {
      const at = new Date("2026-03-20T10:00:00Z");
      await db.orientationApproval.createMany({ data: [approval(ids.SC, null, "backfill", at)] });
      try {
        const row = await db.orientationApproval.findUniqueOrThrow({ where: { studentId: ids.SC } });
        assert.equal(row.approvedAt.toISOString(), at.toISOString());
        assert.equal((await mirror(ids.SC))?.toISOString(), at.toISOString());
      } finally {
        await clear(ids.SC);
      }
    });

    it("inserting an approval sets the mirror, and deleting it (admin client) clears it", async () => {
      assert.equal(await mirror(ids.SA), null);
      await asRole("teacher", ids.TA, (tx) => tx.orientationApproval.createMany({ data: [approval(ids.SA, ids.TA)] }));
      const row = await db.orientationApproval.findUniqueOrThrow({ where: { studentId: ids.SA } });
      assert.equal((await mirror(ids.SA))?.toISOString(), row.approvedAt.toISOString());
      await clear(ids.SA);
      assert.equal(await mirror(ids.SA), null);
    });

    it("the database refuses a malformed row even from the admin client", async () => {
      await assert.rejects(db.orientationApproval.createMany({ data: [approval(ids.SC, null, "instructor")] }), /check constraint/i);
      await assert.rejects(db.orientationApproval.createMany({ data: [approval(ids.SC, ids.TA, "seed")] }), /check constraint/i);
      await assert.rejects(db.orientationApproval.createMany({ data: [approval(ids.SC, ids.SC, "instructor")] }), /check constraint/i);
      assert.equal(await db.orientationApproval.count({ where: { studentId: ids.SC } }), 0);
    });

    // FS10 review: the approve route tells the student through the app client,
    // under the instructor's context. notification_access lets a teacher write
    // a Notification only for a student they manage, so this proves the row lands.
    it("a teacher's context can write a notification for a student they manage, and not for one they do not", async () => {
      const created = await asRole("teacher", ids.TA, (tx) =>
        tx.notification.create({
          data: { studentId: ids.SA, type: "orientation_approved", title: "FS10 approval notification" },
          select: { id: true },
        }),
      );
      try {
        const row = await db.notification.findUnique({ where: { id: created.id }, select: { studentId: true, type: true } });
        assert.deepEqual(row, { studentId: ids.SA, type: "orientation_approved" });
        await assert.rejects(
          asRole("teacher", ids.TA, (tx) =>
            tx.notification.create({ data: { studentId: ids.SB, type: "orientation_approved", title: "not theirs" } }),
          ),
          RLS_REFUSED,
        );
      } finally {
        await db.notification.deleteMany({ where: { studentId: { in: [ids.SA, ids.SB] }, type: "orientation_approved" } });
      }
    });

    it("a demo approval is refused for a student who is not a demo student, even from the admin client", async () => {
      await assert.rejects(
        db.orientationApproval.createMany({ data: [approval(ids.SC, null, "demo")] }),
        /only for a demo student/,
      );
      await assert.rejects(
        db.orientationApproval.createMany({ data: [approval(ids.TA, null, "demo")] }),
        /only for a demo student/,
      );
      assert.equal(await db.orientationApproval.count({ where: { studentId: { in: [ids.SC, ids.TA] } } }), 0);
      const demo = await db.student.create({
        data: { studentId: `demo-${suffix}`, displayName: "FS10 demo", role: "student", demoAccount: "student" },
        select: { id: true },
      });
      try {
        await db.orientationApproval.createMany({ data: [approval(demo.id, null, "demo")] });
        assert.equal(await db.orientationApproval.count({ where: { studentId: demo.id, source: "demo" } }), 1);
      } finally {
        await db.student.deleteMany({ where: { id: demo.id } });
      }
    });

    // ---- deletes ----

    it("deleting a student who has an approval works and takes the approval with it", async () => {
      const gone = await user("gone", "student");
      await db.studentClassEnrollment.createMany({ data: [{ classId: ids.classA, studentId: gone }] });
      await asRole("teacher", ids.TA, (tx) => tx.orientationApproval.createMany({ data: [approval(gone, ids.TA)] }));
      const deleted = await asRole("admin", ids.A, (tx) => tx.student.deleteMany({ where: { id: gone } }));
      assert.equal(deleted.count, 1);
      assert.equal(await db.orientationApproval.count({ where: { studentId: gone } }), 0);
    });

    it("an approver cannot be deleted while a student they approved exists", async () => {
      const approver = await user("approver", "teacher");
      await db.orientationApproval.createMany({ data: [approval(ids.SC, approver)] });
      try {
        await assert.rejects(db.student.deleteMany({ where: { id: approver } }), /foreign key/i);
      } finally {
        await clear(ids.SC);
        await db.student.deleteMany({ where: { id: approver } });
      }
    });

    // The supported cleanup (scripts/seed-e2e-users.ts and the other seeds):
    // approvals first, then the accounts, the teacher and the student in one
    // statement. Deleting both with the approval still there is not tested,
    // because whether it fails depends on the order the rows are visited.
    it("a cleanup that deletes the approvals first can then delete the teacher and the student together", async () => {
      const teacher = await user("cleanup-t", "teacher");
      const student = await user("cleanup-s", "student");
      await db.orientationApproval.createMany({ data: [approval(student, teacher)] });
      await db.orientationApproval.deleteMany({ where: { OR: [{ studentId: { in: [teacher, student] } }, { approvedById: { in: [teacher, student] } }] } });
      const deleted = await db.student.deleteMany({ where: { id: { in: [teacher, student] } } });
      assert.equal(deleted.count, 2);
    });
  });

  describe("orientation approval: the backfill (integration)", () => {
    const db = new PrismaClient();
    const suffix = `fs10-bf-${Date.now()}`;
    const ids: Record<string, string> = {};

    const make = async (key: string, role: AppRole, extra: Partial<Prisma.StudentCreateInput> = {}) => {
      ids[key] = (await db.student.create({
        data: { studentId: `${key}-${suffix}`, displayName: "FS10 backfill", role, passwordHash: "x", ...extra },
        select: { id: true },
      })).id;
    };
    const progression = (key: string, state: string) =>
      db.progression.create({ data: { studentId: ids[key], state } });

    before(async () => {
      await make("complete", "student");
      await make("completeNoEvent", "student");
      await make("badJson", "student");
      await make("notComplete", "student");
      await make("stringTrue", "student");
      await make("teacher", "teacher");
      await make("demo", "student", { demoAccount: "student" });
      await make("demoComplete", "student", { demoAccount: "student" });
      await make("demoBadJson", "student", { demoAccount: "student" });
      await make("demoArray", "student", { demoAccount: "student" });
      await make("demoNoProgression", "student", { demoAccount: "student" });
      await progression("complete", JSON.stringify({ orientationComplete: true, xp: 75 }));
      await progression("completeNoEvent", JSON.stringify({ orientationComplete: true }));
      await progression("badJson", "{not json");
      await progression("notComplete", JSON.stringify({ orientationComplete: false }));
      await progression("stringTrue", JSON.stringify({ orientationComplete: "true" }));
      await progression("teacher", JSON.stringify({ orientationComplete: true }));
      await progression("demo", JSON.stringify({ orientationComplete: false, xp: 10 }));
      await progression("demoComplete", JSON.stringify({ orientationComplete: true, xp: 85 }));
      await progression("demoBadJson", "{not json");
      await progression("demoArray", "[]");
      await db.progressionEvent.createMany({
        data: [
          { studentId: ids.complete, eventType: "orientation_complete", sourceType: "a", sourceId: "1", xp: 75, occurredAt: new Date("2026-04-01T10:00:00Z") },
          { studentId: ids.complete, eventType: "orientation_complete", sourceType: "b", sourceId: "2", xp: 0, occurredAt: new Date("2026-03-20T10:00:00Z") },
        ],
      });
    });

    after(async () => {
      await db.student.deleteMany({ where: { id: { in: Object.values(ids) } } });
      await db.$disconnect();
    });

    it("marks complete students and demo students, is safe to rerun, and leaves every flag and approval in agreement", async () => {
      const statements = backfillStatements();
      assert.ok(statements.length >= 4, "the backfill block was not split into its statements");
      const rollback = new Error("roll back the backfill");
      // One transaction, one connection: the helper lives in pg_temp. Rolled
      // back at the end so other suites' students never see these rows.
      assert.ok(NOT_MARKED_COMPLETE_SQL, "the preflight has the approvals-not-marked-complete count");
      const progressions = (tx: Tx) =>
        tx.progression.findMany({
          where: { studentId: { in: Object.values(ids) } },
          orderBy: { studentId: "asc" },
          select: { studentId: true, state: true, version: true },
        });
      // The preflight's count, whole database: other suites' rows may share it.
      const notMarkedComplete = async (tx: Tx) =>
        (await tx.$queryRawUnsafe<Array<{ n: number }>>(NOT_MARKED_COMPLETE_SQL as string))[0].n;
      // The same predicate over this file's own students only.
      const notMarkedCompleteHere = async (tx: Tx) =>
        (
          await tx.$queryRawUnsafe<Array<{ n: number }>>(
            `${NOT_MARKED_COMPLETE_SQL as string} AND a."studentId" = ANY($1::text[])`,
            Object.values(ids),
          )
        )[0].n;
      await assert.rejects(
        db.$transaction(async (tx) => {
          const before = await progressions(tx);
          const notCompleteBefore = await notMarkedComplete(tx);
          for (const statement of statements) await tx.$executeRawUnsafe(statement);
          const afterFirst = await progressions(tx);
          const first = await tx.orientationApproval.findMany({
            where: { studentId: { in: Object.values(ids) } },
            orderBy: { studentId: "asc" },
          });
          for (const statement of statements) await tx.$executeRawUnsafe(statement);
          const second = await tx.orientationApproval.findMany({
            where: { studentId: { in: Object.values(ids) } },
            orderBy: { studentId: "asc" },
          });
          assert.deepEqual(second, first, "a rerun changed something");
          assert.deepEqual(await progressions(tx), afterFirst, "a rerun changed a progression");

          // FS10: a demo row comes with the milestone, so a demo student is
          // approved and complete together. Only the flag changes; the row's
          // version moves on so an app writer holding the old one retries.
          const state = (key: string) => afterFirst.find((row) => row.studentId === ids[key]);
          const was = (key: string) => before.find((row) => row.studentId === ids[key]);
          assert.deepEqual(JSON.parse(state("demo")!.state), { orientationComplete: true, xp: 10 });
          assert.equal(state("demo")!.version, was("demo")!.version + 1);
          for (const untouched of ["demoComplete", "complete", "notComplete", "stringTrue", "badJson", "teacher"]) {
            assert.deepEqual(state(untouched), was(untouched), `${untouched}'s progression changed`);
          }

          // A demo state the app reads as fresh (unparseable or not an
          // object) is replaced with a fresh complete one, version moved on;
          // a demo student with no row gets one at version 0.
          for (const replaced of ["demoBadJson", "demoArray"]) {
            assert.deepEqual(JSON.parse(state(replaced)!.state), { orientationComplete: true }, replaced);
            assert.equal(state(replaced)!.version, was(replaced)!.version + 1, replaced);
          }
          assert.equal(was("demoNoProgression"), undefined);
          assert.deepEqual(JSON.parse(state("demoNoProgression")!.state), { orientationComplete: true });
          assert.equal(state("demoNoProgression")!.version, 0);

          // Every approval this file's students got is on a student marked
          // complete, so the preflight's "must be 0" holds for them. Other
          // suites' rows can sit in the whole-database count, so it is held
          // only to "no more than before".
          assert.equal(await notMarkedCompleteHere(tx), 0);
          assert.ok(await notMarkedComplete(tx) <= notCompleteBefore);

          const bySource = Object.fromEntries(first.map((row) => [row.studentId, row]));
          assert.deepEqual(
            Object.keys(bySource).sort(),
            [ids.complete, ids.completeNoEvent, ids.demo, ids.demoComplete, ids.demoBadJson, ids.demoArray, ids.demoNoProgression].sort(),
            "bad JSON, false, the string \"true\" and a teacher get no row",
          );
          assert.equal(bySource[ids.complete].source, "backfill");
          assert.equal(bySource[ids.complete].approvedById, null);
          assert.equal(bySource[ids.complete].approvedAt.toISOString(), "2026-03-20T10:00:00.000Z", "earliest event");
          assert.equal(bySource[ids.completeNoEvent].source, "backfill");
          assert.equal(bySource[ids.demo].source, "demo");

          const mirrors = await tx.student.findMany({
            where: { id: { in: Object.values(ids) }, orientationApprovedAt: { not: null } },
            select: { id: true },
          });
          assert.deepEqual(mirrors.map((m) => m.id).sort(), Object.keys(bySource).sort());
          const [{ n }] = await tx.$queryRawUnsafe<Array<{ n: number }>>(
            `SELECT count(*)::int AS n FROM visionquest."Student" s
              WHERE s.id = ANY($1::text[])
                AND s."orientationApprovedAt" IS NOT NULL
                AND NOT EXISTS (SELECT 1 FROM visionquest."OrientationApproval" a WHERE a."studentId" = s.id)`,
            Object.values(ids),
          );
          assert.equal(n, 0, "a mirror with no approval row");
          throw rollback;
        }, { timeout: 60_000 }),
        (error: unknown) => error === rollback,
      );
      assert.equal(await db.orientationApproval.count({ where: { studentId: { in: Object.values(ids) } } }), 0);
    });
  });
}
