/**
 * Row-level security agrees with the RLS model in rls-model.ts (RH1).
 *
 * For each policy shape, seeds rows owned by every kind of owner (the actors
 * themselves included, so "own" and "none" are told apart), then for each
 * role reads them back under that role's RLS context, and for the shapes that
 * say so, tries updates, inserts (createMany) and deletes. The database must
 * answer what the model says. table.test.ts separately requires every place
 * the model and the permission table disagree to name a finding.
 *
 * Opt-in: set PERMISSION_TABLE_RLS_TEST=true and point DATABASE_URL at a
 * migrated Postgres on a loopback host or with a database name ending in _ci
 * or _local. Without the flag the file registers one passing placeholder; with
 * the flag and any other database it fails before connecting.
 *
 *   PERMISSION_TABLE_RLS_TEST=true DATABASE_URL=postgres://...localhost.../visionquest_ci \
 *     node --import tsx --test src/lib/permissions/permission-table-rls.db.test.ts
 */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { isSafeE2eSeedTarget } from "../e2e-seed-guard";
import { rlsRoleFor } from "../rls-headers";
import {
  ACTOR_KEY,
  OWNER_KEYS,
  PROBE_TEXT,
  actorFor,
  asRole,
  isRlsPolicyViolation,
  personRow,
  rlsAllows,
  rulesFor,
  seedPerOwner,
  seedWorld,
  type OwnerKey,
  type ProbeRow,
  type Tx,
  type World,
} from "./rls-probes";
import { RLS_SHAPES, type RlsShapeName } from "./rls-model";
import { ROLES, type Role } from "./vocabulary";

const DATABASE_URL = process.env.DATABASE_URL;
const ENABLED = process.env.PERMISSION_TABLE_RLS_TEST === "true" && !!DATABASE_URL;

interface Probe {
  readonly seed: (db: PrismaClient, world: World, suffix: string) => Promise<ProbeRow[]>;
  readonly read: (tx: Tx, ids: string[]) => Promise<Array<{ id: string }>>;
  readonly update?: (tx: Tx, id: string) => Promise<{ count: number }>;
  /** For create-update-delete shapes: insert one row about `subjectId` as `actorId`. */
  readonly insert?: (tx: Tx, subjectId: string, actorId: string) => Promise<{ count: number }>;
  /** For create-update-delete shapes: a fresh row about `subjectId`, made by the superuser. */
  readonly seedOne?: (db: PrismaClient, subjectId: string, authorId: string) => Promise<{ id: string }>;
  readonly remove?: (tx: Tx, id: string) => Promise<{ count: number }>;
}

const byIds = (ids: string[]) => ({ where: { id: { in: ids } }, select: { id: true } }) as const;
const horizon = new Date("2027-01-01T00:00:00Z");

