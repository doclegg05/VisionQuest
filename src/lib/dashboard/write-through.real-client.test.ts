/**
 * A student's write clears what the dashboard keeps for them, proved against
 * the REAL `@/lib/db`: the real PrismaClient, the real `$extends` chain
 * (RLS wrapper, then the write-through), the real `withAppTransaction`, the
 * real cache. Nothing here mocks `@/lib/db`.
 *
 * There is no database in this test. The one thing replaced is the wire: the
 * three methods on the client's engine that would send a request to Postgres
 * (`request`, `requestBatch`, `transaction`) answer from memory and record
 * what they were asked to send. Everything above the wire is Prisma's own
 * code and this repo's own extension code, so a hook that does not run here
 * does not run in production either.
 *
 * It also settles which write paths run the hook at all, which the dashboard
 * cache depends on. Measured here, on Prisma 6:
 * - a plain write on `prisma`: runs it.
 * - `prisma.$transaction([...])`, the batch form: runs it for every element.
 * - `prisma.$transaction(async (tx) => ...)`, the interactive form: runs it.
 * - `withAppTransaction` (task writes): does NOT. It uses the raw client.
 * - `prismaAdmin`: does NOT. It is never extended.
 * Tasks are therefore never cached (src/lib/dashboard/student-signals.ts).
 */
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { cached } from "@/lib/cache";
import { studentDashboardKey } from "./invalidation";

// An address nothing listens on: a query that escaped the stub would fail to
// connect, not reach a database. Set before `@/lib/db` builds its clients.
process.env.DATABASE_URL = "postgresql://nobody:nothing@127.0.0.1:1/none";
delete process.env.ADMIN_DATABASE_URL;
delete process.env.RLS_CONTEXT_INJECTION;

const A = "stu-real-client-a";
const B = "stu-real-client-b";
const KEPT = "kept";
const READ_AGAIN = "read again";

interface WireQuery { action: string; modelName?: string }
interface WireCall { kind: "request" | "batch" | "interactive"; actions: string[] }

const wire: WireCall[] = [];
/** What the next row-returning write answers with, as the database would. */
let writtenRow: Record<string, unknown> = {};

const describeQuery = (query: WireQuery) => `${query.modelName ?? "raw"}.${query.action}`;

