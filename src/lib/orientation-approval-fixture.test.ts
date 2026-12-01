import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseState } from "./progression/engine";
import {
  approveOrientationForFixture,
  removeOrientationApprovalForFixture,
  type FixtureApprovalClient,
} from "./orientation-approval-fixture";

// FS10: seeds and the demo approve a student and save the milestone together,
// so no test or demo account sits approved but not marked complete. An
// in-memory stand-in for the four tables the helper touches.

interface Row { state: string; version: number }

function fakeClient() {
  const approvals = new Map<string, string>();
  const events = new Set<string>();
  const progression = new Map<string, Row>();
  const client = {
    orientationApproval: {
      createMany: async ({ data }: { data: Array<{ studentId: string; source: string }>; skipDuplicates: true }) => {
        let count = 0;
        for (const row of data) if (!approvals.has(row.studentId)) { approvals.set(row.studentId, row.source); count++; }
        return { count };
      },
      deleteMany: async ({ where }: { where: { studentId: string } }) => {
        const had = approvals.delete(where.studentId);
        return { count: had ? 1 : 0 };
      },
    },
    progressionEvent: {
      createMany: async ({ data }: { data: Array<{ studentId: string; eventType: string; sourceId: string }>; skipDuplicates: true }) => {
        let count = 0;
        for (const row of data) {
          const key = `${row.studentId}:${row.eventType}:${row.sourceId}`;
          if (!events.has(key)) { events.add(key); count++; }
        }
        return { count };
      },
      deleteMany: async ({ where }: { where: { studentId: string } }) => {
        let count = 0;
        for (const key of [...events]) if (key.startsWith(`${where.studentId}:orientation_complete`)) { events.delete(key); count++; }
        return { count };
      },
    },
    progression: {
      findUnique: async ({ where }: { where: { studentId: string } }) => progression.get(where.studentId) ?? null,
      create: async ({ data }: { data: { studentId: string; state: string } }) => {
        progression.set(data.studentId, { state: data.state, version: 0 });
        return {};
      },
      deleteMany: async ({ where }: { where: { studentId: string } }) => ({ count: progression.delete(where.studentId) ? 1 : 0 }),
      update: async ({ where, data }: { where: { studentId: string; version: number }; data: { state: string; version: { increment: number } } }) => {
        const row = progression.get(where.studentId);
        assert.ok(row && row.version === where.version, "updates the version it read");
        progression.set(where.studentId, { state: data.state, version: row.version + data.version.increment });
        return {};
      },
    },
  };
  // The stand-in implements only the calls the helpers make.
  return { client: client as unknown as FixtureApprovalClient, approvals, events, progression };
}

describe("approveOrientationForFixture", () => {
  it("writes the approval and the milestone for a student with no progression row", async () => {
    const db = fakeClient();
    await approveOrientationForFixture(db.client, "s1", "seed");
    assert.equal(db.approvals.get("s1"), "seed");
    const state = parseState(db.progression.get("s1")!.state);
    assert.equal(state.orientationComplete, true);
    assert.ok(state.achievements.includes("orientation:complete"));
    assert.equal(state.xp, 75);
    assert.equal(db.events.size, 1);
  });

  it("marks an existing state complete and bumps its version", async () => {
    const db = fakeClient();
    db.progression.set("s1", { state: JSON.stringify({ xp: 10 }), version: 3 });
    await approveOrientationForFixture(db.client, "s1", "demo");
    assert.equal(db.approvals.get("s1"), "demo");
    assert.equal(db.progression.get("s1")!.version, 4);
    assert.equal(parseState(db.progression.get("s1")!.state).orientationComplete, true);
  });

  it("changes nothing the second time", async () => {
    const db = fakeClient();
    await approveOrientationForFixture(db.client, "s1", "seed");
    const before = { ...db.progression.get("s1")! };
    await approveOrientationForFixture(db.client, "s1", "seed");
    assert.deepEqual(db.progression.get("s1"), before);
    assert.equal(db.events.size, 1);
  });

  it("sets the flag without the points again when the event already exists", async () => {
    const db = fakeClient();
    await approveOrientationForFixture(db.client, "s1", "seed");
    db.progression.set("s1", { state: JSON.stringify({ xp: 75 }), version: 1 });
    await approveOrientationForFixture(db.client, "s1", "seed");
    const state = parseState(db.progression.get("s1")!.state);
    assert.equal(state.orientationComplete, true);
    assert.equal(state.xp, 75, "no second award");
  });
});

describe("removeOrientationApprovalForFixture", () => {
  it("removes the approval and the milestone, so the student is locked again", async () => {
    const db = fakeClient();
    await approveOrientationForFixture(db.client, "s1", "seed");
    await removeOrientationApprovalForFixture(db.client, "s1");
    assert.equal(db.approvals.has("s1"), false);
    assert.equal(db.events.size, 0);
    assert.equal(db.progression.has("s1"), false);
  });
});

describe("approveOrientationForFixture and a state already marked complete", () => {
  it("adds only the approval for a student the backfill marked complete: no event, no points", async () => {
    const db = fakeClient();
    db.progression.set("demo-1", { state: JSON.stringify({ orientationComplete: true }), version: 2 });
    await approveOrientationForFixture(db.client, "demo-1", "demo");
    assert.equal(db.approvals.get("demo-1"), "demo");
    assert.equal(db.events.size, 0, "an event here would record points the state never got");
    assert.deepEqual(db.progression.get("demo-1"), { state: JSON.stringify({ orientationComplete: true }), version: 2 });
  });

  it("saves the event and the points together for a student not yet complete", async () => {
    const db = fakeClient();
    db.progression.set("s1", { state: JSON.stringify({ xp: 10 }), version: 0 });
    await approveOrientationForFixture(db.client, "s1", "seed");
    assert.equal(db.events.size, 1);
    assert.equal(parseState(db.progression.get("s1")!.state).xp, 85);
  });
});
