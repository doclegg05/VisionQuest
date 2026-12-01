/**
 * How the orientation wizard ends, decided from current facts (FS7 review,
 * finding A). The wizard runs this reducer: it starts from the item list read
 * when the page opened, then hears when the student finishes the last step
 * and when the welcome video above it is saved as watched, in either order.
 * Pure, so every order a student can take on one visit is tested without a
 * browser (wizard-ending.test.ts).
 */
import { WELCOME_VIDEO_ORIENTATION_ITEM_ID } from "@/lib/orientation-welcome-video";
import { ORIENTATION_PENDING_STATUS } from "@/lib/progression/orientation-waiting";
import { orientationEndState, requiredItemsComplete, type EndStateItem } from "./orientation-end-state";

export type WizardEnding =
  /** The student still has wizard steps. */
  | { kind: "steps" }
  /**
   * Done by the completion route's rule. `celebrate` is false when orientation
   * was already saved as complete before this visit. `everyItemDone` is false
   * when an optional item is not completed; `stillWaitingIds` are the items
   * still with the instructor (optional ones, since every required one is done).
   */
  | { kind: "complete"; celebrate: boolean; everyItemDone: boolean; stillWaitingIds: readonly string[] }
  /** Every item is done or waiting on the instructor; these are the waiting ones. */
  | { kind: "waiting"; pendingIds: readonly string[] }
  /** Only the welcome video is left; `othersWaiting` when other steps wait on the instructor. */
  | { kind: "video"; othersWaiting: boolean };

export interface WizardEndState {
  readonly items: readonly EndStateItem[];
  /** Items finished this visit, before the item list is read again. */
  readonly completedIds: ReadonlySet<string>;
  /** Items sent to the instructor this visit. */
  readonly pendingIds: ReadonlySet<string>;
  /** Orientation was saved as complete when the page opened. */
  readonly savedComplete: boolean;
  /** No wizard step is left for the student. */
  readonly stepsDone: boolean;
  readonly ending: WizardEnding;
  /**
   * Set once this visit should save completion: under the completion route's
   * rule, every required item completed, checked whenever an item is finished
   * or the video is saved, not only at the end. It never goes back to false,
   * so the save runs once.
   *
   * Known edges, left for the task that builds the orientation lock:
   * - If the wizard fails to load its items, it never runs this reducer, so
   *   watching the video does not save completion until the next visit (the
   *   video no longer posts it itself).
   * - The server's next step (student-next-step.ts) reads the saved flag or
   *   every item done, not the route's required-only rule. Until this save
   *   lands, a student with every required item done and an optional item
   *   pending reads "Your instructor will check your orientation" on the
   *   dashboard; one with an optional item untouched reads "Finish your
   *   orientation checklist". Both converge once the flag is saved.
   */
  readonly completionRequested: boolean;
  /** The ending appeared during this visit, replacing a step: focus moves to it. */
  readonly reachedThisVisit: boolean;
}

export type WizardEndAction =
  | { type: "loaded"; items: readonly EndStateItem[]; savedComplete: boolean; hasSteps: boolean }
  /** One item's last step was finished: completed, or sent to the instructor. */
  | { type: "itemFinished"; itemId: string; pending: boolean }
  | { type: "lastStepFinished"; completedIds: readonly string[]; pendingIds: readonly string[] }
  | { type: "videoCompleted" };

export const initialWizardEndState: WizardEndState = {
  items: [],
  completedIds: new Set(),
  pendingIds: new Set(),
  savedComplete: false,
  stepsDone: false,
  ending: { kind: "steps" },
  completionRequested: false,
  reachedThisVisit: false,
};

function isWaiting(item: EndStateItem, state: WizardEndState): boolean {
  if (item.completed || state.completedIds.has(item.id)) return false;
  return item.verificationStatus === ORIENTATION_PENDING_STATUS || state.pendingIds.has(item.id);
}

function decide(state: WizardEndState): WizardEnding {
  if (!state.stepsDone) return { kind: "steps" };
  const finished = { completedIds: state.completedIds, pendingIds: state.pendingIds };
  const end = orientationEndState(state.items, finished, state.savedComplete);
  const waitingIds = state.items.filter((item) => isWaiting(item, state)).map((item) => item.id);
  if (end === "complete") {
    const everyItemDone = state.items.every((item) => item.completed || state.completedIds.has(item.id));
    return { kind: "complete", celebrate: !state.savedComplete, everyItemDone, stillWaitingIds: waitingIds };
  }
  if (end === "waitingOnInstructor") return { kind: "waiting", pendingIds: waitingIds };
  // The wizard's steps cover every item but the video, so the step left is the video.
  return { kind: "video", othersWaiting: waitingIds.length > 0 };
}

function sameEnding(a: WizardEnding, b: WizardEnding): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Recomputes the ending; keeps the same object when nothing changed. */
function settle(prev: WizardEndState, next: Omit<WizardEndState, "ending" | "completionRequested" | "reachedThisVisit">, thisVisit: boolean): WizardEndState {
  const merged = { ...prev, ...next };
  const ending = decide(merged);
  const routeWouldSave = !merged.savedComplete && requiredItemsComplete(merged.items, { completedIds: merged.completedIds });
  const completionRequested = prev.completionRequested || routeWouldSave;
  const changed = !sameEnding(prev.ending, ending);
  return {
    ...next,
    ending,
    completionRequested,
    reachedThisVisit: changed ? thisVisit && ending.kind !== "steps" : prev.reachedThisVisit,
  };
}

export function wizardEndReducer(state: WizardEndState, action: WizardEndAction): WizardEndState {
  switch (action.type) {
    case "loaded":
      return settle(initialWizardEndState, {
        items: action.items,
        completedIds: new Set(),
        pendingIds: new Set(),
        savedComplete: action.savedComplete,
        stepsDone: !action.hasSteps,
      }, false);
    case "itemFinished": {
      const completedIds = action.pending ? state.completedIds : new Set([...state.completedIds, action.itemId]);
      const pendingIds = action.pending ? new Set([...state.pendingIds, action.itemId]) : state.pendingIds;
      // The same item again (a second tap) changes nothing.
      if (completedIds.size === state.completedIds.size && pendingIds.size === state.pendingIds.size) return state;
      return settle(state, { ...state, completedIds, pendingIds }, true);
    }
    case "lastStepFinished": {
      // A second tap lands after the ending is set: nothing to do.
      if (state.stepsDone) return state;
      return settle(state, {
        ...state,
        completedIds: new Set([...state.completedIds, ...action.completedIds]),
        pendingIds: new Set([...state.pendingIds, ...action.pendingIds]),
        stepsDone: true,
      }, true);
    }
    case "videoCompleted": {
      const video = state.items.find((item) => item.id === WELCOME_VIDEO_ORIENTATION_ITEM_ID);
      if (!video || video.completed) return state;
      const items = state.items.map((item) => (item === video ? { ...item, completed: true } : item));
      return settle(state, { ...state, items }, true);
    }
    default: {
      const exhaustive: never = action;
      return exhaustive;
    }
  }
}
