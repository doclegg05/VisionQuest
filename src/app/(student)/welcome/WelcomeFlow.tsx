"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, WarningCircle } from "@phosphor-icons/react";
import { TOUR_STOPS, type TourStop } from "@/lib/tour-stops";
import { type WelcomePath } from "@/lib/progression/welcome-routing";

/**
 * The welcome tour (FS2, decision V1).
 *
 * A new student lands here after the safety steps. The tour shows what
 * VisionQuest is for, stop by stop, and hands them to orientation. Both ways
 * out, "Skip the tour" and the closing "Start orientation", record the
 * completion fact first: without it, /dashboard would send the student
 * straight back here.
 */

/** The path recorded with the completion fact. The tour has one way out. */
export const TOUR_COMPLETION_PATH: WelcomePath = "orientation";

/** Where the tour sends the student once the completion fact is saved. */
export const TOUR_DESTINATION = "/orientation";

export type TourStatus = "idle" | "saving" | "failed";

export interface TourState {
  readonly index: number;
  readonly status: TourStatus;
}

export type TourAction =
  | { type: "next" }
  | { type: "back" }
  | { type: "finish-start" }
  | { type: "finish-failed" };

/**
 * Where the tour is, and whether the completion write is in flight. Next and
 * Back do nothing while it is saving, and moving on after a failure clears the
 * alert. Exported for tests.
 */
export function tourReducer(state: TourState, action: TourAction, stopCount: number): TourState {
  const lastIndex = Math.max(stopCount - 1, 0);
  switch (action.type) {
    case "next":
      if (state.status === "saving") return state;
      return { index: Math.min(state.index + 1, lastIndex), status: "idle" };
    case "back":
      if (state.status === "saving") return state;
      return { index: Math.max(state.index - 1, 0), status: "idle" };
    case "finish-start":
      return { index: state.index, status: "saving" };
    case "finish-failed":
      return { index: state.index, status: "failed" };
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
 * The one way out of the tour, guarded against a second tap.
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

const QUIET_BUTTON =
  "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-5 text-sm font-semibold text-[var(--ink-strong)] transition-colors hover:bg-[var(--surface-interactive)] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto";

const MAIN_BUTTON =
  "primary-button inline-flex min-h-11 w-full items-center justify-center gap-2 px-6 text-sm disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto";

export interface TourStopPanelProps {
  stops: readonly TourStop[];
  index: number;
  status: TourStatus;
  onNext: () => void;
  onBack: () => void;
  /** Skip the tour and Start orientation both end here. */
  onFinish: () => void;
}

/**
 * One stop of the tour: a count, an icon, one heading, two sentences, and the
 * controls. The last stop has one main button, "Start orientation". Exported
 * so every stop and state can be rendered in tests.
 */
export function TourStopPanel({ stops, index, status, onNext, onBack, onFinish }: TourStopPanelProps) {
  const stop = stops[index];
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  // Move focus to the new heading when the stop changes, so a screen reader
  // reads the new stop. Not on the first render: the page has just loaded.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [index]);

  if (!stop) return null;

  const isLast = index === stops.length - 1;
  const saving = status === "saving";
  const StopIcon = stop.icon;

  return (
    <section
      aria-labelledby="tour-stop-heading"
      className="surface-section mt-4 p-6 sm:p-8"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-[var(--ink-muted)]">
          {`${index + 1} of ${stops.length}`}
        </p>
        {!isLast && (
          <button
            type="button"
            onClick={onFinish}
            disabled={saving}
            aria-busy={saving || undefined}
            className="-mr-2 inline-flex min-h-11 items-center px-2 text-sm font-semibold text-[var(--ink-muted)] underline-offset-4 hover:text-[var(--ink-strong)] hover:underline disabled:cursor-not-allowed disabled:opacity-60"
          >
            Skip the tour
          </button>
        )}
      </div>

      <ol aria-hidden="true" className="mt-2 flex gap-1.5">
        {stops.map((item, itemIndex) => (
          <li
            key={item.id}
            className={`h-1.5 flex-1 rounded-full transition-colors ${
              itemIndex <= index ? "bg-[var(--accent-strong)]" : "bg-[var(--surface-interactive)]"
            }`}
          />
        ))}
      </ol>

      <span
        aria-hidden="true"
        className="mt-8 grid h-16 w-16 place-items-center rounded-2xl bg-[var(--accent-strong)] text-[var(--on-accent)]"
      >
        <StopIcon size={34} weight="duotone" />
      </span>

      <h1
        id="tour-stop-heading"
        ref={headingRef}
        tabIndex={-1}
        className="mt-5 font-display text-3xl text-[var(--ink-strong)] outline-none"
      >
        {stop.heading}
      </h1>
      <p className="mt-3 max-w-prose text-base leading-7 text-[var(--ink-muted)]">{stop.body}</p>

      {status === "failed" && (
        <p
          role="alert"
          className="mt-6 flex items-start gap-2 rounded-xl bg-[var(--badge-error-bg)] px-4 py-3 text-sm font-medium text-[var(--badge-error-text)]"
        >
          <WarningCircle aria-hidden="true" size={20} weight="bold" className="mt-0.5 shrink-0" />
          That did not save. Check your internet, then tap the button again.
        </p>
      )}

      {/* On a phone the main button sits on top, full width, with Back under
          it; side by side they would not fit at 375px. */}
      <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        {index > 0 ? (
          <button type="button" onClick={onBack} disabled={saving} className={QUIET_BUTTON}>
            <ArrowLeft aria-hidden="true" size={18} weight="bold" />
            Back
          </button>
        ) : (
          <span aria-hidden="true" className="hidden sm:block" />
        )}
        {isLast ? (
          <button
            type="button"
            onClick={onFinish}
            disabled={saving}
            aria-busy={saving || undefined}
            className={MAIN_BUTTON}
          >
            {saving ? "Saving..." : "Start orientation"}
            <ArrowRight aria-hidden="true" size={18} weight="bold" />
          </button>
        ) : (
          <button type="button" onClick={onNext} disabled={saving} className={MAIN_BUTTON}>
            Next
            <ArrowRight aria-hidden="true" size={18} weight="bold" />
          </button>
        )}
      </div>
    </section>
  );
}

interface WelcomeFlowProps {
  studentName: string;
}

export default function WelcomeFlow({ studentName }: WelcomeFlowProps) {
  const router = useRouter();
  const [state, dispatch] = useReducer(
    (current: TourState, action: TourAction) => tourReducer(current, action, TOUR_STOPS.length),
    { index: 0, status: "idle" },
  );

  const [finish] = useState(() =>
    createTourFinisher({
      save: () => postWelcomeCompletion(TOUR_COMPLETION_PATH),
      onSaving: () => dispatch({ type: "finish-start" }),
      onFailed: () => dispatch({ type: "finish-failed" }),
      onSaved: () => {
        // refresh() before push(): /orientation may sit in the client router
        // cache from before the completion fact existed.
        router.refresh();
        router.push(TOUR_DESTINATION);
      },
    }),
  );

  return (
    <div className="flex min-h-[80vh] items-center justify-center px-4 py-8">
      <div className="w-full max-w-lg">
        <p className="text-base text-[var(--ink-muted)]">
          Hi, {studentName}. Here is a quick look at VisionQuest.
        </p>
        <TourStopPanel
          stops={TOUR_STOPS}
          index={state.index}
          status={state.status}
          onNext={() => dispatch({ type: "next" })}
          onBack={() => dispatch({ type: "back" })}
          onFinish={() => void finish()}
        />
      </div>
    </div>
  );
}
