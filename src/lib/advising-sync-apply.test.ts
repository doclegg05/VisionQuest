import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { Prisma } from "@prisma/client";
import type { AlertDescriptor } from "@/lib/advising-alerts";
import { studentLogKey } from "@/lib/log-keys";

// "server-only" throws at import time outside a Next.js server build.
mock.module("server-only", { namedExports: {} });

/** Every warning logged, so a case can check what a skipped sync records. */
const warnings: Array<{ message: string; context: unknown }> = [];
const quiet = () => undefined;
mock.module("@/lib/logger", {
  namedExports: {
    logger: {
      debug: quiet,
      info: quiet,
      error: quiet,
      warn: (message: string, context?: unknown) => {
        warnings.push({ message, context });
      },
    },
  },
});

/** What the lock statement throws, when a case sets it. */
let lockFailure: Error | null = null;

/** What Prisma throws when Postgres cancels a raw statement on lock_timeout (55P03). */
function lockTimeoutError(): Error {
  return new Prisma.PrismaClientKnownRequestError(
    "Raw query failed. Code: `55P03`. Message: `canceling statement due to lock timeout`",
    { code: "P2010", clientVersion: "6.19.3", meta: { code: "55P03", message: "canceling statement due to lock timeout" } },
  );
}

interface AlertRow {
  id: string;
  studentId: string;
  alertKey: string;
  type: string;
  severity: string;
  status: string;
  title: string;
  summary: string;
  sourceType: string;
  sourceId: string;
  detectedAt: Date;
  resolvedAt: Date | null;
  snoozedUntil: Date | null;
  snoozedBy: string | null;
  dismissedAt: Date | null;
}

type AlertValue = AlertRow[keyof AlertRow];
type Condition = AlertValue | { in?: readonly string[]; not?: string };
/** The filters this fake table understands. `matching` throws on any other. */
interface Where {
  id?: Condition;
  studentId?: Condition;
  alertKey?: Condition;
  type?: Condition;
  status?: Condition;
  snoozedUntil?: Condition;
}
const FILTERABLE = new Set(["id", "studentId", "alertKey", "type", "status", "snoozedUntil"]);
type AlertCreate = Omit<AlertRow, "id" | "resolvedAt" | "snoozedUntil" | "snoozedBy" | "dismissedAt">;

function sameValue(a: AlertValue, b: AlertValue): boolean {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  return a === b;
}

function meets(value: AlertValue, condition: Condition | undefined): boolean {
  if (condition === undefined) return true;
  if (condition === null || typeof condition === "string" || condition instanceof Date) {
    return sameValue(value, condition);
  }
  if (condition.in && !(typeof value === "string" && condition.in.includes(value))) return false;
  return condition.not === undefined || value !== condition.not;
}

// A one-table stand-in for the database: it applies each write to stored rows
// the way Postgres would, so the tests assert on the alert an instructor would
// see, not on the shape of a Prisma call. `statements` counts round trips.
const rows = new Map<string, AlertRow>();
let statements = 0;
/** Each statement in order: "lock" for a raw advisory lock, else the alert method. */
const trace: string[] = [];
/** The values bound into each raw statement. */
const rawValues: unknown[][] = [];

function matching(where: Where): AlertRow[] {
  const unknown = Object.keys(where).filter((field) => !FILTERABLE.has(field));
  if (unknown.length > 0) throw new Error(`The fake alert table cannot filter on ${unknown.join(", ")}.`);
  return [...rows.values()].filter(
    (row) =>
      meets(row.id, where.id) &&
      meets(row.studentId, where.studentId) &&
      meets(row.alertKey, where.alertKey) &&
      meets(row.type, where.type) &&
      meets(row.status, where.status) &&
      meets(row.snoozedUntil, where.snoozedUntil),
  );
}

function requireRow(alertKey: string): AlertRow {
  const row = rows.get(alertKey);
  if (!row) throw new Error("No 'StudentAlert' record was found for an update.");
  return row;
}

