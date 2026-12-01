/**
 * The SPOKES report's "Orientation complete" count (FS10). It counts students
 * whose VisionQuest orientation is approved. The row-level "Orientation
 * paperwork incomplete" reason still reads the SPOKES record's own paperwork
 * checklist, a different fact, and is not tested here.
 *
 * The real withTeacherAuth and scope helper run; only the session read and
 * the database are faked.
 */
import assert from "node:assert/strict";
import { before, describe, it, mock } from "node:test";
import { mockRequest, mockTeacherSession } from "@/lib/test-helpers";

const record = (id: string, orientationApprovedAt: Date | null) => ({
  id,
  firstName: "A",
  lastName: "Student",
  status: "enrolled",
  referralDate: null,
  enrolledAt: new Date("2026-11-01T00:00:00Z"),
  familySurveyOfferedAt: null,
  postSecondaryEnteredAt: null,
  student: { id: `stu-${id}`, studentId: `login-${id}`, displayName: "A Student", orientationApprovedAt },
  checklistProgress: [],
  moduleProgress: [],
  employmentFollowUps: [],
});

const recordsFindMany = mock.fn(async () => [
  record("r1", new Date("2026-12-01T12:00:00Z")),
  record("r2", null),
]);

mock.module("@/lib/auth", { namedExports: { getSession: async () => mockTeacherSession() } });
mock.module("@/lib/db", {
  namedExports: {
    prisma: {
      student: { findMany: async () => [{ id: "stu-r1" }, { id: "stu-r2" }] },
      spokesChecklistTemplate: { findMany: async () => [] },
      spokesModuleTemplate: { findMany: async () => [] },
      spokesRecord: { findMany: recordsFindMany },
    },
  },
});

let route: Awaited<typeof import("./route")>;
before(async () => {
  route = await import("./route");
});

describe("GET /api/teacher/reports/spokes: orientation", () => {
  it("counts a student as orientation complete only when their orientation is approved", async () => {
    const res = await route.GET(mockRequest("/api/teacher/reports/spokes"));
    assert.equal(res.status, 200);
    const body = (await res.json()) as { summary: { orientationComplete: number } };
    assert.equal(body.summary.orientationComplete, 1);
    const args = recordsFindMany.mock.calls[0]?.arguments[0] as unknown as {
      include: { student: { select: Record<string, boolean> } };
    };
    assert.equal(args.include.student.select.orientationApprovedAt, true);
  });
});
