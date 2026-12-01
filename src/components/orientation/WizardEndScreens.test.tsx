import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToString } from "react-dom/server";
import { WizardAwaitingApproval, WizardAwaitingInstructor, WizardWatchVideo } from "./WizardEndScreens";

const primaryLinks = (html: string) => html.match(/<a [^>]*class="[^"]*primary-button[^"]*"[^>]*>/g) ?? [];

// FS7: the screen a student sees when only their instructor's checks are left.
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
    const primaries = primaryLinks(html);
    assert.equal(primaries.length, 1, "one primary action on the last screen");
    assert.match(primaries[0] ?? "", /href="\/dashboard"/);
    assert.ok(!/<button/.test(html), "no other button competes with the way home");
    assert.match(html, />Go to Home</);
  });

  it("says the instructor will check, that the work is saved, and where a step sent back shows up", () => {
    const html = render();
    assert.match(html, /Your instructor will check 2 steps\. Your work is saved\./);
    assert.match(html, /You can leave now\. If your instructor needs you to fix something, you will see it here\./);
    assert.ok(!html.includes("your orientation is done"), "not true when the instructor sends a step back");
    assert.ok(!html.includes("Almost there"));
  });

  it("marks each sent step as sent to the instructor, with a clock, not a check mark", () => {
    const html = render();
    for (const item of pendingItems) assert.ok(html.includes(item.label), item.label);
    assert.equal(html.match(/Sent to your instructor/g)?.length, 2);
    assert.ok(!html.includes("✓"), "a check mark reads as finished");
    assert.equal(html.match(/<svg/g)?.length, 2, "one clock per sent step");
  });

  it("uses the singular for one step", () => {
    assert.match(render(pendingItems.slice(0, 1)), /Your instructor will check 1 step\. Your work is saved\./);
  });

  it("has a heading that can take focus", () => {
    assert.match(render(), /<h2[^>]*tabindex="-1"[^>]*>You did your part</);
  });
});

describe("WizardWatchVideo", () => {
  it("names the one step left and links to the video's section on this page", () => {
    const html = renderToString(<WizardWatchVideo othersWaiting={false} />);
    const primaries = primaryLinks(html);
    assert.equal(primaries.length, 1);
    assert.match(primaries[0] ?? "", /href="#orientation-welcome-video"/);
    assert.match(html, />Go to the video</);
    assert.match(html, /Watch the welcome video above\. It is your last step\.</);
    assert.ok(!html.includes("You did your part"), "the student still has a step");
    assert.match(html, /<h2[^>]*tabindex="-1"[^>]*>One more step</);
  });

  it("says the instructor checks the other steps when some are waiting", () => {
    const html = renderToString(<WizardWatchVideo othersWaiting />);
    assert.match(html, /Watch the welcome video above\. It is your last step\. Then your instructor will check your other steps\./);
  });
});

// FS10: the screens a student sees while the instructor has not approved orientation.
describe("WizardAwaitingApproval", () => {
  it("says the work is saved and the instructor opens the rest, with one link, to Help", () => {
    const html = renderToString(<WizardAwaitingApproval />);
    assert.match(html, /Your instructor will check your orientation/);
    assert.match(html, /Your work is saved\. Your instructor will approve it\. Then the rest of VisionQuest opens\./);
    const primaries = primaryLinks(html);
    assert.equal(primaries.length, 1);
    assert.match(primaries[0] ?? "", /href="\/help"/);
    assert.match(primaries[0] ?? "", /min-h-11/);
    assert.ok(!html.includes("/dashboard"));
    assert.ok(!html.includes("Orientation Complete"), "no celebration again");
  });
});

describe("WizardAwaitingInstructor while locked", () => {
  it("points to Help, not home", () => {
    const html = renderToString(<WizardAwaitingInstructor pendingItems={[{ id: "a", label: "Tour" }]} locked />);
    assert.ok(!html.includes("/dashboard"));
    assert.match(primaryLinks(html)[0] ?? "", /href="\/help"/);
  });
});