const PROBES: { readonly [S in RlsShapeName]: Probe } = {
  ownerManaged: {
    seed: (db, world) => seedPerOwner(world, (studentId) => db.goal.create({ data: { studentId, level: "daily", content: PROBE_TEXT } })),
    read: (tx, ids) => tx.goal.findMany(byIds(ids)),
    update: (tx, id) => tx.goal.updateMany({ where: { id }, data: { content: PROBE_TEXT } }),
    insert: (tx, studentId) => tx.goal.createMany({ data: [{ studentId, level: "daily", content: PROBE_TEXT }] }),
    seedOne: (db, studentId) => db.goal.create({ data: { studentId, level: "daily", content: PROBE_TEXT } }),
    remove: (tx, id) => tx.goal.deleteMany({ where: { id } }),
  },
  ownerManagedTreeBlocked: {
    seed: (db, world) => seedPerOwner(world, (studentId) => db.moodEntry.create({ data: { studentId, score: 5, source: "chat", context: PROBE_TEXT } })),
    read: (tx, ids) => tx.moodEntry.findMany(byIds(ids)),
    update: (tx, id) => tx.moodEntry.updateMany({ where: { id }, data: { context: PROBE_TEXT } }),
    insert: (tx, studentId) => tx.moodEntry.createMany({ data: [{ studentId, score: 5, source: "chat", context: PROBE_TEXT }] }),
    seedOne: (db, studentId) => db.moodEntry.create({ data: { studentId, score: 5, source: "chat", context: PROBE_TEXT } }),
    remove: (tx, id) => tx.moodEntry.deleteMany({ where: { id } }),
  },
  caseNote: {
    seed: (db, world) =>
      seedPerOwner(world, (studentId) => db.caseNote.create({ data: { studentId, authorId: world.users.admin, body: PROBE_TEXT } })),
    read: (tx, ids) => tx.caseNote.findMany(byIds(ids)),
    update: (tx, id) => tx.caseNote.updateMany({ where: { id }, data: { body: PROBE_TEXT } }),
    insert: (tx, studentId, actorId) => tx.caseNote.createMany({ data: [{ studentId, authorId: actorId, body: PROBE_TEXT }] }),
    seedOne: (db, studentId, authorId) => db.caseNote.create({ data: { studentId, authorId, body: PROBE_TEXT } }),
    remove: (tx, id) => tx.caseNote.deleteMany({ where: { id } }),
  },
  failedExtraction: {
    seed: (db, world) =>
      seedPerOwner(world, (studentId) =>
        db.failedExtraction.create({ data: { studentId, extractorKey: "goal_extraction", payload: "x", error: "e", attempts: 3 } }),
      ),
    read: (tx, ids) => tx.failedExtraction.findMany(byIds(ids)),
  },
  teacherReadsAll: {
    seed: (db, world) =>
      seedPerOwner(world, (studentId) =>
        db.wager.create({
          data: { studentId, wagerType: "probe", targetType: "goal", targetId: "x", hypothesis: "x", predictedOutcome: "x", horizonAt: horizon },
        }),
      ),
    read: (tx, ids) => tx.wager.findMany(byIds(ids)),
  },
  consent: {
    seed: (db, world, suffix) =>
      seedPerOwner(world, (studentId) => db.consentRecord.create({ data: { studentId, scope: `probe-${suffix}`, recordedBy: studentId } })),
    read: (tx, ids) => tx.consentRecord.findMany(byIds(ids)),
  },
  ownerOnly: {
    seed: (db, world) =>
      seedPerOwner(world, (studentId) => db.securityQuestionAnswer.create({ data: { studentId, questionKey: "probe", answerHash: "x" } })),
    read: (tx, ids) => tx.securityQuestionAnswer.findMany(byIds(ids)),
  },
  studentRow: {
    seed: async (_db, world) => OWNER_KEYS.map((owner) => personRow(world, world.users[owner], owner)),
    read: (tx, ids) => tx.student.findMany(byIds(ids)),
    update: (tx, id) => tx.student.updateMany({ where: { id }, data: { displayName: PROBE_TEXT } }),
  },
  sageMemory: {
    seed: (db, world, suffix) =>
      seedPerOwner(
        world,
        (subjectId, owner) =>
          db.sageMemory.create({
            data: {
              subjectType: memorySubjectType(owner), subjectId, kind: "semantic", content: PROBE_TEXT,
              category: "other", sourceType: "conversation", sourceHash: `${owner}-${suffix}`,
            },
          }),
        memorySubjectType,
      ),
    read: (tx, ids) => tx.sageMemory.findMany(byIds(ids)),
  },
  enrollment: {
    seed: async (db, world) => {
      const rows = await db.studentClassEnrollment.findMany({
        where: { studentId: { in: [world.users.studentIn, world.users.studentOut] } },
        select: { id: true, studentId: true },
      });
      return rows.map((row) => personRow(world, row.id, row.studentId === world.users.studentIn ? "studentIn" : "studentOut"));
    },
    read: (tx, ids) => tx.studentClassEnrollment.findMany(byIds(ids)),
  },
  spokesClass: {
    seed: async (_db, world) => classRows(world, world.classIn, world.classOut),
    read: (tx, ids) => tx.spokesClass.findMany(byIds(ids)),
  },
  classScoped: {
    seed: async (db, world) => {
      const inside = await db.jobClassConfig.create({ data: { classId: world.classIn, region: "probe" } });
      const outside = await db.jobClassConfig.create({ data: { classId: world.classOut, region: "probe" } });
      return classRows(world, inside.id, outside.id);
    },
    read: (tx, ids) => tx.jobClassConfig.findMany(byIds(ids)),
  },
  regionInstructor: {
    // RegionInstructor has a composite key; a probe id is "regionId|instructorId".
    seed: async (db, world) => {
      await db.regionInstructor.createMany({
        data: [
          { regionId: world.regionIn, instructorId: world.users.teacher },
          { regionId: world.regionOut, instructorId: world.users.teacherOut },
        ],
        skipDuplicates: true,
      });
      const row = (owner: OwnerKey, regionId: string): ProbeRow => ({
        id: `${regionId}|${world.users[owner]}`,
        subjectRole: "teacher",
        resource: { shape: "person", type: "studentWork", subjectId: world.users[owner], classIds: [], regionIds: [regionId] },
      });
      return [row("teacher", world.regionIn), row("teacherOut", world.regionOut)];
    },
    read: async (tx, ids) => {
      const instructorIds = ids.map((id) => id.split("|")[1] ?? "");
      const found = await tx.regionInstructor.findMany({
        where: { instructorId: { in: instructorIds } },
        select: { regionId: true, instructorId: true },
      });
      return found.map((row) => ({ id: `${row.regionId}|${row.instructorId}` })).filter((row) => ids.includes(row.id));
    },
  },
  adminOnly: {
    seed: async (db, world) => {
      const period = { programType: "spokes", metric: "placements", targetValue: 10, periodStart: horizon, periodEnd: horizon };
      const inside = await db.grantGoal.create({ data: { regionId: world.regionIn, ...period } });
      const outside = await db.grantGoal.create({ data: { regionId: world.regionOut, ...period } });
      return [
        { id: inside.id, subjectRole: "", resource: { shape: "region", type: "grantGoals", regionId: world.regionIn } },
        { id: outside.id, subjectRole: "", resource: { shape: "region", type: "grantGoals", regionId: world.regionOut } },
      ];
    },
    read: (tx, ids) => tx.grantGoal.findMany(byIds(ids)),
    update: (tx, id) => tx.grantGoal.updateMany({ where: { id }, data: { targetValue: 10 } }),
  },
  readAllWriteAdmin: {
    seed: async (db) => [programRow((await db.orientationItem.create({ data: { label: PROBE_TEXT } })).id, true)],
    read: (tx, ids) => tx.orientationItem.findMany(byIds(ids)),
    update: (tx, id) => tx.orientationItem.updateMany({ where: { id }, data: { label: PROBE_TEXT } }),
  },
  readAllWriteTeacher: {
    seed: async (db) => [
      programRow((await db.careerEvent.create({ data: { title: PROBE_TEXT, startsAt: horizon, endsAt: horizon } })).id, true),
    ],
    read: (tx, ids) => tx.careerEvent.findMany(byIds(ids)),
    update: (tx, id) => tx.careerEvent.updateMany({ where: { id }, data: { title: PROBE_TEXT } }),
  },
  staffOnly: {
    seed: async (db, _world, suffix) => [
      programRow((await db.employer.create({ data: { name: PROBE_TEXT, nameKey: `probe-${suffix}`, county: "x", city: "x" } })).id, true),
    ],
    read: (tx, ids) => tx.employer.findMany(byIds(ids)),
  },
  formTemplate: {
    seed: async (db) => [
      programRow((await db.formTemplate.create({ data: { title: PROBE_TEXT, schema: {}, status: "active" } })).id, true),
      programRow((await db.formTemplate.create({ data: { title: PROBE_TEXT, schema: {}, status: "draft" } })).id, false),
    ],
    read: (tx, ids) => tx.formTemplate.findMany(byIds(ids)),
  },
  staffDocument: {
    seed: async (db, _world, suffix) => [
      programRow((await db.programDocument.create({
        data: { title: PROBE_TEXT, storageKey: `probe-staff-${suffix}`, category: "ORIENTATION", audience: "TEACHER" },
      })).id, true),
    ],
    read: (tx, ids) => tx.programDocument.findMany(byIds(ids)),
  },
  everyoneDocument: {
    seed: async (db, _world, suffix) => [
      programRow((await db.programDocument.create({
        data: { title: PROBE_TEXT, storageKey: `probe-both-${suffix}`, category: "ORIENTATION", audience: "BOTH" },
      })).id, true),
    ],
    read: (tx, ids) => tx.programDocument.findMany(byIds(ids)),
  },
};

