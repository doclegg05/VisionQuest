import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { createStudentAlertStore, makePreloadedReadiness, STUDENT_ID } from "@/lib/student-alerts.test-support";

// readSupport shows the alert count and also feeds it to the next step. The
// two used to count the same rows separately, one query each.

const alertStore = createStudentAlertStore();
let visibleAlertCounts = 0;

mock.module("@/lib/db", {
  exports: {
    prisma: {
      careerDiscovery: { findUnique: async () => null },
      goal: { count: async () => 0 },
      message: { count: async () => 0 },
      studentSavedJob: { count: async () => 0 },
      application: { count: async () => 0 },
      studentTask: { count: async () => 0 },
      appointment: { findFirst: async () => null },
      orientationItem: { findMany: async () => [] },
      studentAlert: {
        ...alertStore,
        count: async (args: Parameters<typeof alertStore.count>[0]) => {
          // The jobs-ready count asks for one type; the visible count asks for the whole allowlist.
          if ((args.where.type?.in?.length ?? 0) > 1) visibleAlertCounts += 1;
          return alertStore.count(args);
        },
      },
    },
  },
});

let readSupport: typeof import("./support").readSupport;
before(async () => { ({ readSupport } = await import("./support")); });
beforeEach(() => { visibleAlertCounts = 0; });

describe("readSupport", () => {
  it("counts the student's visible alerts once and uses that for the card and the next step", async () => {
    const support = await readSupport(STUDENT_ID, makePreloadedReadiness());

    assert.equal(visibleAlertCounts, 1);
    assert.equal(support.alertCount, 1);
    assert.equal(support.nextStep.steps.find((step) => step.key === "followUp")?.status, "blocked");
  });

  it("does not count them at all when the caller hands the count in", async () => {
    const support = await readSupport(STUDENT_ID, makePreloadedReadiness(), { openAlertCount: async () => 0 });

    assert.equal(visibleAlertCounts, 0);
    assert.equal(support.alertCount, 0);
    assert.notEqual(support.nextStep.steps.find((step) => step.key === "followUp")?.status, "blocked");
  });
});
