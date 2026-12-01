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
import { after, before, describe, it } from "node:test";
import { PrismaClient } from "@prisma/client";

const SHOULD_RUN = process.env.DB_TRANSACTION_TEST_ENABLED === "true" && !!process.env.DATABASE_URL;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
/** The login role the app client connects as. Its sessions start as vq_app. */
const LOGIN_ROLE = "vq_db1_txn_test";
/** Notification.type on every row this file writes, so cleanup is exact. */
const ROW_TYPE = "db1-transaction-test";
/** How long the first lock holder keeps its work running, in ms. */
const HOLD_MS = 750;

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
    let prisma: typeof import("./db").prisma;
    let prismaAdmin: typeof import("./db").prismaAdmin;
    let withAppTransaction: typeof import("./db").withAppTransaction;
    let withRlsContext: typeof import("./rls-context").withRlsContext;
    let withSubjectLock: typeof import("./sage/memory/store").withSubjectLock;

    const outside = (): PrismaClient => {
      if (!setup) throw new Error("The setup client is not connected.");
      return setup;
    };
    const asStudent = <T>(fn: () => Promise<T>): Promise<T> =>
      withRlsContext({ userId: studentRowId, role: "student", studentId: studentRowId }, fn);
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

      const appUrl = new URL(setupUrl);
      appUrl.username = LOGIN_ROLE;
      appUrl.password = password;
      process.env.DATABASE_URL = appUrl.toString();
      process.env.ADMIN_DATABASE_URL = setupUrl;
      process.env.RLS_CONTEXT_INJECTION = "true";
      process.env.RLS_CONTEXT_STRICT = "true";

      ({ prisma, prismaAdmin, withAppTransaction } = await import("./db"));
      appClientLoaded = true;
      ({ withRlsContext } = await import("./rls-context"));
      ({ withSubjectLock } = await import("./sage/memory/store"));
    });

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
        if (studentRowId) await attempt(() => db.student.delete({ where: { id: studentRowId } }));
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
      const [who] = await asStudent(() =>
        prisma.$queryRaw<Array<{ role: string; bypass: boolean; userId: string }>>`
          SELECT current_user::text AS role,
                 (SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user) AS bypass,
                 current_setting('app.current_user_id', true) AS "userId"`,
      );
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
  });
}
