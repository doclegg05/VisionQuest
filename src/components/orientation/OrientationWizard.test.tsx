import { describe, it, test } from "node:test";
import assert from "node:assert/strict";
import { renderToString } from "react-dom/server";
import { WELCOME_VIDEO_ORIENTATION_ITEM_ID } from "@/lib/orientation-welcome-video";
import {
  orientationEndState,
  postOrientationCompletion,
  WizardAwaitingInstructor,
  WizardWatchVideo,
} from "./OrientationWizard";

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

// FS7: the wizard ends with "You did your part" only when every item, the
// welcome video included, is completed or waiting on the instructor: the same
// rule as the next step (orientationWaitsForInstructor).
describe("orientationEndState", () => {
  const VIDEO = WELCOME_VIDEO_ORIENTATION_ITEM_ID;
  const item = (id: string, completed: boolean, verificationStatus: string | null = null) =>
    ({ id, completed, verificationStatus });

  it("is complete when every item is completed", () => {
    assert.equal(orientationEndState([item("a", true), item(VIDEO, true)]), "complete");
  });

  it("waits on the instructor when every item is completed or pending and one is pending", () => {
    assert.equal(orientationEndState([item("a", true), item("b", false, "pending"), item(VIDEO, true)]), "waitingOnInstructor");
  });

  it("leaves a step to the student while the welcome video is not watched", () => {
    assert.equal(orientationEndState([item("a", true), item("b", false, "pending"), item(VIDEO, false)]), "studentStepsLeft");
    assert.equal(orientationEndState([item("a", true), item(VIDEO, false)]), "studentStepsLeft");
  });

  it("leaves a step to the student when a claim was declined or never made", () => {
    assert.equal(orientationEndState([item("a", false, "declined"), item("b", false, "pending")]), "studentStepsLeft");
    assert.equal(orientationEndState([item("a", false), item("b", false, "pending")]), "studentStepsLeft");
  });

  it("counts what this visit finished and sent before the item list is read again", () => {
    const items = [item("a", false), item("b", false), item(VIDEO, true)];
    const finished = { completedIds: new Set(["a"]), pendingIds: new Set(["b"]) };
    assert.equal(orientationEndState(items, finished), "waitingOnInstructor");
    assert.equal(orientationEndState(items, { completedIds: new Set(["a", "b"]) }), "complete");
  });
});

describe("WizardWatchVideo", () => {
  it("names the one step left and links to the video on this page", () => {
    const html = renderToString(<WizardWatchVideo />);
    const primaries = html.match(/<a [^>]*class="[^"]*primary-button[^"]*"[^>]*>/g) ?? [];
    assert.equal(primaries.length, 1);
    assert.match(primaries[0] ?? "", /href="#orientation-welcome-title"/);
    assert.match(html, />Go to the video</);
    assert.match(html, /Watch the welcome video at the top of this page/);
    assert.ok(!html.includes("You did your part"), "the student still has a step");
  });
});
