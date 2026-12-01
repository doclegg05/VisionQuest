import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isOrientationLocked, lockedStudentHome } from "./orientation-gate";

describe("isOrientationLocked", () => {
  it("locks a student until the session says approved", () => {
    assert.equal(isOrientationLocked({ role: "student" }), true);
    assert.equal(isOrientationLocked({ role: "student", orientationApproved: false }), true);
    assert.equal(isOrientationLocked({ role: "student", orientationApproved: true }), false);
  });

  it("never locks staff, coordinators or other roles", () => {
    for (const role of ["teacher", "admin", "coordinator", "program_coordinator", "cdc"]) {
      assert.equal(isOrientationLocked({ role }), false, role);
    }
  });
});

describe("lockedStudentHome", () => {
  const fresh = { welcomeCompletedAt: null, goalCount: 0, conversationCount: 0, orientationCompletedCount: 0 };

  it("sends a student who has not finished the tour to the tour", () => {
    assert.equal(lockedStudentHome(fresh), "/welcome");
    assert.equal(lockedStudentHome({ ...fresh, orientationCompletedCount: 3 }), "/welcome");
  });

  it("sends everyone else to Orientation, never home", () => {
    assert.equal(lockedStudentHome({ ...fresh, welcomeCompletedAt: new Date() }), "/orientation");
    assert.equal(lockedStudentHome({ ...fresh, goalCount: 1 }), "/orientation");
    assert.equal(lockedStudentHome({ ...fresh, conversationCount: 2 }), "/orientation");
  });
});
