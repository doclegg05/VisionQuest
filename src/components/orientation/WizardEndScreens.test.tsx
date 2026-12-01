import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToString } from "react-dom/server";
import { WizardAwaitingInstructor, WizardWatchVideo } from "./WizardEndScreens";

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
