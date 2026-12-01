import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToString } from "react-dom/server";
import WizardCompletion from "./WizardCompletion";

const forms = [{ title: "Attendance policy", type: "signed" as const }];
const primaryLinks = (html: string) => html.match(/<a [^>]*class="[^"]*primary-button[^"]*"[^>]*>/g) ?? [];

// FS7: the complete screen celebrates once; a student coming back reads a plain page.
describe("WizardCompletion", () => {
  it("celebrates a completion made on this visit, with the emoji hidden from screen readers", () => {
    const html = renderToString(<WizardCompletion completedForms={forms} />);
    assert.match(html, /<div[^>]*aria-hidden="true"[^>]*>🎉</);
    assert.match(html, /Orientation Complete!/);
    assert.match(html, /One choice before you go/);
    assert.match(html, /Your instructor can see each form you signed\. You can open this page again from your menu\./);
    assert.ok(!html.includes("to see your documents"), "the page lists titles only");
    assert.equal(primaryLinks(html).length, 1);
    assert.match(primaryLinks(html)[0] ?? "", /href="\/dashboard"/);
  });

  it("shows a returning student a plain page with no celebration", () => {
    const html = renderToString(<WizardCompletion completedForms={forms} celebrate={false} />);
    assert.match(html, /<h2[^>]*tabindex="-1"[^>]*>Your orientation is done</);
    assert.match(html, /Your instructor can see each form you signed\./);
    for (const gone of ["🎉", "Orientation Complete!", "75 XP", "One choice before you go"]) {
      assert.ok(!html.includes(gone), gone);
    }
    assert.equal(primaryLinks(html).length, 1);
    assert.match(html, />Go to Home</);
  });
});
