import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isOrientationLocked, lockedStudentHome } from "./orientation-gate";

describe("isOrientationLocked", () => {
  it("locks a student until the session says approved", () => {
    assert.equal(isOrientationLocked({ role: "student" }), true);
    assert.equal(isOrientationLocked({ role: "student", orientationApproved: false }), true);
    assert.equal(isOrientationLocked({ role: "student", orientationApproved: true }), false);
  });

  // The app has no single list of roles to fail closed from: src/lib/constants.ts
  // ROLES names three, the registry's Role type five (no cdc), org-roles.ts the
  // coordinator kinds, and cdc appears only in role-home.ts. So the rule stays
  // "only role student is locked", and this pins every role the code names.
  // An unknown role is NOT locked today, although the database treats it as a
  // student (rlsRoleFor); that gap is reported, not closed here.
  const KNOWN_ROLES = ["student", "teacher", "admin", "coordinator", "program_coordinator", "cdc"] as const;

  it("locks only a student among the roles the code names, and never staff, coordinators or cdc", () => {
    const locked = KNOWN_ROLES.filter((role) => isOrientationLocked({ role }));
    assert.deepEqual(locked, ["student"]);
    for (const role of KNOWN_ROLES) {
      assert.equal(isOrientationLocked({ role, orientationApproved: true }), false, `${role} approved`);
    }
  });

  it("pins today's answer for a role the code does not name: not locked", () => {
    assert.equal(isOrientationLocked({ role: "someday_role" }), false);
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
