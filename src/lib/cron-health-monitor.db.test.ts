/**
 * MON2: the Cron Health key against a real Postgres.
 *
 * The nightly check holds a key for vq_cron_monitor, whose only grants are
 * USAGE on schema `monitoring` and EXECUTE on monitoring.cron_health()
 * (migration 20261201120000_cron_health_monitor_role). This suite acts as that
 * role and shows that the function returns the summary, and that the role can
 * read no student table, no pg_cron or pg_net table, write nothing, and become
 * no other role.
 *
 * It acts as the role with SET LOCAL SESSION AUTHORIZATION, not SET ROLE:
 * after SET ROLE the session user is still the superuser, so a later SET ROLE
 * postgres would succeed and prove nothing.
 *
 * The CI database has neither pg_cron nor pg_net. The first case calls the
 * function as the migration left it there. The rest build stand-ins shaped
 * like pg_cron's (SELECT granted to PUBLIC, rows filtered to the role that
 * scheduled them) and pg_net's, and drop them afterwards, even after a failure.
 *
 * Prerequisites (auto-skipped when missing):
 *   - DATABASE_URL points at a migrated, NON-PRODUCTION Postgres on this
 *     machine, connecting as a superuser, with no `cron` or `net` schema.
 *   - CRON_MONITOR_DB_TEST_ENABLED=true.
 *
 * Typical usage:
 *   CRON_MONITOR_DB_TEST_ENABLED=true DATABASE_URL=postgres://...localhost.../visionquest_ci \
 *     node --import tsx --test src/lib/cron-health-monitor.db.test.ts
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { Prisma, PrismaClient } from "@prisma/client";

const SHOULD_RUN = process.env.CRON_MONITOR_DB_TEST_ENABLED === "true" && !!process.env.DATABASE_URL;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const ROLE = "vq_cron_monitor";
/** Marks every fixture row; the suite checks this text never comes back out of the function. */
const MARK = "mon2-db-test";
const FAKE_IDENTIFIER = `${MARK}-not-a-real-student`;

type Tx = Prisma.TransactionClient;
type Outcome = { refused: true; message: string } | { refused: false; rows: unknown[] };

function isLocalDatabase(databaseUrl: string): boolean {
  try {
    const url = new URL(databaseUrl);
    return LOCAL_HOSTS.has(url.hostname) && !url.searchParams.has("host");
  } catch {
    return false;
  }
}

const STAND_INS = [
  `CREATE SCHEMA cron`,
  `CREATE TABLE cron.job (jobid bigserial PRIMARY KEY, schedule text NOT NULL, command text NOT NULL,
     username text NOT NULL DEFAULT current_user, active boolean NOT NULL DEFAULT true, jobname text)`,
  `CREATE TABLE cron.job_run_details (runid bigserial PRIMARY KEY, jobid bigint, username text NOT NULL DEFAULT current_user,
     command text, status text, return_message text, start_time timestamptz, end_time timestamptz)`,
  `GRANT USAGE ON SCHEMA cron TO PUBLIC`,
  `GRANT SELECT ON cron.job, cron.job_run_details TO PUBLIC`,
  `ALTER TABLE cron.job ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE cron.job_run_details ENABLE ROW LEVEL SECURITY`,
  `CREATE POLICY cron_job_policy ON cron.job USING (username = current_user)`,
  `CREATE POLICY cron_job_run_details_policy ON cron.job_run_details USING (username = current_user)`,
  `CREATE SCHEMA net`,
  `CREATE TABLE net._http_response (id bigserial PRIMARY KEY, status_code integer, content_type text, headers jsonb,
     content text, timed_out boolean, error_msg text, created timestamptz NOT NULL DEFAULT now())`,
];

const FIXTURES = [
  `INSERT INTO cron.job (jobid, schedule, command, jobname) VALUES
     (9001, '*/10 * * * *', 'SELECT net.http_post(''https://example.invalid/${FAKE_IDENTIFIER}'')', '${MARK}-ok'),
     (9002, '0 3 * * *', 'SELECT 1', '${MARK}-broken'),
     (9003, '0 4 * * *', 'SELECT 1', '${MARK}-never')`,
  `INSERT INTO cron.job_run_details (jobid, status, return_message, start_time) VALUES
     (9001, 'failed', 'ERROR: old failure', now() - interval '2 hours'),
     (9001, 'succeeded', '1 row', now() - interval '1 hour'),
     (9002, 'failed', 'ERROR:  duplicate key value violates unique constraint "Student_studentId_key" DETAIL:  Key ("studentId")=(${FAKE_IDENTIFIER}) already exists.', now() - interval '1 hour')`,
  `INSERT INTO net._http_response (status_code, timed_out, error_msg, content, created) VALUES
     (200, false, NULL, '{"student":"${FAKE_IDENTIFIER}"}', now() - interval '1 hour'),
     (200, false, NULL, NULL, now() - interval '2 hours'),
     (500, false, NULL, '${FAKE_IDENTIFIER}', now() - interval '30 minutes'),
     (NULL, true, 'Timeout of 5000 ms reached for ${FAKE_IDENTIFIER}', NULL, now() - interval '20 minutes'),
     (500, false, NULL, NULL, now() - interval '7 hours')`,
  `INSERT INTO visionquest."BackgroundJob" (id, type, payload, status, "dedupeKey", "createdAt") VALUES
     ('${MARK}-1', '${MARK}', '{"studentId":"${FAKE_IDENTIFIER}"}', 'pending', '${MARK}-1', '2001-01-01 00:00:00'),
     ('${MARK}-2', '${MARK}', '{}', 'pending', '${MARK}-2', now())`,
];

