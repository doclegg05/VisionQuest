import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import type { SubmitRequirementInput } from "@/lib/certification-progress";
import { mockRequest, mockStudentSession } from "@/lib/test-helpers";

const student = mockStudentSession();
const FILE_ID = "cm00000000000000000000001";
const REQUIREMENT_ID = "cm00000000000000000000002";
const item = { id: "item-1", studentId: student.id, title: "Certificate", type: "certification" };
const createItem = mock.fn(async () => item);
const tx = { portfolioItem: { create: createItem } };
const submitRequirement = mock.fn<(input: SubmitRequirementInput<unknown>) => Promise<unknown>>();

mock.module("@/lib/auth", { namedExports: { getSession: async () => student } });
mock.module("@/lib/db", {
  namedExports: {
    prisma: {
      fileUpload: { findFirst: async () => ({ id: FILE_ID }) },
      portfolioItem: { aggregate: async () => ({ _max: { sortOrder: 0 } }) },
    },
  },
});
mock.module("@/lib/certification-progress", { namedExports: { submitRequirement } });
mock.module("@/lib/progression/events", { namedExports: { awardEvent: async () => true } });
mock.module("@/lib/advising", { namedExports: { syncStudentAlerts: async () => undefined } });

let route: typeof import("./route");
before(async () => {
  route = await import("./route");
});

const post = () => route.POST(mockRequest("/api/portfolio", {
  method: "POST",
  body: { title: "Certificate", type: "certification", fileId: FILE_ID, certificationRequirementId: REQUIREMENT_ID },
}) as never);

describe("POST /api/portfolio with certification evidence", () => {
  beforeEach(() => {
    submitRequirement.mock.resetCalls();
    createItem.mock.resetCalls();
  });

  it("creates the item inside the requirement's own write", async () => {
    submitRequirement.mock.mockImplementation(async ({ alongside }) => ({
      ok: true, alongside: await alongside?.(tx as never),
    }));

    const res = await post();
    assert.equal(res.status, 200);
    assert.deepEqual((await res.json()).item, item);
    assert.equal(createItem.mock.callCount(), 1);
    const { studentId, requirementId, completed, fileId } = submitRequirement.mock.calls[0].arguments[0];
    assert.deepEqual(
      { studentId, requirementId, completed, fileId },
      { studentId: student.id, requirementId: REQUIREMENT_ID, completed: true, fileId: FILE_ID },
    );
  });

  for (const [refusal, status] of [
    [{ ok: false, reason: "requirement_not_found" }, 404],
    [{ ok: false, reason: "invalid", message: "Attach the file first." }, 400],
  ] as const) {
    it(`creates no item when the requirement is refused: ${refusal.reason}`, async () => {
      submitRequirement.mock.mockImplementation(async () => refusal);
      assert.equal((await post()).status, status);
      assert.equal(createItem.mock.callCount(), 0);
    });
  }
});