const studentAlert = {
  // Returns whole rows: the compiler already stops the sync reading a column
  // its `select` left out.
  findMany: async ({ where }: { where: Where }) => {
    statements += 1;
    trace.push("findMany");
    return matching(where);
  },
  upsert: async (args: { where: { alertKey: string }; create: AlertCreate; update: Partial<AlertRow> }) => {
    statements += 1;
    trace.push("upsert");
    const row = rows.get(args.where.alertKey);
    const written: AlertRow = row
      ? { ...row, ...args.update }
      : {
          id: `alert-${rows.size + 1}`,
          resolvedAt: null,
          snoozedUntil: null,
          snoozedBy: null,
          dismissedAt: null,
          ...args.create,
        };
    rows.set(args.where.alertKey, written);
    return written;
  },
  update: async ({ where, data }: { where: { alertKey: string }; data: Partial<AlertRow> }) => {
    statements += 1;
    trace.push("update");
    rows.set(where.alertKey, { ...requireRow(where.alertKey), ...data });
  },
  updateMany: async ({ where, data }: { where: Where; data: Partial<AlertRow> }) => {
    statements += 1;
    trace.push("updateMany");
    const hits = matching(where);
    for (const row of hits) rows.set(row.alertKey, { ...row, ...data });
    return { count: hits.length };
  },
};
const fakeTx = {
  studentAlert,
  $executeRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
    statements += 1;
    const sql = strings.join("?");
    const kind = sql.includes("pg_advisory_xact_lock") ? "lock" : sql.includes("lock_timeout") ? "lock_timeout" : "raw";
    trace.push(kind);
    rawValues.push(values);
    if (kind === "lock" && lockFailure) throw lockFailure;
    return 1;
  },
};

mock.module("@/lib/db", {
  namedExports: {
    prisma: { $transaction: async <T>(run: (tx: typeof fakeTx) => Promise<T>): Promise<T> => run(fakeTx) },
  },
});

let sync: typeof import("@/lib/advising-sync");
let syncAlertTypes: readonly string[];

before(async () => {
  sync = await import("@/lib/advising-sync");
  ({ SYNC_ALERT_TYPES: syncAlertTypes } = await import("@/lib/advising-sync-context"));
});

beforeEach(() => {
  rows.clear();
  statements = 0;
  trace.length = 0;
  rawValues.length = 0;
  warnings.length = 0;
  lockFailure = null;
});

const STUDENT = "student-1";
const FIRST_DAY = new Date("2026-10-01T10:35:00.000Z");
const NEXT_DAY = new Date("2026-10-02T10:35:00.000Z");
const THREE_WEEKS_LATER = new Date("2026-10-22T10:35:00.000Z");

const STALLED: AlertDescriptor = {
  alertKey: `certification_stalled:${STUDENT}`,
  type: "certification_stalled",
  severity: "medium",
  title: "Certification progress stalled",
  summary: "No Ready to Work progress in 14 days.",
  sourceType: "certification",
  sourceId: STUDENT,
};

const PLATFORM_STALE: AlertDescriptor = {
  alertKey: "goal_platform_stale:link-1",
  type: "goal_platform_stale",
  severity: "medium",
  title: "Platform visited but no follow-through",
  summary: "Learning platform was visited but no follow-through evidence has appeared.",
  sourceType: "goal_resource_link",
  sourceId: "link-1",
};

// Written by both the sync and the daily goal-stale-detection job, under one key.
const GOAL_STALE: AlertDescriptor = {
  alertKey: "goal_stale:goal-1",
  type: "goal_stale",
  severity: "medium",
  title: "Monthly goal needs review",
  summary: "Monthly goal has not been updated in 15 days.",
  sourceType: "goal",
  sourceId: "goal-1",
};

const STALLED_LONGER: AlertDescriptor = {
  ...STALLED,
  severity: "high",
  summary: "No Ready to Work progress in 35 days.",
};

function seed(alert: AlertDescriptor, state: Partial<AlertRow> = {}): void {
  rows.set(alert.alertKey, {
    id: `alert-${rows.size + 1}`,
    studentId: STUDENT,
    ...alert,
    status: "open",
    detectedAt: FIRST_DAY,
    resolvedAt: null,
    snoozedUntil: null,
    snoozedBy: null,
    dismissedAt: null,
    ...state,
  });
}

function stored(alert: AlertDescriptor): AlertRow {
  const row = rows.get(alert.alertKey);
  assert.ok(row, `no stored alert for ${alert.alertKey}`);
  return row;
}

/**
 * What loadStudentAlertSyncContext hands the sync: open, snoozed and dismissed
 * rows of the types it lists, never resolved ones.
 */
function readExisting() {
  return matching({ status: { in: ["open", "snoozed", "dismissed"] }, type: { in: syncAlertTypes } }).map(
    ({ id, alertKey, status, snoozedUntil }) => ({ id, alertKey, status, snoozedUntil }),
  );
}

