/* eslint-disable @typescript-eslint/no-explicit-any -- mock.fn() is deliberately loose for test scaffolding. */
import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";

// Scheduled daily by pg_cron (migration 20261015120000_add_stall_detector_cron).
// It covers the students the alert sync never reaches: those who have stopped
// doing anything, so nothing triggers a sync for them.

const DAY_MS = 24 * 60 * 60 * 1000;

const goalFindMany = mock.fn() as any;
const alertFindMany = mock.fn() as any;
const alertUpsert = mock.fn() as any;
const alertUpdate = mock.fn() as any;
const alertUpdateMany = mock.fn() as any;
const transaction = mock.fn() as any;
/** Raw statements on the transaction: the lock wait and the student's lock. */
const executeRaw = mock.fn() as any;

const tx = {
  studentAlert: { findMany: alertFindMany, upsert: alertUpsert, update: alertUpdate, updateMany: alertUpdateMany },
  $executeRaw: executeRaw,
};

mock.module("@/lib/db", {
  namedExports: {
    prismaAdmin: {
      goal: { findMany: goalFindMany },
      studentAlert: { findMany: alertFindMany },
      $transaction: transaction,
    },
  },
});

/** What Prisma throws when Postgres cancels a raw statement on lock_timeout (55P03). */
function lockTimeoutError(): Error {
  return Object.assign(new Error("Raw query failed. Code: `55P03`. Message: `canceling statement due to lock timeout`"), {
    code: "P2010",
    meta: { code: "55P03" },
  });
}

/** The student a raw lock statement names, or undefined for the lock_timeout statement. */
function lockedStudent(call: any): string | undefined {
  const [strings, ...values] = call.arguments;
  return strings.join("?").includes("pg_advisory_xact_lock") ? values[1] : undefined;
}

const loggerError = mock.fn() as any;
mock.module("@/lib/logger", {
  namedExports: {
    logger: { debug: mock.fn(), info: mock.fn(), warn: mock.fn(), error: loggerError },
  },
});

let POST: (req: Request) => Promise<Response>;
before(async () => {
  ({ POST } = await import("./route"));
});

function request(auth?: string): Request {
  return new Request("http://localhost:3000/api/internal/goal-stale-detection", {
    method: "POST",
    headers: auth ? { authorization: auth } : {},
  });
}

function daysAgo(days: number): Date {
  // Half a day of slack so a run that crosses midnight still floors to `days`.
  return new Date(Date.now() - days * DAY_MS - DAY_MS / 2);
}

const ORIGINAL_NODE_ENV = process.env.NODE_ENV;

