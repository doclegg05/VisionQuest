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
import { orientationEndState, type EndStateItem } from "./orientation-end-state";

export type WizardEnding =
  /** The student still has wizard steps. */
  | { kind: "steps" }
  /**
   * Every required item done (the approval rule). `celebrate` is true only on
   * the visit the student reaches the end (FS10); an approved student coming
   * back gets the quiet done screen. `everyItemDone` is false
   * when an optional item is not completed; `stillWaitingIds` are the items
   * still with the instructor (optional ones, since every required one is done).
   */
  | { kind: "complete"; celebrate: boolean; everyItemDone: boolean; stillWaitingIds: readonly string[] }
  /**
   * FS10: every required item was already done when the page opened, and the
   * instructor has not approved orientation yet. No celebration again.
   */
  | { kind: "awaitingApproval" }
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
  /** The saved `orientationComplete` flag when the page opened. Only the approval sets it. */
  readonly savedComplete: boolean;
  /** FS10: the session says an instructor approved orientation. */
  readonly approved: boolean;
  /** No wizard step is left for the student. */
  readonly stepsDone: boolean;
  readonly ending: WizardEnding;
  /** The ending appeared during this visit, replacing a step: focus moves to it. */
  readonly reachedThisVisit: boolean;
}

export type WizardEndAction =
  | { type: "loaded"; items: readonly EndStateItem[]; savedComplete: boolean; approved: boolean; hasSteps: boolean }
  /** One item's last step was finished: completed, or sent to the instructor. */
  | { type: "itemFinished"; itemId: string; pending: boolean }
  | { type: "lastStepFinished"; completedIds: readonly string[]; pendingIds: readonly string[] }
  | { type: "videoCompleted" };

export const initialWizardEndState: WizardEndState = {
  items: [],
  completedIds: new Set(),
  pendingIds: new Set(),
  savedComplete: false,
  approved: false,
  stepsDone: false,
  ending: { kind: "steps" },
  reachedThisVisit: false,
};

function isWaiting(item: EndStateItem, state: WizardEndState): boolean {
  if (item.completed || state.completedIds.has(item.id)) return false;
  return item.verificationStatus === ORIENTATION_PENDING_STATUS || state.pendingIds.has(item.id);
}

/**
 * `reachingNow` is true when this decision follows something the student did
 * on this visit and the ending was not already waiting for approval: only
 * then does a finished, unapproved orientation celebrate.
 */
function decide(state: WizardEndState, reachingNow: boolean): WizardEnding {
  if (!state.stepsDone) return { kind: "steps" };
  const approved = state.approved || state.savedComplete;
  const finished = { completedIds: state.completedIds, pendingIds: state.pendingIds };
  const end = orientationEndState(state.items, finished, approved);
  const waitingIds = state.items.filter((item) => isWaiting(item, state)).map((item) => item.id);
  if (end === "complete") {
    if (!approved && !reachingNow) return { kind: "awaitingApproval" };
    const everyItemDone = state.items.every((item) => item.completed || state.completedIds.has(item.id));
    return { kind: "complete", celebrate: !approved, everyItemDone, stillWaitingIds: waitingIds };
  }
  if (end === "waitingOnInstructor") return { kind: "waiting", pendingIds: waitingIds };
  // The wizard's steps cover every item but the video, so the step left is the video.
  return { kind: "video", othersWaiting: waitingIds.length > 0 };
}

function sameEnding(a: WizardEnding, b: WizardEnding): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Recomputes the ending; keeps the same object when nothing changed. */
function settle(prev: WizardEndState, next: Omit<WizardEndState, "ending" | "reachedThisVisit">, thisVisit: boolean): WizardEndState {
  const merged = { ...prev, ...next };
  const ending = decide(merged, thisVisit && prev.ending.kind !== "awaitingApproval");
  const changed = !sameEnding(prev.ending, ending);
  return {
    ...next,
    ending,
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
        approved: action.approved,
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