async function runSync(now: Date, desiredAlerts: AlertDescriptor[], existing = readExisting()) {
  return sync.applyStudentAlertSyncPlan({ studentId: STUDENT, now, existing, desiredAlerts });
}

// detectedAt is when the current spell of an alert began. The intervention
// queue prints it as "Open since ..." (QueueStudentRow), so the daily sweep
// must not move it: a three-week stall has to read differently from a new one.
describe("applyStudentAlertSyncPlan detectedAt", () => {
  it("stamps a new alert with the time of the sync that found it", async () => {
    await runSync(FIRST_DAY, [STALLED]);

    assert.equal(stored(STALLED).status, "open");
    assert.deepEqual(stored(STALLED).detectedAt, FIRST_DAY);
  });

  it("keeps detectedAt when a later sync finds the alert still open", async () => {
    await runSync(FIRST_DAY, [STALLED]);
    await runSync(THREE_WEEKS_LATER, [STALLED_LONGER]);

    assert.deepEqual(stored(STALLED).detectedAt, FIRST_DAY);
    assert.equal(stored(STALLED).status, "open");
    assert.equal(stored(STALLED).summary, STALLED_LONGER.summary, "the text is still refreshed");
    assert.equal(stored(STALLED).severity, "high");
  });

  it("starts a new spell when a resolved alert's condition returns", async () => {
    await runSync(FIRST_DAY, [STALLED]);
    await runSync(NEXT_DAY, []);
    assert.equal(stored(STALLED).status, "resolved");
    assert.deepEqual(stored(STALLED).resolvedAt, NEXT_DAY);

    await runSync(THREE_WEEKS_LATER, [STALLED]);

    assert.equal(stored(STALLED).status, "open");
    assert.deepEqual(stored(STALLED).detectedAt, THREE_WEEKS_LATER);
    assert.equal(stored(STALLED).resolvedAt, null);
  });

  // The context read lists alerts by type. Open-ness is read separately, so an
  // open alert the read leaves out still keeps its age.
  it("keeps detectedAt on an open alert the context read did not list", async () => {
    seed(PLATFORM_STALE);

    await runSync(THREE_WEEKS_LATER, [PLATFORM_STALE], []);

    assert.deepEqual(stored(PLATFORM_STALE).detectedAt, FIRST_DAY);
  });
});

// A teacher's dismiss or snooze outranks the sync: PATCH /api/teacher/alerts/:id
// promises a dismissed alert "won't reappear on resync".
describe("applyStudentAlertSyncPlan and a teacher's hold", () => {
  it("leaves a dismissed alert dismissed and refreshes only its text", async () => {
    seed(STALLED, { status: "dismissed", dismissedAt: NEXT_DAY });

    await runSync(THREE_WEEKS_LATER, [STALLED_LONGER]);

    assert.equal(stored(STALLED).status, "dismissed");
    assert.deepEqual(stored(STALLED).dismissedAt, NEXT_DAY);
    assert.deepEqual(stored(STALLED).detectedAt, FIRST_DAY);
    assert.equal(stored(STALLED).summary, STALLED_LONGER.summary);
  });

  it("does not resolve a dismissed alert whose condition has cleared", async () => {
    seed(STALLED, { status: "dismissed", dismissedAt: NEXT_DAY });

    await runSync(THREE_WEEKS_LATER, []);

    assert.equal(stored(STALLED).status, "dismissed");
    assert.equal(stored(STALLED).resolvedAt, null);
  });

  it("leaves a snoozed alert snoozed while the snooze lasts", async () => {
    const until = new Date(THREE_WEEKS_LATER.getTime() + 24 * 60 * 60 * 1000);
    seed(STALLED, { status: "snoozed", snoozedUntil: until, snoozedBy: "teacher-1" });

    await runSync(THREE_WEEKS_LATER, [STALLED_LONGER]);

    assert.equal(stored(STALLED).status, "snoozed");
    assert.deepEqual(stored(STALLED).snoozedUntil, until);
    assert.equal(stored(STALLED).snoozedBy, "teacher-1");
    assert.deepEqual(stored(STALLED).detectedAt, FIRST_DAY);
    assert.equal(stored(STALLED).summary, STALLED_LONGER.summary);
  });

  it("leaves a dismissed goal_platform_stale alert dismissed", async () => {
    seed(PLATFORM_STALE, { status: "dismissed", dismissedAt: NEXT_DAY });

    await runSync(THREE_WEEKS_LATER, [PLATFORM_STALE]);

    assert.equal(stored(PLATFORM_STALE).status, "dismissed");
    assert.deepEqual(stored(PLATFORM_STALE).dismissedAt, NEXT_DAY);
  });

  it("resolves an open goal_platform_stale alert whose condition has cleared", async () => {
    seed(PLATFORM_STALE);

    await runSync(THREE_WEEKS_LATER, []);

    assert.equal(stored(PLATFORM_STALE).status, "resolved");
  });

  // The sync writes goal_stale too (advising-alerts.ts, buildGoalStaleAlert),
  // so it must keep reading it, or a dismissed one would reopen.
  it("leaves a dismissed goal_stale alert dismissed", async () => {
    seed(GOAL_STALE, { status: "dismissed", dismissedAt: NEXT_DAY });

    await runSync(THREE_WEEKS_LATER, [GOAL_STALE]);

    assert.equal(stored(GOAL_STALE).status, "dismissed");
  });

  it("reopens an alert whose snooze has ended, as a new spell", async () => {
    seed(STALLED, { status: "snoozed", snoozedUntil: NEXT_DAY, snoozedBy: "teacher-1" });

    await runSync(THREE_WEEKS_LATER, [STALLED]);

    assert.equal(stored(STALLED).status, "open");
    assert.equal(stored(STALLED).snoozedUntil, null);
    assert.equal(stored(STALLED).snoozedBy, null);
    assert.deepEqual(stored(STALLED).detectedAt, THREE_WEEKS_LATER);
  });
});

