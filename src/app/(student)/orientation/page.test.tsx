import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { renderToString } from "react-dom/server";
import { createInitialState } from "@/lib/progression/engine";

// FS7: the wizard is told whether orientation was saved as complete before
// this visit, from the shell the student layout already reads this request.
let progressionState: string | null = null;
const shellReads: unknown[] = [];
const wizardProps: { savedComplete?: boolean; approved?: boolean }[] = [];
let orientationApproved: boolean | undefined = true;

mock.module("@/lib/auth", {
  exports: { getSession: async () => ({ id: "stu-1", role: "student", displayName: "Student", orientationApproved }) },
});
mock.module("@/lib/dashboard/signals", {
  exports: {
    readPageShell: async (session: unknown) => {
      shellReads.push(session);
      return { goalPlanningCount: 0, progressionState, orientationCompletedCount: 0, orientationAwaitingCheckCount: 0 };
    },
  },
});
mock.module("@/components/orientation/OrientationWizard", {
  exports: { default: (props: { savedComplete?: boolean; approved?: boolean }) => { wizardProps.push(props); return null; } },
});
mock.module("@/components/orientation/OrientationWelcomeVideo", { exports: { default: () => null } });
mock.module("@/components/ui/PageIntro", { exports: { default: () => null } });

let OrientationPage: typeof import("./page").default;

before(async () => {
  OrientationPage = (await import("./page")).default;
});

beforeEach(() => {
  shellReads.length = 0;
  wizardProps.length = 0;
  orientationApproved = true;
});

describe("Orientation page", () => {
  it("tells the wizard orientation is saved as complete when the progression state says so", async () => {
    progressionState = JSON.stringify({ ...createInitialState(), orientationComplete: true });
    renderToString(await OrientationPage());
    assert.deepEqual(wizardProps, [{ savedComplete: true, approved: true }]);
    assert.equal(shellReads.length, 1, "one shell read, shared with the layout in production");
  });

  it("tells the wizard it is not saved for a new student with no progression state", async () => {
    progressionState = null;
    orientationApproved = false;
    renderToString(await OrientationPage());
    assert.deepEqual(wizardProps, [{ savedComplete: false, approved: false }]);
  });

  // FS10: the end screens offer no way home until the session says approved.
  it("tells the wizard the student is not approved when the session does not say so", async () => {
    progressionState = null;
    orientationApproved = undefined;
    renderToString(await OrientationPage());
    assert.deepEqual(wizardProps, [{ savedComplete: false, approved: false }]);
  });
});
