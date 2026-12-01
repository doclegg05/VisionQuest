import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToString } from "react-dom/server";

import { OrientationApprovalPanel, orientationApprovalView } from "./OrientationApprovalPanel";
import type { OrientationApprovalData, OrientationItemData, OrientationProgressData } from "./types";

// FS10 slice B: the "Approve orientation" control in the Progress tab's
// orientation review. No DOM library is installed, so the states are a pure
// function and the markup is read with renderToString; the request itself is
// useOrientationApproval.ts (useOrientationApproval.test.ts).

const items: OrientationItemData[] = [
  { id: "a", label: "Sign the handbook", required: true },
  { id: "b", label: "TABE reading", required: true },
  { id: "c", label: "Optional tour", required: false },
];
const done = (itemId: string): OrientationProgressData => ({ itemId, completed: true, completedAt: null, verificationStatus: null, verifiedAt: null });
const pending = (itemId: string): OrientationProgressData => ({ itemId, completed: false, completedAt: null, verificationStatus: "pending", verifiedAt: null });
const approval = (overrides: Partial<OrientationApprovalData> = {}): OrientationApprovalData => ({
  approvedAt: "2026-12-02T15:00:00.000Z",
  source: "instructor",
  approverName: "Pat Teacher",
  milestoneSaved: true,
  ...overrides,
});

type Input = Parameters<typeof orientationApprovalView>[0];
const base: Input = {
  items,
  progress: [done("a"), done("b")],
  approval: null,
  canApprove: true,
  cannotApproveReason: null,
  approvedThisVisit: false,
};
const view = (overrides: Partial<Input> = {}) => orientationApprovalView({ ...base, ...overrides });

function render(props: Partial<Parameters<typeof OrientationApprovalPanel>[0]> = {}): string {
  return renderToString(
    <OrientationApprovalPanel {...base} approving={false} onApprove={() => undefined} {...props} />,
  ).replaceAll("<!-- -->", "");
}

describe("orientationApprovalView", () => {
  it("is ready when every required step is done, and says optional steps can wait", () => {
    assert.deepEqual(view(), {
      kind: "ready",
      text: "Every required step is done. Optional steps can wait. Approving opens the rest of VisionQuest to the student.",
    });
  });

  it("says something true when the program has no required steps", () => {
    assert.deepEqual(view({ items: [], progress: [] }), {
      kind: "ready",
      text: "This program has no required orientation steps. Approving opens the rest of VisionQuest to the student.",
    });
  });

  it("says how many steps need the instructor's check, and where to check them", () => {
    assert.deepEqual(view({ progress: [done("a"), pending("b")] }), {
      kind: "blocked",
      text: "You can approve orientation when every required step is done. 1 step still needs your check. Use Confirm or Send back above.",
    });
    assert.deepEqual(view({ progress: [] }), {
      kind: "blocked",
      text: "You can approve orientation when every required step is done. The student still has 2 steps to finish.",
    });
  });

  it("gives the reason, not the button, to someone the route would refuse", () => {
    assert.deepEqual(view({ canApprove: false, cannotApproveReason: "You can approve orientation only for a student in a class you teach." }), {
      kind: "noAccess",
      text: "You can approve orientation only for a student in a class you teach.",
    });
  });

  it("names the instructor and the date, with the year and no time", () => {
    assert.deepEqual(view({ approval: approval() }), {
      kind: "approved",
      line: "Approved by Pat Teacher on Dec 2, 2026.",
      reachNote: false,
    });
    const result = view({ approval: approval(), approvedThisVisit: true });
    assert.equal(result.kind === "approved" && result.reachNote, true);
  });

  it("gives older, seed and demo approvals their own words and no person's name", () => {
    const line = (source: OrientationApprovalData["source"]) => {
      const result = view({ approval: approval({ source, approverName: null }) });
      return result.kind === "approved" ? result.line : "";
    };
    assert.equal(line("backfill"), "Finished on Dec 2, 2026. Orientation did not need approval then.");
    assert.equal(line("seed"), "Approved when this test account was set up.");
    assert.equal(line("demo"), "Approved for the demo.");
  });

  const UNFINISHED = "The approval is saved and the student can get in, but their progress still shows orientation as not done.";

  it("offers to finish an approval whose milestone did not save, and says who approved it", () => {
    assert.deepEqual(view({ approval: approval({ milestoneSaved: false }) }), {
      kind: "unfinished",
      text: `${UNFINISHED} Press Finish the approval.`,
      line: "Approved by Pat Teacher on Dec 2, 2026.",
      canFinish: true,
    });
  });

  it("tells a viewer who cannot finish it whom to ask", () => {
    assert.deepEqual(view({ approval: approval({ milestoneSaved: false }), canApprove: false, cannotApproveReason: "x" }), {
      kind: "unfinished",
      text: `${UNFINISHED} Ask the student's instructor or an admin to finish it.`,
      line: "Approved by Pat Teacher on Dec 2, 2026.",
      canFinish: false,
    });
  });
});