function memorySubjectType(owner: OwnerKey): string {
  return owner === "studentIn" || owner === "studentOut" || owner === "cdc" ? "student" : "teacher";
}

function classRows(world: World, insideId: string, outsideId: string): ProbeRow[] {
  return [
    { id: insideId, subjectRole: "", resource: { shape: "class", type: "classRoster", classId: world.classIn, regionId: world.regionIn, creatorId: null } },
    { id: outsideId, subjectRole: "", resource: { shape: "class", type: "classRoster", classId: world.classOut, regionId: world.regionOut, creatorId: null } },
  ];
}

function programRow(id: string, published: boolean): ProbeRow {
  return { id, subjectRole: "", resource: { shape: "program", type: "programSetup", creatorId: null, published } };
}

const SHAPE_NAMES = Object.keys(PROBES).filter((name): name is RlsShapeName => name in RLS_SHAPES);
const UPDATE_SHAPES = SHAPE_NAMES.filter((name) => RLS_SHAPES[name].writes !== "none");
const CUD_SHAPES = SHAPE_NAMES.filter((name) => RLS_SHAPES[name].writes === "create-update-delete");

/** Cases this file registers: reads per shape, updates, inserts and deletes, per role, plus the count check itself. */
const EXPECTED_CASES = ROLES.length * (SHAPE_NAMES.length + UPDATE_SHAPES.length + 2 * CUD_SHAPES.length) + 1;

