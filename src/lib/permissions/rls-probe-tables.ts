/**
 * One probe per RLS shape, for permission-table-rls.db.test.ts (RH1): how to
 * seed its rows (as the superuser), read them back, and, where the shape says
 * so, update, insert and delete them under a role's RLS context.
 *
 * Unique keys checked against prisma/schema.prisma and the migrations'
 * CREATE UNIQUE INDEX statements, model by model:
 *   Wager (targetType, targetId, wagerType)  each row gets its own targetId
 *   SecurityQuestionAnswer (studentId, questionKey)  one row per owner
 *   SageMemory (subjectType, subjectId, sourceHash) where validTo is null  hash per owner
 *   StudentClassEnrollment (classId, studentId), JobClassConfig.classId  one per class
 *   RegionInstructor id (regionId, instructorId)  one per instructor
 *   Employer.nameKey, ProgramDocument.storageKey, Student.studentId, Region.code, SpokesClass.code  suffixed
 *   SpokesRecord.studentId  one record per owner, plus one unlinked
 *   SpokesChecklistProgress (recordId, templateId)  one per record
 *   Appointment (advisorId, startsAt) where status is scheduled  rows are "completed"
 *   Connection (studentId, jobLeadId)  seeded rows use lead A or B; inserts use lead C and are removed at once
 *   SageOperation.id has no default  suffixed per row
 *   Goal, MoodEntry, CaseNote, FailedExtraction, ConsentRecord, GrantGoal, OrientationItem,
 *   CareerEvent, FormTemplate, SpokesChecklistTemplate, JobLead  no unique key
 */
import type { PrismaClient } from "@prisma/client";
import { OWNER_KEYS, OWNER_ROLE, PROBE_TEXT, personRow, plainRow, seedPerOwner, type OwnerKey, type ProbeRow, type Tx, type World } from "./rls-probes";
import type { RlsShapeName } from "./rls-model";

/** Per-shape fixtures that the generic world does not hold. */
export interface Extras {
  readonly jobLeadInsert: string;
  readonly employerId: string;
  /** The outside instructor: advisor on every inserted or freshly seeded appointment. */
  readonly advisorId: string;
}

export interface Probe {
  readonly seed: (db: PrismaClient, world: World, suffix: string) => Promise<ProbeRow[]>;
  readonly read: (tx: Tx, ids: string[]) => Promise<Array<{ id: string }>>;
  readonly update?: (tx: Tx, id: string) => Promise<{ count: number }>;
  /** Insert one row about `subjectId` as `actorId`; `variant` picks a second insert shape where the policy has one. */
  readonly insert?: (tx: Tx, subjectId: string, actorId: string, variant: InsertVariant) => Promise<{ count: number }>;
  readonly insertVariants?: readonly InsertVariant[];
  /** Removes a row the insert probe made, as the superuser, so a later insert does not collide. */
  readonly cleanInsert?: (db: PrismaClient, subjectId: string) => Promise<unknown>;
  readonly seedOne?: (db: PrismaClient, subjectId: string, authorId: string) => Promise<{ id: string }>;
  readonly remove?: (tx: Tx, id: string) => Promise<{ count: number }>;
  /** The facts of a row an insert or a fresh seed makes about `owner`; defaults to a plain person row. */
  readonly rowFor?: (world: World, owner: OwnerKey, variant: InsertVariant) => ProbeRow;
}

export type InsertVariant = "plain" | "proposed" | "not-proposed";

const byIds = (ids: string[]) => ({ where: { id: { in: ids } }, select: { id: true } }) as const;
export const HORIZON = new Date("2027-01-01T00:00:00Z");

/** Program-wide probe rows carry this title, so cleanup can find them even after a partial seed. */
export function probeTitle(suffix: string): string {
  return `${PROBE_TEXT} ${suffix}`;
}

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

