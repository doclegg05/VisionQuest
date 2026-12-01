import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { WELCOME_VIDEO_ORIENTATION_ITEM_ID } from "@/lib/orientation-welcome-video";
import {
  initialWizardEndState,
  wizardEndReducer,
  type WizardEndAction,
  type WizardEndState,
} from "./wizard-ending";

// FS7 review, finding A: the wizard decides how orientation ends from current
// facts. These drive the wizard's own ending logic (the reducer it runs) through
// each order a student can take on one visit: the welcome video before or after
// the last step, with and without steps waiting on the instructor.

const VIDEO = WELCOME_VIDEO_ORIENTATION_ITEM_ID;
const item = (id: string, completed: boolean, verificationStatus: string | null = null, required = true) =>
  ({ id, completed, verificationStatus, required });
const optional = (id: string, completed: boolean, verificationStatus: string | null = null) =>
  item(id, completed, verificationStatus, false);
/** The complete ending, with every item done unless said otherwise. */
const complete = (celebrate: boolean, stillWaitingIds: string[] = [], everyItemDone = stillWaitingIds.length === 0) =>
  ({ kind: "complete", celebrate, everyItemDone, stillWaitingIds });

/** Runs the actions in order and returns every state, the first included. */
function run(actions: readonly WizardEndAction[]): WizardEndState[] {
  const states = [initialWizardEndState];
  for (const action of actions) states.push(wizardEndReducer(states[states.length - 1]!, action));
  return states;
}

const last = (states: readonly WizardEndState[]) => states[states.length - 1]!;

// One step left for the student ("a"), one already done ("b"), and the video.
const fresh = [item("a", false), item("b", true), item(VIDEO, false)];
const load = (items = fresh, savedComplete = false, approved = savedComplete): WizardEndAction =>
  ({ type: "loaded", items, savedComplete, approved, hasSteps: items.some((i) => i.id !== VIDEO && !i.completed && i.verificationStatus !== "pending") });

