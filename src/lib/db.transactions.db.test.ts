/**
 * Do the app client's interactive transactions hold? (review findings DB1)
 *
 * `src/lib/db.ts` wraps every query on the app client in its own batch,
 * `client.$transaction([set_config, query])`, on the base client. A statement
 * issued on `tx` inside `prisma.$transaction(async (tx) => ...)` may therefore
 * run in a batch of its own and commit alone, so a save that fails halfway
 * would leave rows behind. Nobody had checked. This file checks, against a
 * real Postgres, connected the way production connects:
 *
 *   - as `vq_app` (no RLS bypass), through a throwaway login role whose
 *     sessions start as `vq_app`, because CI's `vq_app` is NOLOGIN;
 *   - with RLS_CONTEXT_INJECTION=true and RLS_CONTEXT_STRICT=true;
 *   - under a student RLS context, writing `Notification` rows addressed to
 *     that student, which the `notification_access` policy lets `vq_app` write.
 *
 * Each case has a control that runs the same write without the throw and sees
 * the row committed, so "absent" can only mean "rolled back". Every read that
 * decides a case goes through a separate client on the postgres role, which
 * bypasses RLS and sits outside any open transaction.
 *
 * A red case here is the finding, not a broken test: DB2 fixes the app code.
 *
 * DB2 adds the row-level-security cases: inside a callback the statements
 * share one connection and the signed-in student's context, another student's
 * row stays out of reach, no context outlives its transaction, a callback
 * with no context is refused, and the converted array-form write and a
 * twenty-row change roll back whole.
 *
 * The review of DB2 added: production's no-context path (strict off), a
 * rollback on a table the chat-context write-through watches, two students
 * at once, the alert sync's advisory lock, the identity fixed when the
 * transaction opens, the caller's isolation level, and a context that comes
 * from the request headers. `next/headers` is mocked, so the script runs with
 * --experimental-test-module-mocks. The alert-sync lock cases live in
 * src/lib/alert-sync-lock.db.test.ts.
 *
 * The Program Setup cases (2026-12-22) run the real deletes in
 * src/lib/program-setup.ts. Row security lets an instructor remove their own
 * students' records of a step or requirement but not the step itself, so a
 * delete that commits in two parts erases the records and keeps the step.
 *
 * Prerequisites (auto-skipped when missing):
 *   - DATABASE_URL points at a migrated, NON-PRODUCTION Postgres on this
 *     machine, as a role that may create roles (the CI service's postgres).
 *   - DB_TRANSACTION_TEST_ENABLED=true. Opt-in because the test creates a
 *     login role and writes rows (it removes both afterwards).
 *
 * Typical usage:
 *   DB_TRANSACTION_TEST_ENABLED=true DATABASE_URL=postgres://...test... \
 *     node --import tsx --test src/lib/db.transactions.db.test.ts
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it, mock } from "node:test";
import { Prisma, PrismaClient } from "@prisma/client";

const SHOULD_RUN = process.env.DB_TRANSACTION_TEST_ENABLED === "true" && !!process.env.DATABASE_URL;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
/** The login role the app client connects as. Its sessions start as vq_app. */
const LOGIN_ROLE = "vq_db1_txn_test";
/** Notification.type on every row this file writes, so cleanup is exact. */
const ROW_TYPE = "db1-transaction-test";
/** How long the first lock holder keeps its work running, in ms. */
const HOLD_MS = 750;
/** CareerCampaign.targetClusters marker that makes the test trigger refuse an update. */
const REFUSE_MARKER = "db2-refuse-update";
/** Postgres refusing a write under row-level security. */
const RLS_REFUSED = /violates row-level security|42501/;
/** The test trigger's refusal, raised on the second write of recordCampaignStep. */
const TRIGGER_REFUSAL = /db2-trigger-refusal/;
/** How many tasks the twenty-row rollback case changes. */
const TASK_COUNT = 20;

