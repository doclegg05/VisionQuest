/**
 * A skipped alert sync gets one retry (review findings DB2, database review
 * of 14145b92). A sync skipped on the student's busy alert-sync lock may be
 * the one that carried the latest change, so it runs once more a few seconds
 * later, from fresh reads, and never schedules a further retry.
 */
import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";

type ApplyArgs = { studentId: string; surface?: string };

const deferred: Array<() => Promise<void>> = [];
let applyResults: Array<{ skipped: boolean }> = [];
const applyCalls: ApplyArgs[] = [];
let loads = 0;
let notifications = 0;

mock.module("./after-response", {
  namedExports: {
    deferAfterResponse: (effect: () => Promise<void>) => {
      deferred.push(effect);
    },
  },
});
mock.module("./advising-sync-context", {
  namedExports: {
    loadStudentAlertSyncContext: async () => {
      loads += 1;
      return { existing: [] };
    },
  },
});
mock.module("./advising-sync", {
  namedExports: {
    buildStudentAlertSyncPlan: () => ({
      studentSignals: { displayName: "Made Up", studentId: "made-up-login", email: null },
      goalEvidenceEntries: [],
      goalReviewItems: [],
      desiredAlerts: [],
    }),
    applyStudentAlertSyncPlan: async (args: ApplyArgs) => {
      applyCalls.push(args);
      return applyResults.shift() ?? { skipped: false };
    },
  },
});
mock.module("./advising-interventions", {
  namedExports: {
    syncInterventionNotifications: async () => {
      notifications += 1;
    },
  },
});
mock.module("./db", { namedExports: { prisma: {}, prismaAdmin: {} } });

const STUDENT = "stu-fake-retry";
let advising: typeof import("./advising");

before(async () => {
  advising = await import("./advising");
});

beforeEach(() => {
  deferred.length = 0;
  applyCalls.length = 0;
  applyResults = [];
  loads = 0;
  notifications = 0;
  mock.timers.enable({ apis: ["setTimeout"] });
});

afterEach(() => {
  mock.timers.reset();
});

/** Run the one deferred retry, letting its delay pass. */
async function runRetry(): Promise<void> {
  assert.equal(deferred.length, 1, "exactly one retry was scheduled");
  const retry = deferred[0]();
  await Promise.resolve();
  mock.timers.tick(advising.ALERT_SYNC_RETRY_DELAY_MS);
  await retry;
}

describe("syncStudentAlerts after a skipped sync", () => {
  it("schedules one retry that rebuilds the plan from fresh reads", async () => {
    applyResults = [{ skipped: true }, { skipped: false }];

    await advising.syncStudentAlerts(STUDENT);
    assert.equal(loads, 1);
    assert.equal(notifications, 0, "a skipped sync leaves the nudges to its retry");

    await runRetry();

    assert.equal(loads, 2, "the retry read the student's state again");
    assert.equal(applyCalls.length, 2);
    assert.equal(applyCalls[1].surface, "alert_sync_retry");
    assert.equal(notifications, 1, "the retry that ran sent the nudges");
    assert.equal(deferred.length, 1, "the retry that ran scheduled nothing more");
  });

  it("a retry that is skipped too schedules nothing more and logs under its own surface", async () => {
    applyResults = [{ skipped: true }, { skipped: true }];

    await advising.syncStudentAlerts(STUDENT);
    await runRetry();

    assert.equal(deferred.length, 1, "a skipped retry scheduled a further retry");
    assert.deepEqual(
      applyCalls.map((call) => call.surface),
      ["alert_sync", "alert_sync_retry"],
      "each skip is logged once, by the apply, under the surface given here",
    );
  });

  it("schedules no retry when the sync ran", async () => {
    await advising.syncStudentAlerts(STUDENT);

    assert.equal(deferred.length, 0);
    assert.equal(notifications, 1);
  });
});
