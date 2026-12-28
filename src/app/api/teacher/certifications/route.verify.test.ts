import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { mockRequest, mockTeacherSession } from "@/lib/test-helpers";

// Every seeded Ready to Work item needs an instructor's sign-off, so the
// instructor's click is normally the write that completes a certification.
// The status rules are real here; only the database and the ledger are faked.

const teacher = mockTeacherSession();
const STUDENT_ID = "cm00000000000000000000009";
const REQUIREMENT_ID = "cm00000000000000000000003";
const CERTIFICATION_ID = "cert-1";
const TEMPLATE = {
  id: "tmpl-1", label: "Mock interview", certType: "ready-to-work", required: true, needsFile: false, needsVerify: true,
};

interface AwardInput { studentId: string; eventType: string; sourceId: string; xp: number }

let requirement: Record<string, unknown>;
let certification: Record<string, unknown>;
const awardEvent = mock.fn<(input: AwardInput) => Promise<boolean>>();
const logAuditEvent = mock.fn(async () => undefined);
const syncStudentAlerts = mock.fn(async () => undefined);
const assertStaffCanManageStudent = mock.fn(async () => undefined);

const requirementRow = () => ({ ...requirement, certification: { ...certification }, template: TEMPLATE });
const certificationRow = () => ({ ...certification, requirements: [{ ...requirement }] });
type Write = { data: Record<string, unknown> };

const prisma = {
  certTemplate: { findMany: async () => [TEMPLATE] },
  certRequirement: {
    findUnique: async () => requirementRow(),
    findMany: async () => [{ ...requirement }],
    update: async ({ data }: Write) => Object.assign(requirement, data),
  },
  certification: {
    findUnique: async () => certificationRow(),
    findUniqueOrThrow: async () => certificationRow(),
    update: async ({ data }: Write) => {
      Object.assign(certification, data);
      return certificationRow();
    },
  },
};

mock.module("@/lib/auth", { namedExports: { getSession: async () => teacher } });
mock.module("@/lib/db", { namedExports: { prisma, prismaAdmin: prisma } });
mock.module("@/lib/classroom", {
  namedExports: { assertStaffCanManageStudent, listManagedStudentIds: async () => [STUDENT_ID] },
});
mock.module("@/lib/audit", { namedExports: { logAuditEvent } });
mock.module("@/lib/advising", { namedExports: { syncStudentAlerts } });
mock.module("@/lib/progression/events", { namedExports: { awardEvent } });
mock.module("@/lib/sage/memory/operation-memory", {
  namedExports: { recordCertVerificationMemory: async () => undefined },
});

let route: typeof import("./route");
before(async () => {
  route = await import("./route");
});

const verify = (verified: boolean) =>
  route.PUT(mockRequest("/api/teacher/certifications", {
    method: "PUT",
    body: { requirementId: REQUIREMENT_ID, verified },
  }) as never);

describe("PUT /api/teacher/certifications — verifying a requirement", () => {
  beforeEach(() => {
    requirement = {
      id: REQUIREMENT_ID, templateId: TEMPLATE.id, certificationId: CERTIFICATION_ID,
      completed: true, completedAt: new Date("2026-12-01T12:00:00Z"), fileId: null, verifiedBy: null, verifiedAt: null,
    };
    certification = {
      id: CERTIFICATION_ID, studentId: STUDENT_ID, certType: "ready-to-work", status: "in_progress", completedAt: null,
    };
    for (const fn of [awardEvent, logAuditEvent, syncStudentAlerts, assertStaffCanManageStudent]) fn.mock.resetCalls();
    awardEvent.mock.mockImplementation(async () => true);
    assertStaffCanManageStudent.mock.mockImplementation(async () => undefined);
  });

  it("awards the student the earned certification when the sign-off completes it", async () => {
    const res = await verify(true);

    assert.equal(res.status, 200);
    assert.equal(certification.status, "completed");
    assert.equal(awardEvent.mock.callCount(), 1);
    const award = awardEvent.mock.calls[0].arguments[0];
    assert.equal(award.studentId, STUDENT_ID);
    assert.equal(award.eventType, "cert_earned");
    assert.equal(award.sourceId, CERTIFICATION_ID);
    assert.equal(award.xp, 100);
  });

  it("awards nothing when the sign-off is removed", async () => {
    requirement.verifiedBy = teacher.id;
    certification.status = "completed";
    certification.completedAt = new Date();

    assert.equal((await verify(false)).status, 200);
    assert.equal(certification.status, "in_progress");
    assert.equal(requirement.verifiedBy, null);
    assert.equal(awardEvent.mock.callCount(), 0);
  });

  it("still audits the saved sign-off and refreshes alerts when the award fails", async () => {
    awardEvent.mock.mockImplementation(async () => {
      throw new Error("ledger unavailable");
    });

    assert.equal((await verify(true)).status, 200);
    assert.equal(requirement.verifiedBy, teacher.id);
    assert.equal(logAuditEvent.mock.callCount(), 1);
    assert.equal(syncStudentAlerts.mock.callCount(), 1);
  });

  it("writes nothing for a student the instructor does not manage", async () => {
    assertStaffCanManageStudent.mock.mockImplementation(async () => {
      throw Object.assign(new Error("Forbidden"), { statusCode: 403 });
    });

    assert.notEqual((await verify(true)).status, 200);
    assert.equal(requirement.verifiedBy, null);
    assert.equal(awardEvent.mock.callCount(), 0);
  });
});
