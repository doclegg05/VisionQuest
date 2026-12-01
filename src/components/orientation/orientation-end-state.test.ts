import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { WELCOME_VIDEO_ORIENTATION_ITEM_ID } from "@/lib/orientation-welcome-video";
import { countOrientationItems, orientationEndState } from "./orientation-end-state";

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

  it("is complete when orientation is already saved as complete, even with an optional item pending", () => {
    assert.equal(orientationEndState([item("a", true), item("opt", false, "pending"), item(VIDEO, true)], {}, true), "complete");
    assert.equal(orientationEndState([item("a", true), item("opt", false, "pending"), item(VIDEO, true)]), "waitingOnInstructor");
  });

  it("counts what this visit finished and sent before the item list is read again", () => {
    const items = [item("a", false), item("b", false), item(VIDEO, true)];
    const finished = { completedIds: new Set(["a"]), pendingIds: new Set(["b"]) };
    assert.equal(orientationEndState(items, finished), "waitingOnInstructor");
    assert.equal(orientationEndState(items, { completedIds: new Set(["a", "b"]) }), "complete");
  });
});

// The wizard's call site of the shared rule (src/lib/progression/orientation-waiting.ts):
// it counts every item, the video included, and hands the counts to the rule.
describe("countOrientationItems", () => {
  it("counts every item, with this visit's work, for the shared rule", () => {
    const items = [
      { id: "a", completed: true, verificationStatus: null },
      { id: "b", completed: false, verificationStatus: "pending" },
      { id: "c", completed: false, verificationStatus: null },
      { id: WELCOME_VIDEO_ORIENTATION_ITEM_ID, completed: false, verificationStatus: null },
    ];
    assert.deepEqual(countOrientationItems(items), { completed: 1, pending: 1, total: 4 });
    assert.deepEqual(countOrientationItems(items, { pendingIds: new Set(["c"]) }), { completed: 1, pending: 2, total: 4 });
  });
});
