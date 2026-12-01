import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToString } from "react-dom/server";

import { OrientationApprovalPanel, orientationApprovalView } from "./OrientationApprovalPanel";
import type { OrientationApprovalData, OrientationItemData, OrientationProgressData } from "./types";

// FS10 slice B: the "Approve orientation" control in the Progress tab's
// orientation review. No DOM library is installed, so the states are a pure
// function and the markup is read with renderToString; StudentDetail's source
// scan (StudentDetail.action-errors.test.tsx) covers the request wiring.

const dateFormatter = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });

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
  ...overrides,
});

const view = (progress: OrientationProgressData[], approvalData: OrientationApprovalData | null = null, approvedThisVisit = false) =>
  orientationApprovalView({ items, progress, approval: approvalData, approvedThisVisit, dateFormatter });

function render(props: Partial<Parameters<typeof OrientationApprovalPanel>[0]> = {}): string {
  return renderToString(
    <OrientationApprovalPanel
      items={items}
      progress={[done("a"), done("b")]}
      approval={null}
      approving={false}
      approvedThisVisit={false}
      dateFormatter={dateFormatter}
      onApprove={() => undefined}
      {...props}
    />,
  ).replaceAll("<!-- -->", "");
}

describe("orientationApprovalView", () => {
  it("is ready when every required step is done, optional ones aside", () => {
    assert.deepEqual(view([done("a"), done("b")]), { kind: "ready" });
  });

  it("says how many steps need the instructor's check and how many the student must finish", () => {
    assert.deepEqual(view([done("a"), pending("b")]), {
      kind: "blocked",
      reason: "You can approve orientation when every required step is done. 1 step still needs your check.",
    });
    assert.deepEqual(view([]), {
      kind: "blocked",
      reason: "You can approve orientation when every required step is done. The student still has 2 steps to finish.",
    });
  });

  it("names the instructor and the date of an approval", () => {
    assert.deepEqual(view([done("a"), done("b")], approval()), {
      kind: "approved",
      line: "Approved by Pat Teacher on Dec 2, 2026.",
      reachNote: false,
    });
  });

  it("tells the instructor it can take up to a minute right after they approve", () => {
    const result = view([done("a"), done("b")], approval(), true);
    assert.equal(result.kind === "approved" && result.reachNote, true);
  });

  it("gives a backfill, seed or demo approval its own words and no person's name", () => {
    const line = (source: OrientationApprovalData["source"]) => {
      const result = view([], approval({ source, approverName: null }));
      return result.kind === "approved" ? result.line : "";
    };
    assert.equal(line("backfill"), "Marked complete on Dec 2, 2026, before instructor approval was added.");
    assert.equal(line("seed"), "Approved when this test account was set up.");
    assert.equal(line("demo"), "Approved for the demo.");
  });
});

describe("OrientationApprovalPanel", () => {
  it("shows an enabled Approve orientation button at least 44 px tall when ready", () => {
    const html = render();
    assert.match(html, /<button[^>]*type="button"[^>]*>Approve orientation<\/button>/);
    assert.doesNotMatch(html, /<button[^>]*\sdisabled=""/);
    assert.match(html, /min-h-11/);
    assert.match(html, /Approving opens the rest of VisionQuest to the student\./);
  });

  it("disables the button and says why when a step is not done", () => {
    const html = render({ progress: [done("a"), pending("b")] });
    assert.match(html, /<button[^>]*disabled=""[^>]*>Approve orientation<\/button>/);
    assert.match(html, /1 step still needs your check\./);
    const describedBy = /aria-describedby="([^"]+)"/.exec(html)?.[1];
    assert.ok(describedBy && html.includes(`id="${describedBy}"`), "the reason is tied to the button");
  });

  it("changes its own label and stays disabled while the request runs", () => {
    const html = render({ approving: true });
    assert.match(html, /<button[^>]*disabled=""[^>]*>Approving…<\/button>/);
  });

  it("shows who approved and when in place of the button, with the one-minute note after approving", () => {
    const html = render({ approval: approval(), approvedThisVisit: true });
    assert.doesNotMatch(html, /<button/);
    assert.match(html, /Approved by Pat Teacher on Dec 2, 2026\./);
    assert.match(html, /It can take up to a minute to reach the student\./);
  });

  it("uses design tokens, not raw palette colours", () => {
    for (const html of [render(), render({ progress: [] }), render({ approval: approval() })]) {
      assert.doesNotMatch(html, /\b(?:bg|text|border)-(?:red|green|blue|gray|slate|amber|emerald)-\d/);
    }
  });
});
