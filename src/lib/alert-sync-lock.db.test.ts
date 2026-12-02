/**
 * The per-student alert-sync lock against Postgres (review findings DB2).
 *
 * An alert sync is one transaction that keeps every StudentAlert row it
 * writes locked until commit. Two writers of one student's rows that take
 * those locks in different orders deadlock, so every such writer first takes
 * the student's advisory lock (class 3), with a bounded wait. These cases run
 * the app client as vq_app, as production does, and the goal-stale detector
 * on the admin client.
 *
 * A trigger made for this file slows the inserts it marks, so the writers
 * really overlap; `pg_locks` then shows the one that waits.
 *
 * Prerequisites (auto-skipped when missing), as db.transactions.db.test.ts:
 *   - DATABASE_URL points at a migrated, NON-PRODUCTION Postgres on this
 *     machine, as a role that may create roles (the CI service's postgres).
 *   - DB_TRANSACTION_TEST_ENABLED=true.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it, mock } from "node:test";
import { PrismaClient, type StudentAlert } from "@prisma/client";
import type { AlertDescriptor } from "./advising-alerts";

const SHOULD_RUN = process.env.DB_TRANSACTION_TEST_ENABLED === "true" && !!process.env.DATABASE_URL;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
/** Not db.transactions.db.test.ts's role, so the two files never share one. */
const LOGIN_ROLE = "vq_db2_alert_lock_test";
const GOAL_COUNT = 4;
const DAY_MS = 24 * 60 * 60 * 1000;
/** How long the Prisma-limit case holds the lock, and the Prisma limit it sets. */
const PRISMA_CASE_HOLD_MS = 3_000;
const PRISMA_CASE_LIMIT_MS = 1_000;
/**
 * Tolerances for that case. The rejection must come no earlier than 500 ms
 * before the release: a loaded runner only delays it further, and anything
 * near the 1,000 ms limit would mean Prisma had cancelled the statement. The
 * waiter is looked for from 1,200 ms (past the limit) until 2,500 ms (before
 * the release), so a slow start of the blocked statement cannot hide it.
 */
const PRISMA_CASE_EARLIEST_REJECT_MS = PRISMA_CASE_HOLD_MS - 500;
const PRISMA_CASE_WAITER_FROM_MS = 1_200;
const PRISMA_CASE_WAITER_UNTIL_MS = 2_500;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function isLocalDatabase(databaseUrl: string): boolean {
  try {
    const url = new URL(databaseUrl);
    return LOCAL_HOSTS.has(url.hostname) && !url.searchParams.has("host");
  } catch {
    return false;
  }
}

