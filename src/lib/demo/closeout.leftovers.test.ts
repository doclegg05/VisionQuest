/**
 * What the demo closeout counts but does not delete, and the rows nothing else
 * would find (readiness H10): rows that point at an account or a class that
 * no longer exists, settings and notifications that still mention the demo,
 * files left in storage, and queued jobs that name a demo student.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SOFT_REFS, runDemoCloseout, type CloseoutOptions, type CloseoutOutcome, type CloseoutPreview } from "./closeout";
import { FAKE_MIGRATION, LOCAL, scene, type FakeDb, type Row } from "./closeout.fixtures";

const preview = (db: FakeDb, extra: Partial<CloseoutOptions> = {}): Promise<CloseoutOutcome> =>
  runDemoCloseout(db.client(), { apply: false, env: {}, local: LOCAL, ...extra });
const apply = (db: FakeDb, extra: Partial<CloseoutOptions> = {}): Promise<CloseoutOutcome> =>
  runDemoCloseout(db.client(), { apply: true, env: {}, local: LOCAL, expectAccounts: 2, ...extra });

async function countsOf(running: Promise<CloseoutOutcome>): Promise<CloseoutPreview> {
  const outcome = await running;
  if (outcome.kind === "unreadable") throw new Error("the run gave no counts");
  return outcome.preview;
}

interface Orphan {
  column: string;
  model: string;
  row: Row;
}

const GONE = "an-account-or-class-that-does-not-exist";
const ORPHANS: readonly Orphan[] = [
  { column: "SageMemory.subjectId", model: "SageMemory", row: { subjectType: "student", subjectId: GONE, kind: "semantic", content: "c", category: "other", sourceType: "manual", sourceHash: "h1" } },
  { column: "SageMemory.subjectId", model: "SageMemory", row: { subjectType: "class", subjectId: GONE, kind: "semantic", content: "c", category: "other", sourceType: "manual", sourceHash: "h2" } },
  { column: "AuditLog.actorId", model: "AuditLog", row: { actorId: GONE, action: "a", targetType: "system" } },
  { column: "AuditLog.targetId", model: "AuditLog", row: { action: "a", targetType: "student", targetId: GONE } },
  { column: "AuditLog.targetId", model: "AuditLog", row: { action: "a", targetType: "class", targetId: GONE } },
  { column: "SageOperation.actorId", model: "SageOperation", row: { id: "op-1", actorType: "teacher", actorId: GONE, toolName: "t", status: "executed", payload: {} } },
  { column: "SageOperation.targetStudentId", model: "SageOperation", row: { id: "op-2", actorType: "system", actorId: "system", targetStudentId: GONE, toolName: "t", status: "executed", payload: {} } },
  { column: "OutboundMessage.toId", model: "OutboundMessage", row: { channel: "sms", toKind: "student", toId: GONE, templateKey: "t", body: "b" } },
  { column: "FormAssignment.targetId", model: "FormAssignment", row: { templateId: "rl-FormTemplate", scope: "student", targetId: GONE } },
  { column: "FormAssignment.targetId", model: "FormAssignment", row: { templateId: "rl-FormTemplate", scope: "class", targetId: GONE } },
  { column: "GrantKpiSnapshot.classId", model: "GrantKpiSnapshot", row: { programYear: "2026", snapshotDate: new Date("2026-11-01"), classId: GONE, metrics: "{}", counts: "{}" } },
  { column: "SystemConfig.updatedBy", model: "SystemConfig", row: { key: "orphan-setting", value: "v", updatedBy: GONE } },
  { column: "LmsLink.createdBy", model: "LmsLink", row: { title: "t", url: "https://example.test", category: "general", createdBy: GONE } },
];

const NOT_ORPHANS: ReadonlyArray<{ name: string; model: string; row: Row }> = [
  { name: "a Sage operation the system ran", model: "SageOperation", row: { id: "op-system", actorType: "system", actorId: "system", toolName: "t", status: "executed", payload: {} } },
  { name: "a memory about the program", model: "SageMemory", row: { subjectType: "program", subjectId: "spokes", kind: "semantic", content: "c", category: "other", sourceType: "manual", sourceHash: "h3" } },
  { name: "a message to an employer contact", model: "OutboundMessage", row: { channel: "email", toKind: "employer_contact", toId: "rl-EmployerContact", templateKey: "t", body: "b" } },
  { name: "an audit row about an AI request", model: "AuditLog", row: { action: "a", targetType: "ai_request", targetId: "a-conversation-id" } },
  { name: "a setting last changed by the system", model: "SystemConfig", row: { key: "system-setting", value: "v", updatedBy: "system" } },
];

describe("demo closeout orphan counts", () => {
  it("reads 0 in a database where every id points at a row, and lists every column it looked at", async () => {
    const { db } = await scene();

    const { rowsPointingAtNothing } = await countsOf(preview(db));

    assert.equal(rowsPointingAtNothing.total, 0);
    assert.deepEqual(Object.values(rowsPointingAtNothing.byColumn).filter((count) => count !== 0), []);
    for (const column of ["SageMemory.subjectId", "AuditLog.actorId", "AuditLog.targetId", "SageOperation.actorId", "SageOperation.targetStudentId", "OutboundMessage.toId", "FormAssignment.targetId", "GrantKpiSnapshot.classId"]) {
      assert.equal(rowsPointingAtNothing.byColumn[column], 0, column);
    }
  });

  it("looks at every account and class column that has no foreign key, and at no column that has one", () => {
    const looked = [...new Set(SOFT_REFS.map((ref) => `${ref.model}.${ref.column}`))];

    assert.ok(looked.length >= 28, `only ${looked.length} columns`);
    for (const column of ["Certification.verifiedBy", "ConnectionEvent.actorId", "StaffInvite.invitedById", "SageSnippet.authorId", "JobScrapeRun.requestedById"]) assert.ok(looked.includes(column), column);
    for (const column of ["Goal.studentId", "CaseNote.authorId", "SpokesClass.createdById", "JobClassConfig.classId"]) assert.equal(looked.includes(column), false, column);
  });

  for (const [index, orphan] of ORPHANS.entries()) {
    it(`counts a row whose ${orphan.column} names nobody (${orphan.model} case ${index + 1})`, async () => {
      const { db } = await scene();
      db.insert(orphan.model, orphan.row);
      const before = db.snapshot();

      const { rowsPointingAtNothing } = await countsOf(preview(db));

      assert.equal(rowsPointingAtNothing.byColumn[orphan.column], 1);
      assert.equal(rowsPointingAtNothing.total, 1);
      assert.equal(db.snapshot(), before);
    });
  }

  for (const kept of NOT_ORPHANS) {
    it(`does not count ${kept.name}`, async () => {
      const { db } = await scene();
      db.insert(kept.model, kept.row);

      assert.equal((await countsOf(preview(db))).rowsPointingAtNothing.total, 0);
    });
  }

  it("finds a row written after the apply that names a deleted account or class", async () => {
    const { db, demo } = await scene();
    await apply(db);
    assert.equal((await countsOf(preview(db))).rowsPointingAtNothing.total, 0);

    db.insert("AuditLog", { actorId: demo.staffId, action: "demo.instructor.entry", targetType: "class", targetId: demo.classId });
    db.insert("SageMemory", { subjectType: "student", subjectId: demo.studentId, kind: "episodic", content: "c", category: "other", sourceType: "conversation", sourceHash: "late" });

    const { rowsPointingAtNothing } = await countsOf(preview(db));
    assert.equal(rowsPointingAtNothing.total, 3);
    assert.deepEqual([rowsPointingAtNothing.byColumn["AuditLog.actorId"], rowsPointingAtNothing.byColumn["AuditLog.targetId"], rowsPointingAtNothing.byColumn["SageMemory.subjectId"]], [1, 1, 1]);
  });

  it("is a count and not a refusal: an older orphan does not stop the apply", async () => {
    const { db } = await scene();
    db.insert("AuditLog", { actorId: GONE, action: "a", targetType: "system" });

    const outcome = await apply(db);

    assert.equal(outcome.kind, "applied");
  });
});

describe("demo closeout rows left behind", () => {
  it("reads 0 for each in a scene that has none", async () => {
    const { db } = await scene();

    const counts = await countsOf(preview(db));

    assert.deepEqual(counts.leftBehind, { settingsNamingDemoClass: 0, staffNotificationsNamingDemoStudents: 0, opportunitiesFromDemoJobLeads: 0 });
    assert.equal(counts.auditRowsToDeleteByUnmarkedActors, 0);
  });

  it("counts a program setting that holds the demo class id, and leaves it as it is", async () => {
    const { db, demo, real } = await scene();
    db.insert("SystemConfig", { id: "setting-pilot", key: "connect_enabled_classes", value: JSON.stringify([real.classId, demo.classId]) });
    db.insert("SystemConfig", { id: "setting-other", key: "sms_nudges_enabled_classes", value: JSON.stringify([real.classId]) });

    const counts = await countsOf(apply(db));

    assert.equal(counts.leftBehind.settingsNamingDemoClass, 1);
    assert.equal(db.rows("SystemConfig").find((row) => row.id === "setting-pilot")?.value, JSON.stringify([real.classId, demo.classId]));
  });

  it("counts a notification to unmarked staff that names a demo student, and no other notification", async () => {
    const { db, demo, real } = await scene();
    const name = String(db.rows("Student").find((row) => row.id === demo.studentId)?.displayName);
    const note = (id: string, studentId: string, body: string) => db.insert("Notification", { id, studentId, type: "wellbeing", title: "Wellbeing check-in needed", body });
    note("note-staff-demo", real.staffId, `${name} may need support. Please check in with them directly.`);
    note("note-staff-title", real.staffId, "No name in the body.");
    db.insert("Notification", { id: "note-title", studentId: real.staffId, type: "nudge", title: `Follow up with ${name}` });
    note("note-staff-other", real.staffId, "rl- student Name may need support.");
    note("note-student", real.studentId, `${name} sent you a message.`);
    note("note-demo-staff", demo.staffId, `${name} may need support.`);

    const counts = await countsOf(apply(db));

    assert.equal(counts.leftBehind.staffNotificationsNamingDemoStudents, 2);
    assert.deepEqual(db.rows("Notification").filter((row) => String(row.id).startsWith("note-")).map((row) => row.id).sort(),
      ["note-staff-demo", "note-staff-other", "note-staff-title", "note-student", "note-title"]);
  });

  it("counts an opportunity copied from a demo class job lead, and keeps it", async () => {
    const { db } = await scene();
    db.insert("Opportunity", { id: "mirror", title: "t", company: "c", sourceJobLeadId: "dm-JobLead" });
    db.insert("Opportunity", { id: "mirror-real", title: "t", company: "c", sourceJobLeadId: "rl-JobLead" });

    const counts = await countsOf(apply(db));

    assert.equal(counts.leftBehind.opportunitiesFromDemoJobLeads, 1);
    assert.equal(db.rows("Opportunity").filter((row) => row.id === "mirror").length, 1);
  });

  it("counts the files and the storage folders of the marked accounts, as numbers only", async () => {
    const { db, demo, real } = await scene();
    const upload = (studentId: string, storageKey: string) => db.insert("FileUpload", { studentId, filename: "f.pdf", mimeType: "application/pdf", sizeBytes: 1, storageKey });
    upload(demo.studentId, `${demo.studentId}/one.pdf`);
    upload(demo.studentId, `${demo.studentId}/two.pdf`);
    upload(demo.staffId, `${demo.staffId}/three.pdf`);
    upload(real.studentId, `${real.studentId}/four.pdf`);

    const counts = await countsOf(preview(db));

    assert.equal(counts.uploadedFilesLeftInStorage, 4);
    assert.equal(counts.storageFoldersLeftInStorage, 3);
  });

  it("counts the audit rows it deletes whose actor is not a demo account", async () => {
    const { db, demo, real } = await scene();
    db.insert("AuditLog", { actorId: real.staffId, actorRole: "teacher", action: "teacher.student.view.student_detail", targetType: "student", targetId: demo.studentId });
    db.insert("AuditLog", { actorId: real.staffId, actorRole: "teacher", action: "teacher.class.view", targetType: "class", targetId: demo.classId });
    db.insert("AuditLog", { actorId: real.staffId, actorRole: "teacher", action: "teacher.student.view.student_detail", targetType: "student", targetId: real.studentId });

    assert.equal((await countsOf(preview(db))).auditRowsToDeleteByUnmarkedActors, 2);
  });
});

describe("demo closeout and queued jobs", () => {
  const job = (db: FakeDb, id: string, payload: string, status = "pending") => db.insert("BackgroundJob", { id, type: "sage_briefing", payload, status });

  it("deletes every job whose payload names a demo student, whatever its status, and no other job", async () => {
    const { db, demo, real } = await scene();
    job(db, "job-demo-pending", JSON.stringify({ studentId: demo.studentId }));
    job(db, "job-demo-failed", JSON.stringify({ studentId: demo.staffId, attempt: 3 }), "failed");
    job(db, "job-real", JSON.stringify({ studentId: real.studentId }));
    job(db, "job-no-student", JSON.stringify({ wagerId: "w" }));
    job(db, "job-nested", JSON.stringify({ meta: { studentId: demo.studentId } }));
    job(db, "job-list", JSON.stringify([demo.studentId]));
    job(db, "job-text", "not json at all");

    const counts = await countsOf(apply(db));

    assert.equal(counts.rowsToDelete.BackgroundJob, 4);
    assert.deepEqual(db.rows("BackgroundJob").map((row) => row.id).filter((id) => String(id).startsWith("job-")).sort(),
      ["job-list", "job-nested", "job-no-student", "job-real", "job-text"]);
    assert.equal(db.rows("BackgroundJob").filter((row) => String(row.payload).includes(demo.studentId) && !String(row.id).startsWith("job-")).length, 0);
  });

  it("passes the ids to the database as values, never inside the statement", async () => {
    const { db, demo } = await scene();

    await preview(db);
    const statement = db.statementLog[0].find((sql) => sql.includes('"BackgroundJob"')) ?? "";

    assert.match(statement, /payload::jsonb->>'studentId'/);
    assert.equal(statement.includes(demo.studentId), false);
    assert.equal(db.statementLog.flat().join("\n").includes("dm-"), false);
  });

  it("finds the same jobs when the ids are sent one at a time", async () => {
    const { db } = await scene();

    assert.equal((await countsOf(preview(db, { chunkSize: 1 }))).rowsToDelete.BackgroundJob, (await countsOf(preview(db))).rowsToDelete.BackgroundJob);
  });
});

describe("demo closeout audit entry", () => {
  it("records the counts by model, the files left in storage, the migration and the audit rows by other actors", async () => {
    const { db, demo, real } = await scene();
    db.insert("AuditLog", { actorId: real.staffId, actorRole: "teacher", action: "teacher.student.view.student_detail", targetType: "student", targetId: demo.studentId });

    const outcome = await apply(db);

    assert.equal(outcome.kind, "applied");
    const [entry, ...others] = db.rows("AuditLog").filter((row) => row.action === "demo.closeout");
    const deleted = outcome.kind === "applied" ? outcome.deleted : {};
    assert.equal(others.length, 0);
    assert.equal(entry.actorId, null);
    assert.equal(entry.targetId, null);
    assert.deepEqual(JSON.parse(String(entry.metadata)), {
      accounts: 2, classes: 1, jobs: 2,
      rows: Object.values(deleted).reduce((sum, count) => sum + count, 0),
      byModel: deleted,
      filesLeftInStorage: 1, storageFoldersLeftInStorage: 1,
      newestMigration: FAKE_MIGRATION,
      auditRowsByUnmarkedActors: 1,
    });
    assert.doesNotMatch(String(entry.metadata), /dm-|rl-/);
  });
});
