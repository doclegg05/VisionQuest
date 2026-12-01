import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { orientationWaitsForInstructor } from "./orientation-waiting";

// FS7, revised in FS10: the one waiting rule, the approval rule's. The next
// step (student-next-step.test.ts) and the orientation wizard
// (src/components/orientation/orientation-end-state.test.ts) each test their
// own call site; this pins the rule both of them read, and the approve route
// and the instructor's ready-for-approval alert follow the same rule.
describe("orientationWaitsForInstructor", () => {
  it("waits when no required step is left for the student and there is no approval", () => {
    assert.equal(orientationWaitsForInstructor(false, 0), true);
  });

  it("does not wait while a required step is still the student's", () => {
    assert.equal(orientationWaitsForInstructor(false, 1), false);
    assert.equal(orientationWaitsForInstructor(false, 3), false);
  });

  it("never waits once orientation is approved", () => {
    assert.equal(orientationWaitsForInstructor(true, 0), false);
    assert.equal(orientationWaitsForInstructor(true, 2), false);
  });
});
