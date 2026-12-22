import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";

// Runs the real status rules (certification-service, certifications) over an
// in-memory record. Only the database and the XP ledger are faked. A failed
// transaction puts the record back, the way Postgres would.

const STUDENT_ID = "stu-1";
const CERT_ID = "cert-1";
const FINISHED_AT = new Date("2026-11-01T12:00:00Z");

interface Template { id: string; label: string; certType: string; required: boolean; needsFile: boolean; needsVerify: boolean }
interface Requirement {
  id: string; templateId: string; certificationId: string; completed: boolean; completedAt: Date | null;
  fileId: string | null; verifiedBy: string | null; verifiedAt: Date | null; notes: string | null;
}
interface Certification {
  id: string; studentId: string; certType: string; status: string; completedAt: Date | null;
  verificationStatus: string | null; verifiedBy: string | null; verifiedAt: Date | null;
}
interface AwardInput { studentId: string; eventType: string; sourceType: string; sourceId: string; xp: number; rethrowOnFailure?: boolean }
interface ById { where: { id: string } }

let template: Template;
let requirement: Requirement;
let certification: Certification;
let writes: number;
const awardEvent = mock.fn<(input: AwardInput) => Promise<boolean>>();

const updateRequirement = async ({ data }: { data: Partial<Requirement> }) => {
  writes += 1;
  return Object.assign(requirement, data);
};
const updateCertification = async ({ data }: { data: Partial<Certification> }) => {
  writes += 1;
  Object.assign(certification, data);
  return { ...certification, requirements: [requirement] };
};
const prisma = {
  certTemplate: {
    // Templates exist only under their own certType, as in the database.
    findMany: async ({ where }: { where: { certType: string } }) =>
      where.certType === template.certType ? [template] : [],
  },
  certRequirement: {
    findFirst: async ({ where }: ById) =>
      where.id === requirement.id ? { ...requirement, certification: { ...certification }, template } : null,
    findMany: async () => [{ ...requirement }],
    update: updateRequirement,
  },
  certification: {
    findUnique: async () => ({ ...certification }),
    findUniqueOrThrow: async () => ({ ...certification, requirements: [requirement] }),
    update: updateCertification,
  },
  fileUpload: {
    findFirst: async ({ where }: { where: { id: string; studentId: string } }) =>
      where.id === "file-1" && where.studentId === STUDENT_ID ? { id: "file-1" } : null,
  },
  $transaction: async (work: (tx: unknown) => Promise<unknown>) => {
    const saved = { requirement: { ...requirement }, certification: { ...certification } };
    try {
      return await work({
        certRequirement: { update: updateRequirement },
        certification: { update: updateCertification },
      });
    } catch (error) {
      ({ requirement, certification } = saved);
      throw error;
    }
  },
};

mock.module("@/lib/db", { namedExports: { prisma } });
mock.module("@/lib/progression/events", { namedExports: { awardEvent } });
mock.module("@/lib/logger", {
  namedExports: { logger: { error: mock.fn(), warn: mock.fn(), info: mock.fn() } },
});

let progress: typeof import("./certification-progress");
before(async () => {
  progress = await import("./certification-progress");
});

const submit = (input: { completed?: boolean; fileId?: string | null; notes?: string; studentId?: string } = {}) =>
  progress.submitRequirement({ studentId: STUDENT_ID, requirementId: requirement.id, ...input });

function failAward() {
  awardEvent.mock.mockImplementation(async () => {
    throw new Error("ledger unavailable");
  });
}

beforeEach(() => {
  writes = 0;
  template = { id: "tpl-1", label: "Resume", certType: "ready-to-work", required: true, needsFile: false, needsVerify: false };
  requirement = {
    id: "req-1", templateId: "tpl-1", certificationId: CERT_ID, completed: false, completedAt: null,
    fileId: null, verifiedBy: null, verifiedAt: null, notes: null,
  };
  certification = {
    id: CERT_ID, studentId: STUDENT_ID, certType: "ready-to-work", status: "in_progress", completedAt: null,
    verificationStatus: "verified", verifiedBy: "tch-1", verifiedAt: FINISHED_AT,
  };
  awardEvent.mock.resetCalls();
  awardEvent.mock.mockImplementation(async () => true);
});