// The sync reads its alerts before its transaction (loadStudentAlertSyncContext),
// so a teacher can dismiss or snooze one in between. Every status change is
// conditional on the state the sync read, so that teacher's decision is kept.
describe("applyStudentAlertSyncPlan and a hold that lands after the read", () => {
  function teacherDismisses(alert: AlertDescriptor): void {
    rows.set(alert.alertKey, { ...stored(alert), status: "dismissed", dismissedAt: NEXT_DAY });
  }

  it("keeps a dismiss of an open alert that is still found", async () => {
    seed(STALLED);
    const existing = readExisting();
    teacherDismisses(STALLED);

    await runSync(THREE_WEEKS_LATER, [STALLED_LONGER], existing);

    assert.equal(stored(STALLED).status, "dismissed");
    assert.deepEqual(stored(STALLED).dismissedAt, NEXT_DAY);
    assert.equal(stored(STALLED).summary, STALLED_LONGER.summary, "the text is still refreshed");
  });

  it("keeps a dismiss of an open alert whose condition has cleared", async () => {
    seed(STALLED);
    const existing = readExisting();
    teacherDismisses(STALLED);

    await runSync(THREE_WEEKS_LATER, [], existing);

    assert.equal(stored(STALLED).status, "dismissed");
    assert.equal(stored(STALLED).resolvedAt, null);
  });

  it("keeps a dismiss of a resolved alert whose condition returns", async () => {
    seed(STALLED, { status: "resolved", resolvedAt: NEXT_DAY });
    const existing = readExisting();
    teacherDismisses(STALLED);

    await runSync(THREE_WEEKS_LATER, [STALLED], existing);

    assert.equal(stored(STALLED).status, "dismissed");
  });

  it("keeps a snooze of an open alert that is still found", async () => {
    const until = new Date(THREE_WEEKS_LATER.getTime() + 24 * 60 * 60 * 1000);
    seed(STALLED);
    const existing = readExisting();
    rows.set(STALLED.alertKey, { ...stored(STALLED), status: "snoozed", snoozedUntil: until, snoozedBy: "teacher-1" });

    await runSync(THREE_WEEKS_LATER, [STALLED], existing);

    assert.equal(stored(STALLED).status, "snoozed");
    assert.deepEqual(stored(STALLED).snoozedUntil, until);
  });
});

