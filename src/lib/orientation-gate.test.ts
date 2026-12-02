import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isOrientationLocked, isStudentRowLocked, lockedStudentHome, NEVER_LOCKED_ROLES } from "./orientation-gate";

describe("isOrientationLocked", () => {
  it("locks a student until the session says approved", () => {
    assert.equal(isOrientationLocked({ role: "student" }), true);
    assert.equal(isOrientationLocked({ role: "student", orientationApproved: false }), true);
    assert.equal(isOrientationLocked({ role: "student", orientationApproved: true }), false);
  });

  // Fail closed (FS10 review): every role not on the never-locked list is
  // locked until approved. The security review traced every role the app can
  // write and found only these; an unknown role is locked.
  const KNOWN_ROLES = ["student", "teacher", "admin", "coordinator", "program_coordinator", "cdc"] as const;

  it("locks only a student among the roles the code names, and never staff, coordinators or cdc", () => {
    const locked = KNOWN_ROLES.filter((role) => isOrientationLocked({ role }));
    assert.deepEqual(locked, ["student"]);
    for (const role of KNOWN_ROLES) {
      assert.equal(isOrientationLocked({ role, orientationApproved: true }), false, `${role} approved`);
    }
  });

  it("locks a role the code does not name, until approved", () => {
    assert.equal(isOrientationLocked({ role: "someday_role" }), true);
    assert.equal(isOrientationLocked({ role: "" }), true);
    assert.equal(isOrientationLocked({ role: "someday_role", orientationApproved: true }), false);
  });

  it("names the roles that are never locked", () => {
    assert.deepEqual([...NEVER_LOCKED_ROLES].sort(), ["admin", "cdc", "coordinator", "program_coordinator", "teacher"]);
  });
});

describe("isStudentRowLocked", () => {
  // FS14 review: background senders read a Student row, not a session. The
  // row check is the session gate's own rule, so it fails closed the same way.
  it("locks a student row until the mirror is set, with a null check", () => {
    assert.equal(isStudentRowLocked({ role: "student", orientationApprovedAt: null }), true);
    assert.equal(isStudentRowLocked({ role: "student", orientationApprovedAt: new Date() }), false);
  });

  it("never locks staff rows, and locks an unknown role until approved", () => {
    assert.equal(isStudentRowLocked({ role: "teacher", orientationApprovedAt: null }), false);
    assert.equal(isStudentRowLocked({ role: "someday_role", orientationApprovedAt: null }), true);
    assert.equal(isStudentRowLocked({ role: "someday_role", orientationApprovedAt: new Date() }), false);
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
