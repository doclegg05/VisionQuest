"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, WarningCircle } from "@phosphor-icons/react";
import { TOUR_STOP_ICONS } from "@/lib/tour-stop-icons";
import { TOUR_STOPS, type TourStop } from "@/lib/tour-stops";
import { type WelcomePath } from "@/lib/progression/welcome-routing";
import { TOUR_AGAIN_RETURN } from "./tour-again";

/**
 * The welcome tour (FS2, decision V1).
 *
 * A new student lands here after the safety steps. The tour shows what
 * VisionQuest is for, stop by stop, and hands them to orientation. Both ways
 * out, "Skip the tour" and the closing "Start orientation", record the
 * completion fact first: without it, /dashboard would send the student
 * straight back here.
 *
 * Opened again from Help, the tour is a replay. A student who finished
 * orientation weeks ago should not be told to start it, so a replay's ways
 * out read "Close the tour" and "Done", write nothing, and go back to Help.
 */

/** The path recorded with the completion fact. The tour has one way out. */
export const TOUR_COMPLETION_PATH: WelcomePath = "orientation";

/** Where the tour sends the student once the completion fact is saved. */
export const TOUR_DESTINATION = "/orientation";

export type TourStatus = "idle" | "saving" | "saved" | "failed";

/** Which control ended the tour: the small way out, or the last stop's button. */
export type TourEndSource = "leave" | "finish";

export interface TourState {
  readonly index: number;
  readonly status: TourStatus;
  /** The control that started the save, so its label and the alert can name it. */
  readonly source: TourEndSource | null;
}

export type TourAction =
  | { type: "next" }
  | { type: "back" }
  | { type: "finish-start"; source: TourEndSource }
  | { type: "finish-saved" }
  | { type: "finish-failed" };

/**
 * Where the tour is, and whether the completion write is in flight. Next and
 * Back do nothing while it is saving or once it has saved, and moving on
 * after a failure clears the alert. Exported for tests.
 */
export function tourReducer(state: TourState, action: TourAction, stopCount: number): TourState {
  const lastIndex = Math.max(stopCount - 1, 0);
  const busy = state.status === "saving" || state.status === "saved";
  switch (action.type) {
    case "next":
      if (busy) return state;
      return { index: Math.min(state.index + 1, lastIndex), status: "idle", source: null };
    case "back":
      if (busy) return state;
      return { index: Math.max(state.index - 1, 0), status: "idle", source: null };
    case "finish-start":
      return { index: state.index, status: "saving", source: action.source };
    case "finish-saved":
      return { ...state, status: "saved" };
    case "finish-failed":
      return { ...state, status: "failed" };
  }
}

/**
 * Records that the student finished the welcome flow. Returns whether the save
 * succeeded and never throws, so the caller can keep the student here with a
 * retry rather than walk them into the /dashboard ⇄ /welcome loop. Exported
 * for tests.
 */
