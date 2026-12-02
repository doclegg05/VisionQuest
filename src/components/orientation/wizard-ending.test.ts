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

/** How many times the wizard would save completion: each false-to-true flip of completionRequested. */
function completionSaves(states: readonly WizardEndState[]): number {
  return states.reduce((n, state, i) => n + (i > 0 && state.completionRequested && !states[i - 1]!.completionRequested ? 1 : 0), 0);
}

const last = (states: readonly WizardEndState[]) => states[states.length - 1]!;

// One step left for the student ("a"), one already done ("b"), and the video.
const fresh = [item("a", false), item("b", true), item(VIDEO, false)];
const load = (items = fresh, savedComplete = false): WizardEndAction =>
  ({ type: "loaded", items, savedComplete, hasSteps: items.some((i) => i.id !== VIDEO && !i.completed && i.verificationStatus !== "pending") });

describe("wizardEndReducer", () => {
  it("video first, then the last step: ends complete and saves completion once", () => {
    const states = run([
      load(),
      { type: "videoCompleted" },
      { type: "lastStepFinished", completedIds: ["a"], pendingIds: [] },
    ]);
    assert.deepEqual(last(states).ending, complete(true));
    assert.equal(completionSaves(states), 1);
    assert.equal(last(states).reachedThisVisit, true);
  });

  it("video first, then the last step sent for checking: ends on the waiting screen, no save", () => {
    const states = run([
      load(),
      { type: "videoCompleted" },
      { type: "lastStepFinished", completedIds: [], pendingIds: ["a"] },
    ]);
    assert.deepEqual(last(states).ending, { kind: "waiting", pendingIds: ["a"] });
    assert.equal(completionSaves(states), 0);
  });

  it("steps first, then the video: shows the video step, then ends complete and saves once", () => {
    const states = run([load(), { type: "lastStepFinished", completedIds: ["a"], pendingIds: [] }]);
    assert.deepEqual(last(states).ending, { kind: "video", othersWaiting: false });
    const after = run([load(), { type: "lastStepFinished", completedIds: ["a"], pendingIds: [] }, { type: "videoCompleted" }]);
    assert.deepEqual(last(after).ending, complete(true));
    assert.equal(completionSaves(after), 1);
  });

  it("steps first with one sent for checking, then the video: video step, then the waiting screen", () => {
    const states = run([load(), { type: "lastStepFinished", completedIds: [], pendingIds: ["a"] }]);
    assert.deepEqual(last(states).ending, { kind: "video", othersWaiting: true });
    const after = run([load(), { type: "lastStepFinished", completedIds: [], pendingIds: ["a"] }, { type: "videoCompleted" }]);
    assert.deepEqual(last(after).ending, { kind: "waiting", pendingIds: ["a"] });
    assert.equal(completionSaves(after), 0);
  });

  it("a double tap on the last step saves completion once and changes nothing the second time", () => {
    const finish: WizardEndAction = { type: "lastStepFinished", completedIds: ["a"], pendingIds: [] };
    const states = run([load(), { type: "videoCompleted" }, finish, finish]);
    assert.equal(completionSaves(states), 1);
    assert.equal(states[states.length - 1], states[states.length - 2], "the second tap returns the same state");
  });

  it("a second video event changes nothing", () => {
    const states = run([load(), { type: "lastStepFinished", completedIds: ["a"], pendingIds: [] }, { type: "videoCompleted" }, { type: "videoCompleted" }]);
    assert.equal(completionSaves(states), 1);
    assert.equal(states[states.length - 1], states[states.length - 2]);
  });

  it("keeps showing steps while the student still has some, whatever the video does", () => {
    const states = run([load(), { type: "videoCompleted" }]);
    assert.deepEqual(last(states).ending, { kind: "steps" });
    assert.equal(completionSaves(states), 0);
  });

  it("a page opened with every item done but completion not saved repairs it once, without moving focus", () => {
    const states = run([load([item("a", true), item(VIDEO, true)])]);
    assert.deepEqual(last(states).ending, complete(true));
    assert.equal(completionSaves(states), 1);
    assert.equal(last(states).reachedThisVisit, false);
  });

  // Finding B: the wizard knows orientation is already saved as complete.
  it("saved as complete with an optional item still pending: the quiet complete screen, no save", () => {
    const states = run([load([item("a", true), optional("opt", false, "pending"), item(VIDEO, true)], true)]);
    assert.deepEqual(last(states).ending, complete(false, ["opt"]));
    assert.equal(completionSaves(states), 0);
  });

  it("saved as complete and returning: the quiet complete screen", () => {
    const states = run([load([item("a", true), item(VIDEO, true)], true)]);
    assert.deepEqual(last(states).ending, complete(false));
    assert.equal(completionSaves(states), 0);
  });

  it("opens on the waiting screen when only checks are left, and on the video step when only the video is", () => {
    assert.deepEqual(last(run([load([item("a", false, "pending"), item(VIDEO, true)])])).ending, { kind: "waiting", pendingIds: ["a"] });
    assert.deepEqual(last(run([load([item("a", true), item(VIDEO, false)])])).ending, { kind: "video", othersWaiting: false });
  });

  // FS7 re-check: the wizard saves completion under the completion route's
  // rule, every REQUIRED item completed, as the video's own save used to.
  it("required all done, an optional item pending, the video last: complete, saved once, the optional step still with the instructor", () => {
    const items = [item("a", false), optional("opt", false, "pending"), item(VIDEO, false)];
    const states = run([
      load(items),
      { type: "lastStepFinished", completedIds: ["a"], pendingIds: ["opt"] },
      { type: "videoCompleted" },
    ]);
    assert.deepEqual(states[2]!.ending, { kind: "video", othersWaiting: true });
    assert.deepEqual(last(states).ending, complete(true, ["opt"]));
    assert.equal(completionSaves(states), 1);
  });

  it("required all done with an optional item untouched: saved when the page opens, complete after the optional step", () => {
    const items = [item("a", true), optional("opt", false), item(VIDEO, true)];
    const states = run([load(items), { type: "lastStepFinished", completedIds: ["opt"], pendingIds: [] }]);
    assert.deepEqual(states[1]!.ending, { kind: "steps" });
    assert.equal(states[1]!.completionRequested, true, "the route's rule already holds");
    assert.deepEqual(last(states).ending, complete(true));
    assert.equal(completionSaves(states), 1);
  });

  it("saves as soon as the last required item is finished, while optional steps remain", () => {
    const items = [item("a", false), optional("opt", false), item(VIDEO, true)];
    const states = run([
      load(items),
      { type: "itemFinished", itemId: "a", pending: false },
      { type: "lastStepFinished", completedIds: ["a", "opt"], pendingIds: [] },
    ]);
    assert.deepEqual(states[2]!.ending, { kind: "steps" });
    assert.equal(states[2]!.completionRequested, true);
    assert.equal(completionSaves(states), 1);
  });

  it("a required item only pending saves nothing and ends on the waiting screen", () => {
    const items = [item("a", false), optional("opt", false), item(VIDEO, true)];
    const states = run([
      load(items),
      { type: "itemFinished", itemId: "a", pending: true },
      { type: "itemFinished", itemId: "opt", pending: false },
      { type: "lastStepFinished", completedIds: ["opt"], pendingIds: ["a"] },
    ]);
    assert.deepEqual(last(states).ending, { kind: "waiting", pendingIds: ["a"] });
    assert.equal(completionSaves(states), 0);
  });
});
