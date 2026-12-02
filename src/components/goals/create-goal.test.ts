import { afterEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { GOAL_CONTENT_MAX_LENGTH, GOAL_CONTENT_TOO_LONG_CODE } from "@/lib/goals";
import {
  createGoal,
  GOAL_SAVE_FAILED,
  GOAL_TOO_LONG,
  GoalSaveError,
  submitFirstGoal,
} from "./create-goal";

const SAVED = {
  id: "g1",
  level: "bhag",
  content: "welder",
  status: "active",
  parentId: null,
  createdAt: "2026-12-01T12:00:00.000Z",
};

function okResponse() {
  return new Response(JSON.stringify({ goal: SAVED }), { status: 201 });
}

type FetchCall = { url: string; init?: RequestInit };

function stubFetch(handler: () => Promise<Response>): FetchCall[] {
  const calls: FetchCall[] = [];
  mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return handler();
  });
  return calls;
}

afterEach(() => mock.restoreAll());

describe("submitFirstGoal: the empty Goals page's save (FS8)", () => {
  it("creates one Big Vision through the create route", async () => {
    const calls = stubFetch(async () => okResponse());
    const result = await submitFirstGoal("  welder  ", { current: false });
    assert.equal(result, "saved");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "/api/goals");
    assert.equal(calls[0].init?.method, "POST");
    assert.deepEqual(JSON.parse(String(calls[0].init?.body)), {
      level: "bhag",
      content: "welder",
      status: "active",
      parentId: null,
    });
  });

  it("does nothing for an empty or spaces-only answer", async () => {
    const calls = stubFetch(async () => okResponse());
    assert.equal(await submitFirstGoal("", { current: false }), "skipped");
    assert.equal(await submitFirstGoal("   ", { current: false }), "skipped");
    assert.equal(calls.length, 0);
  });

  it("ignores a second tap while the first save is still going", async () => {
    // Every pending reply is released, so a missing guard fails here instead of hanging.
    const pending: Array<(response: Response) => void> = [];
    const calls = stubFetch(() => new Promise<Response>((resolve) => pending.push(resolve)));
    const inFlight = { current: false };
    const first = submitFirstGoal("welder", inFlight);
    const second = submitFirstGoal("welder", inFlight);
    for (const resolve of pending) resolve(okResponse());
    assert.equal(await second, "skipped");
    assert.equal(await first, "saved");
    assert.equal(calls.length, 1);
    assert.equal(await submitFirstGoal("welder", inFlight), "skipped", "no second save before the page moves on");
    assert.equal(calls.length, 1);
  });

  it("lets the student try again after a failed save", async () => {
    let fail = true;
    const calls = stubFetch(async () => (fail ? new Response("{}", { status: 500 }) : okResponse()));
    const inFlight = { current: false };
    await assert.rejects(submitFirstGoal("welder", inFlight), GoalSaveError);
    fail = false;
    assert.equal(await submitFirstGoal("welder", inFlight), "saved");
    assert.equal(calls.length, 2);
  });
});

describe("createGoal errors are plain words, with the detail kept (FS8 review A2)", () => {
  it("never shows the server's own error text", async () => {
    stubFetch(async () => new Response(JSON.stringify({ error: "Internal server error" }), { status: 500 }));
    const error = await createGoal("bhag", "welder").catch((caught: unknown) => caught);
    assert.ok(error instanceof GoalSaveError);
    assert.equal(error.message, GOAL_SAVE_FAILED);
    assert.equal(error.reason, "failed");
    assert.match(error.detail, /500/);
    assert.match(error.detail, /Internal server error/);
  });

  it("never shows the browser's network error", async () => {
    mock.method(globalThis, "fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    const error = await createGoal("bhag", "welder").catch((caught: unknown) => caught);
    assert.ok(error instanceof GoalSaveError);
    assert.equal(error.message, GOAL_SAVE_FAILED);
    assert.match(error.detail, /Failed to fetch/);
  });

  it("says the answer is too long, without asking the server, past the route's limit", async () => {
    const calls = stubFetch(async () => okResponse());
    const error = await createGoal("bhag", "a".repeat(GOAL_CONTENT_MAX_LENGTH + 1)).catch((caught: unknown) => caught);
    assert.ok(error instanceof GoalSaveError);
    assert.equal(error.message, GOAL_TOO_LONG);
    assert.equal(error.reason, "too_long");
    assert.equal(calls.length, 0);
  });

  it("says the answer is too long when the server still refuses it for length", async () => {
    stubFetch(async () =>
      // The route's answer carries its own code (round 3); src/app/api/goals/__tests__ uses the real one.
      new Response(
        JSON.stringify({
          error: `Goal content must be ${GOAL_CONTENT_MAX_LENGTH} characters or fewer.`,
          code: GOAL_CONTENT_TOO_LONG_CODE,
        }),
        { status: 400 },
      ),
    );
    const error = await createGoal("bhag", "welder").catch((caught: unknown) => caught);
    assert.ok(error instanceof GoalSaveError);
    assert.equal(error.reason, "too_long");
    assert.equal(error.message, GOAL_TOO_LONG);
  });

  it("treats a reply with no usable goal as a failed save", async () => {
    stubFetch(async () => new Response(JSON.stringify({ goal: { id: 7 } }), { status: 201 }));
    const error = await createGoal("bhag", "welder").catch((caught: unknown) => caught);
    assert.ok(error instanceof GoalSaveError);
    assert.equal(error.reason, "failed");
  });
});