describe("OrientationApprovalPanel", () => {
  it("has a heading a screen-reader user can find in every state", () => {
    const states = [
      render(),
      render({ progress: [] }),
      render({ canApprove: false, cannotApproveReason: "Only the student's instructor or an admin can approve orientation." }),
      render({ approval: approval() }),
      render({ approval: approval({ milestoneSaved: false }) }),
    ];
    for (const html of states) assert.match(html, /<h4[^>]*>/);
  });

  it("shows an enabled Approve orientation button at least 44 px tall when ready", () => {
    const html = render();
    assert.match(html, /<button[^>]*type="button"[^>]*>Approve orientation<\/button>/);
    assert.doesNotMatch(html, /<button[^>]*\sdisabled=""/);
    assert.match(html, /min-h-11/);
  });

  it("disables the button and says why when a step is not done, tied to the button", () => {
    const html = render({ progress: [done("a"), pending("b")] });
    assert.match(html, /<button[^>]*disabled=""[^>]*>Approve orientation<\/button>/);
    const describedBy = /aria-describedby="([^"]+)"/.exec(html)?.[1];
    assert.ok(describedBy && html.includes(`id="${describedBy}"`), "the reason is tied to the button");
  });

  it("shows no button to someone the route would refuse", () => {
    const html = render({ canApprove: false, cannotApproveReason: "Only the student's instructor or an admin can approve orientation." });
    assert.doesNotMatch(html, /<button/);
    assert.match(html, /Only the student&#x27;s instructor or an admin can approve orientation\./);
  });

  it("changes its own label and stays disabled while the request runs", () => {
    assert.match(render({ approving: true }), /<button[^>]*disabled=""[^>]*>Approving…<\/button>/);
    assert.match(render({ approving: true, approval: approval({ milestoneSaved: false }) }), /<button[^>]*disabled=""[^>]*>Finishing…<\/button>/);
  });

  it("offers Finish the approval for an approval that did not finish, under who approved it", () => {
    const html = render({ approval: approval({ milestoneSaved: false }) });
    assert.match(html, /<button[^>]*>Finish the approval<\/button>/);
    assert.match(html, /Approved by Pat Teacher on Dec 2, 2026\./);
  });

  it("shows no Finish button to a viewer who cannot finish it", () => {
    const html = render({ approval: approval({ milestoneSaved: false }), canApprove: false, cannotApproveReason: "x" });
    assert.doesNotMatch(html, /<button/);
    assert.match(html, /Ask the student&#x27;s instructor or an admin to finish it\./);
  });

  it("shows an Orientation approved heading with a check icon, focusable for the move after approving", () => {
    const html = render({ approval: approval(), approvedThisVisit: true });
    assert.doesNotMatch(html, /<button/);
    assert.match(html, /<svg[^>]*aria-hidden="true"/);
    assert.match(html, /<h4[^>]*tabindex="-1"[^>]*>Orientation approved<\/h4>/);
    assert.match(html, /Approved by Pat Teacher on Dec 2, 2026\./);
    assert.match(html, /The student will see it within a minute\./);
  });

  it("uses design tokens, not raw palette colours", () => {
    for (const html of [render(), render({ progress: [] }), render({ approval: approval() })]) {
      assert.doesNotMatch(html, /\b(?:bg|text|border)-(?:red|green|blue|gray|slate|amber|emerald)-\d/);
    }
  });
});
