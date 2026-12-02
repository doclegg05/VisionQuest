/**
 * Row-level security agrees with the RLS model in rls-model.ts (RH1).
 *
 * For each policy shape, seeds rows owned by every kind of owner (the actors
 * themselves included, so "own" and "none" are told apart), then for each
 * role reads them back under that role's RLS context and, for the shapes that
 * say so, tries updates, inserts (createMany) and deletes. The database must
 * answer what the model says. table.test.ts separately pins every place the
 * model and the permission table disagree (rls-disagreements.json). Probes and
 * their unique-key notes: rls-probe-tables.ts.
 *
 * Opt-in: set PERMISSION_TABLE_RLS_TEST=true and point DATABASE_URL at a
 * migrated Postgres on a loopback host whose database name ends in _ci or
 * _local (isLoopbackTestDatabase). Without the flag the file registers one
 * passing placeholder; with the flag and any other database it fails before
 * connecting.
 *
 *   PERMISSION_TABLE_RLS_TEST=true DATABASE_URL=postgres://...@localhost:5432/visionquest_ci \
 *     node --import tsx --test src/lib/permissions/permission-table-rls.db.test.ts
 */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { rlsRoleFor } from "../rls-headers";
import { RLS_SHAPES, type RlsShapeName } from "./rls-model";
import { buildProbes, probeTitle, type Extras, type InsertVariant, type Probe } from "./rls-probe-tables";
import {
  ACTOR_KEY,
  actorFor,
  asRole,
  isLoopbackTestDatabase,
  isRlsPolicyViolation,
  personRow,
  rlsAllows,
  rulesFor,
  seedWorld,
  type OwnerKey,
  type ProbeRow,
  type World,
} from "./rls-probes";
import { ROLES } from "./vocabulary";

const DATABASE_URL = process.env.DATABASE_URL;
const ENABLED = process.env.PERMISSION_TABLE_RLS_TEST === "true" && !!DATABASE_URL;

const SHAPE_NAMES = Object.keys(RLS_SHAPES).filter((name): name is RlsShapeName => name in RLS_SHAPES);
const UPDATE_SHAPES = SHAPE_NAMES.filter((name) => RLS_SHAPES[name].writes !== "none");
const INSERT_SHAPES = SHAPE_NAMES.filter((name) => ["create-update", "create-update-delete"].includes(RLS_SHAPES[name].writes));
const DELETE_SHAPES = SHAPE_NAMES.filter((name) => RLS_SHAPES[name].writes === "create-update-delete");

/** Cases this file registers: reads, updates, inserts and deletes per role, plus the count check itself. */
const EXPECTED_CASES =
  ROLES.length * (SHAPE_NAMES.length + UPDATE_SHAPES.length + INSERT_SHAPES.length + DELETE_SHAPES.length) + 1;

/** The --min the CI step "Run permission table RLS agreement test" holds. Change both together. */
const CI_MIN = 271;

type Outcome = "done" | "skipped" | "refused";

async function attempt(run: () => Promise<{ count: number }>): Promise<Outcome> {
  try {
    return (await run()).count > 0 ? "done" : "skipped";
  } catch (error) {
    if (isRlsPolicyViolation(error)) return "refused";
    throw error;
  }
}

function rowFor(probe: Probe, world: World, owner: OwnerKey, variant: InsertVariant): ProbeRow {
  return probe.rowFor ? probe.rowFor(world, owner, variant) : personRow(world, "new", owner);
}