export async function postWelcomeCompletion(
  path: WelcomePath,
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const res = await fetchFn("/api/welcome/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface TourFinisherDeps {
  save: () => Promise<boolean>;
  onSaving: () => void;
  onFailed: () => void;
  onSaved: () => void;
}

/**
 * A save guarded against a second tap.
 *
 * A second tap can land before React re-renders the button as disabled, so
 * the guard lives here, outside React state. After a failure the guard opens
 * again for a retry. After a success it stays shut, because the student is on
 * their way to orientation. Exported for tests.
 */
export function createTourFinisher(deps: TourFinisherDeps): () => Promise<void> {
  let inFlight = false;
  return async () => {
    if (inFlight) return;
    inFlight = true;
    deps.onSaving();
    let saved: boolean;
    try {
      saved = await deps.save();
    } catch {
      // A save that throws is a failed save; the student sees the alert.
      saved = false;
    }
    if (saved) {
      deps.onSaved();
      return;
    }
    inFlight = false;
    deps.onFailed();
  };
}

/** "first" is a new student's tour; "again" is a replay opened from Help. */
export type TourMode = "first" | "again";

/** The words on the two ways out of the tour, by mode. */
const TOUR_ENDING_LABELS: Record<TourMode, Record<TourEndSource, string>> = {
  first: { leave: "Skip the tour", finish: "Start orientation" },
  again: { leave: "Close the tour", finish: "Done" },
};

const SAVING_LABEL = "Saving...";
const OPENING_LABEL = "Opening orientation...";
const HELP_LINE = "You can see this tour again on the Help page.";

export interface TourEndDeps {
  save: () => Promise<boolean>;
  navigate: (href: string) => void;
  onSaving: (source: TourEndSource) => void;
  onSaved: () => void;
  onFailed: () => void;
}

/**
 * The way out of the tour, by mode. The first run saves the completion fact
 * (guarded against a second tap), whichever control started it, and then goes
 * to orientation. A replay writes nothing and goes back to Help. Exported for
 * tests.
 */
export function createTourEnd(mode: TourMode, deps: TourEndDeps): (source: TourEndSource) => Promise<void> {
  if (mode === "again") {
    return async () => deps.navigate(TOUR_AGAIN_RETURN);
  }
  let source: TourEndSource = "finish";
  const finish = createTourFinisher({
    save: deps.save,
    onSaving: () => deps.onSaving(source),
    onFailed: deps.onFailed,
    onSaved: () => {
      deps.onSaved();
      deps.navigate(TOUR_DESTINATION);
    },
  });
  return (from) => {
    source = from;
    return finish();
  };
}

// The main button keeps its full colour while it saves: faded, its white
// "Saving..." label drops to about 2.2:1. The label and the wait cursor say
// it is busy. Back fades, because it is not what the student is waiting on.
// On a phone the main button fills what Back leaves of the row. flex-auto,
// not flex-1: a zero basis would never wrap the button off Back's line, and
// would squeeze its label instead.
const MAIN_BUTTON =
  "primary-button inline-flex min-h-11 min-w-0 flex-auto items-center justify-center gap-2 px-4 text-center text-sm disabled:cursor-wait aria-disabled:cursor-wait sm:flex-none sm:px-6";

const QUIET_BUTTON =
  "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-raised)] px-3 text-sm font-semibold text-[var(--ink-strong)] transition-colors hover:bg-[var(--surface-interactive)] disabled:cursor-wait disabled:opacity-60 sm:px-5";

/**
 * The words the control that started a save shows while it runs, or null.
 * The focused control carries the state, so the live region says nothing
 * until the save has worked.
 */
function busyLabel(status: TourStatus): string | null {
  if (status === "saving") return SAVING_LABEL;
  if (status === "saved") return OPENING_LABEL;
  return null;
}

function stepLabel(index: number, count: number): string {
  return `Step ${index + 1} of ${count}`;
}

export interface TourHeaderProps {
  stops: readonly TourStop[];
  index: number;
  /** A save is in flight or has worked: the way out ignores taps. */
  busy: boolean;
  /** What the way out reads now, "Saving..." included. */
  leaveLabel: string;
  onFinish: (source: TourEndSource) => void;
}

/**
 * The count, the small way out (on every stop but the last) and the progress
 * bar. Uses no hooks, so tests call it directly and fire its button.
 */
export function TourHeader({ stops, index, busy, leaveLabel, onFinish }: TourHeaderProps) {
  const isLast = index === stops.length - 1;
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        {/* The heading carries the same words for screen readers. */}
        <p aria-hidden="true" className="text-sm font-semibold text-[var(--ink-muted)]">
          {stepLabel(index, stops.length)}
        </p>
        {!isLast && (
          // aria-disabled, not disabled: a disabled button drops keyboard
          // focus to the page body. The handler ignores taps while busy.
          <button
            type="button"
            onClick={() => {
              if (!busy) onFinish("leave");
            }}
            aria-disabled={busy || undefined}
            aria-busy={busy || undefined}
            className="-mr-2 inline-flex min-h-11 items-center px-2 text-sm font-semibold text-[var(--ink-muted)] underline-offset-4 hover:text-[var(--ink-strong)] hover:underline aria-disabled:cursor-wait"
          >
            {leaveLabel}
          </button>
        )}
      </div>
      {/* Filled segments: --accent-strong is 5.41:1 on the white card;
          --accent is 4.00:1 on the dark card. Empty: --border. */}
      <ol aria-hidden="true" className="mt-2 flex gap-1.5">
        {stops.map((item, itemIndex) => (
          <li
            key={item.id}
            className={`h-2 flex-1 rounded-full transition-colors ${
              itemIndex <= index
                ? "bg-[var(--accent-strong)] dark:bg-[var(--accent)]"
                : "bg-[var(--border)]"
            }`}
          />
        ))}
      </ol>
    </>
  );
}