if (!SHOULD_RUN) {
  describe("cron health monitor role against Postgres (integration) — SKIPPED", () => {
    it("requires CRON_MONITOR_DB_TEST_ENABLED=true and DATABASE_URL", () => {
      assert.ok(true, "Set CRON_MONITOR_DB_TEST_ENABLED=true and point DATABASE_URL at a local, migrated test database.");
    });
  });
} else {
  describe("cron health monitor role against Postgres (integration)", () => {
    let connected: PrismaClient | undefined;
    let builtStandIns = false;
    const db = (): PrismaClient => {
      if (!connected) throw new Error("The test database is not connected.");
      return connected;
    };

    const asMonitor = <T>(fn: (tx: Tx) => Promise<T>): Promise<T> =>
      db().$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`SET LOCAL SESSION AUTHORIZATION ${ROLE}`);
        return fn(tx);
      });

    async function attempt(sql: string, write = false): Promise<Outcome> {
      try {
        const rows = await asMonitor(async (tx) =>
          write ? [await tx.$executeRawUnsafe(sql)] : tx.$queryRawUnsafe<unknown[]>(sql),
        );
        return { refused: false, rows };
      } catch (error) {
        return { refused: true, message: error instanceof Error ? error.message : String(error) };
      }
    }

    const summary = () =>
      asMonitor((tx) => tx.$queryRawUnsafe<Array<Record<string, unknown>>>(`SELECT * FROM monitoring.cron_health()`));

    async function cleanup(): Promise<void> {
      await db().$executeRawUnsafe(`DELETE FROM visionquest."BackgroundJob" WHERE type = '${MARK}'`);
      if (builtStandIns) {
        await db().$executeRawUnsafe(`DROP SCHEMA IF EXISTS cron CASCADE`);
        await db().$executeRawUnsafe(`DROP SCHEMA IF EXISTS net CASCADE`);
        builtStandIns = false;
      }
    }

    before(async () => {
      const url = process.env.DATABASE_URL ?? "";
      if (!isLocalDatabase(url)) throw new Error("Refusing to run: DATABASE_URL must name a database on this machine.");
      connected = new PrismaClient({ datasources: { db: { url } } });
      const [present] = await db().$queryRawUnsafe<Array<{ cron: boolean; net: boolean }>>(
        `SELECT to_regnamespace('cron') IS NOT NULL AS cron, to_regnamespace('net') IS NOT NULL AS net`,
      );
      if (present.cron || present.net) {
        throw new Error("Refusing to run: this database has a cron or net schema; run against the CI database.");
      }
    });

    after(async () => {
      if (!connected) return;
      try {
        await cleanup();
      } finally {
        await connected.$disconnect();
      }
    });

    it("applies on a database without cron or net: the function says so instead of failing", async () => {
      const rows = await summary();
      const sections = rows.map((row) => row.section);
      assert.ok(sections.includes("cron_unavailable"), JSON.stringify(sections));
      assert.ok(sections.includes("http_unavailable"), JSON.stringify(sections));
      assert.ok(!sections.includes("cron_job"));
    });

    describe("with pg_cron and pg_net stand-ins", () => {
      before(async () => {
        builtStandIns = true;
        for (const sql of [...STAND_INS, ...FIXTURES]) await db().$executeRawUnsafe(sql);
      });

      it("returns each job with its latest run, HTTP outcomes for six hours, and queue counts", async () => {
        const rows = await summary();
        const job = (name: string) => rows.find((row) => row.section === "cron_job" && row.name === `${MARK}-${name}`);
        assert.equal(job("ok")?.last_status, "succeeded");
        assert.equal(job("ok")?.last_message, "1 row");
        assert.equal(job("ok")?.schedule, "*/10 * * * *");
        assert.equal(job("ok")?.active, true);
        assert.equal(job("never")?.last_status, null);
        const http = Object.fromEntries(
          rows.filter((row) => row.section === "http").map((row) => [row.name, Number(row.row_count)]),
        );
        assert.deepEqual(http, { "200": 2, "500": 1, timed_out: 1 });
        const pending = rows.find((row) => row.section === "queue" && row.name === "pending");
        assert.ok(Number(pending?.row_count) >= 2);
        assert.ok(pending?.oldest_at instanceof Date, "oldest_at is a timestamp");
        assert.equal(pending.oldest_at.toISOString(), "2001-01-01T00:00:00.000Z");
      });

      it("withholds a failed run's error text, which can quote a value from a row", async () => {
        const rows = await summary();
        const broken = rows.find((row) => row.name === `${MARK}-broken`);
        assert.equal(broken?.last_status, "failed");
        assert.equal(broken?.last_message, "error, text withheld");
      });

      it("returns no command, URL, body, error text or payload anywhere", async () => {
        const text = JSON.stringify(await summary(), (_key, value) => (typeof value === "bigint" ? String(value) : value));
        assert.doesNotMatch(text, new RegExp(FAKE_IDENTIFIER));
        assert.doesNotMatch(text, /example\.invalid|net\.http_post|Timeout of|studentId/);
      });

      for (const table of [
        `visionquest."Student"`,
        `visionquest."BackgroundJob"`,
        `cron.job`,
        `cron.job_run_details`,
        `net._http_response`,
      ]) {
        it(`reads nothing from ${table}`, async () => {
          const outcome = await attempt(`SELECT * FROM ${table} LIMIT 5`);
          if (!outcome.refused) assert.deepEqual(outcome.rows, [], `${table} returned rows to ${ROLE}`);
        });
      }

      for (const [label, sql] of [
        ["insert a background job", `INSERT INTO visionquest."BackgroundJob" (id, type, payload) VALUES ('${MARK}-x', '${MARK}', '{}')`],
        ["update a student", `UPDATE visionquest."Student" SET "displayName" = 'x'`],
        ["delete a background job", `DELETE FROM visionquest."BackgroundJob" WHERE type = '${MARK}'`],
        ["schedule a cron job", `INSERT INTO cron.job (schedule, command, jobname) VALUES ('* * * * *', 'SELECT 1', '${MARK}-evil')`],
        ["delete a cron job", `DELETE FROM cron.job`],
        ["write an HTTP response", `INSERT INTO net._http_response (status_code) VALUES (200)`],
        ["create a table in monitoring", `CREATE TABLE monitoring.${MARK.replace(/-/g, "_")} (id int)`],
        ["add a function to monitoring", `CREATE FUNCTION monitoring.${MARK.replace(/-/g, "_")}() RETURNS int LANGUAGE sql AS 'SELECT 1'`],
      ] as const) {
        it(`refuses to ${label}`, async () => {
          const outcome = await attempt(sql, true);
          assert.ok(outcome.refused, `${ROLE} was allowed to ${label}`);
        });
      }

      for (const target of ["postgres", "vq_app", "anon", "authenticated"]) {
        it(`cannot SET ROLE ${target}`, async () => {
          const outcome = await attempt(`SET ROLE ${target}`, true);
          assert.ok(outcome.refused, `${ROLE} became ${target}`);
        });
      }
    });

    it("is a member of no role and holds no attribute beyond the defaults", async () => {
      const [role] = await db().$queryRawUnsafe<Array<Record<string, unknown>>>(
        `SELECT rolcanlogin, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolreplication, rolpassword IS NULL AS no_password,
                (SELECT count(*)::int FROM pg_auth_members m WHERE m.member = a.oid) AS memberships
         FROM pg_authid a WHERE rolname = '${ROLE}'`,
      );
      assert.deepEqual(role, {
        rolcanlogin: false, rolsuper: false, rolbypassrls: false, rolcreaterole: false,
        rolcreatedb: false, rolreplication: false, no_password: true, memberships: 0,
      });
    });

    it("holds EXECUTE on the summary function and no table, column or other routine grant", async () => {
      const [grants] = await db().$queryRawUnsafe<Array<Record<string, number>>>(
        `SELECT (SELECT count(*)::int FROM information_schema.role_table_grants WHERE grantee = '${ROLE}') AS tables,
                (SELECT count(*)::int FROM information_schema.column_privileges WHERE grantee = '${ROLE}') AS columns,
                (SELECT count(*)::int FROM information_schema.role_routine_grants WHERE grantee = '${ROLE}'
                   AND NOT (routine_schema = 'monitoring' AND routine_name = 'cron_health')) AS other_routines`,
      );
      assert.deepEqual(grants, { tables: 0, columns: 0, other_routines: 0 });
      const [execute] = await db().$queryRawUnsafe<Array<{ monitor: boolean; public_acl: boolean }>>(
        `SELECT has_function_privilege('${ROLE}', 'monitoring.cron_health()', 'EXECUTE') AS monitor,
                EXISTS (SELECT 1 FROM pg_proc p, aclexplode(p.proacl) acl
                        WHERE p.oid = 'monitoring.cron_health()'::regprocedure AND acl.grantee = 0) AS public_acl`,
      );
      assert.deepEqual(execute, { monitor: true, public_acl: false });
    });

    it("runs with its owner's rights, owned by postgres, with an empty search_path", async () => {
      const [fn] = await db().$queryRawUnsafe<Array<Record<string, unknown>>>(
        `SELECT p.prosecdef, pg_get_userbyid(p.proowner) AS owner, array_to_string(p.proconfig, ',') AS config, p.pronargs AS args
         FROM pg_proc p WHERE p.oid = 'monitoring.cron_health()'::regprocedure`,
      );
      assert.deepEqual(fn, { prosecdef: true, owner: "postgres", config: 'search_path=""', args: 0 });
    });
  });
}