describe("wizardEndReducer", () => {
  it("video first, then the last step: ends complete", () => {
    const states = run([
      load(),
      { type: "videoCompleted" },
      { type: "lastStepFinished", completedIds: ["a"], pendingIds: [] },
    ]);
    assert.deepEqual(last(states).ending, complete(true));
    assert.equal(last(states).reachedThisVisit, true);
  });

  it("video first, then the last step sent for checking: ends on the waiting screen", () => {
    const states = run([
      load(),
      { type: "videoCompleted" },
      { type: "lastStepFinished", completedIds: [], pendingIds: ["a"] },
    ]);
    assert.deepEqual(last(states).ending, { kind: "waiting", pendingIds: ["a"] });
  });

  it("steps first, then the video: shows the video step, then ends complete", () => {
    const states = run([load(), { type: "lastStepFinished", completedIds: ["a"], pendingIds: [] }]);
    assert.deepEqual(last(states).ending, { kind: "video", othersWaiting: false });
    const after = run([load(), { type: "lastStepFinished", completedIds: ["a"], pendingIds: [] }, { type: "videoCompleted" }]);
    assert.deepEqual(last(after).ending, complete(true));
  });

  it("steps first with one sent for checking, then the video: video step, then the waiting screen", () => {
    const states = run([load(), { type: "lastStepFinished", completedIds: [], pendingIds: ["a"] }]);
    assert.deepEqual(last(states).ending, { kind: "video", othersWaiting: true });
    const after = run([load(), { type: "lastStepFinished", completedIds: [], pendingIds: ["a"] }, { type: "videoCompleted" }]);
    assert.deepEqual(last(after).ending, { kind: "waiting", pendingIds: ["a"] });
  });

  it("a double tap on the last step changes nothing the second time", () => {
    const finish: WizardEndAction = { type: "lastStepFinished", completedIds: ["a"], pendingIds: [] };
    const states = run([load(), { type: "videoCompleted" }, finish, finish]);
    assert.equal(states[states.length - 1], states[states.length - 2], "the second tap returns the same state");
  });

  it("a second video event changes nothing", () => {
    const states = run([load(), { type: "lastStepFinished", completedIds: ["a"], pendingIds: [] }, { type: "videoCompleted" }, { type: "videoCompleted" }]);
    assert.equal(states[states.length - 1], states[states.length - 2]);
  });

  it("keeps showing steps while the student still has some, whatever the video does", () => {
    const states = run([load(), { type: "videoCompleted" }]);
    assert.deepEqual(last(states).ending, { kind: "steps" });
  });

  // FS10: "saved complete" means approved. A student who comes back before
  // the instructor approves sees a waiting screen, not the celebration again.
  it("a page opened with every required item done but no approval yet: waiting for approval, without moving focus", () => {
    const states = run([load([item("a", true), item(VIDEO, true)])]);
    assert.deepEqual(last(states).ending, { kind: "awaitingApproval" });
    assert.equal(last(states).reachedThisVisit, false);
  });

  it("keeps waiting for approval when an optional step is finished on that later visit", () => {
    const items = [item("a", true), optional("opt", false, "pending"), item(VIDEO, true)];
    const states = run([load(items), { type: "itemFinished", itemId: "opt", pending: false }]);
    assert.deepEqual(last(states).ending, { kind: "awaitingApproval" });
  });

  it("celebrates only on the visit the student reaches the end", () => {
    const reached = run([load(), { type: "videoCompleted" }, { type: "lastStepFinished", completedIds: ["a"], pendingIds: [] }]);
    assert.deepEqual(last(reached).ending, complete(true));
    const cameBack = run([load([item("a", true), item("b", true), item(VIDEO, true)])]);
    assert.deepEqual(last(cameBack).ending, { kind: "awaitingApproval" });
  });

  it("approved without the milestone saved (an unfinished approval): the quiet complete screen", () => {
    const states = run([load([item("a", true), item(VIDEO, true)], false, true)]);
    assert.deepEqual(last(states).ending, complete(false));
  });

  // Finding B: the wizard knows orientation is already saved as complete.
  it("approved with an optional item still pending: the quiet complete screen", () => {
    const states = run([load([item("a", true), optional("opt", false, "pending"), item(VIDEO, true)], true)]);
    assert.deepEqual(last(states).ending, complete(false, ["opt"]));
  });

  it("approved and returning: the quiet complete screen", () => {
    const states = run([load([item("a", true), item(VIDEO, true)], true)]);
    assert.deepEqual(last(states).ending, complete(false));
  });

  it("opens on the waiting screen when only checks are left, and on the video step when only the video is", () => {
    assert.deepEqual(last(run([load([item("a", false, "pending"), item(VIDEO, true)])])).ending, { kind: "waiting", pendingIds: ["a"] });
    assert.deepEqual(last(run([load([item("a", true), item(VIDEO, false)])])).ending, { kind: "video", othersWaiting: false });
  });

  // FS7 re-check: the wizard ends complete under the approval rule, every
  // REQUIRED item completed. FS10: nothing is saved; the instructor approves.
  it("required all done, an optional item pending, the video last: complete, the optional step still with the instructor", () => {
    const items = [item("a", false), optional("opt", false, "pending"), item(VIDEO, false)];
    const states = run([
      load(items),
      { type: "lastStepFinished", completedIds: ["a"], pendingIds: ["opt"] },
      { type: "videoCompleted" },
    ]);
    assert.deepEqual(states[2]!.ending, { kind: "video", othersWaiting: true });
    assert.deepEqual(last(states).ending, complete(true, ["opt"]));
  });

  it("required all done with an optional item untouched: steps until the optional step, then complete", () => {
    const items = [item("a", true), optional("opt", false), item(VIDEO, true)];
    const states = run([load(items), { type: "lastStepFinished", completedIds: ["opt"], pendingIds: [] }]);
    assert.deepEqual(states[1]!.ending, { kind: "steps" });
    assert.deepEqual(last(states).ending, complete(true));
  });

  it("the last required item finished while optional steps remain: still steps", () => {
    const items = [item("a", false), optional("opt", false), item(VIDEO, true)];
    const states = run([
      load(items),
      { type: "itemFinished", itemId: "a", pending: false },
      { type: "lastStepFinished", completedIds: ["a", "opt"], pendingIds: [] },
    ]);
    assert.deepEqual(states[2]!.ending, { kind: "steps" });
  });

  it("a required item only pending ends on the waiting screen", () => {
    const items = [item("a", false), optional("opt", false), item(VIDEO, true)];
    const states = run([
      load(items),
      { type: "itemFinished", itemId: "a", pending: true },
      { type: "itemFinished", itemId: "opt", pending: false },
      { type: "lastStepFinished", completedIds: ["opt"], pendingIds: ["a"] },
    ]);
    assert.deepEqual(last(states).ending, { kind: "waiting", pendingIds: ["a"] });
  });
});