interface TourStopBodyProps {
  stop: TourStop;
  index: number;
  count: number;
}

/**
 * The icon, one heading and two sentences. On a phone the block keeps one
 * height for every stop, so the main button below it does not move.
 */
function TourStopBody({ stop, index, count }: TourStopBodyProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  const StopIcon = TOUR_STOP_ICONS[stop.id];

  // Move focus to the new heading when the stop changes, so a screen reader
  // reads the new stop. Not on the first render: the page has just loaded.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [index]);

  return (
    <div className="min-h-74 sm:min-h-0">
      <span
        aria-hidden="true"
        className="mt-4 grid h-10 w-10 place-items-center rounded-[var(--radius-md)] bg-[var(--accent-strong)] text-[var(--on-accent)] sm:mt-6 sm:h-14 sm:w-14"
      >
        <StopIcon size={26} weight="duotone" />
      </span>
      <h1
        id="tour-stop-heading"
        ref={headingRef}
        tabIndex={-1}
        className="mt-3 break-words font-display text-2xl text-[var(--ink-strong)] sm:mt-5 sm:text-3xl"
      >
        <span className="sr-only">{`${stepLabel(index, count)}: `}</span>
        {stop.heading}
      </h1>
      <p className="mt-2 max-w-prose text-base leading-7 text-[var(--ink-muted)] sm:mt-3">{stop.body}</p>
    </div>
  );
}

interface TourStatusLinesProps {
  status: TourStatus;
  failedLabel: string | null;
}

/**
 * The alert after a failed save, which names the control to tap again. There
 * is no live region: the pressed control keeps focus, and its own label says
 * "Saving..." and then "Opening orientation...", so a second voice would
 * read the same words twice.
 */
function TourStatusLines({ status, failedLabel }: TourStatusLinesProps) {
  return (
    <>
      {status === "failed" && failedLabel && (
        <p
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-xl bg-[var(--badge-error-bg)] px-4 py-3 text-sm font-medium text-[var(--badge-error-text)]"
        >
          <WarningCircle aria-hidden="true" size={20} weight="bold" className="mt-0.5 shrink-0" />
          {`That did not save. Check your internet, then tap '${failedLabel}' again.`}
        </p>
      )}
    </>
  );
}

export interface TourControlsProps {
  index: number;
  isLast: boolean;
  /** A save is in flight or has worked: Next and Back wait, the closing button ignores taps. */
  busy: boolean;
  /** What the closing button reads now, "Saving..." included. */
  finishLabel: string;
  onNext: () => void;
  onBack: () => void;
  onFinish: (source: TourEndSource) => void;
}

/**
 * Back, and Next or the one closing button. Uses no hooks, so tests call it
 * directly and fire its buttons.
 */
export function TourControls({ index, isLast, busy, finishLabel, onNext, onBack, onFinish }: TourControlsProps) {
  return (
    // Back and the main button share one row on a phone: Back at its natural
    // width, the main button filling the rest. When the row is too narrow
    // (320px, or larger text), flex-wrap-reverse puts the main button on its
    // own line ABOVE Back, so it stays the one nearest the content.
    <div className="mt-5 flex flex-wrap-reverse items-center gap-3 sm:mt-8 sm:flex-nowrap sm:justify-between">
      {index > 0 ? (
        <button type="button" onClick={onBack} disabled={busy} className={QUIET_BUTTON}>
          <ArrowLeft aria-hidden="true" size={18} weight="bold" />
          Back
        </button>
      ) : (
        <span aria-hidden="true" className="hidden sm:block" />
      )}
      {isLast ? (
        // aria-disabled, not disabled: a disabled button drops keyboard focus
        // to the page body. The handler ignores taps while busy.
        <button
          type="button"
          onClick={() => {
            if (!busy) onFinish("finish");
          }}
          aria-disabled={busy || undefined}
          aria-busy={busy || undefined}
          className={MAIN_BUTTON}
        >
          {finishLabel}
          <ArrowRight aria-hidden="true" size={18} weight="bold" className="shrink-0" />
        </button>
      ) : (
        <button type="button" onClick={onNext} disabled={busy} className={MAIN_BUTTON}>
          Next
          <ArrowRight aria-hidden="true" size={18} weight="bold" />
        </button>
      )}
    </div>
  );
}

