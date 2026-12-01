import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { orientationWaitsForInstructor } from "./orientation-waiting";

// FS7: the one waiting rule. The next step (student-next-step.test.ts) and the
// orientation wizard (src/components/orientation/orientation-end-state.test.ts)
// each test their own call site; this pins the rule both of them read.
describe("orientationWaitsForInstructor", () => {
  it("waits when every item is completed or pending and one is pending", () => {
    assert.equal(orientationWaitsForInstructor(false, { completed: 6, pending: 2, total: 8 }), true);
    assert.equal(orientationWaitsForInstructor(false, { completed: 0, pending: 8, total: 8 }), true);
  });

  it("does not wait while an item is neither completed nor pending", () => {
    assert.equal(orientationWaitsForInstructor(false, { completed: 5, pending: 2, total: 8 }), false);
    assert.equal(orientationWaitsForInstructor(false, { completed: 3, pending: 0, total: 8 }), false);
  });

  // FS10: orientation is complete only when the instructor approves it, so a
  // student with every item done and no approval yet is waiting on them.
  it("waits for the approval when every item is completed and none is pending", () => {
    assert.equal(orientationWaitsForInstructor(false, { completed: 8, pending: 0, total: 8 }), true);
  });

  it("does not wait when there are no items at all", () => {
    assert.equal(orientationWaitsForInstructor(false, { completed: 0, pending: 0, total: 0 }), false);
  });

  it("never waits once orientation is complete", () => {
    assert.equal(orientationWaitsForInstructor(true, { completed: 6, pending: 2, total: 8 }), false);
    assert.equal(orientationWaitsForInstructor(true, { completed: 7, pending: 1, total: 8 }), false);
  });
});
