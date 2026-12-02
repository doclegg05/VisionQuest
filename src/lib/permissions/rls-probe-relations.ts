/**
 * Database probes for the RLS shapes with conditions of their own, and the
 * full probe set (RH1).
 *
 * Unique keys checked against prisma/schema.prisma and the migrations:
 *   Appointment (advisorId, startsAt) where status is scheduled  rows are "completed"
 *   Connection (studentId, jobLeadId)  seeded rows use lead A or B; inserts use the
 *     insert lead and are removed at once; employerTokenHash and applicationId stay null
 *   SpokesRecord.studentId  one record per owner, plus one unlinked
 *   SpokesChecklistProgress (recordId, templateId)  one per record
 *   SageOperation.id has no default  suffixed per row
 *   JobLead, SpokesChecklistTemplate, AdvisorAvailability  no unique key
 */
import { OWNER_KEYS, OWNER_ROLE, PROBE_TEXT, personRow, type OwnerKey, type ProbeRow } from "./rls-probes";
import { CORE_PROBES } from "./rls-probe-tables";
import { HORIZON, byIds, probeTitle, type Probe, type ProbeContext } from "./rls-probe-types";
import type { RlsShapeName } from "./rls-model";

async function seedAppointments({ db, world, extras }: ProbeContext): Promise<ProbeRow[]> {
  // Every owner's row names the outside instructor as advisor; one extra row
  // names the inside instructor as advisor of the outside student.
  let minute = 0;
  const create = (studentId: string, advisorId: string) =>
    db.appointment.create({
      data: { studentId, advisorId, title: PROBE_TEXT, startsAt: new Date(HORIZON.getTime() + 60_000 * minute++), endsAt: HORIZON, status: "completed" },
    });
  const rows: ProbeRow[] = [];
  for (const owner of OWNER_KEYS) {
    const { id } = await create(world.users[owner], extras.advisorId);
    rows.push({ ...personRow(world, id, owner), advisorId: extras.advisorId });
  }
  const advised = await create(world.users.studentOut, world.users.teacher);
  rows.push({ ...personRow(world, advised.id, "studentOut"), advisorId: world.users.teacher });
  return rows;
}

async function seedConnections({ db, world, suffix, extras }: ProbeContext): Promise<ProbeRow[]> {
  // Each owner on lead A as "proposed"; the inside student also on lead B as "hired".
  const lead = async (name: string) =>
    (await db.jobLead.create({ data: { employerId: extras.employerId, employerName: probeTitle(suffix), title: `${name} ${suffix}`, location: "x", source: "probe" } })).id;
  const leadA = await lead("A");
  const leadB = await lead("B");
  const connect = (owner: OwnerKey, jobLeadId: string, status: string) =>
    db.connection.create({
      data: { studentId: world.users[owner], jobLeadId, employerId: extras.employerId, proposedById: world.users.admin, status },
    });
  const rows: ProbeRow[] = [];
  for (const owner of OWNER_KEYS) {
    rows.push({ ...personRow(world, (await connect(owner, leadA, "proposed")).id, owner), status: "proposed" });
  }
  rows.push({ ...personRow(world, (await connect("studentIn", leadB, "hired")).id, "studentIn"), status: "hired" });
  return rows;
}

async function seedSpokesChildren({ db, world, suffix }: ProbeContext): Promise<ProbeRow[]> {
  // One SPOKES record per owner and one unlinked record, each with one checklist row.
  const template = await db.spokesChecklistTemplate.create({ data: { label: probeTitle(suffix), category: "probe" } });
  const progress = async (studentId: string | null) => {
    const record = await db.spokesRecord.create({ data: { firstName: PROBE_TEXT, lastName: suffix, studentId } });
    return (await db.spokesChecklistProgress.create({ data: { recordId: record.id, templateId: template.id } })).id;
  };
  const rows: ProbeRow[] = [];
  for (const owner of OWNER_KEYS) rows.push(personRow(world, await progress(world.users[owner]), owner));
  const unlinked = await progress(null);
  rows.push({
    ...personRow(world, unlinked, "studentIn"),
    subjectRole: "",
    resource: { shape: "person", type: "studentWork", subjectId: "", classIds: [], regionIds: [] },
  });
  return rows;
}

