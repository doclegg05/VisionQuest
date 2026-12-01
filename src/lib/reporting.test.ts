import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";

/**
 * getTeacherOutcomeReport: urgent alerts.
 *
 * Crisis alerts are written with severity "critical"
 * (src/lib/sage/crisis-detection.ts), one rank above "high". The report's
 * urgent count, its summary total, its attention-queue order and the alert
 * it names first must all treat a critical alert as the most urgent kind.
 */

interface AlertRow {
  id: string;
  severity: string;
  title: string;
}

let students: unknown[] = [];

function studentRow(id: string, displayName: string, alerts: AlertRow[], orientationApprovedAt: Date | null = null) {
  return {
    id,
    orientationApprovedAt,
    studentId: `S-${id}`,
    displayName,
    createdAt: new Date("2026-09-01T12:00:00.000Z"),
    alerts,
    conversations: [],
    goals: [],
    portfolioItems: [],
    files: [],
    orientationProgress: [],
    assignedTasks: [],
    appointments: [],
    applications: [],
    eventRegistrations: [],
    certifications: [],
    publicCredentialPage: null,
  };
}

mock.module("@/lib/db", {
  namedExports: {
    prisma: {
      orientationItem: { count: async () => 0 },
      student: { findMany: async () => students },
      application: { findMany: async () => [] },
      opportunity: { count: async () => 0 },
      careerEvent: { findMany: async () => [] },
    },
  },
});

let getTeacherOutcomeReport: typeof import("./reporting").getTeacherOutcomeReport;
let emptyTeacherOutcomeReport: typeof import("./reporting").emptyTeacherOutcomeReport;
before(async () => {
  ({ getTeacherOutcomeReport, emptyTeacherOutcomeReport } = await import("./reporting"));
});

const CRISIS: AlertRow = { id: "a-crisis", severity: "critical", title: "Wellbeing check-in needed" };
const HIGH: AlertRow = { id: "a-high", severity: "high", title: "Inactive for 14 days" };
const MEDIUM_1: AlertRow = { id: "a-med-1", severity: "medium", title: "Goal needs review" };
const MEDIUM_2: AlertRow = { id: "a-med-2", severity: "medium", title: "Overdue task" };

describe("getTeacherOutcomeReport urgent alerts", () => {
  beforeEach(() => {
    students = [
      studentRow("crisis", "Avery Crisis", [CRISIS]),
      studentRow("high", "Blake High", [HIGH]),
      studentRow("medium", "Casey Medium", [MEDIUM_1, MEDIUM_2]),
    ];
  });

  it("counts a critical alert as urgent for its student", async () => {
    const report = await getTeacherOutcomeReport();
    const crisis = report.attentionQueue.find((student) => student.id === "crisis");
    assert.equal(crisis?.highSeverityAlertCount, 1);
  });

  it("includes critical alerts in the summary's urgent total", async () => {
    const report = await getTeacherOutcomeReport();
    assert.equal(report.summary.highSeverityAlerts, 2);
  });

  it("names the most urgent open alert as the student's top alert", async () => {
    students = [studentRow("crisis", "Avery Crisis", [MEDIUM_1, CRISIS, HIGH])];
    const report = await getTeacherOutcomeReport();
    assert.equal(report.attentionQueue[0]?.topAlertTitle, CRISIS.title);
  });

  it("puts a student with a critical alert ahead of one with only medium alerts", async () => {
    const report = await getTeacherOutcomeReport();
    const order = report.attentionQueue.map((student) => student.id);
    assert.ok(
      order.indexOf("crisis") < order.indexOf("medium"),
      `expected crisis before medium, got ${order.join(", ")}`,
    );
  });
});

// FS10: "Orientation complete" in the grant report counts approved students
// only. A student with every step done and no approval is locked out of the
// rest of VisionQuest, so they do not count.
describe("getTeacherOutcomeReport orientation", () => {
  it("counts a student as orientation complete only when their orientation is approved", async () => {
    students = [
      studentRow("s1", "Approved", [], new Date("2026-12-01T12:00:00.000Z")),
      studentRow("s2", "Not approved", []),
    ];
    const report = await getTeacherOutcomeReport(["s1", "s2"]);
    const funnel = report.funnel.find((step: { label: string }) => step.label === "Orientation complete");
    assert.equal(funnel?.value, 1);
  });
});

describe("emptyTeacherOutcomeReport", () => {
  it("has the shape a real report over zero students and zero program rows has", async () => {
    students = [];
    assert.deepEqual(emptyTeacherOutcomeReport(), await getTeacherOutcomeReport());
  });

  it("still refuses an empty scope list rather than reporting program-wide", async () => {
    await assert.rejects(() => getTeacherOutcomeReport([]), /non-empty array or undefined/);
  });
});
