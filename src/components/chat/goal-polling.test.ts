import assert from "node:assert/strict";
import { afterEach, beforeEach, it, mock } from "node:test";
import { startGoalChecks } from "./goal-polling";

const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
let cancel: (() => void) | undefined;
beforeEach(() => { mock.timers.enable({ apis: ["setTimeout"] }); });
afterEach(() => { cancel?.(); cancel = undefined; mock.restoreAll(); mock.timers.reset(); });

it("cancels a scheduled poll before it makes any request", async () => {
  const fetch = mock.method(globalThis, "fetch", async () => { throw new Error("unexpected fetch"); });
  cancel = startGoalChecks("reply-1", () => assert.fail("unexpected capture"));
  cancel();
  mock.timers.tick(30_000);
  await flush();
  assert.equal(fetch.mock.callCount(), 0);
});

it("never overlaps slow requests and aborts an in-flight request on cleanup", async () => {
  let resolve!: (value: Response) => void;
  let signal: AbortSignal | undefined;
  const fetch = mock.method(globalThis, "fetch", async (_url: RequestInfo | URL, options?: RequestInit) => {
    signal = options?.signal as AbortSignal;
    return new Promise<Response>((done) => { resolve = done; });
  });
  const captured = mock.fn();
  cancel = startGoalChecks("reply-1", captured);
  mock.timers.tick(3000);
  mock.timers.tick(30_000);
  assert.equal(fetch.mock.callCount(), 1);
  cancel();
  assert.equal(signal?.aborted, true);
  resolve(Response.json({ goals: [{ level: "weekly" }] }));
  await flush();
  mock.timers.tick(30_000);
  assert.equal(captured.mock.callCount(), 0);
  assert.equal(fetch.mock.callCount(), 1);
});

it("ignores a response body that finishes after cancellation", async () => {
  let resolve!: (value: unknown) => void;
  mock.method(globalThis, "fetch", async () => ({
    ok: true,
    json: () => new Promise((done) => { resolve = done; }),
  } as Response));
  const captured = mock.fn();
  cancel = startGoalChecks("reply-1", captured);
  mock.timers.tick(3000);
  await flush();
  cancel();
  resolve({ goals: [{ level: "weekly" }] });
  await flush();
  assert.equal(captured.mock.callCount(), 0);
});

it("stops after five checks when no goal names the reply, failed responses included", async () => {
  const fetch = mock.method(globalThis, "fetch", async () => new Response(null, { status: 503 }));
  cancel = startGoalChecks("reply-1", () => assert.fail("a failed response hands over nothing"));
  for (let i = 0; i < 8; i++) {
    mock.timers.tick(3000);
    await flush();
  }
  assert.equal(fetch.mock.callCount(), 5);
});

it("hands over the goal list on every check, and network errors use up the same budget", async () => {
  let attempt = 0;
  const fetch = mock.method(globalThis, "fetch", async () => {
    if (++attempt % 2 === 0) throw new Error("offline");
    return Response.json({ goals: [{ level: "weekly", sourceMessageId: "another-reply" }] });
  });
  const handed = mock.fn();
  cancel = startGoalChecks("reply-1", handed);
  for (let i = 0; i < 8; i++) {
    mock.timers.tick(3000);
    await flush();
  }
  assert.equal(fetch.mock.callCount(), 5);
  assert.equal(handed.mock.callCount(), 3, "checks 1, 3 and 5 answered");
  assert.deepEqual(handed.mock.calls[0]?.arguments, [[{ level: "weekly", sourceMessageId: "another-reply" }]]);
});

// FS4: the chat rebuilds every receipt from each list with the reload's rule,
// so the loop only reads and hands over; it stops once a goal names the reply.
it("stops after the check that finds a goal naming the reply", async () => {
  const goals = [{ level: "bhag", sourceMessageId: "reply-1" }, { level: "monthly", sourceMessageId: "reply-1" }];
  const fetch = mock.method(globalThis, "fetch", async () => Response.json({ goals }));
  const handed = mock.fn();
  cancel = startGoalChecks("reply-1", handed);
  mock.timers.tick(3000);
  await flush();
  mock.timers.tick(30_000);
  await flush();
  assert.equal(fetch.mock.callCount(), 1);
  assert.deepEqual(handed.mock.calls.map((call) => call.arguments), [[goals]]);
});

it("hands over nothing when the body is not a goal list", async () => {
  mock.method(globalThis, "fetch", async () => Response.json({ goals: "nope" }));
  cancel = startGoalChecks("reply-1", () => assert.fail("not a list"));
  mock.timers.tick(3000);
  await flush();
});