if (!ENABLED) {
  describe("permission table vs RLS (integration) - SKIPPED", () => {
    it("requires PERMISSION_TABLE_RLS_TEST=true and DATABASE_URL pointing at a test DB", () => {
      assert.ok(true);
    });
  });
} else if (!DATABASE_URL || !isLoopbackTestDatabase(DATABASE_URL)) {
  describe("permission table vs RLS (integration)", () => {
    it("refuses a database that is not loopback AND named *_ci or *_local", () => {
      assert.fail("DATABASE_URL is not a loopback database named *_ci or *_local; refusing to seed fixtures there.");
    });
  });
} else {
  describe("permission table vs RLS (integration)", () => {
    const db = new PrismaClient();
    const suffix = `permtable-${Date.now()}`;
    let world: World | undefined;
    let extras: Extras | undefined;
    const rows = new Map<RlsShapeName, ProbeRow[]>();
    const probes = buildProbes(() => {
      if (!extras) throw new Error("extras were not seeded");
      return extras;
    });

    const ready = (): World => {
      if (!world) throw new Error("fixtures were not seeded");
      return world;
    };

    before(async () => {
      world = await seedWorld(db, suffix);
      const employer = await db.employer.create({
        data: { name: probeTitle(suffix), nameKey: `probe-connect-${suffix}`, county: "x", city: "x" },
      });
      const insertLead = await db.jobLead.create({
        data: { employerId: employer.id, employerName: probeTitle(suffix), title: `insert ${suffix}`, location: "x", source: "probe" },
      });
      extras = { jobLeadInsert: insertLead.id, employerId: employer.id, advisorId: world.users.teacherOut };
      for (const name of SHAPE_NAMES) rows.set(name, await probes[name].seed(db, world, suffix));
    });

    after(async () => {
      try {
        const title = probeTitle(suffix);
        const userIds = world ? Object.values(world.users) : [];
        // Restrict foreign keys first: connections hold job leads, employers and proposers.
        await db.connection.deleteMany({ where: { OR: [{ studentId: { in: userIds } }, { employer: { name: title } }] } });
        await db.jobLead.deleteMany({ where: { employerName: title } });
        await db.employer.deleteMany({ where: { name: title } });
        await db.spokesChecklistProgress.deleteMany({ where: { template: { label: title } } });
        await db.spokesRecord.deleteMany({ where: { lastName: suffix } });
        await db.spokesChecklistTemplate.deleteMany({ where: { label: title } });
        await db.sageOperation.deleteMany({ where: { id: { endsWith: suffix } } });
        await db.sageMemory.deleteMany({ where: { subjectId: { in: userIds } } });
        await db.orientationItem.deleteMany({ where: { label: title } });
        await db.careerEvent.deleteMany({ where: { title } });
        await db.formTemplate.deleteMany({ where: { title } });
        await db.programDocument.deleteMany({ where: { title } });
        if (world) {
          await db.grantGoal.deleteMany({ where: { regionId: { in: [world.regionIn, world.regionOut] } } });
          await db.spokesClass.deleteMany({ where: { id: { in: [world.classIn, world.classOut] } } });
          await db.student.deleteMany({ where: { id: { in: userIds } } });
          await db.region.deleteMany({ where: { id: { in: [world.regionIn, world.regionOut] } } });
        }
      } finally {
        await db.$disconnect();
      }
    });

    it(`registers ${EXPECTED_CASES} cases, the number the CI step's --min holds`, () => {
      assert.equal(EXPECTED_CASES, CI_MIN);
    });

    for (const role of ROLES) {
      const rlsRole = rlsRoleFor(role);

      for (const name of SHAPE_NAMES) {
        it(`${role} reads ${RLS_SHAPES[name].probe} (${name}) as the model says`, async () => {
          const actor = actorFor(ready(), role);
          const probeRows = rows.get(name) ?? [];
          assert.ok(probeRows.length > 0, "no fixture rows");
          const seen = await asRole(db, rlsRole, actor.id, (tx) => probes[name].read(tx, probeRows.map((row) => row.id)));
          const expected = probeRows.filter((row) => rlsAllows(rulesFor(name, role).read, actor, row)).map((row) => row.id);
          assert.deepEqual(seen.map((row) => row.id).sort(), expected.sort());
        });
      }

      for (const name of UPDATE_SHAPES) {
        it(`${role} updates ${RLS_SHAPES[name].probe} (${name}) as the model says`, async () => {
          const actor = actorFor(ready(), role);
          const rules = rulesFor(name, role);
          const update = probes[name].update;
          assert.ok(update, `${name} has no update probe`);
          for (const row of rows.get(name) ?? []) {
            const outcome = await attempt(() => asRole(db, rlsRole, actor.id, (tx) => update(tx, row.id)));
            const using = rlsAllows(rules.updateUsing, actor, row);
            const check = rlsAllows(rules.updateCheck, actor, row);
            const expected: Outcome = !using ? "skipped" : check ? "done" : "refused";
            assert.equal(outcome, expected, `row ${row.id} (${row.subjectRole || "no person"})`);
          }
        });
      }

      const subjects: OwnerKey[] = [...new Set<OwnerKey>(["studentIn", "studentOut", ACTOR_KEY[role]])];

      for (const name of INSERT_SHAPES) {
        it(`${role} inserts into ${RLS_SHAPES[name].probe} (${name}) as the model says`, async () => {
          const w = ready();
          const actor = actorFor(w, role);
          const probe = probes[name];
          const insert = probe.insert;
          assert.ok(insert, `${name} has no insert probe`);
          for (const variant of probe.insertVariants ?? (["plain"] as const)) {
            for (const owner of subjects) {
              const outcome = await attempt(() => asRole(db, rlsRole, actor.id, (tx) => insert(tx, w.users[owner], actor.id, variant)));
              if (outcome === "done") await probe.cleanInsert?.(db, w.users[owner]);
              const allowed = rlsAllows(rulesFor(name, role).create, actor, rowFor(probe, w, owner, variant));
              assert.equal(outcome, allowed ? "done" : "refused", `${variant} about ${owner}`);
            }
          }
        });
      }

      for (const name of DELETE_SHAPES) {
        it(`${role} deletes from ${RLS_SHAPES[name].probe} (${name}) as the model says`, async () => {
          const w = ready();
          const actor = actorFor(w, role);
          const probe = probes[name];
          const { seedOne, remove } = probe;
          assert.ok(seedOne && remove, `${name} has no delete probe`);
          for (const owner of subjects) {
            const fresh = await seedOne(db, w.users[owner], w.users.admin);
            const outcome = await attempt(() => asRole(db, rlsRole, actor.id, (tx) => remove(tx, fresh.id)));
            const allowed = rlsAllows(rulesFor(name, role).delete, actor, rowFor(probe, w, owner, "plain"));
            assert.equal(outcome, allowed ? "done" : "skipped", `about ${owner}`);
          }
        });
      }
    }
  });
}