/** The result for one query, under the single root field Prisma's unpacking reads. */
function answer(query: WireQuery): { data: Record<string, unknown> } {
  if (query.action === "executeRaw") return { data: { result: 1 } };
  if (query.action.endsWith("Many")) return { data: { result: { count: 1 } } };
  return { data: { result: writtenRow } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Replaces the engine's three wire methods on one client. */
function stubWire(client: unknown): void {
  const engine = Reflect.get(Object(client), "_engine");
  assert.ok(isRecord(engine), "the Prisma client has no engine to stub: its internals changed");
  for (const method of ["request", "requestBatch", "transaction"]) {
    assert.equal(typeof engine[method], "function", `the engine has no ${method}(): its internals changed`);
  }
  Reflect.set(engine, "request", async (query: WireQuery, options?: { interactiveTransaction?: unknown }) => {
    wire.push({ kind: options?.interactiveTransaction ? "interactive" : "request", actions: [describeQuery(query)] });
    return answer(query);
  });
  Reflect.set(engine, "requestBatch", async (queries: WireQuery[]) => {
    wire.push({ kind: "batch", actions: queries.map(describeQuery) });
    return queries.map(answer);
  });
  Reflect.set(engine, "transaction", async (action: string) => (action === "start" ? { id: "itx-test" } : {}));
}

let db: typeof import("@/lib/db");
let withRlsContext: typeof import("@/lib/rls-context").withRlsContext;

before(async () => {
  db = await import("@/lib/db");
  ({ withRlsContext } = await import("@/lib/rls-context"));
  // Outside production `@/lib/db` parks its raw app client here; `prisma` is that client, extended.
  stubWire(Reflect.get(globalThis, "prismaApp"));
  stubWire(db.prismaAdmin);
});

after(async () => {
  await Promise.all([db.prisma.$disconnect(), db.prismaAdmin.$disconnect()]);
});

/** Puts a value in both of a student's dashboard entries, as a dashboard render would. */
async function keepEntriesFor(studentId: string): Promise<void> {
  for (const entry of ["signals", "overview"] as const) {
    await cached(studentDashboardKey(studentId, entry), 600, async () => KEPT);
  }
}

/** "kept" while the entry is still there; "read again" once a write has cleared it. */
async function entryState(studentId: string, entry: "signals" | "overview"): Promise<string> {
  return cached(studentDashboardKey(studentId, entry), 600, async () => READ_AGAIN);
}

beforeEach(async () => {
  wire.length = 0;
  writtenRow = {};
  delete process.env.RLS_CONTEXT_INJECTION;
  // Start every case with both students' entries freshly kept.
  const { invalidateAllStudentDashboards } = await import("./invalidation");
  invalidateAllStudentDashboards();
  await keepEntriesFor(A);
  await keepEntriesFor(B);
});

const goalData = { studentId: A, content: "Finish my resume", level: "weekly" };

describe("a write through the real app client clears that student's dashboard entry", () => {
  it("a goal the student creates clears their entry and leaves another student's alone", async () => {
    writtenRow = { id: "goal-1", ...goalData };
    await db.prisma.goal.create({ data: goalData });

    assert.deepEqual([...wire], [{ kind: "request", actions: ["Goal.createOne"] }], "the write went to the wire once");
    assert.equal(await entryState(A, "signals"), READ_AGAIN);
    assert.equal(await entryState(A, "overview"), READ_AGAIN);
    assert.equal(await entryState(B, "signals"), KEPT);
    assert.equal(await entryState(B, "overview"), KEPT);
  });

  it("an orientation item the student completes clears it, found from the compound key", async () => {
    writtenRow = { id: "progress-1", studentId: A, itemId: "item-1", completed: true };
    await db.prisma.orientationProgress.upsert({
      where: { studentId_itemId: { studentId: A, itemId: "item-1" } },
      create: { studentId: A, itemId: "item-1", completed: true },
      update: { completed: true },
    });

    assert.equal(await entryState(A, "signals"), READ_AGAIN);
    assert.equal(await entryState(B, "signals"), KEPT);
  });

  it("an instructor's confirmation that names no student in its arguments clears the student the row belongs to", async () => {
    writtenRow = { id: "goal-1", ...goalData, confirmedAt: new Date("2026-11-15T12:00:00Z") };
    await db.prisma.goal.update({ where: { id: "goal-1" }, data: { confirmedAt: new Date("2026-11-15T12:00:00Z") } });

    assert.equal(await entryState(A, "signals"), READ_AGAIN);
    assert.equal(await entryState(B, "signals"), KEPT);
  });

  it("a write whose student cannot be told clears every student, never none", async () => {
    await db.prisma.goal.updateMany({ where: { pathwayId: "pathway-1" }, data: { status: "abandoned" } });

    assert.equal(await entryState(A, "signals"), READ_AGAIN);
    assert.equal(await entryState(B, "signals"), READ_AGAIN);
  });

  it("a verified certification requirement, which is keyed by certification, clears every student", async () => {
    writtenRow = { id: "req-1", certificationId: "cert-1", completed: true };
    await db.prisma.certRequirement.update({ where: { id: "req-1" }, data: { verifiedBy: "tch-1" } });

    assert.equal(await entryState(A, "overview"), READ_AGAIN);
    assert.equal(await entryState(B, "overview"), READ_AGAIN);
  });
});

describe("which transaction forms run the write-through", () => {
  it("prisma.$transaction([...]) runs it for every write in the batch", async () => {
    writtenRow = { id: "row", studentId: A };
    await db.prisma.$transaction([
      db.prisma.resumeData.upsert({ where: { studentId: A }, create: { studentId: A, data: "{}" }, update: { data: "{}" } }),
      db.prisma.portfolioItem.create({ data: { studentId: B, title: "Certificate", type: "certificate" } }),
    ]);

    assert.deepEqual([...wire], [{ kind: "batch", actions: ["ResumeData.upsertOne", "PortfolioItem.createOne"] }]);
    assert.equal(await entryState(A, "signals"), READ_AGAIN, "the first write in the batch");
    assert.equal(await entryState(B, "signals"), READ_AGAIN, "the second write in the batch, found from its data");
  });

  it("prisma.$transaction(async (tx) => ...) runs it for a write on tx", async () => {
    writtenRow = { id: "cert-1", studentId: A, certType: "ready-to-work", status: "completed" };
    await db.prisma.$transaction(async (tx) => {
      await tx.certification.update({ where: { id: "cert-1" }, data: { status: "completed" } });
    });

    assert.deepEqual(wire.map((call) => call.kind), ["interactive"]);
    assert.equal(await entryState(A, "signals"), READ_AGAIN);
    assert.equal(await entryState(B, "signals"), KEPT);
  });

  it("withAppTransaction does NOT run it, which is why tasks are read live and never cached", async () => {
    writtenRow = { id: "goal-1", ...goalData };
    await withRlsContext({ userId: A, role: "student", studentId: A }, () =>
      db.withAppTransaction(async (tx) => {
        await tx.goal.create({ data: goalData });
      }));

    assert.deepEqual(wire.map((call) => call.actions[0]), ["raw.executeRaw", "Goal.createOne"], "the write did reach the wire");
    assert.equal(await entryState(A, "signals"), KEPT, "no hook ran: withAppTransaction uses the raw client");
  });

  it("prismaAdmin does NOT run it", async () => {
    writtenRow = { id: "goal-1", ...goalData };
    await db.prismaAdmin.goal.create({ data: goalData });

    assert.equal(await entryState(A, "signals"), KEPT);
  });
});

/** What `prisma.$transaction([a, b])` put on the wire with injection on. Printed, not pinned. */
let batchUnderInjection: string[] = [];

describe("with RLS context injection on, as in production", () => {
  beforeEach(() => { process.env.RLS_CONTEXT_INJECTION = "true"; });
  after(() => {
    // For the record: each write of an array transaction is wrapped with its
    // own set_config by the RLS extension. Whether that keeps the array one
    // transaction is src/lib/db.ts's concern, outside this change.
    console.log(`# prisma.$transaction([a, b]) with RLS injection on reached the wire as: ${batchUnderInjection.join(" | ")}`);
  });

  // A Prisma promise is lazy: it is sent when awaited. The await has to happen
  // inside the context, as it does in a route under withAuth, or the query
  // goes out with no context at all.
  const asStudentA = <T>(work: () => PromiseLike<T>) =>
    withRlsContext({ userId: A, role: "student", studentId: A }, async () => await work());

  it("a plain write is sent with its RLS context and still clears the entry", async () => {
    writtenRow = { id: "goal-1", ...goalData };
    await asStudentA(() => db.prisma.goal.create({ data: goalData }));

    assert.deepEqual([...wire], [{ kind: "batch", actions: ["raw.executeRaw", "Goal.createOne"] }]);
    assert.equal(await entryState(A, "signals"), READ_AGAIN);
    assert.equal(await entryState(B, "signals"), KEPT);
  });

  it("a batch transaction still clears the entry for each write", async () => {
    writtenRow = { id: "row", studentId: A };
    await asStudentA(() => db.prisma.$transaction([
      db.prisma.resumeData.upsert({ where: { studentId: A }, create: { studentId: A, data: "{}" }, update: { data: "{}" } }),
      db.prisma.careerDiscovery.update({ where: { studentId: A }, data: { status: "complete" } }),
    ]));

    // Not asserted, recorded: what the wire saw. See the note below the suite.
    batchUnderInjection = wire.map((call) => `${call.kind}[${call.actions.join(", ")}]`);
    assert.equal(await entryState(A, "signals"), READ_AGAIN);
    assert.equal(await entryState(B, "signals"), KEPT);
  });

  it("an interactive transaction still clears the entry", async () => {
    writtenRow = { id: "cert-1", studentId: A, certType: "ready-to-work", status: "completed" };
    await asStudentA(() => db.prisma.$transaction(async (tx) => {
      await tx.certification.update({ where: { id: "cert-1" }, data: { status: "completed" } });
    }));

    assert.equal(await entryState(A, "signals"), READ_AGAIN);
  });
});

describe("what a write does not clear", () => {
  it("a task write through the app client clears nothing, because no task value is kept", async () => {
    writtenRow = { id: "task-1", studentId: A, createdById: A, title: "Call the office", status: "open" };
    await db.prisma.studentTask.create({ data: { studentId: A, createdById: A, title: "Call the office" } });

    assert.equal(await entryState(A, "signals"), KEPT);
  });

  it("a read clears nothing", async () => {
    writtenRow = { id: "goal-1", ...goalData };
    await db.prisma.goal.findFirst({ where: { studentId: A } });

    assert.equal(await entryState(A, "signals"), KEPT);
  });
});