export function buildProbes(extras: () => Extras): { readonly [S in RlsShapeName]: Probe } {
  return {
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
      seed: (db, world) => seedPerOwner(world, (studentId) => db.caseNote.create({ data: { studentId, authorId: world.users.admin, body: PROBE_TEXT } })),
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
      seed: (db, world, suffix) =>
        seedPerOwner(world, (studentId, owner) =>
          db.wager.create({
            data: {
              studentId, wagerType: "probe", targetType: "goal", targetId: `${owner}-${suffix}`,
              hypothesis: "x", predictedOutcome: "x", horizonAt: HORIZON,
            },
          }),
        ),
      read: (tx, ids) => tx.wager.findMany(byIds(ids)),
    },
    consent: {
      seed: (db, world, suffix) =>
        seedPerOwner(world, (studentId) => db.consentRecord.create({ data: { studentId, scope: `probe-${suffix}`, recordedBy: studentId } })),
      read: (tx, ids) => tx.consentRecord.findMany(byIds(ids)),
      update: (tx, id) => tx.consentRecord.updateMany({ where: { id }, data: { recordedBy: PROBE_TEXT } }),
      insert: (tx, studentId) => tx.consentRecord.createMany({ data: [{ studentId, scope: "probe-insert", recordedBy: studentId }] }),
      seedOne: (db, studentId) => db.consentRecord.create({ data: { studentId, scope: "probe-delete", recordedBy: studentId } }),
      remove: (tx, id) => tx.consentRecord.deleteMany({ where: { id } }),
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
          ...personRow(world, `${regionId}|${world.users[owner]}`, owner),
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
        const goal = { programType: "spokes", metric: "placements", targetValue: 10, periodStart: HORIZON, periodEnd: HORIZON };
        const inside = await db.grantGoal.create({ data: { regionId: world.regionIn, ...goal } });
        const outside = await db.grantGoal.create({ data: { regionId: world.regionOut, ...goal } });
        return [
          plainRow(inside.id, { shape: "region", type: "grantGoals", regionId: world.regionIn }),
          plainRow(outside.id, { shape: "region", type: "grantGoals", regionId: world.regionOut }),
        ];
      },
      read: (tx, ids) => tx.grantGoal.findMany(byIds(ids)),
      update: (tx, id) => tx.grantGoal.updateMany({ where: { id }, data: { targetValue: 10 } }),
    },
    readAllWriteAdmin: {
      seed: async (db, _world, suffix) => [programRow((await db.orientationItem.create({ data: { label: probeTitle(suffix) } })).id, true)],
      read: (tx, ids) => tx.orientationItem.findMany(byIds(ids)),
      update: (tx, id) => tx.orientationItem.updateMany({ where: { id }, data: { description: PROBE_TEXT } }),
    },
    readAllWriteTeacher: {
      seed: async (db, _world, suffix) => [
        programRow((await db.careerEvent.create({ data: { title: probeTitle(suffix), startsAt: HORIZON, endsAt: HORIZON } })).id, true),
      ],
      read: (tx, ids) => tx.careerEvent.findMany(byIds(ids)),
      update: (tx, id) => tx.careerEvent.updateMany({ where: { id }, data: { description: PROBE_TEXT } }),
    },
    staffOnly: {
      seed: async (db, _world, suffix) => [
        programRow((await db.employer.create({ data: { name: probeTitle(suffix), nameKey: `probe-${suffix}`, county: "x", city: "x" } })).id, true),
      ],
      read: (tx, ids) => tx.employer.findMany(byIds(ids)),
    },
    formTemplate: {
      seed: async (db, _world, suffix) => [
        programRow((await db.formTemplate.create({ data: { title: probeTitle(suffix), schema: {}, status: "active" } })).id, true),
        programRow((await db.formTemplate.create({ data: { title: probeTitle(suffix), schema: {}, status: "draft" } })).id, false),
      ],
      read: (tx, ids) => tx.formTemplate.findMany(byIds(ids)),
    },
    staffDocument: {
      seed: async (db, _world, suffix) => [
        programRow((await db.programDocument.create({
          data: { title: probeTitle(suffix), storageKey: `probe-staff-${suffix}`, category: "ORIENTATION", audience: "TEACHER" },
        })).id, true),
      ],
      read: (tx, ids) => tx.programDocument.findMany(byIds(ids)),
    },
    everyoneDocument: {
      seed: async (db, _world, suffix) => [
        programRow((await db.programDocument.create({
          data: { title: probeTitle(suffix), storageKey: `probe-both-${suffix}`, category: "ORIENTATION", audience: "BOTH" },
        })).id, true),
      ],
      read: (tx, ids) => tx.programDocument.findMany(byIds(ids)),
    },
    appointment: {
      // Every owner's row has the outside instructor as advisor; one extra row
      // names the inside instructor as advisor of the outside student.
      seed: async (db, world) => {
        let minute = 0;
        const create = (studentId: string, advisorId: string) =>
          db.appointment.create({
            data: { studentId, advisorId, title: PROBE_TEXT, startsAt: new Date(HORIZON.getTime() + 60_000 * minute++), endsAt: HORIZON, status: "completed" },
          });
        const rows: ProbeRow[] = [];
        for (const owner of OWNER_KEYS) {
          const { id } = await create(world.users[owner], world.users.teacherOut);
          rows.push({ ...personRow(world, id, owner), advisorId: world.users.teacherOut });
        }
        const advised = await create(world.users.studentOut, world.users.teacher);
        rows.push({ ...personRow(world, advised.id, "studentOut"), advisorId: world.users.teacher });
        return rows;
      },
      read: (tx, ids) => tx.appointment.findMany(byIds(ids)),
      update: (tx, id) => tx.appointment.updateMany({ where: { id }, data: { notes: PROBE_TEXT } }),
      insert: (tx, studentId) =>
        tx.appointment.createMany({
          data: [{ studentId, advisorId: extras().advisorId, title: PROBE_TEXT, startsAt: HORIZON, endsAt: HORIZON, status: "completed" }],
        }),
      seedOne: (db, studentId) =>
        db.appointment.create({
          data: { studentId, advisorId: extras().advisorId, title: PROBE_TEXT, startsAt: HORIZON, endsAt: HORIZON, status: "completed" },
        }),
      remove: (tx, id) => tx.appointment.deleteMany({ where: { id } }),
      rowFor: (world, owner) => ({ ...personRow(world, "new", owner), advisorId: extras().advisorId }),
    },
    connection: {
      // Seeded rows: each student-like owner on lead A as "proposed"; the inside student also on lead B as "hired".
      seed: async (db, world, suffix) => {
        const { employerId } = extras();
        const lead = async (name: string) =>
          (await db.jobLead.create({ data: { employerId, employerName: probeTitle(suffix), title: `${name} ${suffix}`, location: "x", source: "probe" } })).id;
        const leadA = await lead("A");
        const leadB = await lead("B");
        const rows: ProbeRow[] = [];
        for (const owner of OWNER_KEYS) {
          const created = await db.connection.create({
            data: { studentId: world.users[owner], jobLeadId: leadA, employerId, proposedById: world.users.admin, status: "proposed" },
          });
          rows.push({ ...personRow(world, created.id, owner), status: "proposed" });
        }
        const hired = await db.connection.create({
          data: { studentId: world.users.studentIn, jobLeadId: leadB, employerId, proposedById: world.users.admin, status: "hired" },
        });
        rows.push({ ...personRow(world, hired.id, "studentIn"), status: "hired" });
        return rows;
      },
      read: (tx, ids) => tx.connection.findMany(byIds(ids)),
      update: (tx, id) => tx.connection.updateMany({ where: { id }, data: { status: "withdrawn" } }),
      insertVariants: ["proposed", "not-proposed"],
      insert: (tx, studentId, actorId, variant) =>
        tx.connection.createMany({
          data: [{
            studentId, jobLeadId: extras().jobLeadInsert, employerId: extras().employerId, proposedById: actorId,
            status: variant === "not-proposed" ? "interested" : "proposed",
          }],
        }),
      cleanInsert: (db, studentId) => db.connection.deleteMany({ where: { studentId, jobLeadId: extras().jobLeadInsert } }),
      rowFor: (world, owner, variant) => ({ ...personRow(world, "new", owner), status: variant === "not-proposed" ? "interested" : "proposed" }),
    },
    spokesChild: {
      // One SPOKES record per owner and one unlinked record, each with one checklist row.
      seed: async (db, world, suffix) => {
        const template = await db.spokesChecklistTemplate.create({ data: { label: probeTitle(suffix), category: "probe" } });
        const progress = async (studentId: string | null) => {
          const record = await db.spokesRecord.create({ data: { firstName: PROBE_TEXT, lastName: suffix, studentId } });
          return (await db.spokesChecklistProgress.create({ data: { recordId: record.id, templateId: template.id } })).id;
        };
        const rows: ProbeRow[] = [];
        for (const owner of OWNER_KEYS) rows.push(personRow(world, await progress(world.users[owner]), owner));
        const unlinked = await progress(null);
        rows.push({ ...personRow(world, unlinked, "studentIn"), subjectRole: "", resource: { shape: "person", type: "studentWork", subjectId: "", classIds: [], regionIds: [] } });
        return rows;
      },
      read: (tx, ids) => tx.spokesChecklistProgress.findMany(byIds(ids)),
    },
    sageOperation: {
      // Each owner acts once with no target; the outside instructor also acts on each student.
      seed: async (db, world, suffix) => {
        const rows: ProbeRow[] = [];
        const op = async (id: string, actorKey: OwnerKey, targetKey: OwnerKey | null) =>
          db.sageOperation.create({
            data: {
              id, actorType: OWNER_ROLE[actorKey], actorId: world.users[actorKey], toolName: "probe", status: "proposed",
              payload: {}, targetStudentId: targetKey ? world.users[targetKey] : null,
            },
          });
        for (const owner of OWNER_KEYS) {
          await op(`probe-${owner}-${suffix}`, owner, null);
          const ledger = OWNER_ROLE[owner] === "student" ? "student-actor" : "staff-untargeted";
          rows.push({ ...personRow(world, `probe-${owner}-${suffix}`, owner), ledger });
        }
        for (const target of ["studentIn", "studentOut"] as const) {
          await op(`probe-target-${target}-${suffix}`, "teacherOut", target);
          rows.push({ ...personRow(world, `probe-target-${target}-${suffix}`, target), ledger: "staff-targeted" });
        }
        return rows;
      },
      read: (tx, ids) => tx.sageOperation.findMany(byIds(ids)),
    },
  };
}
