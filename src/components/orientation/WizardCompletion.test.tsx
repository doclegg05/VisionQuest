import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToString } from "react-dom/server";
import WizardCompletion from "./WizardCompletion";

const forms = [
  { title: "Attendance policy", type: "signed" as const },
  { title: "Tour the classroom", type: "read" as const },
];
const primaryLinks = (html: string) => html.match(/<a [^>]*class="[^"]*primary-button[^"]*"[^>]*>/g) ?? [];
const SIGNED_FORMS = /Your instructor has your signed forms\. Ask them if you need a copy\./;

// FS7: the complete screen celebrates once; a student coming back reads a plain page.
describe("WizardCompletion", () => {
  it("celebrates a completion made on this visit, with the emoji hidden from screen readers", () => {
    const html = renderToString(<WizardCompletion completedForms={forms} />).replaceAll("<!-- -->", "");
    assert.match(html, /<div[^>]*aria-hidden="true"[^>]*>🎉</);
    assert.match(html, /You finished your part</);
    // FS10: finishing earns nothing yet. The points come with the instructor's approval.
    assert.match(html, /You finished every step\. Your instructor will check your orientation\./);
    assert.ok(!html.includes("XP"), "no points are claimed before the approval");
    assert.ok(!html.includes("You signed all your documents"), "some steps are read or marked done, not signed");
    assert.match(html, /One choice before you go/);
    assert.match(html, SIGNED_FORMS);
    assert.ok(!html.includes("open this page again"));
    assert.equal(primaryLinks(html).length, 1);
    assert.match(primaryLinks(html)[0] ?? "", /href="\/dashboard"/);
  });

  // The approval rule needs only the required items: an optional one can still be with the instructor.
  it("says every step they need is done and an optional step is still with the instructor", () => {
    const html = renderToString(<WizardCompletion completedForms={forms} everyItemDone={false} stillWaitingCount={1} />).replaceAll("<!-- -->", "");
    assert.match(html, /You finished every step you need\. Your instructor will check your orientation\./);
    assert.match(html, /Your instructor will still check 1 optional step\./);
    assert.ok(!html.includes("You finished every step."), "not every step is done");
  });

  it("uses the plural for optional steps", () => {
    const html = renderToString(<WizardCompletion completedForms={forms} everyItemDone={false} stillWaitingCount={2} />);
    assert.match(html, /Your instructor will still check 2 optional steps\./);
  });

  it("shows a returning student a plain page with what they completed and no celebration", () => {
    const html = renderToString(<WizardCompletion completedForms={forms} celebrate={false} />);
    assert.match(html, /<h2[^>]*tabindex="-1"[^>]*>Your orientation is done</);
    for (const form of forms) {
      assert.match(html, new RegExp(`<li[^>]*><span aria-hidden="true"[^>]*>✓</span><span[^>]*>${form.title}</span></li>`));
    }
    assert.match(html, /<li class="[^"]*text-\[var\(--ink-strong\)\]/);
    assert.match(html, SIGNED_FORMS);
    for (const gone of ["🎉", "You finished your part", "75 XP", "One choice before you go"]) {
      assert.ok(!html.includes(gone), gone);
    }
    assert.equal(primaryLinks(html).length, 1);
    assert.match(html, />Go to Home</);
  });

  it("tells a returning student when an optional step is still with the instructor", () => {
    const html = renderToString(<WizardCompletion completedForms={forms} celebrate={false} everyItemDone={false} stillWaitingCount={1} />);
    assert.match(html, /Your instructor will still check 1 optional step\./);
  });
});

// FS10: while orientation waits on the instructor, home is closed.
describe("WizardCompletion while orientation is locked", () => {
  it("marks the finish with no exclamation, says the instructor opens the rest, and offers who to ask, not home", () => {
    const html = renderToString(<WizardCompletion completedForms={forms} locked />).replaceAll("<!-- -->", "").replaceAll("&#x27;", "'");
    assert.match(html, /You finished your part</);
    assert.ok(!/<h2[^>]*>[^<]*!/.test(html), "no exclamation mark in the heading");
    assert.match(html, /Your instructor will check your orientation\. When they approve it, the rest of VisionQuest opens\./);
    assert.match(html, /You can log out now\. Come back after your instructor approves it\./);
    assert.match(primaryLinks(html)[0] ?? "", /href="\/help#who-to-ask"/);
    assert.match(html, />Who to ask</);
    assert.ok(!html.includes('href="/dashboard"'));
    assert.ok(!html.includes("Go to Home"));
  });

  it("keeps the way home once approved, and says the instructor approved it", () => {
    const html = renderToString(<WizardCompletion completedForms={forms} celebrate={false} approved />);
    assert.match(html, /href="\/dashboard"/);
    assert.match(html, /Your instructor approved your orientation\./);
  });

  it("says nothing about an approval the session does not show", () => {
    const html = renderToString(<WizardCompletion completedForms={forms} celebrate={false} />);
    assert.doesNotMatch(html, /Your instructor approved your orientation/);
  });
});