describe("POST /api/internal/goal-stale-detection", () => {
  beforeEach(() => {
    process.env.CRON_SECRET = "test-cron-secret";
    goalFindMany.mock.mockImplementation(async () => [
      {
        id: "goal-1",
        studentId: "student-1",
        level: "weekly",
        status: "active",
        updatedAt: daysAgo(2),
        lastReviewedAt: daysAgo(10),
      },
      {
        id: "goal-2",
        studentId: "student-1",
        level: "monthly",
        status: "active",
        updatedAt: daysAgo(3),
        lastReviewedAt: null,
      },
    ]);
    alertFindMany.mock.mockImplementation(async (args: any) =>
      args.where.alertKey
        ? []
        : [
            { id: "alert-fresh", sourceId: "goal-2", studentId: "student-1" },
            { id: "alert-stale", sourceId: "goal-1", studentId: "student-1" },
          ],
    );
    alertUpsert.mock.mockImplementation(async () => ({}));
    alertUpdate.mock.mockImplementation(async () => ({}));
    alertUpdateMany.mock.mockImplementation(async () => ({ count: 1 }));
    transaction.mock.mockImplementation(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx));
    executeRaw.mock.mockImplementation(async () => 1);
  });

  afterEach(() => {
    for (const fn of [goalFindMany, alertFindMany, alertUpsert, alertUpdate, alertUpdateMany, transaction, executeRaw, loggerError]) {
      fn.mock.resetCalls();
    }
    (process.env as Record<string, string | undefined>).NODE_ENV = ORIGINAL_NODE_ENV;
  });

  it("401s without the bearer secret", async () => {
    const res = await POST(request());
    assert.equal(res.status, 401);
    assert.equal(goalFindMany.mock.callCount(), 0);
  });

  it("401s a wrong bearer secret", async () => {
    const res = await POST(request("Bearer not-the-secret"));
    assert.equal(res.status, 401);
    assert.equal(goalFindMany.mock.callCount(), 0);
  });

  it("401s in development when CRON_SECRET is unset, like every other internal route", async () => {
    delete process.env.CRON_SECRET;
    (process.env as Record<string, string | undefined>).NODE_ENV = "development";

    const res = await POST(request());

    assert.equal(res.status, 401);
    assert.equal(goalFindMany.mock.callCount(), 0);
  });

  it("opens the same goal_stale alert the alert sync builds for that goal", async () => {
    const res = await POST(request("Bearer test-cron-secret"));

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.data.scanned, 2);
    assert.equal(body.data.newAlerts, 1);
    assert.equal(alertUpsert.mock.callCount(), 1);
    const upsert = alertUpsert.mock.calls[0].arguments[0];
    assert.equal(upsert.where.alertKey, "goal_stale:goal-1");
    const { detectedAt, ...created } = upsert.create;
    assert.ok(detectedAt instanceof Date, "a new alert is stamped with its detection time");
    assert.deepEqual(created, {
      studentId: "student-1",
      alertKey: "goal_stale:goal-1",
      type: "goal_stale",
      severity: "medium",
      status: "open",
      title: "Weekly goal needs review",
      summary: "Weekly goal has not been reviewed in 10 days.",
      sourceType: "goal",
      sourceId: "goal-1",
    });
  });

  it("resolves open goal_stale alerts whose goals are no longer stale", async () => {
    await POST(request("Bearer test-cron-secret"));

    assert.equal(alertUpdateMany.mock.callCount(), 1);
    assert.deepEqual(alertUpdateMany.mock.calls[0].arguments[0].where, { id: { in: ["alert-fresh"] } });
  });

  it("scans only goals that are not completed, archived, cancelled or abandoned", async () => {
    await POST(request("Bearer test-cron-secret"));

    assert.deepEqual(goalFindMany.mock.calls[0].arguments[0].where, {
      status: { notIn: ["completed", "archived", "cancelled", "abandoned"] },
    });
  });

  // A teacher's dismiss means "won't reappear on resync" (PATCH
  // /api/teacher/alerts/:id), and the alert sync honors it and unexpired
  // snoozes (applyStudentAlertSyncPlan). A daily job must too.
  it("refreshes a dismissed alert's text but leaves it dismissed", async () => {
    alertFindMany.mock.mockImplementation(async (args: any) =>
      args.where.alertKey ? [{ alertKey: "goal_stale:goal-1", status: "dismissed", snoozedUntil: null }] : [],
    );

    await POST(request("Bearer test-cron-secret"));

    assert.equal(alertUpsert.mock.callCount(), 0);
    const { where, data } = alertUpdate.mock.calls[0].arguments[0];
    assert.equal(where.alertKey, "goal_stale:goal-1");
    assert.equal(data.summary, "Weekly goal has not been reviewed in 10 days.");
    assert.equal("status" in data, false);
  });

  it("leaves an alert snoozed until the snooze ends", async () => {
    alertFindMany.mock.mockImplementation(async (args: any) =>
      args.where.alertKey
        ? [{ alertKey: "goal_stale:goal-1", status: "snoozed", snoozedUntil: new Date(Date.now() + DAY_MS) }]
        : [],
    );

    await POST(request("Bearer test-cron-secret"));

    assert.equal(alertUpsert.mock.callCount(), 0);
    assert.equal("status" in alertUpdate.mock.calls[0].arguments[0].data, false);
  });

  it("reopens a resolved alert and clears its old resolution", async () => {
    alertFindMany.mock.mockImplementation(async (args: any) =>
      args.where.alertKey ? [{ alertKey: "goal_stale:goal-1", status: "resolved", snoozedUntil: null }] : [],
    );

    await POST(request("Bearer test-cron-secret"));

    // The reopen is a guarded updateMany keyed on the alert, not the
    // id-keyed updateMany that resolves alerts no longer found.
    const reopen = alertUpdateMany.mock.calls.find((call: any) => call.arguments[0].where.alertKey);
    assert.equal(reopen.arguments[0].where.status, "resolved");
    const update = reopen.arguments[0].data;
    assert.equal(update.status, "open");
    assert.equal(update.resolvedAt, null);
  });

  // Each student's alerts are written in that student's own transaction,
  // under the student's alert-sync lock, so the run cannot deadlock with an
  // alert sync for the same student (review findings DB2).
  it("gives each student's transaction room past the lock wait and Prisma's 5 second default", async () => {
    await POST(request("Bearer test-cron-secret"));

    const options = transaction.mock.calls[0].arguments[1];
    assert.ok(options?.timeout >= 10_000, `transaction timeout was ${options?.timeout}`);
  });

  it("takes the student's alert-sync lock before writing that student's alerts", async () => {
    await POST(request("Bearer test-cron-secret"));

    assert.deepEqual(executeRaw.mock.calls.map(lockedStudent).filter(Boolean), ["student-1"]);
    assert.equal(executeRaw.mock.calls[1].arguments[1], 3, "class 3, the alert-sync class");
  });

  it("skips and counts a student whose lock is busy, and still writes the others", async () => {
    goalFindMany.mock.mockImplementation(async () => [
      { id: "goal-1", studentId: "student-1", level: "weekly", status: "active", updatedAt: daysAgo(2), lastReviewedAt: daysAgo(10) },
      { id: "goal-3", studentId: "student-2", level: "weekly", status: "active", updatedAt: daysAgo(2), lastReviewedAt: daysAgo(10) },
    ]);
    alertFindMany.mock.mockImplementation(async () => []);
    executeRaw.mock.mockImplementation(async (...args: any[]) => {
      if (lockedStudent({ arguments: args }) === "student-1") throw lockTimeoutError();
      return 1;
    });

    const res = await POST(request("Bearer test-cron-secret"));

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.data.skippedStudents, 1);
    assert.deepEqual(alertUpsert.mock.calls.map((call: any) => call.arguments[0].where.alertKey), ["goal_stale:goal-3"]);
  });

  it("stops taking students after one fails, and answers only when nothing is still writing", async () => {
    const students = ["student-1", "student-2", "student-3", "student-4", "student-5", "student-6"];
    goalFindMany.mock.mockImplementation(async () =>
      students.map((studentId, i) => ({
        id: `goal-${i + 1}`,
        studentId,
        level: "weekly",
        status: "active",
        updatedAt: daysAgo(2),
        lastReviewedAt: daysAgo(10),
      })),
    );
    alertFindMany.mock.mockImplementation(async () => []);
    executeRaw.mock.mockImplementation(async (...args: any[]) => {
      if (lockedStudent({ arguments: args }) === "student-1") throw new Error("connection reset");
      return 1;
    });

    const res = await POST(request("Bearer test-cron-secret"));
    const writtenAtResponse = alertUpsert.mock.calls.map((call: any) => call.arguments[0].where.alertKey);
    await new Promise((resolve) => setTimeout(resolve, 20));

    assert.equal(res.status, 500);
    assert.deepEqual(
      alertUpsert.mock.calls.map((call: any) => call.arguments[0].where.alertKey),
      writtenAtResponse,
      "a worker went on writing after the run had failed",
    );
    assert.deepEqual(writtenAtResponse.sort(), ["goal_stale:goal-2", "goal_stale:goal-3", "goal_stale:goal-4"]);
  });

  it("logs every student's failure, not only the first, with no student id", async () => {
    const students = ["student-1", "student-2", "student-3"];
    goalFindMany.mock.mockImplementation(async () =>
      students.map((studentId, i) => ({
        id: `goal-${i + 1}`,
        studentId,
        level: "weekly",
        status: "active",
        updatedAt: daysAgo(2),
        lastReviewedAt: daysAgo(10),
      })),
    );
    alertFindMany.mock.mockImplementation(async () => []);
    executeRaw.mock.mockImplementation(async (...args: any[]) => {
      const student = lockedStudent({ arguments: args });
      if (student === "student-1") throw new Error("first failure");
      if (student === "student-2") throw new Error("second failure");
      return 1;
    });

    const res = await POST(request("Bearer test-cron-secret"));

    assert.equal(res.status, 500);
    const perStudent = loggerError.mock.calls.filter((call: any) => call.arguments[0] !== "Stale goal detection failed");
    assert.equal(perStudent.length, 2, "one log line per failed student");
    for (const call of perStudent) {
      const logged = JSON.stringify(call.arguments);
      for (const student of students) assert.equal(logged.includes(student), false, "a log line names a student");
    }
  });
});
