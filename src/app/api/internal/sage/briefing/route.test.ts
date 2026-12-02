import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";

const findManyMock = mock.fn<(...args: unknown[]) => Promise<unknown>>();
mock.module("@/lib/db", {
  namedExports: { prismaAdmin: { student: { findMany: findManyMock } } },
});

const enqueueJobMock = mock.fn<(...args: unknown[]) => Promise<string | null>>(
  async () => "job-1",
);
mock.module("@/lib/jobs", { namedExports: { enqueueJob: enqueueJobMock } });

const autopilotEnabledMock = mock.fn(() => true);
mock.module("@/lib/sage/briefing", {
  namedExports: {
    isAutopilotEnabled: autopilotEnabledMock,
    utcPanelDate: () => new Date(Date.UTC(2026, 6, 8)),
  },
});

let route: typeof import("./route");
before(async () => {
  route = await import("./route");
});

function request(auth?: string): Request {
  return new Request("http://localhost:3000/api/internal/sage/briefing", {
    method: "POST",
    headers: auth ? { authorization: auth } : {},
  });
}

describe("POST /api/internal/sage/briefing", () => {
  beforeEach(() => {
    process.env.CRON_SECRET = "test-cron-secret";
    findManyMock.mock.resetCalls();
    enqueueJobMock.mock.resetCalls();
    autopilotEnabledMock.mock.mockImplementation(() => true);
    findManyMock.mock.mockImplementation(async () => [{ id: "s1" }, { id: "s2" }]);
  });
  afterEach(() => {
    delete process.env.CRON_SECRET;
  });

  it("401s without a bearer token", async () => {
    const res = await route.POST(request());
    assert.equal(res.status, 401);
    assert.equal(enqueueJobMock.mock.callCount(), 0);
  });

  it("401s with the wrong bearer token", async () => {
    const res = await route.POST(request("Bearer wrong-secret"));
    assert.equal(res.status, 401);
  });

  it("401s when CRON_SECRET is unset (never open by misconfiguration)", async () => {
    delete process.env.CRON_SECRET;
    const res = await route.POST(request("Bearer anything"));
    assert.equal(res.status, 401);
  });

  it("reports disabled without touching the DB when autopilot is off", async () => {
    autopilotEnabledMock.mock.mockImplementation(() => false);
    const res = await route.POST(request("Bearer test-cron-secret"));
    const body = (await res.json()) as { success: boolean; data: { disabled: boolean } };
    assert.equal(res.status, 200);
    assert.equal(body.data.disabled, true);
    assert.equal(findManyMock.mock.callCount(), 0);
  });

  it("enqueues one dedupe-keyed job per active student", async () => {
    const res = await route.POST(request("Bearer test-cron-secret"));
    const body = (await res.json()) as { success: boolean; data: { enqueued: number; total: number } };
    assert.equal(body.data.enqueued, 2);
    assert.equal(body.data.total, 2);
    const firstArg = enqueueJobMock.mock.calls[0].arguments[0] as {
      type: string;
      dedupeKey: string;
      payload: { studentId: string };
    };
    assert.equal(firstArg.type, "sage_briefing");
    assert.equal(firstArg.dedupeKey, "sage_briefing:s1:2026-07-08");
  });

  it("caps fan-out at 50 and reports the cap (no silent truncation)", async () => {
    findManyMock.mock.mockImplementation(async () =>
      Array.from({ length: 60 }, (_, i) => ({ id: `s${i}` })),
    );
    const res = await route.POST(request("Bearer test-cron-secret"));
    const body = (await res.json()) as {
      data: { enqueued: number; total: number; capped: boolean };
    };
    assert.equal(body.data.total, 60);
    assert.equal(body.data.enqueued, 50);
    assert.equal(body.data.capped, true);
  });
});

// FS14: a briefing is a home-page panel from Sage, and both stay closed until
// an instructor approves the student's orientation (FS10). The roster stub
// applies the route's own `where`, so the filter itself is under test.
describe("POST /api/internal/sage/briefing and the orientation lock (FS14)", () => {
  interface RosterRow {
    id: string;
    role: string;
    isActive: boolean;
    demoAccount: string | null;
    orientationApprovedAt: Date | null;
  }
  const ROSTER: RosterRow[] = [
    { id: "approved", role: "student", isActive: true, demoAccount: null, orientationApprovedAt: new Date("2026-11-30") },
    { id: "locked", role: "student", isActive: true, demoAccount: null, orientationApprovedAt: null },
    { id: "teacher", role: "teacher", isActive: true, demoAccount: null, orientationApprovedAt: null },
  ];
  function matches(row: RosterRow, where: Record<string, unknown>): boolean {
    return Object.entries(where).every(([key, want]) => {
      const have = row[key as keyof RosterRow];
      if (want && typeof want === "object" && "not" in want) return have !== (want as { not: unknown }).not;
      return have === want;
    });
  }

  beforeEach(() => {
    process.env.CRON_SECRET = "test-cron-secret";
    enqueueJobMock.mock.resetCalls();
    autopilotEnabledMock.mock.mockImplementation(() => true);
    findManyMock.mock.mockImplementation(async (args: unknown) => {
      const { where } = args as { where: Record<string, unknown> };
      return ROSTER.filter((row) => matches(row, where)).map(({ id }) => ({ id }));
    });
  });
  afterEach(() => {
    delete process.env.CRON_SECRET;
  });

  it("enqueues no briefing for a student whose orientation is not approved, nor for staff", async () => {
    const res = await route.POST(request("Bearer test-cron-secret"));
    assert.equal(res.status, 200);
    const queued = enqueueJobMock.mock.calls.map((call) => (call.arguments[0] as { payload: { studentId: string } }).payload.studentId);
    assert.deepEqual(queued, ["approved"]);
  });

  it("enqueues an approved student's job exactly as before", async () => {
    await route.POST(request("Bearer test-cron-secret"));
    const job = enqueueJobMock.mock.calls[0]?.arguments[0] as { type: string; dedupeKey: string; payload: unknown };
    assert.equal(job.type, "sage_briefing");
    assert.equal(job.dedupeKey, "sage_briefing:approved:2026-07-08");
    assert.deepEqual(job.payload, { studentId: "approved" });
  });
});
