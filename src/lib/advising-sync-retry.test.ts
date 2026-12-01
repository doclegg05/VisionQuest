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
/** Work handed to the capped, per-student runner: its key parts and the effect. */
const perStudent: Array<{ studentId: string; context: { surface: string; effect: string }; effect: () => Promise<unknown> }> = [];
let applyResults: Array<{ skipped: boolean }> = [];
const applyCalls: ApplyArgs[] = [];
let loads = 0;
let notifications = 0;

mock.module("./after-response", {
  namedExports: {
    deferAfterResponse: (effect: () => Promise<void>) => {
      deferred.push(effect);
    },
    deferPerStudent: (studentId: string, context: { surface: string; effect: string }, effect: () => Promise<unknown>) => {
      perStudent.push({ studentId, context, effect });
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
  perStudent.length = 0;
  applyCalls.length = 0;
  applyResults = [];
  loads = 0;
  notifications = 0;
  mock.timers.enable({ apis: ["setTimeout"] });
});

afterEach(() => {
  mock.timers.reset();
});

/**
 * Run the one scheduled retry: first its wait, a plain deferred effect that
 * holds no place under the cap, then the retry's own sync, which must be
 * handed to the capped per-student runner.
 */
async function runRetry(): Promise<void> {
  assert.equal(deferred.length, 1, "exactly one retry was scheduled");
  const wait = deferred[0]();
  await Promise.resolve();
  assert.equal(perStudent.length, 0, "the retry's sync went to the capped runner before its wait had passed");
  mock.timers.tick(advising.ALERT_SYNC_RETRY_DELAY_MS);
  await wait;
  assert.equal(perStudent.length, 1, "the retry's sync was not handed to the capped per-student runner");
  assert.deepEqual(perStudent[0].context, { surface: "alert_sync_retry", effect: "syncStudentAlerts" });
  assert.equal(perStudent[0].studentId, STUDENT);
  // No timer is ticked here: the capped section must not wait.
  await perStudent[0].effect();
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
    assert.equal(perStudent.length, 1);
  });

  it("a retry that is skipped too schedules nothing more and logs under its own surface", async () => {
    applyResults = [{ skipped: true }, { skipped: true }];

    await advising.syncStudentAlerts(STUDENT);
    await runRetry();

    assert.equal(deferred.length, 1, "a skipped retry scheduled a further retry");
    assert.equal(perStudent.length, 1, "a skipped retry handed more work to the runner");
    assert.deepEqual(
      applyCalls.map((call) => call.surface),
      ["alert_sync", "alert_sync_retry"],
      "each skip is logged once, by the apply, under the surface given here",
    );
  });

  it("schedules no retry when the sync ran", async () => {
    await advising.syncStudentAlerts(STUDENT);

    assert.equal(deferred.length, 0);
    assert.equal(perStudent.length, 0);
    assert.equal(notifications, 1);
  });
});
