/**
 * Database probes for the simpler RLS shapes, as plain data (RH1). The shapes
 * with conditions of their own (appointments, connections, SPOKES child rows,
 * the Sage ledger) are in rls-probe-relations.ts, which also assembles the
 * full set.
 *
 * Unique keys checked against prisma/schema.prisma and the migrations'
 * CREATE UNIQUE INDEX statements, model by model:
 *   Wager (targetType, targetId, wagerType)  each row gets its own targetId
 *   SecurityQuestionAnswer (studentId, questionKey)  one row per owner
 *   SageMemory (subjectType, subjectId, sourceHash) where validTo is null  hash per owner
 *   StudentClassEnrollment (classId, studentId), JobClassConfig.classId  one per class
 *   RegionInstructor id (regionId, instructorId)  one per instructor
 *   Employer.nameKey, ProgramDocument.storageKey, Student.studentId, Region.code, SpokesClass.code  suffixed
 *   Goal, MoodEntry, CaseNote, FailedExtraction, ConsentRecord, GrantGoal, OrientationItem,
 *   CareerEvent, FormTemplate  no unique key
 * The keys of the relation shapes are listed in rls-probe-relations.ts.
 */
import { OWNER_KEYS, PROBE_TEXT, personRow, plainRow, seedPerOwner, type OwnerKey, type ProbeRow, type World } from "./rls-probes";
import { HORIZON, byIds, probeTitle, type Probe, type ProbeContext } from "./rls-probe-types";
import type { RlsShapeName } from "./rls-model";

function memorySubjectType(owner: OwnerKey): string {
  return owner === "studentIn" || owner === "studentOut" || owner === "cdc" ? "student" : "teacher";
}

function classRows(world: World, insideId: string, outsideId: string): ProbeRow[] {
  return [
    plainRow(insideId, { shape: "class", type: "classRoster", classId: world.classIn, regionId: world.regionIn, creatorId: null }),
    plainRow(outsideId, { shape: "class", type: "classRoster", classId: world.classOut, regionId: world.regionOut, creatorId: null }),
  ];
}

function programRow(id: string, published: boolean): ProbeRow {
  return plainRow(id, { shape: "program", type: "programSetup", creatorId: null, published });
}

async function seedRegionInstructors({ db, world }: ProbeContext): Promise<ProbeRow[]> {
  await db.regionInstructor.createMany({
    data: [
      { regionId: world.regionIn, instructorId: world.users.teacher },
      { regionId: world.regionOut, instructorId: world.users.teacherOut },
      // The coordinator in the OUTSIDE region, so only the SELF grant reaches the row.
      { regionId: world.regionOut, instructorId: world.users.coordinator },
    ],
    skipDuplicates: true,
  });
  const row = (owner: OwnerKey, regionId: string): ProbeRow => ({
    ...personRow(world, `${regionId}|${world.users[owner]}`, owner),
    resource: { shape: "person", type: "studentWork", subjectId: world.users[owner], classIds: [], regionIds: [regionId] },
  });
  return [row("teacher", world.regionIn), row("teacherOut", world.regionOut), row("coordinator", world.regionOut)];
}

async function seedGrantGoals({ db, world }: ProbeContext): Promise<ProbeRow[]> {
  const goal = { programType: "spokes", metric: "placements", targetValue: 10, periodStart: HORIZON, periodEnd: HORIZON };
  const inside = await db.grantGoal.create({ data: { regionId: world.regionIn, ...goal } });
  const outside = await db.grantGoal.create({ data: { regionId: world.regionOut, ...goal } });
  return [
    plainRow(inside.id, { shape: "region", type: "grantGoals", regionId: world.regionIn }),
    plainRow(outside.id, { shape: "region", type: "grantGoals", regionId: world.regionOut }),
  ];
}

const goal: Probe = {
  seed: ({ db, world }) => seedPerOwner(world, (studentId) => db.goal.create({ data: { studentId, level: "daily", content: PROBE_TEXT } })),
  read: (tx, ids) => tx.goal.findMany(byIds(ids)),
  update: (tx, id) => tx.goal.updateMany({ where: { id }, data: { content: PROBE_TEXT } }),
  insert: (tx, _ctx, studentId) => tx.goal.createMany({ data: [{ studentId, level: "daily", content: PROBE_TEXT }] }),
  seedOne: ({ db }, studentId) => db.goal.create({ data: { studentId, level: "daily", content: PROBE_TEXT } }),
  remove: (tx, id) => tx.goal.deleteMany({ where: { id } }),
};