/** The error each rollback case throws, so a different failure cannot pass for it. */
class IntendedRollback extends Error {
  constructor() {
    super("intended rollback");
    this.name = "IntendedRollback";
  }
}

/** True only for a URL whose host is this machine and that names no other host in its query. */
function isLocalDatabase(databaseUrl: string): boolean {
  try {
    const url = new URL(databaseUrl);
    return LOCAL_HOSTS.has(url.hostname) && !url.searchParams.has("host");
  } catch {
    return false;
  }
}

/**
 * A plain Error whose message matches. Prisma's own errors quote the calling
 * source lines, which can contain the pattern text, so only an error the app
 * code threw itself may pass.
 */
const guardError = (pattern: RegExp) => (error: unknown): boolean =>
  error instanceof Error && Object.getPrototypeOf(error) === Error.prototype && pattern.test(error.message);

/** Any error whose text matches: Postgres and trigger refusals arrive wrapped by Prisma. */
const errorText = (pattern: RegExp) => (error: unknown): boolean => pattern.test(String(error));

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type Runner = (work: () => Promise<void>) => Promise<void>;

/**
 * Start caller A, wait until its work is running, then start caller B. Returns
 * the order in which the two pieces of work entered and left. Serialized
 * callers give a:enter, a:exit, b:enter, b:exit.
 */
async function enterExitOrder(run: Runner): Promise<string[]> {
  const events: string[] = [];
  let markEntered: () => void = () => undefined;
  const aEntered = new Promise<void>((resolve) => {
    markEntered = resolve;
  });
  const work = (name: "a" | "b") => async () => {
    events.push(`${name}:enter`);
    if (name === "a") markEntered();
    await sleep(HOLD_MS);
    events.push(`${name}:exit`);
  };
  const a = run(work("a"));
  await Promise.race([
    aEntered,
    a.then(() => {
      throw new Error("caller A finished without its work starting");
    }),
  ]);
  const b = run(work("b"));
  await Promise.all([a, b]);
  return events;
}