if (!SHOULD_RUN) {
  describe("alert-sync lock against Postgres (integration): SKIPPED", () => {
    it("requires DB_TRANSACTION_TEST_ENABLED=true and DATABASE_URL", () => {
      assert.ok(true, "Set DB_TRANSACTION_TEST_ENABLED=true and point DATABASE_URL at a local, migrated test database.");
    });
  });
} else {
  describe("alert-sync lock against Postgres (integration)", () => {
    const setupUrl = process.env.DATABASE_URL ?? "";
    const run = `${Date.now()}`;
    let setup: PrismaClient | undefined;
    let appClientLoaded = false;
    let roleCreated = false;
    let triggerCreated = false;
    let studentRowId = "";
    const goalIds: string[] = [];
    let lockClass = 0;
    let lockTimeoutMs = 0;
    let prisma: typeof import("./db").prisma;
    let prismaAdmin: typeof import("./db").prismaAdmin;
    let withRlsContext: typeof import("./rls-context").withRlsContext;
    let applyStudentAlertSyncPlan: typeof import("./advising-sync").applyStudentAlertSyncPlan;
    let runGoalStaleDetection: typeof import("./goal-stale-detection").runGoalStaleDetection;

    const outside = (): PrismaClient => {
      if (!setup) throw new Error("The setup client is not connected.");
      return setup;
    };
    const asStudent = <T>(fn: () => Promise<T>): Promise<T> =>
      withRlsContext({ userId: studentRowId, role: "student", studentId: studentRowId }, fn);
    const alerts = (label: string, type: string, keys: string[]): AlertDescriptor[] =>
      keys.map((alertKey) => ({
        alertKey,
        type,
        severity: "low",
        title: `${label} ${alertKey}`,
        summary: "Made-up alert for the lock test.",
        sourceType: "test",
        sourceId: alertKey,
      }));
    const sync = (desiredAlerts: AlertDescriptor[]) =>
      asStudent(() => applyStudentAlertSyncPlan({ studentId: studentRowId, now: new Date(), existing: [], desiredAlerts }));
    const alertCount = (keys: string[]) => outside().studentAlert.count({ where: { alertKey: { in: keys } } });
    /** Sessions waiting for a class-3 advisory lock right now. */
    const waiters = async (): Promise<number> => {
      const [row] = await outside().$queryRaw<Array<{ waiting: number }>>`
        SELECT count(*)::int AS waiting FROM pg_locks
        WHERE locktype = 'advisory' AND classid::int = ${lockClass}::int AND NOT granted`;
      return row.waiting;
    };
    /** Polls until `done()`; true if a class-3 waiter was ever seen. */
    const sawWaiter = async (done: () => boolean): Promise<boolean> => {
      while (!done()) {
        if ((await waiters()) > 0) return true;
        await sleep(25);
      }
      return false;
    };
    /** Every other student's goal_stale alert, whole, in a stable order. */
    const otherStudentsStaleAlerts = (): Promise<StudentAlert[]> =>
      outside().studentAlert.findMany({
        where: { type: "goal_stale", studentId: { not: studentRowId } },
        orderBy: { id: "asc" },
      });
    /** Delete other students' goal_stale alerts the run created, and put the rest back exactly. */
    const restoreOtherStudentsStaleAlerts = async (before: StudentAlert[]): Promise<void> => {
      await outside().studentAlert.deleteMany({
        where: { type: "goal_stale", studentId: { not: studentRowId }, id: { notIn: before.map((row) => row.id) } },
      });
      for (const { id, ...fields } of before) {
        await outside().studentAlert.update({ where: { id }, data: fields });
      }
    };
    /** Holds the class-3 lock for `key` on the postgres role for `ms`. */
    const holdLock = (key: string, ms: number) => {
      let markHeld: () => void = () => undefined;
      const held = new Promise<void>((resolve) => {
        markHeld = resolve;
      });
      const done = outside().$transaction(
        async (t) => {
          await t.$executeRaw`SELECT pg_advisory_xact_lock(${lockClass}::int, hashtext(${key}))`;
          markHeld();
          await sleep(ms);
        },
        { timeout: ms + 10_000 },
      );
      return { held, done };
    };

    before(async () => {
      if (!isLocalDatabase(setupUrl)) {
        throw new Error("Refusing to run: DATABASE_URL must point at a database on this machine.");
      }
      setup = new PrismaClient({ datasources: { db: { url: setupUrl } } });
      const password = randomBytes(16).toString("hex");
      await setup.$executeRawUnsafe(`DROP ROLE IF EXISTS ${LOGIN_ROLE}`);
      await setup.$executeRawUnsafe(
        `CREATE ROLE ${LOGIN_ROLE} LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`,
      );
      roleCreated = true;
      await setup.$executeRawUnsafe(`GRANT vq_app TO ${LOGIN_ROLE}`);
      await setup.$executeRawUnsafe(`ALTER ROLE ${LOGIN_ROLE} SET role = 'vq_app'`);
      await seed(setup);

      const appUrl = new URL(setupUrl);
      appUrl.username = LOGIN_ROLE;
      appUrl.password = password;
      process.env.DATABASE_URL = appUrl.toString();
      process.env.ADMIN_DATABASE_URL = setupUrl;
      process.env.RLS_CONTEXT_INJECTION = "true";
      process.env.RLS_CONTEXT_STRICT = "true";

      mock.module("server-only", { namedExports: {} });
      ({ prisma, prismaAdmin } = await import("./db"));
      appClientLoaded = true;
      ({ withRlsContext } = await import("./rls-context"));
      ({ applyStudentAlertSyncPlan } = await import("./advising-sync"));
      ({ runGoalStaleDetection } = await import("./goal-stale-detection"));
      ({ ADVISORY_LOCK_CLASS: { alertSync: lockClass } } = await import("./nudges/sms-policy-shared"));
      ({ ALERT_SYNC_LOCK_TIMEOUT_MS: lockTimeoutMs } = await import("./alert-sync-lock"));
    });

    /** A student with stale daily goals, and a trigger that slows the inserts this file marks. */
    async function seed(db: PrismaClient): Promise<void> {
      const student = await db.student.create({
        data: { studentId: `db2-lock-${run}`, displayName: "Lock Test", role: "student", passwordHash: "x" },
        select: { id: true },
      });
      studentRowId = student.id;
      const reviewed = new Date(Date.now() - 10 * DAY_MS);
      for (let i = 0; i < GOAL_COUNT; i++) {
        const goal = await db.goal.create({
          data: { studentId: studentRowId, level: "daily", content: `Made-up goal ${i}`, lastReviewedAt: reviewed },
          select: { id: true },
        });
        goalIds.push(goal.id);
      }
      await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS db2_slow_alert_insert ON visionquest."StudentAlert"`);
      await db.$executeRawUnsafe(`
        CREATE OR REPLACE FUNCTION visionquest.db2_slow_alert_insert() RETURNS trigger AS $fn$
        BEGIN
          IF NEW."studentId" = '${studentRowId}' AND (NEW."alertKey" LIKE '%-slow' OR NEW.type = 'goal_stale') THEN
            PERFORM pg_sleep(0.3);
          END IF;
          RETURN NEW;
        END $fn$ LANGUAGE plpgsql`);
      await db.$executeRawUnsafe(`
        CREATE TRIGGER db2_slow_alert_insert BEFORE INSERT ON visionquest."StudentAlert"
        FOR EACH ROW EXECUTE FUNCTION visionquest.db2_slow_alert_insert()`);
      triggerCreated = true;
    }

    after(async () => {
      const failures: unknown[] = [];
      const attempt = async (step: () => Promise<unknown>) => {
        try {
          await step();
        } catch (error) {
          failures.push(error);
        }
      };
      const db = setup;
      if (db && triggerCreated) {
        await attempt(() => db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS db2_slow_alert_insert ON visionquest."StudentAlert"`));
        await attempt(() => db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS visionquest.db2_slow_alert_insert()`));
      }
      if (db && studentRowId) await attempt(() => db.student.delete({ where: { id: studentRowId } }));
      if (appClientLoaded) {
        await attempt(() => prisma.$disconnect());
        await attempt(() => prismaAdmin.$disconnect());
      }
      if (db && roleCreated) {
        await attempt(() =>
          db.$executeRawUnsafe(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename = '${LOGIN_ROLE}'`),
        );
        await attempt(() => db.$executeRawUnsafe(`DROP ROLE IF EXISTS ${LOGIN_ROLE}`));
      }
      if (db) await attempt(() => db.$disconnect());
      if (failures.length > 0) throw new AggregateError(failures, "Cleanup did not finish.");
    });

    it("two alert syncs for one student with plans in opposite orders both complete, the second waiting", async () => {
      // The first write of each plan is slowed, so both syncs are inside their
      // transactions at once. Without the lock they deadlock (40P01).
      const keys = Array.from({ length: 12 }, (_, i) => `db2-alert-${run}-${i}${i === 0 || i === 11 ? "-slow" : ""}`);
      let finished = 0;
      const both = Promise.all([
        sync(alerts("first", "db2_test", keys)).finally(() => (finished += 1)),
        sync(alerts("second", "db2_test", [...keys].reverse())).finally(() => (finished += 1)),
      ]);
      const waited = await sawWaiter(() => finished === 2);
      await both;
      assert.ok(waited, "no sync ever waited on the student's lock, so the two did not overlap");
      assert.equal(await alertCount(keys), keys.length);
    });

    it("an alert sync waits while another holds the student's sync lock", async () => {
      const events: string[] = [];
      const holder = holdLock(studentRowId, 750);
      await holder.held;
      const waiting = sync(alerts("waiting", "db2_test", [`db2-alert-wait-${run}`])).then(() => events.push("sync:done"));
      await holder.done.then(() => events.push("holder:committed"));
      await waiting;
      assert.deepEqual(events, ["holder:committed", "sync:done"], "the sync ran while the lock was held");
    });

    it("a sync that cannot get the lock within the timeout is skipped, writes nothing, and frees its connection", async () => {
      const key = `db2-alert-bounded-${run}`;
      const holder = holdLock(studentRowId, lockTimeoutMs + 2_500);
      await holder.held;
      const started = Date.now();
      const result = await sync(alerts("bounded", "db2_test", [key]));
      const elapsed = Date.now() - started;
      assert.deepEqual(result, { skipped: true });
      assert.ok(
        elapsed >= lockTimeoutMs - 250 && elapsed < lockTimeoutMs + 1_500,
        `the sync gave up after ${elapsed} ms, not about ${lockTimeoutMs} ms`,
      );
      assert.equal(await waiters(), 0, "the timed-out statement is still waiting on the lock");
      assert.equal(await alertCount([key]), 0);
      const [ping] = await asStudent(async () => {
        const rows = await prisma.$queryRaw<Array<{ one: number }>>`SELECT 1 AS one`;
        return rows;
      });
      assert.equal(ping.one, 1);
      await holder.done;
    });

    it("Prisma's own transaction limit does not cancel a blocked statement; the call fails only after the lock is released", async (t) => {
      const key = `db2-prisma-limit-${run}`;
      const holder = holdLock(key, PRISMA_CASE_HOLD_MS);
      await holder.held;
      const started = Date.now();
      const attempt = asStudent(() =>
        prisma.$transaction(
          async (tx) => {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(${lockClass}::int, hashtext(${key}))`;
          },
          { timeout: PRISMA_CASE_LIMIT_MS },
        ),
      ).then(
        () => ({ outcome: "resolved", after: Date.now() - started, kind: "" }),
        (error: unknown) => ({
          outcome: "rejected",
          after: Date.now() - started,
          kind: error instanceof Error ? `${error.name}${"code" in error ? ` ${String(error.code)}` : ""}` : typeof error,
        }),
      );
      // Past the Prisma limit and before the release, the statement must
      // still be waiting in Postgres.
      await sleep(PRISMA_CASE_WAITER_FROM_MS);
      let waitingPastLimit = false;
      while (!waitingPastLimit && Date.now() - started < PRISMA_CASE_WAITER_UNTIL_MS) {
        waitingPastLimit = (await waiters()) > 0;
        if (!waitingPastLimit) await sleep(50);
      }
      const settled = await attempt;
      await holder.done;
      t.diagnostic(
        `Prisma limit ${PRISMA_CASE_LIMIT_MS} ms, lock held ${PRISMA_CASE_HOLD_MS} ms: call ${settled.outcome} after ${settled.after} ms (${settled.kind}); waiter seen past the limit: ${waitingPastLimit}`,
      );
      assert.ok(waitingPastLimit, "no class-3 waiter after Prisma's limit had passed, so Prisma cancelled the statement");
      assert.equal(settled.outcome, "rejected", "the transaction should fail once its limit has passed");
      assert.ok(
        settled.after >= PRISMA_CASE_EARLIEST_REJECT_MS,
        `the call failed after ${settled.after} ms, before the lock was released at ${PRISMA_CASE_HOLD_MS} ms`,
      );
      const [ping] = await asStudent(async () => {
        const rows = await prisma.$queryRaw<Array<{ one: number }>>`SELECT 1 AS one`;
        return rows;
      });
      assert.equal(ping.one, 1, "the app pool still serves a query afterwards");
    });

    it("a goal-stale detector run and a sync for the same student both complete, one waiting", async () => {
      // The detector scans every goal in the database, so it can write and
      // resolve other students' goal_stale alerts left by earlier CI steps.
      // Those rows are put back as they were afterwards.
      const othersBefore = await otherStudentsStaleAlerts();
      let caseError: unknown = null;
      try {
        const keys = goalIds.map((id) => `goal_stale:${id}`);
        let finished = 0;
        const both = Promise.all([
          sync(alerts("sync", "goal_stale", [...keys].reverse())).finally(() => (finished += 1)),
          runGoalStaleDetection(new Date()).finally(() => (finished += 1)),
        ]);
        const waited = await sawWaiter(() => finished === 2);
        const [, summary] = await both;
        assert.ok(waited, "neither writer waited on the student's lock");
        assert.equal(summary.skippedStudents, 0);
        assert.equal(await alertCount(keys), keys.length);
      } catch (error) {
        caseError = error;
      }
      // The restore has its own catch, so a failed restore cannot replace the
      // case's own failure: when both fail, both are reported.
      try {
        await restoreOtherStudentsStaleAlerts(othersBefore);
      } catch (restoreError) {
        if (caseError) {
          throw new AggregateError([caseError, restoreError], "The case failed, and restoring other students' alerts failed too.");
        }
        throw restoreError;
      }
      if (caseError) throw caseError;
      assert.deepEqual(await otherStudentsStaleAlerts(), othersBefore, "another student's goal_stale alerts changed");
    });
  });
}