/** The --min the CI step "Run permission table RLS agreement test" holds. Change both together. */
const CI_MIN = 199;

type Outcome = "done" | "skipped" | "refused";

async function attempt(run: () => Promise<{ count: number }>): Promise<Outcome> {
  try {
    return (await run()).count > 0 ? "done" : "skipped";
  } catch (error) {
    if (isRlsPolicyViolation(error)) return "refused";
    throw error;
  }
}

if (!ENABLED) {
  describe("permission table vs RLS (integration) - SKIPPED", () => {
    it("requires PERMISSION_TABLE_RLS_TEST=true and DATABASE_URL pointing at a test DB", () => {
      assert.ok(true);
    });
  });
} else if (!DATABASE_URL || !isSafeE2eSeedTarget(DATABASE_URL).allowed) {
  describe("permission table vs RLS (integration)", () => {
    it("refuses a database that is not loopback or named *_ci or *_local", () => {
      assert.fail("DATABASE_URL is not a local or CI database; refusing to seed fixtures there.");
    });
  });
} else {
  describe("permission table vs RLS (integration)", () => {
    const db = new PrismaClient();
    const suffix = `permtable-${Date.now()}`;
    let world: World | undefined;
    const rows = new Map<RlsShapeName, ProbeRow[]>();

    const ready = (): World => {
      if (!world) throw new Error("fixtures were not seeded");
      return world;
    };
    const rlsRole = (role: Role) => rlsRoleFor(role);

    before(async () => {
      world = await seedWorld(db, suffix);
      for (const name of SHAPE_NAMES) rows.set(name, await PROBES[name].seed(db, world, suffix));
    });

    after(async () => {
      try {
        if (world) {
          const userIds = Object.values(world.users);
          await db.sageMemory.deleteMany({ where: { subjectId: { in: userIds } } });
          await db.grantGoal.deleteMany({ where: { regionId: { in: [world.regionIn, world.regionOut] } } });
          await db.employer.deleteMany({ where: { nameKey: `probe-${suffix}` } });
          await db.programDocument.deleteMany({ where: { storageKey: { in: [`probe-staff-${suffix}`, `probe-both-${suffix}`] } } });
          for (const name of ["readAllWriteAdmin", "readAllWriteTeacher", "formTemplate"] as const) {
            const ids = (rows.get(name) ?? []).map((row) => row.id);
            if (name === "readAllWriteAdmin") await db.orientationItem.deleteMany({ where: { id: { in: ids } } });
            if (name === "readAllWriteTeacher") await db.careerEvent.deleteMany({ where: { id: { in: ids } } });
            if (name === "formTemplate") await db.formTemplate.deleteMany({ where: { id: { in: ids } } });
          }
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
      assert.equal(SHAPE_NAMES.length, Object.keys(RLS_SHAPES).length, "every shape has a probe");
    });

    for (const role of ROLES) {
      for (const name of SHAPE_NAMES) {
        it(`${role} reads ${RLS_SHAPES[name].probe} (${name}) as the model says`, async () => {
          const w = ready();
          const actor = actorFor(w, role);
          const probeRows = rows.get(name) ?? [];
          assert.ok(probeRows.length > 0, "no fixture rows");
          const seen = await asRole(db, rlsRole(role), actor.id, (tx) => PROBES[name].read(tx, probeRows.map((row) => row.id)));
          const expected = probeRows.filter((row) => rlsAllows(rulesFor(name, role).read, actor, row)).map((row) => row.id);
          assert.deepEqual(seen.map((row) => row.id).sort(), expected.sort());
        });
      }

      for (const name of UPDATE_SHAPES) {
        it(`${role} updates ${RLS_SHAPES[name].probe} (${name}) as the model says`, async () => {
          const w = ready();
          const actor = actorFor(w, role);
          const rules = rulesFor(name, role);
          const update = PROBES[name].update;
          assert.ok(update, `${name} has no update probe`);
          for (const row of rows.get(name) ?? []) {
            const outcome = await attempt(() => asRole(db, rlsRole(role), actor.id, (tx) => update(tx, row.id)));
            const using = rlsAllows(rules.updateUsing, actor, row);
            const check = rlsAllows(rules.updateCheck, actor, row);
            const expected: Outcome = !using ? "skipped" : check ? "done" : "refused";
            assert.equal(outcome, expected, `row of ${row.resource.shape} ${row.subjectRole || "program"} ${row.id}`);
          }
        });
      }

      for (const name of CUD_SHAPES) {
        const subjects: OwnerKey[] = [...new Set<OwnerKey>(["studentIn", "studentOut", ACTOR_KEY[role]])];

        it(`${role} inserts into ${RLS_SHAPES[name].probe} (${name}) as the model says`, async () => {
          const w = ready();
          const actor = actorFor(w, role);
          const insert = PROBES[name].insert;
          assert.ok(insert, `${name} has no insert probe`);
          for (const owner of subjects) {
            const outcome = await attempt(() => asRole(db, rlsRole(role), actor.id, (tx) => insert(tx, w.users[owner], actor.id)));
            const expected: Outcome = rlsAllows(rulesFor(name, role).create, actor, personRow(w, "new", owner)) ? "done" : "refused";
            assert.equal(outcome, expected, `about ${owner}`);
          }
        });

        it(`${role} deletes from ${RLS_SHAPES[name].probe} (${name}) as the model says`, async () => {
          const w = ready();
          const actor = actorFor(w, role);
          const { seedOne, remove } = PROBES[name];
          assert.ok(seedOne && remove, `${name} has no delete probe`);
          for (const owner of subjects) {
            const fresh = await seedOne(db, w.users[owner], w.users.admin);
            const outcome = await attempt(() => asRole(db, rlsRole(role), actor.id, (tx) => remove(tx, fresh.id)));
            const expected: Outcome = rlsAllows(rulesFor(name, role).delete, actor, personRow(w, fresh.id, owner)) ? "done" : "skipped";
            assert.equal(outcome, expected, `about ${owner}`);
          }
        });
      }
    }
  });
}
