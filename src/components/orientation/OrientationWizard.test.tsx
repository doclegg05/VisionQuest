import { describe, it, test } from "node:test";
import assert from "node:assert/strict";
import { renderToString } from "react-dom/server";
import { postOrientationCompletion, WizardAwaitingInstructor } from "./OrientationWizard";

function fetchStub(
  impl: () => Promise<Response> | never
): typeof fetch & { calls: { input: RequestInfo | URL; init?: RequestInit }[] } {
  const calls: { input: RequestInfo | URL; init?: RequestInit }[] = [];
  const stub = (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ input, init });
    return impl();
  };
  return Object.assign(stub as typeof fetch, { calls });
}

test("postOrientationCompletion returns true and posts to the complete route on a 2xx response", async () => {
  const fetchFn = fetchStub(() =>
    Promise.resolve(new Response(JSON.stringify({ success: true }), { status: 200 }))
  );

  const saved = await postOrientationCompletion(fetchFn);

  assert.equal(saved, true);
  assert.equal(fetchFn.calls.length, 1);
  assert.equal(fetchFn.calls[0].input, "/api/orientation/complete");
  assert.equal(fetchFn.calls[0].init?.method, "POST");
});

test("postOrientationCompletion returns false on a non-2xx response", async () => {
  const fetchFn = fetchStub(() =>
    Promise.resolve(new Response(JSON.stringify({ error: "nope" }), { status: 500 }))
  );

  const saved = await postOrientationCompletion(fetchFn);

  assert.equal(saved, false);
});

test("postOrientationCompletion returns false (never throws) when fetch rejects", async () => {
  const fetchFn = fetchStub(() => Promise.reject(new Error("network down")));

  const saved = await postOrientationCompletion(fetchFn);

  assert.equal(saved, false);
});

// FS7: the screen a student sees when only their instructor's checks are left
// ends with one clear way home and says what happens next.
describe("WizardAwaitingInstructor", () => {
  const pendingItems = [
    { id: "a", label: "Meet with your instructor" },
    { id: "b", label: "Tour the classroom" },
  ];

  function render(items = pendingItems): string {
    return renderToString(<WizardAwaitingInstructor pendingItems={items} />);
  }

  it("has exactly one primary link, and it goes home", () => {
    const html = render();
    const primaries = html.match(/<a [^>]*class="[^"]*primary-button[^"]*"[^>]*>/g) ?? [];
    assert.equal(primaries.length, 1, "one primary action on the last screen");
    assert.match(primaries[0] ?? "", /href="\/dashboard"/);
    assert.ok(!/<button/.test(html), "no other button competes with the way home");
    assert.match(html, />Go to Home</);
  });

  it("says the instructor is checking and what happens next", () => {
    const html = render();
    assert.match(html, /Waiting on your instructor/);
    assert.match(html, /Your instructor needs to check 2 steps\./);
    assert.match(html, /When they do, your orientation is done\./);
    assert.ok(!html.includes("Almost there"), "the old ending had no way out");
    assert.ok(!html.includes("Onboarded"), "a word the student never sees anywhere else");
  });

  it("names each step the instructor is checking", () => {
    const html = render();
    for (const item of pendingItems) assert.ok(html.includes(item.label), item.label);
  });

  it("uses the singular for one step", () => {
    assert.match(render(pendingItems.slice(0, 1)), /Your instructor needs to check 1 step\./);
  });
});