export interface TourStopPanelProps {
  stops: readonly TourStop[];
  index: number;
  status: TourStatus;
  /** The control that started the save, if one has. */
  source?: TourEndSource | null;
  /** Which words the ways out use. Defaults to a new student's first run. */
  mode?: TourMode;
  onNext: () => void;
  onBack: () => void;
  /** Both ways out of the tour end here, saying which one was used. */
  onFinish: (source: TourEndSource) => void;
}

/**
 * One stop of the tour: a count, an icon, one heading, two sentences, and the
 * controls. The last stop has one main button. Exported so every stop, state
 * and mode can be rendered in tests.
 */
export function TourStopPanel({
  stops,
  index,
  status,
  source = null,
  mode = "first",
  onNext,
  onBack,
  onFinish,
}: TourStopPanelProps) {
  const stop = stops[index];
  if (!stop) return null;

  const working = busyLabel(status);
  const labels = TOUR_ENDING_LABELS[mode];
  const labelFor = (end: TourEndSource) => (working && source === end ? working : labels[end]);
  return (
    <>
      <section aria-labelledby="tour-stop-heading" className="surface-section mt-2 p-5 sm:mt-4 sm:p-8">
        <TourHeader stops={stops} index={index} busy={working !== null} leaveLabel={labelFor("leave")} onFinish={onFinish} />
        <TourStopBody stop={stop} index={index} count={stops.length} />
        <TourStatusLines status={status} failedLabel={source ? labels[source] : null} />
        <TourControls
          index={index}
          isLast={index === stops.length - 1}
          busy={working !== null}
          finishLabel={labelFor("finish")}
          onNext={onNext}
          onBack={onBack}
          onFinish={onFinish}
        />
      </section>
      {/* A replay was opened from Help, so it does not point back there. */}
      {mode === "first" && <p className="mt-3 text-sm text-[var(--ink-muted)]">{HELP_LINE}</p>}
    </>
  );
}

interface WelcomeFlowProps {
  studentName: string;
  /** True when the student opened the tour again from Help. */
  tourAgain?: boolean;
}

export default function WelcomeFlow({ studentName, tourAgain = false }: WelcomeFlowProps) {
  const router = useRouter();
  const mode: TourMode = tourAgain ? "again" : "first";
  const [state, dispatch] = useReducer(
    (current: TourState, action: TourAction) => tourReducer(current, action, TOUR_STOPS.length),
    { index: 0, status: "idle", source: null },
  );

  const [end] = useState(() =>
    createTourEnd(mode, {
      save: () => postWelcomeCompletion(TOUR_COMPLETION_PATH),
      onSaving: (source) => dispatch({ type: "finish-start", source }),
      onSaved: () => dispatch({ type: "finish-saved" }),
      onFailed: () => dispatch({ type: "finish-failed" }),
      navigate: (href) => {
        // refresh() before push(): the destination may sit in the client
        // router cache from before the completion fact existed.
        router.refresh();
        router.push(href);
      },
    }),
  );

  return (
    <div className="flex justify-center px-4 pb-6 pt-2 sm:min-h-[80vh] sm:items-center sm:py-8">
      <div className="w-full max-w-lg">
        <p className="text-sm text-[var(--ink-muted)] sm:text-base">
          Hi, {studentName}. Here is a quick look at VisionQuest.
        </p>
        <TourStopPanel
          stops={TOUR_STOPS}
          index={state.index}
          status={state.status}
          source={state.source}
          mode={mode}
          onNext={() => dispatch({ type: "next" })}
          onBack={() => dispatch({ type: "back" })}
          onFinish={(source) => void end(source)}
        />
      </div>
    </div>
  );
}
