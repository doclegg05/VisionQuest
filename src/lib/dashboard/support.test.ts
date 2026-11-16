import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { createStudentAlertStore, makePreloadedReadiness, STUDENT_ID, WELLBEING_ONLY_STUDENT_ID } from "@/lib/student-alerts.test-support";

// readSupport shows the alert count and also feeds it to the next step, which
// asks about one alert type as well. The three used to be three counts over
// the same rows. They are one read now, and still the allowlisted rows only.

const alertStore = createStudentAlertStore();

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
      studentAlert: alertStore,
    },
  },
});

let readSupport: typeof import("./support").readSupport;
before(async () => { ({ readSupport } = await import("./support")); });
beforeEach(() => {
  alertStore.findMany.mock.resetCalls();
  alertStore.count.mock.resetCalls();
});

const alertReads = () => alertStore.findMany.mock.callCount() + alertStore.count.mock.callCount();
const followUp = (support: Awaited<ReturnType<typeof readSupport>>) =>
  support.nextStep.steps.find((step) => step.key === "followUp")?.status;

describe("readSupport", () => {
  it("reads the student's visible alerts once, for the card and for the next step", async () => {
    const support = await readSupport(STUDENT_ID, makePreloadedReadiness());

    assert.equal(alertReads(), 1);
    assert.equal(support.alertCount, 1);
    assert.equal(followUp(support), "blocked");
  });

  it("still keeps the staff wellbeing card out of the count and off the next step", async () => {
    const support = await readSupport(WELLBEING_ONLY_STUDENT_ID, makePreloadedReadiness());

    assert.equal(support.alertCount, 0);
    assert.notEqual(followUp(support), "blocked");
  });

  it("does not read them at all when the caller hands both counts in", async () => {
    const support = await readSupport(STUDENT_ID, makePreloadedReadiness(), {
      openAlertCount: async () => 0,
      jobsReadyAlertCount: async () => 0,
    });

    assert.equal(alertReads(), 0);
    assert.equal(support.alertCount, 0);
    assert.notEqual(followUp(support), "blocked");
  });

  it("uses the next orientation items the caller hands in", async () => {
    const support = await readSupport(STUDENT_ID, makePreloadedReadiness(), {
      nextOrientationItems: async () => [{ id: "item-9", label: "Tour the lab" }],
    });

    assert.deepEqual(support.orientationItems, [{ id: "item-9", label: "Tour the lab" }]);
  });
});
