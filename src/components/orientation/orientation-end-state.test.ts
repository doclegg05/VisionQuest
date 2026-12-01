import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { WELCOME_VIDEO_ORIENTATION_ITEM_ID } from "@/lib/orientation-welcome-video";
import { orientationEndState, requiredItemsComplete, requiredStepsLeft } from "./orientation-end-state";

// FS7: the wizard ends with "You did your part" only when every item, the
// welcome video included, is completed or waiting on the instructor: the same
// rule as the next step (orientationWaitsForInstructor).
describe("orientationEndState", () => {
  const VIDEO = WELCOME_VIDEO_ORIENTATION_ITEM_ID;
  const item = (id: string, completed: boolean, verificationStatus: string | null = null, required = true) =>
    ({ id, completed, verificationStatus, required });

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
    assert.equal(orientationEndState([item("a", true), item("opt", false, "pending", false), item(VIDEO, true)], {}, true), "complete");
  });

  // The approval rule (src/lib/orientation-approval.ts, findIncompleteRequired):
  // every REQUIRED item has a completed row. Optional items do not count.
  it("is complete when every required item is completed, with an optional item still pending or untouched", () => {
    assert.equal(orientationEndState([item("a", true), item("opt", false, "pending", false), item(VIDEO, true)]), "complete");
    assert.equal(orientationEndState([item("a", true), item("opt", false, null, false), item(VIDEO, true)]), "complete");
  });

  it("is not complete while a required item is only pending", () => {
    assert.equal(orientationEndState([item("a", false, "pending"), item("opt", true, null, false), item(VIDEO, true)]), "waitingOnInstructor");
  });

  it("counts what this visit finished and sent before the item list is read again", () => {
    const items = [item("a", false), item("b", false), item(VIDEO, true)];
    const finished = { completedIds: new Set(["a"]), pendingIds: new Set(["b"]) };
    assert.equal(orientationEndState(items, finished), "waitingOnInstructor");
    assert.equal(orientationEndState(items, { completedIds: new Set(["a", "b"]) }), "complete");
  });
});

describe("requiredItemsComplete", () => {
  const item = (id: string, completed: boolean, required: boolean, verificationStatus: string | null = null) =>
    ({ id, completed, verificationStatus, required });

  it("follows the approval rule: every required item completed, optional ones ignored", () => {
    assert.equal(requiredItemsComplete([item("a", true, true), item("o", false, false)]), true);
    assert.equal(requiredItemsComplete([item("a", false, true, "pending"), item("o", true, false)]), false);
    assert.equal(requiredItemsComplete([item("a", false, true)], { completedIds: new Set(["a"]) }), true);
    assert.equal(requiredItemsComplete([item("a", false, true)], { pendingIds: new Set(["a"]) }), false);
  });

  it("is true with no required items, as the route's empty list of missing items is", () => {
    assert.equal(requiredItemsComplete([item("o", false, false)]), true);
  });
});

// The wizard's call site of the shared rule (src/lib/progression/orientation-waiting.ts):
// required steps still the student's, with this visit's work, as home counts them.
describe("requiredStepsLeft", () => {
  it("counts required items neither completed nor sent for a check, with this visit's work", () => {
    const items = [
      { id: "a", completed: true, verificationStatus: null, required: true },
      { id: "b", completed: false, verificationStatus: "pending", required: true },
      { id: "c", completed: false, verificationStatus: null, required: true },
      { id: WELCOME_VIDEO_ORIENTATION_ITEM_ID, completed: false, verificationStatus: null, required: true },
    ];
    assert.equal(requiredStepsLeft(items), 2);
    assert.equal(requiredStepsLeft(items, { pendingIds: new Set(["c"]) }), 1);
    assert.equal(requiredStepsLeft(items, { pendingIds: new Set(["c"]), completedIds: new Set([WELCOME_VIDEO_ORIENTATION_ITEM_ID]) }), 0);
  });

  // FS10, one rule for home, the wizard and the instructor: an optional step
  // left untouched does not keep a student from waiting on the instructor.
  it("ignores optional items, so an untouched optional step leaves nothing for the student", () => {
    const items = [
      { id: "a", completed: false, verificationStatus: "pending", required: true },
      { id: "opt", completed: false, verificationStatus: null, required: false },
    ];
    assert.equal(requiredStepsLeft(items), 0);
    assert.equal(orientationEndState(items), "waitingOnInstructor");
  });
});
