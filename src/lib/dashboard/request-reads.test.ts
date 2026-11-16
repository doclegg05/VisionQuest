import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { before, beforeEach, describe, it, mock } from "node:test";

// The student layout and the dashboard page are separate components in one
// request, and both need the same few rows. These cases pin that each row is
// read once per request, and that the memo never outlives the request or
// crosses to another student.

interface Call { model: string; studentId: string }
const calls: Call[] = [];
let failNextGoalCount = false;

/** What each student's rows hold, so a crossed read shows up as a wrong value. */
const PLANNING_GOALS: Record<string, number> = { "stu-a": 2, "stu-b": 7 };

const record = (model: string, where: { studentId: string }) => { calls.push({ model, studentId: where.studentId }); };

mock.module("@/lib/db", {
  exports: {
    prisma: {
      goal: {
        count: async ({ where }: { where: { studentId: string } }) => {
          record("goal", where);
          if (failNextGoalCount) { failNextGoalCount = false; throw new Error("database offline"); }
          return PLANNING_GOALS[where.studentId] ?? 0;
        },
      },
      progression: { findUnique: async ({ where }: { where: { studentId: string } }) => { record("progression", where); return { state: `state-of-${where.studentId}` }; } },
      orientationProgress: { count: async ({ where }: { where: { studentId: string } }) => { record("orientationProgress", where); return 3; } },
      resumeData: { findUnique: async ({ where }: { where: { studentId: string } }) => { record("resumeData", where); return { id: `resume-of-${where.studentId}` }; } },
      application: { count: async ({ where }: { where: { studentId: string } }) => { record("application", where); return 1; } },
      studentAlert: { count: async ({ where }: { where: { studentId: string } }) => { record("studentAlert", where); return 4; } },
    },
  },
});

/** One store per request, as Next keeps one: `headers()` resolves to the same object all through a request. */
const requestScope = new AsyncLocalStorage<{ headers: Headers }>();
const inRequest = <T>(work: () => Promise<T>) => requestScope.run({ headers: new Headers() }, work);

mock.module("next/headers", {
  exports: {
    headers: async () => {
      const store = requestScope.getStore();
      if (!store) throw new Error("`headers` was called outside a request scope.");
      return store.headers;
    },
  },
});

let studentRequestReads: typeof import("./request-reads").studentRequestReads;

before(async () => {
  ({ studentRequestReads } = await import("./request-reads"));
});

beforeEach(() => {
  calls.length = 0;
  failNextGoalCount = false;
});

const countOf = (model: string) => calls.filter((call) => call.model === model).length;

describe("studentRequestReads", () => {
  it("reads each row once in a request, however many callers ask", async () => {
    await inRequest(async () => {
      // The layout and the page each ask for their own handle.
      const layout = await studentRequestReads("stu-a");
      const page = await studentRequestReads("stu-a");
      const values = await Promise.all([
        layout.planningGoalCount(), page.planningGoalCount(), page.planningGoalCount(),
        layout.progression(), page.progression(),
        layout.orientationDoneCount(), page.orientationDoneCount(),
        page.resume(), page.resume(),
        page.applicationCount(), page.applicationCount(),
        page.visibleAlertCount(), page.visibleAlertCount(),
      ]);

      assert.deepEqual(values.slice(0, 3), [2, 2, 2]);
    });

    for (const model of ["goal", "progression", "orientationProgress", "resumeData", "application", "studentAlert"]) {
      assert.equal(countOf(model), 1, `${model} was read ${countOf(model)} times in one request`);
    }
  });

  it("reads nothing a caller did not ask for", async () => {
    await inRequest(async () => {
      const reads = await studentRequestReads("stu-a");
      await reads.planningGoalCount();
    });

    assert.deepEqual(calls, [{ model: "goal", studentId: "stu-a" }]);
  });

  it("reads again in the next request: nothing is kept between requests", async () => {
    await inRequest(async () => { await (await studentRequestReads("stu-a")).planningGoalCount(); });
    await inRequest(async () => { await (await studentRequestReads("stu-a")).planningGoalCount(); });

    assert.equal(countOf("goal"), 2);
  });

  it("keeps two students apart inside one request", async () => {
    await inRequest(async () => {
      const a = await studentRequestReads("stu-a");
      const b = await studentRequestReads("stu-b");

      assert.equal(await a.planningGoalCount(), 2);
      assert.equal(await b.planningGoalCount(), 7);
      assert.deepEqual(await b.progression(), { state: "state-of-stu-b" });
      assert.deepEqual(await a.progression(), { state: "state-of-stu-a" });
    });

    assert.deepEqual(
      calls.filter((call) => call.model === "goal").map((call) => call.studentId),
      ["stu-a", "stu-b"],
    );
  });

  it("keeps two requests running at once apart", async () => {
    const [first, second] = await Promise.all([
      inRequest(async () => (await studentRequestReads("stu-a")).planningGoalCount()),
      inRequest(async () => (await studentRequestReads("stu-a")).planningGoalCount()),
    ]);

    assert.deepEqual([first, second], [2, 2]);
    assert.equal(countOf("goal"), 2);
  });

  it("does not memoize outside a request, where there is nothing to scope it to", async () => {
    await (await studentRequestReads("stu-a")).planningGoalCount();
    await (await studentRequestReads("stu-a")).planningGoalCount();

    assert.equal(countOf("goal"), 2);
  });

  it("a failed read fails every caller in that request and is gone in the next", async () => {
    failNextGoalCount = true;
    await inRequest(async () => {
      const reads = await studentRequestReads("stu-a");
      await assert.rejects(reads.planningGoalCount(), /database offline/);
      await assert.rejects(reads.planningGoalCount(), /database offline/);
    });
    assert.equal(countOf("goal"), 1);

    assert.equal(await inRequest(async () => (await studentRequestReads("stu-a")).planningGoalCount()), 2);
  });
});