describe("submitRequirement", () => {
  it("completes the certification and awards it when nothing else is needed", async () => {
    const result = await submit({ completed: true });

    assert.deepEqual(result, {
      ok: true, label: "Resume", certCompleted: true, awaitingVerification: false, alongside: undefined,
    });
    assert.equal(certification.status, "completed");
    const { studentId, eventType, sourceType, sourceId, xp, rethrowOnFailure } = awardEvent.mock.calls[0].arguments[0];
    assert.deepEqual(
      { studentId, eventType, sourceType, sourceId, xp, rethrowOnFailure },
      { studentId: STUDENT_ID, eventType: "cert_earned", sourceType: "certification", sourceId: CERT_ID, xp: 100, rethrowOnFailure: true },
    );
  });

  it("marks the certification self-reported and clears an earlier sign-off", async () => {
    await submit({ completed: true });
    assert.equal(certification.verificationStatus, "self_reported");
    assert.equal(certification.verifiedBy, null);
    assert.equal(certification.verifiedAt, null);
  });

  it("waits for the instructor on an item that needs a sign-off", async () => {
    template.needsVerify = true;
    const result = await submit({ completed: true });
    assert.ok(result.ok);
    assert.equal(result.awaitingVerification, true);
    assert.equal(result.certCompleted, false);
    assert.equal(awardEvent.mock.callCount(), 0);
  });

  it("completes a certification filed under another catalog id", async () => {
    certification.certType = "another-catalog-id";
    const result = await submit({ completed: true });
    assert.ok(result.ok && result.certCompleted);
  });

  it("clears the item's sign-off when the student reopens it", async () => {
    Object.assign(requirement, { completed: true, completedAt: FINISHED_AT, verifiedBy: "tch-1", verifiedAt: FINISHED_AT });
    await submit({ completed: false });
    assert.equal(requirement.completedAt, null);
    assert.equal(requirement.verifiedBy, null);
    assert.equal(requirement.verifiedAt, null);
  });

  it("keeps the first finished date when a finished item is saved again", async () => {
    Object.assign(requirement, { completed: true, completedAt: FINISHED_AT });
    await submit({ completed: true });
    assert.equal(requirement.completedAt, FINISHED_AT);
  });

  it("changes only the notes when only notes are sent", async () => {
    await submit({ notes: "Practiced twice" });
    assert.equal(requirement.notes, "Practiced twice");
    assert.equal(requirement.completed, false);
    assert.equal(certification.verificationStatus, "verified");
  });

  it("refuses another student's item, an unknown file and a missing file, and writes nothing", async () => {
    template.needsFile = true;
    assert.deepEqual(await submit({ completed: true, studentId: "stu-2" }), { ok: false, reason: "requirement_not_found" });
    assert.deepEqual(await submit({ completed: true, fileId: "not-mine" }), { ok: false, reason: "file_not_found" });
    const missing = await submit({ completed: true });
    assert.ok(!missing.ok && missing.reason === "invalid");
    assert.equal(writes, 0);
  });

  it("throws a failed award, so the student's retry can put it right", async () => {
    failAward();
    await assert.rejects(submit({ completed: true }), /ledger unavailable/);

    awardEvent.mock.mockImplementation(async () => true);
    const retried = await submit({ completed: true });
    assert.ok(retried.ok && retried.certCompleted);
    assert.equal(awardEvent.mock.callCount(), 2);
  });
});

describe("submitRequirement with a write alongside", () => {
  const submitWith = <T>(alongside: () => Promise<T>) =>
    progress.submitRequirement({
      studentId: STUDENT_ID, requirementId: requirement.id, completed: true, fileId: "file-1", alongside,
    });

  it("returns what the write made, even when the award fails, so a retry cannot repeat it", async () => {
    failAward();
    const result = await submitWith(async () => "item-1");
    assert.ok(result.ok);
    assert.equal(result.alongside, "item-1");
    assert.equal(requirement.fileId, "file-1");
    assert.equal(certification.verificationStatus, "self_reported");
  });

  it("leaves the requirement alone when the write fails", async () => {
    await assert.rejects(submitWith(async () => {
      throw new Error("no item");
    }), /no item/);
    assert.equal(requirement.completed, false);
    assert.equal(awardEvent.mock.callCount(), 0);
  });
});