// The sync runs for every active student each morning and after student
// activity, inside one interactive transaction: its cost is round trips.
describe("applyStudentAlertSyncPlan round trips", () => {
  const alerts = ["a", "b", "c"].map((suffix) => ({ ...STALLED, alertKey: `overdue_task:${suffix}` }));

  // Every sync that writes starts with a bounded wait for the student's
  // advisory lock (review findings DB2): two statements, lock_timeout then
  // the lock, before the writes themselves.
  it("issues the lock, then one statement per alert that is still open", async () => {
    for (const alert of alerts) seed(alert);

    await runSync(THREE_WEEKS_LATER, alerts);

    assert.equal(statements, alerts.length + 2);
  });

  // New and reopened alerts share one lookup of the resolved rows, then one write each.
  it("issues the lock and one lookup, then one statement per new alert", async () => {
    await runSync(THREE_WEEKS_LATER, alerts);

    assert.equal(statements, alerts.length + 3);
    for (const alert of alerts) assert.equal(stored(alert).status, "open");
  });

  it("issues the lock and one lookup, then one statement per resolved alert it reopens", async () => {
    for (const alert of alerts) seed(alert, { status: "resolved", resolvedAt: NEXT_DAY });

    await runSync(THREE_WEEKS_LATER, alerts);

    assert.equal(statements, alerts.length + 3);
    for (const alert of alerts) {
      assert.equal(stored(alert).status, "open");
      assert.deepEqual(stored(alert).detectedAt, THREE_WEEKS_LATER);
    }
  });

  it("issues no statement for a student with no alerts", async () => {
    await runSync(THREE_WEEKS_LATER, []);

    assert.equal(statements, 0);
  });
});

// Two syncs for one student whose plans differ would take the alert rows'
// locks in different orders and deadlock (40P01). A per-student advisory lock,
// taken first, makes the second wait instead (review findings DB2).
describe("applyStudentAlertSyncPlan's student lock", () => {
  it("bounds the wait, then takes the student's alert-sync advisory lock, before any other statement", async () => {
    await runSync(THREE_WEEKS_LATER, [STALLED]);

    assert.deepEqual(trace.slice(0, 2), ["lock_timeout", "lock"]);
    assert.ok(trace.length > 2, "the writes follow the lock");
    assert.deepEqual(rawValues[0], ["3000ms"], "lock_timeout is ALERT_SYNC_LOCK_TIMEOUT_MS");
    assert.equal(rawValues[1][0], 3, "class 3, the alert-sync class, so it cannot meet another lock's key");
    assert.equal(rawValues[1][1], STUDENT, "keyed on the student being synced");
  });

  it("resolves as skipped when the lock wait times out (55P03), writing nothing and logging no student id", async () => {
    lockFailure = lockTimeoutError();

    const result = await runSync(THREE_WEEKS_LATER, [STALLED]);

    assert.deepEqual(result, { skipped: true });
    assert.equal(rows.size, 0);
    assert.equal(warnings.length, 1);
    const logged = JSON.stringify(warnings[0]);
    assert.equal(logged.includes(STUDENT), false, "the warning carries the student id");
    assert.deepEqual(warnings[0].context, { surface: "alert_sync", student: studentLogKey(STUDENT) });
  });

  it("logs a skip under the surface its caller names, once", async () => {
    lockFailure = lockTimeoutError();

    await sync.applyStudentAlertSyncPlan({
      studentId: STUDENT,
      now: THREE_WEEKS_LATER,
      existing: readExisting(),
      desiredAlerts: [STALLED],
      surface: "alert_sync_retry",
    });

    assert.equal(warnings.length, 1);
    assert.deepEqual(warnings[0].context, { surface: "alert_sync_retry", student: studentLogKey(STUDENT) });
  });

  it("rethrows any other failure of the lock statement", async () => {
    lockFailure = new Error("connection reset");

    await assert.rejects(() => runSync(THREE_WEEKS_LATER, [STALLED]), /connection reset/);
    assert.equal(warnings.length, 0);
  });

  it("returns not skipped when the sync ran", async () => {
    assert.deepEqual(await runSync(THREE_WEEKS_LATER, [STALLED]), { skipped: false });
  });
});

// alertKey is the unique key, and not every key names its student
// (goal_platform_stale:<link id>), so every write also checks the student.
describe("applyStudentAlertSyncPlan and another student's row", () => {
  it("never reopens a resolved alert that belongs to another student", async () => {
    seed(PLATFORM_STALE, { studentId: "student-2", status: "resolved", resolvedAt: NEXT_DAY });

    await assert.rejects(runSync(THREE_WEEKS_LATER, [PLATFORM_STALE]));

    assert.equal(stored(PLATFORM_STALE).status, "resolved");
    assert.equal(stored(PLATFORM_STALE).studentId, "student-2");
  });
});
