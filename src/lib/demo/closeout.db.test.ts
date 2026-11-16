/**
 * The demo closeout against a real Postgres (readiness H10).
 *
 * The unit tests prove the rules over an in-memory database that follows the
 * schema's delete rules and answers the tool's fixed statements from its own
 * state. What only a database can show is here: that the raw statements are
 * valid SQL and Prisma accepts every filter, that every explicit delete runs
 * in an order the foreign keys accept, that no cascade takes a row the plan
 * did not list, that every refusal leaves every table as it was, that a role
 * limited by row level security gets an error and not a short count, and that
 * the owner's script itself runs from end to end.
 *
 * It seeds two universes with closeout.fixtures.ts, one marked as demo and one
 * not, each with a row in every model below Student and SpokesClass that the
 * database accepts, plus rows the closeout must keep although they name a demo
 * id. Seeded rows are dated two hours back, because the closeout refuses while
 * a demo account has been active in the last 30 minutes.
 *
 * Prerequisites (auto-skipped when missing):
 *   - DATABASE_URL points at a migrated, NON-PRODUCTION Postgres, as a role
 *     that bypasses row level security.
 *   - DEMO_CLOSEOUT_DB_TEST_ENABLED=true. Opt-in because the closeout deletes
 *     every marked demo account in the database, not only this test's.
 *
 * Two locks keep it off a real database even when the flag is set: the host
 * must be this machine, and the database must hold no demo account before the
 * test seeds its own.
 *
 * Typical usage:
 *   DEMO_CLOSEOUT_DB_TEST_ENABLED=true DATABASE_URL=postgres://...test... \
 *     node --import tsx --test src/lib/demo/closeout.db.test.ts
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { after, afterEach, before, describe, it } from "node:test";
import type { PrismaClient } from "@prisma/client";
import {
  runDemoCloseout, tableOf,
  type CloseoutClient, type CloseoutOptions, type CloseoutOutcome, type CloseoutPreview, type CloseoutTx, type RefusalCode, type SelectionRule,
} from "./closeout";
import { DEMO_CLASS_CODE } from "./config";
import { MODELS, modelNamed, seedUniverse, type Row, type SeededUniverse } from "./closeout.fixtures";
import { readLocalSchema } from "./closeout.local";

const SHOULD_RUN = process.env.DEMO_CLOSEOUT_DB_TEST_ENABLED === "true" && !!process.env.DATABASE_URL;
const ROOT = path.resolve(__dirname, "../../..");
const LOCAL = readLocalSchema(ROOT);
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
/** Models whose row the test will not go without: the proof means little if these were not seeded. */
const MUST_SEED = ["Conversation", "Message", "Goal", "FileUpload", "SpokesRecord", "Connection", "CaseNote", "StudentClassEnrollment", "AuditLog", "SageMemory", "BackgroundJob"];
/** DEMO_STUDENT_CREATE_LOCK in create-student.ts. */
const CREATE_LOCK = 2_610_190_001;
const TWO_HOURS_MS = 2 * 60 * 60_000;

type Extra = Partial<Omit<CloseoutOptions, "apply">>;

/** True only for a URL whose host is this machine and that names no other host in its query. */
function isLocalDatabase(databaseUrl: string): boolean {
  try {
    const url = new URL(databaseUrl);
    return LOCAL_HOSTS.has(url.hostname) && !url.searchParams.has("host");
  } catch {
    return false;
  }
}

/** The counts of an outcome that has them. */
function countsOf(outcome: CloseoutOutcome): CloseoutPreview {
  assert.notEqual(outcome.kind, "unreadable", `no counts: ${outcome.refusals.map((refusal) => refusal.code).join(", ")}`);
  if (outcome.kind === "unreadable") throw new Error("unreachable");
  return outcome.preview;
}

/** The JSON document inside the script's output: from the line that is `{` to the line that is `}`. */
function printedOutcome(stdout: string): { kind?: unknown; preview?: { marked?: unknown } } {
  const lines = stdout.split("\n");
  const start = lines.indexOf("{");
  const end = lines.indexOf("}", start);
  assert.ok(start >= 0 && end > start, "the script printed no JSON");
  return JSON.parse(lines.slice(start, end + 1).join("\n"));
}