async function seedLedger({ db, world, suffix }: ProbeContext): Promise<ProbeRow[]> {
  // Each owner acts once with no target; the outside instructor also acts on each student.
  const op = (id: string, actorKey: OwnerKey, targetKey: OwnerKey | null) =>
    db.sageOperation.create({
      data: {
        id, actorType: OWNER_ROLE[actorKey], actorId: world.users[actorKey], toolName: "probe", status: "proposed",
        payload: {}, targetStudentId: targetKey ? world.users[targetKey] : null,
      },
    });
  const rows: ProbeRow[] = [];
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
}

async function seedAvailability({ db, world }: ProbeContext): Promise<ProbeRow[]> {
  // Each owner has an inactive slot of their own; the outside instructor also has an active one.
  const slot = (advisorId: string, active: boolean) => db.advisorAvailability.create({ data: availabilityData(advisorId, active) });
  const rows: ProbeRow[] = [];
  for (const owner of OWNER_KEYS) {
    rows.push({ ...personRow(world, (await slot(world.users[owner], false)).id, owner), status: "inactive" });
  }
  rows.push({ ...personRow(world, (await slot(world.users.teacherOut, true)).id, "teacherOut"), status: "active" });
  return rows;
}

const availabilityData = (advisorId: string, active: boolean) =>
  ({ advisorId, weekday: 1, startMinutes: 540, endMinutes: 600, active, locationLabel: PROBE_TEXT }) as const;

const availability: Probe = {
  seed: seedAvailability,
  read: (tx, ids) => tx.advisorAvailability.findMany(byIds(ids)),
  update: (tx, id) => tx.advisorAvailability.updateMany({ where: { id }, data: { locationLabel: PROBE_TEXT } }),
  insert: (tx, _ctx, advisorId) => tx.advisorAvailability.createMany({ data: [availabilityData(advisorId, false)] }),
  seedOne: ({ db }, advisorId) => db.advisorAvailability.create({ data: availabilityData(advisorId, false) }),
  remove: (tx, id) => tx.advisorAvailability.deleteMany({ where: { id } }),
  rowFor: ({ world }, owner) => ({ ...personRow(world, "new", owner), status: "inactive" }),
};

const appointmentData = (studentId: string, advisorId: string) =>
  ({ studentId, advisorId, title: PROBE_TEXT, startsAt: HORIZON, endsAt: HORIZON, status: "completed" }) as const;

const appointment: Probe = {
  seed: seedAppointments,
  read: (tx, ids) => tx.appointment.findMany(byIds(ids)),
  update: (tx, id) => tx.appointment.updateMany({ where: { id }, data: { notes: PROBE_TEXT } }),
  insert: (tx, ctx, studentId) => tx.appointment.createMany({ data: [appointmentData(studentId, ctx.extras.advisorId)] }),
  seedOne: ({ db, extras }, studentId) => db.appointment.create({ data: appointmentData(studentId, extras.advisorId) }),
  remove: (tx, id) => tx.appointment.deleteMany({ where: { id } }),
  rowFor: ({ world, extras }, owner) => ({ ...personRow(world, "new", owner), advisorId: extras.advisorId }),
};

const connection: Probe = {
  seed: seedConnections,
  read: (tx, ids) => tx.connection.findMany(byIds(ids)),
  update: (tx, id) => tx.connection.updateMany({ where: { id }, data: { status: "withdrawn" } }),
  // Each update case withdraws rows; put every seeded status back so the next case sees the seed.
  resetAfterUpdate: async ({ db }, rows) => {
    for (const row of rows) {
      if (row.status) await db.connection.update({ where: { id: row.id }, data: { status: row.status } });
    }
  },
  insertVariants: ["proposed", "not-proposed"],
  insert: (tx, ctx, studentId, actorId, variant) =>
    tx.connection.createMany({
      data: [{
        studentId, jobLeadId: ctx.extras.jobLeadInsert, employerId: ctx.extras.employerId, proposedById: actorId,
        status: variant === "not-proposed" ? "interested" : "proposed",
      }],
    }),
  cleanInsert: ({ db, extras }, studentId) => db.connection.deleteMany({ where: { studentId, jobLeadId: extras.jobLeadInsert } }),
  rowFor: ({ world }, owner, variant) => ({ ...personRow(world, "new", owner), status: variant === "not-proposed" ? "interested" : "proposed" }),
};

export const PROBES: { readonly [S in RlsShapeName]: Probe } = {
  ...CORE_PROBES,
  appointment,
  connection,
  spokesChild: { seed: seedSpokesChildren, read: (tx, ids) => tx.spokesChecklistProgress.findMany(byIds(ids)) },
  sageOperation: { seed: seedLedger, read: (tx, ids) => tx.sageOperation.findMany(byIds(ids)) },
  advisorAvailability: availability,
};

