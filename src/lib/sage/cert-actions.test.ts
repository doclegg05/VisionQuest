/* eslint-disable @typescript-eslint/no-explicit-any -- mock scaffolding must accept many signatures */
import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { READY_TO_WORK_FAMILY_CERT_TYPES } from "@/lib/certifications";

// The write rules (self-reported stamp, status, award) are proven in
// src/lib/certification-progress.test.ts. This file covers what the Sage
// wrapper adds: plain-word refusals, the alert sync, and the read-only lookup.

const mockSubmit = mock.fn() as any;
const mockRecompute = mock.fn() as any;
const mockSyncAlerts = mock.fn(async () => undefined) as any;
const mockTemplateFindMany = mock.fn(async () => []) as any;
const mockCertificationFindFirst = mock.fn(async () => null) as any;
const mockCertificationCreate = mock.fn(async () => ({})) as any;

mock.module("@/lib/db", {
  namedExports: {
    prisma: {
      certification: { findFirst: mockCertificationFindFirst, create: mockCertificationCreate },
      certTemplate: { findMany: mockTemplateFindMany },
    },
  },
});
mock.module("@/lib/advising", { namedExports: { syncStudentAlerts: mockSyncAlerts } });
mock.module("@/lib/certification-progress", { namedExports: { submitRequirement: mockSubmit } });
mock.module("@/lib/certification-service", { namedExports: { recomputeCertificationStatus: mockRecompute } });

let certActions: typeof import("./cert-actions");

before(async () => {
  certActions = await import("./cert-actions");
});

const STUDENT_ID = "stu-1";
const REQUIREMENT_ID = "req-1";
const CERTIFICATION_ID = "cert-1";

describe("markRequirementComplete", () => {
  beforeEach(() => {
    mockSubmit.mock.resetCalls();
    mockSyncAlerts.mock.resetCalls();
  });

  const mark = () => certActions.markRequirementComplete({ studentId: STUDENT_ID, requirementId: REQUIREMENT_ID });

  it("submits the item as completed, then refreshes the student's alerts", async () => {
    mockSubmit.mock.mockImplementation(async () => ({
      ok: true, label: "Resume draft", certCompleted: false, awaitingVerification: true, alongside: undefined,
    }));

    assert.deepEqual(await mark(), {
      ok: true, label: "Resume draft", certCompleted: false, awaitingVerification: true,
    });
    assert.deepEqual(mockSubmit.mock.calls[0].arguments[0], {
      studentId: STUDENT_ID, requirementId: REQUIREMENT_ID, completed: true,
    });
    assert.deepEqual(mockSyncAlerts.mock.calls[0].arguments, [STUDENT_ID]);
  });

  for (const [refusal, reason] of [
    [{ ok: false, reason: "requirement_not_found" }, "That certification item wasn't found on your account."],
    [{ ok: false, reason: "file_not_found" }, "That attached file wasn't found on your account."],
    [{ ok: false, reason: "invalid", message: "Attach the file first." }, "Attach the file first."],
  ] as const) {
    it(`explains a refusal in plain words: ${refusal.reason}`, async () => {
      mockSubmit.mock.mockImplementation(async () => refusal);
      assert.deepEqual(await mark(), { ok: false, reason });
      assert.equal(mockSyncAlerts.mock.callCount(), 0);
    });
  }
});

// SAGE-03 / VQ-R-009: lookup_cert_progress is a read-tier tool. Its helper
// must never create the Certification row or award the cert_started XP;
// that happens when the student opens the Certifications page.
describe("lookupCertProgress (read-only)", () => {
  const templates = [
    { id: "tpl-1", label: "Resume draft", required: true, needsFile: false, needsVerify: true, sortOrder: 1 },
    { id: "tpl-2", label: "Mock interview", required: false, needsFile: false, needsVerify: false, sortOrder: 2 },
  ];

  beforeEach(() => {
    mockSubmit.mock.resetCalls();
    mockTemplateFindMany.mock.resetCalls();
    mockCertificationFindFirst.mock.resetCalls();
    mockCertificationCreate.mock.resetCalls();
    mockRecompute.mock.resetCalls();
    mockTemplateFindMany.mock.mockImplementation(async () => templates);
  });

  it("returns a not-started view without creating a row or awarding XP when no certification exists", async () => {
    mockCertificationFindFirst.mock.mockImplementation(async () => null);

    const progress = await certActions.lookupCertProgress(STUDENT_ID);

    assert.ok(progress, "templates exist, so a view is returned");
    assert.equal(progress.started, false);
    assert.equal(progress.total, 1, "only required templates count");
    assert.deepEqual(
      progress.requirements.map((r) => r.label),
      ["Resume draft", "Mock interview"],
    );
    assert.equal(mockCertificationCreate.mock.callCount(), 0);
    assert.equal(mockSubmit.mock.callCount(), 0);
    assert.equal(mockRecompute.mock.callCount(), 0);
  });

  it("returns the existing row's progress unchanged, still without creating or awarding", async () => {
    const cert = {
      id: CERTIFICATION_ID,
      certType: "ready-to-work",
      status: "in_progress",
      requirements: [
        { id: REQUIREMENT_ID, templateId: "tpl-1", completed: true, fileId: null, verifiedBy: null },
        { id: "req-2", templateId: "tpl-2", completed: false, fileId: null, verifiedBy: null },
      ],
    };
    mockCertificationFindFirst.mock.mockImplementation(async () => cert);
    mockRecompute.mock.mockImplementation(async () => cert);

    const progress = await certActions.lookupCertProgress(STUDENT_ID);

    assert.deepEqual(mockCertificationFindFirst.mock.calls[0].arguments[0].where, {
      studentId: STUDENT_ID,
      certType: { in: [...READY_TO_WORK_FAMILY_CERT_TYPES] },
    });
    assert.ok(progress);
    assert.equal(progress.started, true);
    if (progress.started) {
      assert.equal(progress.certificationId, CERTIFICATION_ID);
      assert.equal(progress.status, "in_progress");
      assert.equal(progress.done, 1);
      assert.equal(progress.total, 1);
      const resume = progress.requirements.find((r) => r.label === "Resume draft");
      assert.equal(resume?.requirementId, REQUIREMENT_ID);
      assert.equal(resume?.completed, true);
      assert.equal(resume?.awaitingVerification, true);
    }
    assert.equal(mockCertificationCreate.mock.callCount(), 0);
    assert.equal(mockSubmit.mock.callCount(), 0);
  });

  it("returns null when no templates are seeded", async () => {
    mockTemplateFindMany.mock.mockImplementation(async () => []);

    assert.equal(await certActions.lookupCertProgress(STUDENT_ID), null);
    assert.equal(mockCertificationFindFirst.mock.callCount(), 0);
    assert.equal(mockCertificationCreate.mock.callCount(), 0);
  });
});