if (!SHOULD_RUN) {
  describe("app client transactions against Postgres (integration): SKIPPED", () => {
    it("requires DB_TRANSACTION_TEST_ENABLED=true and DATABASE_URL", () => {
      assert.ok(true, "Set DB_TRANSACTION_TEST_ENABLED=true and point DATABASE_URL at a local, migrated test database.");
    });
  });
} else {
  describe("app client transactions against Postgres (integration)", () => {
    const setupUrl = process.env.DATABASE_URL ?? "";
    const run = `${Date.now()}`;
    /** The postgres-role client: setup, cleanup, and every read that decides a case. */
    let setup: PrismaClient | undefined;
    let appClientLoaded = false;
    let roleCreated = false;
    let studentRowId = "";
    let otherRowId = "";
    let otherNotificationId = "";
    let campaignId = "";
    let taskIds: string[] = [];
    let triggerCreated = false;
    let ownNotificationId = "";
    let answerIds: string[] = [];
    /** What the mocked `next/headers` returns: empty unless a case sets it. */
    let requestHeaders = new Headers();
    let prisma: typeof import("./db").prisma;
    let prismaAdmin: typeof import("./db").prismaAdmin;
    let withAppTransaction: typeof import("./db").withAppTransaction;
    let withRlsContext: typeof import("./rls-context").withRlsContext;
    let withSubjectLock: typeof import("./sage/memory/store").withSubjectLock;
    let recordCampaignStep: typeof import("./sage/campaign/record-campaign-step").recordCampaignStep;
    let withStudentRlsContext: typeof import("./rls-context").withStudentRlsContext;
    let programSetup: typeof import("./program-setup");
    /** An instructor who manages the first student, and what that student has on two shared lists. */
    const shared = { teacherId: "", classId: "", itemId: "", templateId: "" };

    const outside = (): PrismaClient => {
      if (!setup) throw new Error("The setup client is not connected.");
      return setup;
    };
    const asStudent = <T>(fn: () => Promise<T>): Promise<T> =>
      withRlsContext({ userId: studentRowId, role: "student", studentId: studentRowId }, fn);
    const asOther = <T>(fn: () => Promise<T>): Promise<T> =>
      withRlsContext({ userId: otherRowId, role: "student", studentId: otherRowId }, fn);
    const asStaff = <T>(role: "teacher" | "admin", fn: () => Promise<T>): Promise<T> =>
      withRlsContext({ userId: shared.teacherId, role, studentId: "" }, fn);
    /** The shared step and requirement, and the student's records of them, as committed. */
    const sharedRows = async () => ({
      items: await outside().orientationItem.count({ where: { id: shared.itemId } }),
      progress: await outside().orientationProgress.count({ where: { itemId: shared.itemId } }),
      templates: await outside().certTemplate.count({ where: { id: shared.templateId } }),
      signOffs: await outside().certRequirement.count({ where: { templateId: shared.templateId, verifiedBy: shared.teacherId } }),
    });
    /** The current user setting as `db` sees it. */
    const userSettingOn = async (db: { $queryRaw: PrismaClient["$queryRaw"] }): Promise<string | null> => {
      const [row] = await db.$queryRaw<Array<{ userId: string | null }>>`
        SELECT current_setting('app.current_user_id', true) AS "userId"`;
      return row.userId;
    };
    /** The app connection's current user setting, read inside the given scope. */
    const currentUserSetting = async (): Promise<string | null> => {
      const [row] = await prisma.$queryRaw<Array<{ userId: string | null }>>`
        SELECT current_setting('app.current_user_id', true) AS "userId"`;
      return row.userId;
    };
    /** Rows with this title, read on the postgres role from outside any app transaction. */
    const committedRows = (title: string) =>
      outside().notification.count({ where: { type: ROW_TYPE, title } });
    const rowData = (title: string) => ({ studentId: studentRowId, type: ROW_TYPE, title });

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

      const student = await setup.student.create({
        data: { studentId: `db1-txn-${run}`, displayName: "Transaction Test", role: "student", passwordHash: "x" },
        select: { id: true },
      });
      studentRowId = student.id;
      await seedDb2Rows(setup);
      await seedSharedLists(setup);

      const appUrl = new URL(setupUrl);
      appUrl.username = LOGIN_ROLE;
      appUrl.password = password;
      process.env.DATABASE_URL = appUrl.toString();
      process.env.ADMIN_DATABASE_URL = setupUrl;
      process.env.RLS_CONTEXT_INJECTION = "true";
      process.env.RLS_CONTEXT_STRICT = "true";

      mock.module("next/headers", { namedExports: { headers: async () => requestHeaders } });
      ({ prisma, prismaAdmin, withAppTransaction } = await import("./db"));
      appClientLoaded = true;
      ({ withRlsContext } = await import("./rls-context"));
      ({ withSubjectLock } = await import("./sage/memory/store"));
      ({ recordCampaignStep } = await import("./sage/campaign/record-campaign-step"));
      ({ withStudentRlsContext } = await import("./rls-context"));
      programSetup = await import("./program-setup");
    });

    /** One orientation step and one certification requirement, both signed off for the first student. */
    async function seedSharedLists(db: PrismaClient): Promise<void> {
      const teacher = await db.student.create({
        data: { studentId: `setup-teacher-${run}`, displayName: "Setup Teacher", role: "teacher", passwordHash: "x" },
        select: { id: true },
      });
      shared.teacherId = teacher.id;
      const signedOff = { completed: true, verifiedBy: teacher.id, verifiedAt: new Date() };
      const spokesClass = await db.spokesClass.create({
        data: {
          name: `Program Setup ${run}`,
          code: `SETUP-${run}`,
          status: "active",
          instructors: { create: { instructorId: teacher.id } },
          enrollments: { create: { studentId: studentRowId, status: "active" } },
        },
        select: { id: true },
      });
      shared.classId = spokesClass.id;
      const item = await db.orientationItem.create({
        data: { label: `Setup step ${run}`, progress: { create: { studentId: studentRowId, ...signedOff } } },
        select: { id: true },
      });
      shared.itemId = item.id;
      const certification = await db.certification.create({ data: { studentId: studentRowId }, select: { id: true } });
      const template = await db.certTemplate.create({
        data: { label: `Setup requirement ${run}`, requirements: { create: { certificationId: certification.id, ...signedOff } } },
        select: { id: true },
      });
      shared.templateId = template.id;
    }

    /** A second student with one notification, twenty tasks, and a campaign whose update the trigger refuses. */
    async function seedDb2Rows(db: PrismaClient): Promise<void> {
      const other = await db.student.create({
        data: { studentId: `db2-other-${run}`, displayName: "Other Student", role: "student", passwordHash: "x" },
        select: { id: true },
      });
      otherRowId = other.id;
      const note = await db.notification.create({
        data: { studentId: otherRowId, type: ROW_TYPE, title: `other-${run}` },
        select: { id: true },
      });
      otherNotificationId = note.id;
      const own = await db.notification.create({
        data: { studentId: studentRowId, type: ROW_TYPE, title: `own-${run}` },
        select: { id: true },
      });
      ownNotificationId = own.id;
      await db.securityQuestionAnswer.createMany({
        data: ["db2-q1", "db2-q2"].map((questionKey) => ({ studentId: studentRowId, questionKey, answerHash: "x" })),
      });
      const answers = await db.securityQuestionAnswer.findMany({ where: { studentId: studentRowId }, select: { id: true } });
      answerIds = answers.map((row) => row.id).sort();
      await db.studentTask.createMany({
        data: Array.from({ length: TASK_COUNT }, (_, i) => ({
          studentId: studentRowId,
          createdById: studentRowId,
          title: `db2-task-${run}-${i}`,
        })),
      });
      const tasks = await db.studentTask.findMany({ where: { studentId: studentRowId }, select: { id: true } });
      taskIds = tasks.map((task) => task.id);
      const campaign = await db.careerCampaign.create({
        data: { studentId: studentRowId, targetClusters: [REFUSE_MARKER] },
        select: { id: true },
      });
      campaignId = campaign.id;
      await db.$executeRawUnsafe(`
        CREATE OR REPLACE FUNCTION visionquest.db2_refuse_campaign_update() RETURNS trigger AS $fn$
        BEGIN
          IF NEW."targetClusters" @> ARRAY['${REFUSE_MARKER}'] THEN
            RAISE EXCEPTION 'db2-trigger-refusal';
          END IF;
          RETURN NEW;
        END $fn$ LANGUAGE plpgsql`);
      // A reused database can hold the trigger from an earlier, interrupted run.
      await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS db2_refuse_campaign_update ON visionquest."CareerCampaign"`);
      await db.$executeRawUnsafe(`
        CREATE TRIGGER db2_refuse_campaign_update BEFORE UPDATE ON visionquest."CareerCampaign"
        FOR EACH ROW EXECUTE FUNCTION visionquest.db2_refuse_campaign_update()`);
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
      if (setup) {
        const db = setup;
        await attempt(() => db.notification.deleteMany({ where: { type: ROW_TYPE } }));
        if (triggerCreated) {
          await attempt(() => db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS db2_refuse_campaign_update ON visionquest."CareerCampaign"`));
          await attempt(() => db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS visionquest.db2_refuse_campaign_update()`));
        }
        if (shared.classId) await attempt(() => db.spokesClass.deleteMany({ where: { id: shared.classId } }));
        if (studentRowId) await attempt(() => db.student.delete({ where: { id: studentRowId } }));
        if (shared.teacherId) await attempt(() => db.student.delete({ where: { id: shared.teacherId } }));
        if (shared.itemId) await attempt(() => db.orientationItem.deleteMany({ where: { id: shared.itemId } }));
        if (shared.templateId) await attempt(() => db.certTemplate.deleteMany({ where: { id: shared.templateId } }));
        if (otherRowId) await attempt(() => db.student.delete({ where: { id: otherRowId } }));
      }
      if (appClientLoaded) {
        await attempt(() => prisma.$disconnect());
        await attempt(() => prismaAdmin.$disconnect());
      }
      if (setup && roleCreated) {
        const db = setup;
        await attempt(() =>
          db.$executeRawUnsafe(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename = '${LOGIN_ROLE}'`),
        );
        await attempt(() => db.$executeRawUnsafe(`DROP ROLE IF EXISTS ${LOGIN_ROLE}`));
      }
      if (setup) await attempt(() => outside().$disconnect());
      if (failures.length > 0) throw new AggregateError(failures, "Cleanup did not finish.");
    });

    it("the app client runs as vq_app without RLS bypass, with strict context injection", async () => {
      // Await inside the scope: a Prisma promise is lazy, so one awaited
      // outside would run with no RLS context.
      const [who] = await asStudent(async () => {
        const rows = await prisma.$queryRaw<Array<{ role: string; bypass: boolean; userId: string }>>`
          SELECT current_user::text AS role,
                 (SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user) AS bypass,
                 current_setting('app.current_user_id', true) AS "userId"`;
        return rows;
      });
      assert.equal(who.role, "vq_app");
      assert.equal(who.bypass, false);
      assert.equal(who.userId, studentRowId, "the student RLS context reached the connection");
      await assert.rejects(
        () => prisma.notification.count({ where: { type: ROW_TYPE } }),
        /no RLS context/,
        "a query outside any context throws, so RLS_CONTEXT_STRICT is on",
      );
    });

    it("control: a row created inside prisma.$transaction with no throw is committed", async () => {
      const title = `commit-interactive-${run}`;
      await asStudent(() =>
        prisma.$transaction(async (tx) => {
          await tx.notification.create({ data: rowData(title), select: { id: true } });
        }),
      );
      assert.equal(await committedRows(title), 1);
    });

    it("case 1: a row created inside prisma.$transaction is gone after the transaction throws", async () => {
      const title = `rollback-interactive-${run}`;
      let created = false;
      await assert.rejects(
        () =>
          asStudent(() =>
            prisma.$transaction(async (tx) => {
              await tx.notification.create({ data: rowData(title), select: { id: true } });
              created = true;
              throw new IntendedRollback();
            }),
          ),
        IntendedRollback,
      );
      assert.ok(created, "the create succeeded before the throw");
      assert.equal(await committedRows(title), 0, "the row committed on its own, outside the transaction");
    });

    it("control: a row created inside withAppTransaction with no throw is committed", async () => {
      const title = `commit-app-transaction-${run}`;
      await asStudent(() =>
        withAppTransaction(async (tx) => {
          await tx.notification.create({ data: rowData(title), select: { id: true } });
        }),
      );
      assert.equal(await committedRows(title), 1);
    });

    it("case 2: a row created inside withAppTransaction is gone after the transaction throws", async () => {
      const title = `rollback-app-transaction-${run}`;
      let created = false;
      await assert.rejects(
        () =>
          asStudent(() =>
            withAppTransaction(async (tx) => {
              await tx.notification.create({ data: rowData(title), select: { id: true } });
              created = true;
              throw new IntendedRollback();
            }),
          ),
        IntendedRollback,
      );
      assert.ok(created, "the create succeeded before the throw");
      assert.equal(await committedRows(title), 0, "the row committed on its own, outside the transaction");
    });

    it("control: two callers with no lock overlap, so the overlap check can see it", async () => {
      const order = await enterExitOrder((work) => work());
      assert.deepEqual(order, ["a:enter", "b:enter", "a:exit", "b:exit"]);
    });

    it("case 3: a second withSubjectLock caller waits until the first one finishes", async () => {
      const subject = `db1-subject-${run}`;
      const order = await enterExitOrder((work) => asStudent(() => withSubjectLock(subject, work)));
      assert.deepEqual(
        order,
        ["a:enter", "a:exit", "b:enter", "b:exit"],
        "the second caller's work started while the first one still held the subject",
      );
    });

    it("case 3, exact: while the first caller holds the subject lock, another connection cannot take it", async () => {
      const subject = `db2-subject-${run}`;
      const tryLock = () =>
        outside().$transaction(async (t) => {
          const [row] = await t.$queryRaw<Array<{ got: boolean }>>`
            SELECT pg_try_advisory_xact_lock(hashtext(${subject})::bigint) AS got`;
          return row.got;
        });
      const whileHeld = await asStudent(() => withSubjectLock(subject, () => tryLock()));
      assert.equal(whileHeld, false, "a second connection took the lock while the first caller held it");
      assert.equal(await tryLock(), true, "the lock is free once the first caller's transaction ends");
    });

    it("inside the callback, statements share one connection, one transaction and the student's context", async () => {
      type Probe = { pid: number; txid: string; userId: string | null; role: string | null };
      const [first, second] = await asStudent(() =>
        prisma.$transaction(async (tx) => {
          const probe = () => tx.$queryRaw<Probe[]>`
            SELECT pg_backend_pid() AS pid, txid_current()::text AS txid,
                   current_setting('app.current_user_id', true) AS "userId",
                   current_setting('app.current_role', true) AS role`;
          const [a] = await probe();
          await tx.notification.create({ data: rowData(`same-connection-${run}`), select: { id: true } });
          const [b] = await probe();
          return [a, b];
        }),
      );
      assert.equal(first.pid, second.pid, "the two statements ran on different connections");
      assert.equal(first.txid, second.txid, "the two statements ran in different transactions");
      assert.equal(first.userId, studentRowId);
      assert.equal(first.role, "student");
    });

    it("inside the callback, another student's row can be neither read nor written", async () => {
      const seen = await asStudent(() =>
        prisma.$transaction(async (tx) => {
          const rows = await tx.notification.findMany({ where: { id: otherNotificationId }, select: { id: true } });
          const updated = await tx.notification.updateMany({
            where: { id: otherNotificationId },
            data: { title: `taken-${run}` },
          });
          return { read: rows.length, updated: updated.count };
        }),
      );
      assert.deepEqual(seen, { read: 0, updated: 0 });
      await assert.rejects(
        () =>
          asStudent(() =>
            prisma.$transaction(async (tx) => {
              await tx.notification.createMany({
                data: [{ studentId: otherRowId, type: ROW_TYPE, title: `foreign-${run}` }],
              });
            }),
          ),
        errorText(RLS_REFUSED),
      );
      assert.equal(await committedRows(`foreign-${run}`), 0);
      const other = await outside().notification.findUnique({ where: { id: otherNotificationId }, select: { title: true } });
      assert.equal(other?.title, `other-${run}`);
    });

    it("no RLS context outlives its transaction on the pooled connections", async () => {
      await Promise.all(
        Array.from({ length: 5 }, () =>
          asStudent(() => prisma.$transaction(async (tx) => tx.$queryRaw`SELECT 1`)),
        ),
      );
      const asOtherSeen = await Promise.all(Array.from({ length: 10 }, () => asOther(currentUserSetting)));
      assert.deepEqual([...new Set(asOtherSeen)], [otherRowId], "a later query for another student saw a different context");
      const inOtherTransaction = await asOther(() =>
        prisma.$transaction(async (tx) => {
          const [row] = await tx.$queryRaw<Array<{ userId: string | null }>>`
            SELECT current_setting('app.current_user_id', true) AS "userId"`;
          return row.userId;
        }),
      );
      assert.equal(inOtherTransaction, otherRowId);

      // With injection off for a moment, the app pool's connections run bare:
      // any context still on one would show here.
      process.env.RLS_CONTEXT_INJECTION = "false";
      try {
        const bare = await Promise.all(Array.from({ length: 10 }, currentUserSetting));
        assert.ok(bare.every((value) => value === null || value === ""), `a pooled connection kept a context: ${bare.length}`);
      } finally {
        process.env.RLS_CONTEXT_INJECTION = "true";
      }
    });

    it("a callback with no RLS context throws under strict mode and never runs", async () => {
      let ran = false;
      await assert.rejects(
        () =>
          prisma.$transaction(async () => {
            ran = true;
          }),
        guardError(/no RLS context/),
      );
      assert.equal(ran, false);
    });

    it("the global client used inside an open callback transaction throws under strict mode", async () => {
      await assert.rejects(
        () => asStudent(() => prisma.$transaction(async () => prisma.notification.count({ where: { type: ROW_TYPE } }))),
        guardError(/inside an open app transaction/),
      );
    });

    it("a converted array-form write rolls back as a whole", async () => {
      await assert.rejects(
        () =>
          asStudent(() =>
            recordCampaignStep(campaignId, {
              nextStage: "prep",
              proposedActions: [],
              stepToLog: { stage: "discover", proposedActions: [] },
            }),
          ),
        errorText(TRIGGER_REFUSAL),
      );
      assert.equal(await outside().campaignStep.count({ where: { campaignId } }), 0, "the step committed without the campaign update");
    });

    it("twenty tasks changed in one transaction with a forced failure leaves none changed", async () => {
      assert.equal(taskIds.length, TASK_COUNT);
      await assert.rejects(
        () =>
          asStudent(() =>
            prisma.$transaction(async (tx) => {
              for (const id of taskIds) {
                await tx.studentTask.update({ where: { id }, data: { status: "completed", title: `changed-${run}` } });
              }
              throw new IntendedRollback();
            }),
          ),
        IntendedRollback,
      );
      const changed = await outside().studentTask.count({ where: { id: { in: taskIds }, title: `changed-${run}` } });
      assert.equal(changed, 0, "some task changes committed on their own");
    });

    it("production's no-context path: a callback with no context reads nothing and cannot write", async () => {
      // CI runs strict, where this throws before a connection is taken; with
      // strict off the callback runs with no settings, as production does.
      process.env.RLS_CONTEXT_STRICT = "false";
      try {
        const seen = await prisma.$transaction(async (tx) => tx.notification.count({ where: { type: ROW_TYPE } }));
        assert.equal(seen, 0, "a callback with no context read rows");
        await assert.rejects(
          () =>
            prisma.$transaction(async (tx) => {
              await tx.notification.createMany({
                data: [{ studentId: studentRowId, type: ROW_TYPE, title: `no-context-${run}` }],
              });
            }),
          errorText(RLS_REFUSED),
        );
      } finally {
        process.env.RLS_CONTEXT_STRICT = "true";
      }
      assert.equal(await committedRows(`no-context-${run}`), 0);
    });

    it("a rollback on a table the chat-context write-through watches leaves the old rows", async () => {
      let deleted = -1;
      await assert.rejects(
        () =>
          asStudent(() =>
            prisma.$transaction(async (tx) => {
              ({ count: deleted } = await tx.securityQuestionAnswer.deleteMany({ where: { studentId: studentRowId } }));
              await tx.securityQuestionAnswer.createMany({
                data: [{ studentId: studentRowId, questionKey: "db2-new", answerHash: "y" }],
              });
              throw new IntendedRollback();
            }),
          ),
        IntendedRollback,
      );
      assert.equal(deleted, answerIds.length, "the delete inside the transaction removed the student's rows");
      const rows = await outside().securityQuestionAnswer.findMany({ where: { studentId: studentRowId }, select: { id: true } });
      assert.deepEqual(rows.map((row) => row.id).sort(), answerIds, "the delete or the insert committed on its own");
    });

    it("two students at once each see their own context and not the other's row", async () => {
      const probe = (foreignNotificationId: string) =>
        prisma.$transaction(async (tx) => {
          const [{ pid }] = await tx.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`;
          await tx.$executeRaw`SELECT pg_sleep(0.2)`;
          const userId = await userSettingOn(tx);
          const foreign = await tx.notification.count({ where: { id: foreignNotificationId } });
          return { pid, userId, foreign };
        });
      const [mine, theirs] = await Promise.all([
        asStudent(() => probe(otherNotificationId)),
        asOther(() => probe(ownNotificationId)),
      ]);
      assert.notEqual(mine.pid, theirs.pid, "the two transactions ran on one connection, one after the other");
      assert.deepEqual({ userId: mine.userId, foreign: mine.foreign }, { userId: studentRowId, foreign: 0 });
      assert.deepEqual({ userId: theirs.userId, foreign: theirs.foreign }, { userId: otherRowId, foreign: 0 });
    });

    it("the identity is fixed when the transaction opens: an inner context does not change it", async () => {
      const seen = await asStudent(() =>
        prisma.$transaction(async (tx) => withStudentRlsContext(otherRowId, () => userSettingOn(tx))),
      );
      assert.equal(seen, studentRowId);
    });

    it("the caller's isolation level reaches the transaction", async () => {
      const level = (options?: { isolationLevel: Prisma.TransactionIsolationLevel }) =>
        asStudent(() =>
          prisma.$transaction(async (tx) => {
            const [row] = await tx.$queryRaw<Array<{ transaction_isolation: string }>>`SHOW transaction_isolation`;
            return row.transaction_isolation;
          }, options),
        );
      assert.equal(await level(), "read committed");
      assert.equal(await level({ isolationLevel: Prisma.TransactionIsolationLevel.Serializable }), "serializable");
    });

    it("a callback whose context comes from the request headers sets it", async () => {
      requestHeaders = new Headers({
        "x-vq-user-id": studentRowId,
        "x-vq-role": "student",
        "x-vq-student-id": studentRowId,
      });
      try {
        assert.equal(await prisma.$transaction(async (tx) => userSettingOn(tx)), studentRowId);
      } finally {
        requestHeaders = new Headers();
      }
    });

    it("control: row security lets an instructor remove their student's records of a shared step and requirement", async () => {
      const removed = { progress: 0, signOffs: 0 };
      await assert.rejects(
        () =>
          asStaff("teacher", () =>
            prisma.$transaction(async (tx) => {
              removed.progress = (await tx.orientationProgress.deleteMany({ where: { itemId: shared.itemId } })).count;
              removed.signOffs = (await tx.certRequirement.deleteMany({ where: { templateId: shared.templateId } })).count;
              throw new IntendedRollback();
            }),
          ),
        IntendedRollback,
      );
      assert.deepEqual(removed, { progress: 1, signOffs: 1 }, "so only the transaction protects them");
      assert.deepEqual(await sharedRows(), { items: 1, progress: 1, templates: 1, signOffs: 1 });
    });

    it("an instructor's delete of a shared step or requirement is refused and removes nothing", async () => {
      await assert.rejects(() => asStaff("teacher", () => programSetup.deleteOrientationItem(shared.itemId)));
      await assert.rejects(() => asStaff("teacher", () => programSetup.deleteCertTemplate(shared.templateId)));
      assert.deepEqual(await sharedRows(), { items: 1, progress: 1, templates: 1, signOffs: 1 });
    });

    it("an admin's delete removes the step and the requirement with every student's record of them", async () => {
      const item = await asStaff("admin", () => programSetup.deleteOrientationItem(shared.itemId));
      assert.equal(item?.label, `Setup step ${run}`);
      const template = await asStaff("admin", () => programSetup.deleteCertTemplate(shared.templateId));
      assert.equal(template?.label, `Setup requirement ${run}`);
      assert.deepEqual(await sharedRows(), { items: 0, progress: 0, templates: 0, signOffs: 0 });
      assert.equal(await asStaff("admin", () => programSetup.deleteOrientationItem(shared.itemId)), null, "already gone");
    });
  });
}