const mood: Probe = {
  seed: ({ db, world }) =>
    seedPerOwner(world, (studentId) => db.moodEntry.create({ data: { studentId, score: 5, source: "chat", context: PROBE_TEXT } })),
  read: (tx, ids) => tx.moodEntry.findMany(byIds(ids)),
  update: (tx, id) => tx.moodEntry.updateMany({ where: { id }, data: { context: PROBE_TEXT } }),
  insert: (tx, _ctx, studentId) => tx.moodEntry.createMany({ data: [{ studentId, score: 5, source: "chat", context: PROBE_TEXT }] }),
  seedOne: ({ db }, studentId) => db.moodEntry.create({ data: { studentId, score: 5, source: "chat", context: PROBE_TEXT } }),
  remove: (tx, id) => tx.moodEntry.deleteMany({ where: { id } }),
};

const caseNote: Probe = {
  seed: ({ db, world }) =>
    seedPerOwner(world, (studentId) => db.caseNote.create({ data: { studentId, authorId: world.users.admin, body: PROBE_TEXT } })),
  read: (tx, ids) => tx.caseNote.findMany(byIds(ids)),
  update: (tx, id) => tx.caseNote.updateMany({ where: { id }, data: { body: PROBE_TEXT } }),
  insert: (tx, _ctx, studentId, actorId) => tx.caseNote.createMany({ data: [{ studentId, authorId: actorId, body: PROBE_TEXT }] }),
  seedOne: ({ db, world }, studentId) => db.caseNote.create({ data: { studentId, authorId: world.users.admin, body: PROBE_TEXT } }),
  remove: (tx, id) => tx.caseNote.deleteMany({ where: { id } }),
};

const consent: Probe = {
  seed: ({ db, world, suffix }) =>
    seedPerOwner(world, (studentId) => db.consentRecord.create({ data: { studentId, scope: `probe-${suffix}`, recordedBy: studentId } })),
  read: (tx, ids) => tx.consentRecord.findMany(byIds(ids)),
  update: (tx, id) => tx.consentRecord.updateMany({ where: { id }, data: { recordedBy: PROBE_TEXT } }),
  insert: (tx, _ctx, studentId) => tx.consentRecord.createMany({ data: [{ studentId, scope: "probe-insert", recordedBy: studentId }] }),
  seedOne: ({ db }, studentId) => db.consentRecord.create({ data: { studentId, scope: "probe-delete", recordedBy: studentId } }),
  remove: (tx, id) => tx.consentRecord.deleteMany({ where: { id } }),
};