if (!SHOULD_RUN) {
  describe("demo closeout against Postgres (integration): SKIPPED", () => {
    it("requires DEMO_CLOSEOUT_DB_TEST_ENABLED=true and DATABASE_URL", () => {
      assert.ok(true, "Set DEMO_CLOSEOUT_DB_TEST_ENABLED=true and point DATABASE_URL at a local, migrated, empty test database.");
    });
  });
} else {
  describe("demo closeout against Postgres (integration)", () => {
    const url = process.env.DATABASE_URL ?? "";
    let client: PrismaClient | undefined;
    let run = 0;
    let stamp = "";
    let demo: SeededUniverse | undefined;
    let real: SeededUniverse | undefined;
    /** Rows a test added by hand, newest last, for cleanup. */
    let added: Array<{ model: string; where: Row }> = [];
    /** Ids of rows that name a demo id and that the closeout must keep exactly as they are. */
    let keptIds: string[] = [];

    const db = (): PrismaClient => {
      assert.ok(client, "the database client was not opened");
      return client;
    };
    /** The two seeded universes. Fails the test when it did not seed first. */
    const seeded = (): { demo: SeededUniverse; real: SeededUniverse } => {
      assert.ok(demo && real, "the test did not seed");
      return { demo, real };
    };
    const preview = (extra: Extra = {}, on: CloseoutClient = db()): Promise<CloseoutOutcome> =>
      runDemoCloseout(on, { apply: false, env: {}, local: LOCAL, ...extra });
    const apply = (extra: Extra = {}, on: CloseoutClient = db()): Promise<CloseoutOutcome> =>
      runDemoCloseout(on, { apply: true, env: {}, local: LOCAL, expectAccounts: 2, ...extra });

    before(async () => {
      assert.ok(isLocalDatabase(url), "DATABASE_URL must point at a database on this machine. This test deletes demo accounts.");
      const { PrismaClient: Client } = await import("@prisma/client");
      client = new Client({ datasources: { db: { url } } });
      const existing = await client.student.count({ where: { demoAccount: { not: null } } });
      assert.equal(existing, 0, "This database already holds demo accounts. Point DATABASE_URL at an empty test database.");
    });

    /** Dates a seeded row two hours back, so the closeout does not read it as a demo still in use. */
    function aged(model: string, data: Row): Row {
      const earlier = new Date(Date.now() - TWO_HOURS_MS);
      const stamps = modelNamed(model).fields.filter((field) => field.name === "createdAt" || field.name === "updatedAt").map((field) => [field.name, earlier]);
      return { ...Object.fromEntries(stamps), ...data };
    }

    const write = async (model: string, data: Row) => void (await tableOf(db(), model).create({ data: aged(model, data) }));

    /** Adds one row and remembers how to find it again for cleanup. */
    async function insert(model: string, data: Row, where: Row = { id: data.id }): Promise<void> {
      added.push({ model, where });
      await tableOf(db(), model).create({ data });
    }

    /** Rows the closeout keeps although they name a demo id: a setting, a copied listing, a staff notification. */
    async function seedKeptRows(marked: SeededUniverse, unmarked: SeededUniverse): Promise<void> {
      const ids = { setting: `${unmarked.prefix}kept-setting`, mirror: `${unmarked.prefix}kept-mirror`, note: `${unmarked.prefix}kept-note` };
      await insert("SystemConfig", { id: ids.setting, key: `${stamp}pilot-classes`, value: JSON.stringify([unmarked.classId, marked.classId]) });
      await insert("Opportunity", { id: ids.mirror, title: "t", company: "c", sourceJobLeadId: `${marked.prefix}JobLead` });
      await insert("Notification", {
        id: ids.note, studentId: unmarked.staffId, type: "wellbeing", title: "Wellbeing check-in needed", body: `${marked.prefix} student Name may need support.`,
      });
      keptIds = [ids.setting, ids.mirror, ids.note];
    }

    /** Seeds a marked and an unmarked universe under prefixes no other run used. */
    async function seed(): Promise<{ demo: SeededUniverse; real: SeededUniverse }> {
      run += 1;
      stamp = `cdb${Date.now().toString(36)}${run}`;
      demo = await seedUniverse(write, { prefix: `${stamp}dm-`, demo: true, tolerant: true });
      real = await seedUniverse(write, { prefix: `${stamp}rl-`, demo: false, tolerant: true });
      await seedKeptRows(demo, real);
      return { demo, real };
    }

    /** Removes whatever the test left, children before parents. Safe to run twice, and when nothing was opened. */
    async function cleanup(): Promise<void> {
      if (!client) return;
      for (const row of [...added].reverse()) await tableOf(client, row.model).deleteMany({ where: row.where });
      const created = [...(real?.created ?? []), ...(demo?.created ?? [])].reverse();
      for (const row of created) {
        if (row.id !== null) await tableOf(client, row.model).deleteMany({ where: { id: { in: [row.id] } } });
      }
      await client.auditLog.deleteMany({ where: { action: "demo.closeout" } });
      added = [];
      keptIds = [];
      demo = undefined;
      real = undefined;
    }

    afterEach(cleanup);
    after(async () => {
      await cleanup();
      await client?.$disconnect();
    });

    function scalarColumns(model: string): Record<string, true> {
      const fields = MODELS.find((entry) => entry.name === model)?.fields ?? [];
      return Object.fromEntries(fields.filter((field) => field.kind === "scalar" || field.kind === "enum").map((field) => [field.name, true]));
    }

    /** Every table's row count and a checksum of every row, optionally leaving some rows out. */
    async function fingerprint(leaveOut: (row: string) => boolean = () => false): Promise<Record<string, string>> {
      const result: Record<string, string> = {};
      for (const model of MODELS) {
        const rows = await tableOf(db(), model.name).findMany({ where: {}, select: scalarColumns(model.name) });
        const kept = rows.map((row) => JSON.stringify(row)).filter((row) => !leaveOut(row)).sort();
        result[model.name] = `${kept.length}:${createHash("sha256").update(kept.join("\n")).digest("hex")}`;
      }
      return result;
    }

    /** Rows anywhere that hold one of these ids in any single text column. */
    async function rowsNaming(ids: readonly string[]): Promise<string[]> {
      const found: string[] = [];
      for (const model of MODELS) {
        const columns = model.fields.filter((field) => field.kind === "scalar" && field.type === "String" && !field.isList);
        const count = await tableOf(db(), model.name).count({ where: { OR: columns.map((field) => ({ [field.name]: { in: ids } })) } });
        if (count > 0) found.push(`${model.name}:${count}`);
      }
      return found;
    }

    const isKeptRow = (row: string) => keptIds.some((id) => row.includes(`"id":"${id}"`));
    /** A row the closeout is meant to delete or write. A kept row that names a demo id is not one. */
    const isDemoRow = (row: string) => (row.includes(seeded().demo.prefix) && !isKeptRow(row)) || row.includes('"action":"demo.closeout"');
    const refusalCodes = (outcome: CloseoutOutcome): RefusalCode[] => outcome.refusals.map((refusal) => refusal.code);

    /** A copy of a seeded row with some columns changed, tracked for cleanup. */
    async function copyRow(model: string, sourceId: string, changes: Row): Promise<void> {
      const [source] = await tableOf(db(), model).findMany({ where: { id: sourceId }, select: scalarColumns(model) });
      assert.ok(source, `${model} was not seeded`);
      await insert(model, { ...source, id: `${sourceId}.copy`, ...changes });
    }

    /** The same database as the app's own role, which row level security limits. */
    const asAppRole = (): CloseoutClient => ({
      $transaction: (work, options) => db().$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL ROLE vq_app`;
        return await work(tx);
      }, options),
    });

    it("seeds a row in every model below Student and the class", async (t) => {
      const universes = await seed();

      t.diagnostic(`demo universe: ${universes.demo.created.length} rows in ${new Set(universes.demo.created.map((row) => row.model)).size} models`);
      t.diagnostic(`models Postgres refused a seeded row for: ${[...new Set([...universes.demo.skipped, ...universes.real.skipped])].join(", ") || "none"}`);
      const models = new Set(universes.demo.created.map((row) => row.model));
      assert.deepEqual(MUST_SEED.filter((model) => !models.has(model)), []);
      assert.deepEqual(universes.demo.skipped, []);
      assert.deepEqual(universes.real.skipped, []);
    });

    it("previews without changing a row, and says which database it read", async () => {
      await seed();
      const before = await fingerprint();
      const [{ name }] = await db().$queryRaw<Array<{ name: string }>>`SELECT current_database()::text AS name`;

      const outcome = await preview();

      assert.deepEqual(outcome.refusals, []);
      assert.equal(outcome.kind, "preview");
      assert.equal(outcome.target.database, name);
      const counts = countsOf(outcome);
      assert.deepEqual(counts.marked, { students: 1, instructors: 1, demoClasses: 1 });
      assert.equal(counts.rowsToDelete.BackgroundJob, 2);
      assert.deepEqual(counts.leftBehind, { settingsNamingDemoClass: 1, staffNotificationsNamingDemoStudents: 1, opportunitiesFromDemoJobLeads: 1 });
      assert.ok(counts.storageFoldersLeftInStorage >= 1);
      assert.deepEqual(await fingerprint(), before);
    });

    it("applies: no marked account, nothing naming a deleted account but the kept rows, every count as previewed", async () => {
      const universes = await seed();
      const previewed = countsOf(await preview());

      const outcome = await apply();

      assert.equal(outcome.kind, "applied");
      assert.deepEqual(outcome.kind === "applied" && outcome.deleted, previewed.rowsToDelete);
      assert.deepEqual(outcome.kind === "applied" && outcome.remaining, { markedAccounts: 0, rowsPointingAtDeleted: 0 });
      assert.deepEqual(outcome.kind === "applied" && outcome.afterCommit, { markedAccounts: 0 });
      assert.equal(await db().student.count({ where: { demoAccount: { not: null } } }), 0);
      assert.deepEqual(await rowsNaming([universes.demo.studentId, universes.demo.staffId, universes.demo.classId]), []);
      assert.equal(await db().auditLog.count({ where: { action: "demo.closeout" } }), 1);
    });

    it("applies without touching a row that is not demo data, the kept rows that name a demo id included", async () => {
      const universes = await seed();
      const ids = [universes.real.studentId, universes.real.staffId, universes.real.classId];
      const before = await fingerprint(isDemoRow);
      const realBefore = await rowsNaming(ids);

      await apply();

      assert.deepEqual(await fingerprint(isDemoRow), before);
      assert.deepEqual(await rowsNaming(ids), realBefore);
      for (const [index, model] of ["SystemConfig", "Opportunity", "Notification"].entries()) {
        assert.equal(await tableOf(db(), model).count({ where: { id: keptIds[index] } }), 1, model);
      }
    });

    it("keeps the shared rows a demo account merely referenced", async () => {
      const universes = await seed();

      await apply();

      for (const model of ["Employer", "Opportunity", "CareerEvent", "FormTemplate", "OrientationItem"]) {
        assert.equal(await tableOf(db(), model).count({ where: { id: `${universes.demo.prefix}${model}` } }), 1, model);
      }
    });

    it("leaves no new row pointing at nothing, and counts one written after the apply", async () => {
      const universes = await seed();
      const before = countsOf(await preview()).rowsPointingAtNothing;
      await apply();
      const afterApply = countsOf(await preview({ expectAccounts: 0 })).rowsPointingAtNothing;
      await insert("AuditLog", {
        id: `${stamp}late-audit`, actorId: universes.demo.staffId, action: "demo.instructor.entry", targetType: "class", targetId: universes.demo.classId,
      });

      const late = countsOf(await preview()).rowsPointingAtNothing;

      assert.deepEqual(afterApply, before);
      assert.equal(late.total, before.total + 2);
      assert.equal(late.byColumn["AuditLog.actorId"], before.byColumn["AuditLog.actorId"] + 1);
      assert.equal(late.byColumn["AuditLog.targetId"], before.byColumn["AuditLog.targetId"] + 1);
    });

    interface Refused {
      name: string;
      code: RefusalCode;
      kind?: "refused" | "unreadable";
      extra?: (universes: { demo: SeededUniverse; real: SeededUniverse }) => Extra;
      on?: () => CloseoutClient;
      arrange?: (universes: { demo: SeededUniverse; real: SeededUniverse }) => Promise<void>;
    }

    const only = (accountId: string): SelectionRule => async () => ({ accountIds: [accountId], classIds: [] });
    const refusals: readonly Refused[] = [
      { name: "demo mode is on in the terminal", code: "demo_mode_on", extra: () => ({ env: { COHORT_DEMO_MODE: "true" } }) },
      { name: "the role is limited by row level security", code: "cannot_see_every_row", kind: "unreadable", on: asAppRole },
      {
        name: "this checkout has a migration the database has not applied", code: "schema_mismatch", kind: "unreadable",
        extra: () => ({ local: { ...LOCAL, newestMigration: "99991231000000_not_applied_anywhere" } }),
      },
      {
        name: "the schema file has a model the generated client does not know", code: "schema_mismatch", kind: "unreadable",
        extra: () => ({ local: { ...LOCAL, schemaModels: [...LOCAL.schemaModels, "ModelAddedSinceGenerate"] } }),
      },
      { name: "the expected account count is wrong", code: "expected_accounts_mismatch", extra: () => ({ expectAccounts: 5 }) },
      {
        name: "a marked account was created a moment ago", code: "demo_recently_active", extra: () => ({ expectAccounts: 3 }),
        arrange: ({ demo: marked }) => insert("Student", {
          id: `${marked.prefix}fresh`, studentId: `demo-${stamp}fresh`, displayName: `${marked.prefix} Fresh`, role: "student", demoAccount: "student",
        }),
      },
      {
        name: "the plan holds an account that is not marked", code: "plan_includes_unmarked",
        extra: ({ real: unmarked }) => ({ expectAccounts: 1, rule: only(unmarked.studentId) }),
      },
      {
        name: "an unmarked student is enrolled in the demo class", code: "unmarked_student_in_demo_class",
        arrange: (universes) => insert("StudentClassEnrollment", { id: `${stamp}enrollment`, classId: universes.demo.classId, studentId: universes.real.studentId }),
      },
      {
        name: "an unmarked teacher is on the demo class", code: "unmarked_rows_on_demo_class",
        arrange: (universes) => {
          const link = { classId: universes.demo.classId, instructorId: universes.real.staffId };
          return insert("SpokesClassInstructor", link, link);
        },
      },
      {
        name: "a marked account teaches a class that has unmarked students", code: "marked_staff_over_unmarked_students",
        arrange: (universes) => {
          const link = { classId: universes.real.classId, instructorId: universes.demo.staffId };
          return insert("SpokesClassInstructor", link, link);
        },
      },
      {
        name: "a marked account wrote a case note about an unmarked student", code: "marked_account_on_kept_rows",
        arrange: (universes) => copyRow("CaseNote", `${universes.real.prefix}CaseNote`, { authorId: universes.demo.staffId }),
      },
      {
        name: "the demo instructor opened a real student's record", code: "marked_account_on_records_about_others",
        arrange: (universes) => insert("AuditLog", {
          id: `${stamp}view`, actorId: universes.demo.staffId, actorRole: "teacher", action: "teacher.student.view.student_detail", targetType: "student",
          targetId: universes.real.studentId, createdAt: new Date(Date.now() - TWO_HOURS_MS),
        }),
      },
      {
        name: "a real student's goal has a demo goal as its parent", code: "kept_rows_would_be_blanked",
        arrange: (universes) => copyRow("Goal", `${universes.real.prefix}Goal`, { parentId: `${universes.demo.prefix}Goal` }),
      },
      {
        // Found only after deletes have run: Postgres cascades the unmarked link when the demo goal goes.
        name: "a cascade would remove an unmarked student's row", code: "unlisted_rows_removed",
        arrange: (universes) => copyRow("GoalResourceLink", `${universes.real.prefix}GoalResourceLink`, { goalId: `${universes.demo.prefix}Goal` }),
      },
      {
        // Found only after deletes have run: the marked teacher stays and its insight names the deleted student.
        name: "a row would be left naming a deleted account", code: "rows_left_pointing",
        extra: ({ demo: marked }) => ({ expectAccounts: 1, rule: only(marked.studentId) }),
        arrange: ({ demo: marked }) => copyRow("SageInsight", `${marked.prefix}SageInsight`, { studentId: marked.staffId, dismissedBy: marked.studentId }),
      },
    ];

    for (const refusal of refusals) {
      it(`refuses and changes nothing when ${refusal.name}`, async () => {
        const universes = await seed();
        await refusal.arrange?.(universes);
        const before = await fingerprint();

        const outcome = await apply(refusal.extra?.(universes) ?? {}, refusal.on?.() ?? db());

        assert.equal(outcome.kind, refusal.kind ?? "refused", `refused for ${refusalCodes(outcome).join(", ")}`);
        assert.ok(refusalCodes(outcome).includes(refusal.code), `refused for ${refusalCodes(outcome).join(", ")}`);
        assert.deepEqual(await fingerprint(), before);
      });
    }

    it("refuses and changes nothing when another transaction holds the demo student create lock", async () => {
      await seed();
      const before = await fingerprint();
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => { release = resolve; });
      let locked: () => void = () => undefined;
      const taken = new Promise<void>((resolve) => { locked = resolve; });
      const holder = db().$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${CREATE_LOCK}::bigint)`;
        locked();
        await held;
      }, { timeout: 60_000 });
      await taken;

      const outcome = await apply().finally(release);
      await holder;

      assert.equal(outcome.kind, "refused");
      assert.deepEqual(refusalCodes(outcome), ["demo_recently_active"]);
      assert.deepEqual(await fingerprint(), before);
    });

    it("refuses and changes nothing when a class holds the demo code but the demo instructor does not own it", async () => {
      run += 1;
      stamp = `cdb${Date.now().toString(36)}${run}`;
      real = await seedUniverse(write, { prefix: `${stamp}rl-`, demo: false, tolerant: true });
      await insert("SpokesClass", { id: `${real.prefix}lookalike`, code: DEMO_CLASS_CODE, name: "Cohort Demo", createdById: real.staffId });
      const before = await fingerprint();

      const outcome = await apply({ expectAccounts: 0 });

      assert.equal(outcome.kind, "refused");
      assert.deepEqual(refusalCodes(outcome), ["demo_class_not_owned"]);
      assert.deepEqual(await fingerprint(), before);
    });

    it("gets an error from Postgres, not a short count, when a limited role reads with row security off", async () => {
      await seed();
      const students = await db().student.count();
      const withFiltering = await db().$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL ROLE vq_app`;
        return await tx.student.count();
      });
      const withoutFiltering = db().$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL ROLE vq_app`;
        await tx.$executeRaw`SET LOCAL row_security = off`;
        return await tx.student.count();
      });

      assert.ok(withFiltering < students, "with row security on, the limited role should be shown fewer students");
      await assert.rejects(withoutFiltering);
    });

    it("rolls everything back when a statement fails half way", async () => {
      await seed();
      const before = await fingerprint();
      let deletesBeforeFailure = 0;
      // The real transaction, with one table's delete replaced by a throw. The
      // Goal step runs after about fifteen others, so real rows are already gone.
      const failing = (tx: CloseoutTx): CloseoutTx => new Proxy(tx, {
        get(target, property) {
          const value: unknown = Reflect.get(target, property, target);
          if (typeof value === "function") return value.bind(target);
          if (typeof property !== "string" || typeof value !== "object" || value === null) return value;
          const table = tableOf(target, property);
          return {
            count: table.count.bind(table), findMany: table.findMany.bind(table), create: table.create.bind(table),
            deleteMany: async (args: Parameters<typeof table.deleteMany>[0]) => {
              if (property === "goal") throw new Error("Injected failure while deleting Goal");
              const result = await table.deleteMany(args);
              deletesBeforeFailure += result.count;
              return result;
            },
          };
        },
      });
      const breaking: CloseoutClient = { $transaction: (work, options) => db().$transaction((tx) => work(failing(tx)), options) };

      await assert.rejects(apply({}, breaking), /Injected failure/);

      assert.ok(deletesBeforeFailure > 0, "the failure must come after real deletes");
      assert.deepEqual(await fingerprint(), before);
    });

    it("runs the owner's script itself: a preview, then an apply with the count the preview showed", async () => {
      await seed();
      // An empty COHORT_DEMO_MODE reads as off, whatever the shell that started this test had.
      const script = (...argv: string[]) => spawnSync(process.execPath, ["--import", "tsx", "scripts/demo-closeout.ts", ...argv], {
        cwd: ROOT, env: { ...process.env, COHORT_DEMO_MODE: "", ADMIN_DATABASE_URL: url }, encoding: "utf8", timeout: 120_000,
      });

      const previewed = script();
      const applied = script("--apply", "--confirm-demo-disabled", "--expect-accounts=2");

      assert.equal(previewed.status, 0, previewed.stderr);
      assert.match(previewed.stdout, /^Target: database \S+ on host \S+/);
      assert.deepEqual(printedOutcome(previewed.stdout).preview?.marked, { students: 1, instructors: 1, demoClasses: 1 });
      assert.match(previewed.stdout, /To apply, use --expect-accounts=2\./);
      assert.equal(applied.status, 0, applied.stderr);
      assert.equal(printedOutcome(applied.stdout).kind, "applied");
      assert.match(applied.stdout, /Checked again after the closeout was saved: 0 accounts are marked as demo\./);
      assert.equal(await db().student.count({ where: { demoAccount: { not: null } } }), 0);
      const password = new URL(url).password;
      for (const output of [previewed.stdout, previewed.stderr, applied.stdout, applied.stderr]) {
        assert.equal(output.includes(stamp), false, "the script printed a seeded id or name");
        assert.equal(password.length > 0 && output.includes(password), false, "the script printed the password");
      }
    });
  });
}