export const CORE_PROBES = {
  ownerManaged: goal,
  ownerManagedTreeBlocked: mood,
  caseNote,
  consent,
  failedExtraction: {
    seed: ({ db, world }) =>
      seedPerOwner(world, (studentId) =>
        db.failedExtraction.create({ data: { studentId, extractorKey: "goal_extraction", payload: "x", error: "e", attempts: 3 } }),
      ),
    read: (tx, ids) => tx.failedExtraction.findMany(byIds(ids)),
  },
  teacherReadsAll: {
    seed: ({ db, world, suffix }) =>
      seedPerOwner(world, (studentId, owner) =>
        db.wager.create({
          data: {
            studentId,
            wagerType: "probe",
            // Keep targetType alone on its line: closeout.audit-targets.test.ts reads every quoted word after it.
            targetType: "goal",
            targetId: `${owner}-${suffix}`,
            hypothesis: "x",
            predictedOutcome: "x",
            horizonAt: HORIZON,
          },
        }),
      ),
    read: (tx, ids) => tx.wager.findMany(byIds(ids)),
  },
  ownerOnly: {
    seed: ({ db, world }) =>
      seedPerOwner(world, (studentId) => db.securityQuestionAnswer.create({ data: { studentId, questionKey: "probe", answerHash: "x" } })),
    read: (tx, ids) => tx.securityQuestionAnswer.findMany(byIds(ids)),
  },
  studentRow: {
    seed: async ({ world }) => OWNER_KEYS.map((owner) => personRow(world, world.users[owner], owner)),
    read: (tx, ids) => tx.student.findMany(byIds(ids)),
    update: (tx, id) => tx.student.updateMany({ where: { id }, data: { displayName: PROBE_TEXT } }),
  },
  sageMemory: {
    seed: ({ db, world, suffix }) =>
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
    seed: async ({ db, world }) => {
      const rows = await db.studentClassEnrollment.findMany({
        where: { studentId: { in: [world.users.studentIn, world.users.studentOut, world.users.teacher, world.users.coordinator] } },
        select: { id: true, studentId: true },
      });
      const staff = new Map<string, OwnerKey>([[world.users.teacher, "teacher"], [world.users.coordinator, "coordinator"]]);
      return rows.map((row): ProbeRow => {
        const staffOwner = staff.get(row.studentId);
        if (!staffOwner) return personRow(world, row.id, row.studentId === world.users.studentIn ? "studentIn" : "studentOut");
        // A staff enrollment sits in the class with no region and no instructor.
        const base = personRow(world, row.id, staffOwner);
        return { ...base, resource: { shape: "person", type: "studentWork", subjectId: world.users[staffOwner], classIds: [world.classNone], regionIds: [] } };
      });
    },
    read: (tx, ids) => tx.studentClassEnrollment.findMany(byIds(ids)),
  },
  spokesClass: {
    seed: async ({ world }) => classRows(world, world.classIn, world.classOut),
    read: (tx, ids) => tx.spokesClass.findMany(byIds(ids)),
  },
  classScoped: {
    seed: async ({ db, world }) => {
      const inside = await db.jobClassConfig.create({ data: { classId: world.classIn, region: "probe" } });
      const outside = await db.jobClassConfig.create({ data: { classId: world.classOut, region: "probe" } });
      return classRows(world, inside.id, outside.id);
    },
    read: (tx, ids) => tx.jobClassConfig.findMany(byIds(ids)),
  },
  regionInstructor: {
    // RegionInstructor has a composite key; a probe id is "regionId|instructorId".
    seed: seedRegionInstructors,
    read: async (tx, ids) => {
      const instructorIds = ids.map((id) => id.split("|")[1] ?? "");
      const found = await tx.regionInstructor.findMany({ where: { instructorId: { in: instructorIds } }, select: { regionId: true, instructorId: true } });
      return found.map((row) => ({ id: `${row.regionId}|${row.instructorId}` })).filter((row) => ids.includes(row.id));
    },
  },
  adminOnly: {
    seed: seedGrantGoals,
    read: (tx, ids) => tx.grantGoal.findMany(byIds(ids)),
    update: (tx, id) => tx.grantGoal.updateMany({ where: { id }, data: { targetValue: 10 } }),
  },
  readAllWriteAdmin: {
    seed: async ({ db, suffix }) => [programRow((await db.orientationItem.create({ data: { label: probeTitle(suffix) } })).id, true)],
    read: (tx, ids) => tx.orientationItem.findMany(byIds(ids)),
    update: (tx, id) => tx.orientationItem.updateMany({ where: { id }, data: { description: PROBE_TEXT } }),
  },
  readAllWriteTeacher: {
    seed: async ({ db, suffix }) => [
      programRow((await db.careerEvent.create({ data: { title: probeTitle(suffix), startsAt: HORIZON, endsAt: HORIZON } })).id, true),
    ],
    read: (tx, ids) => tx.careerEvent.findMany(byIds(ids)),
    update: (tx, id) => tx.careerEvent.updateMany({ where: { id }, data: { description: PROBE_TEXT } }),
  },
  staffOnly: {
    seed: async ({ db, suffix }) => [
      programRow((await db.employer.create({ data: { name: probeTitle(suffix), nameKey: `probe-${suffix}`, county: "x", city: "x" } })).id, true),
    ],
    read: (tx, ids) => tx.employer.findMany(byIds(ids)),
  },
  formTemplate: {
    seed: async ({ db, suffix }) => [
      programRow((await db.formTemplate.create({ data: { title: probeTitle(suffix), schema: {}, status: "active" } })).id, true),
      programRow((await db.formTemplate.create({ data: { title: probeTitle(suffix), schema: {}, status: "draft" } })).id, false),
    ],
    read: (tx, ids) => tx.formTemplate.findMany(byIds(ids)),
  },
  staffDocument: {
    seed: async ({ db, suffix }) => [
      programRow((await db.programDocument.create({
        data: { title: probeTitle(suffix), storageKey: `probe-staff-${suffix}`, category: "ORIENTATION", audience: "TEACHER" },
      })).id, true),
    ],
    read: (tx, ids) => tx.programDocument.findMany(byIds(ids)),
  },
  everyoneDocument: {
    seed: async ({ db, suffix }) => [
      programRow((await db.programDocument.create({
        data: { title: probeTitle(suffix), storageKey: `probe-both-${suffix}`, category: "ORIENTATION", audience: "BOTH" },
      })).id, true),
    ],
    read: (tx, ids) => tx.programDocument.findMany(byIds(ids)),
  },
} satisfies Partial<Record<RlsShapeName, Probe>>;
