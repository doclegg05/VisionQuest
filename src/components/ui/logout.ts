"use client";

import { useRef, useState } from "react";

export const LOGOUT_ERROR_MESSAGE = "We couldn't log you out. Please try again.";

/** Where Log out was tapped, so a failure shows there: on the page, in the More sheet or in the profile menu. */
export type LogoutPlace = "page" | "sheet" | "menu";

export interface LogoutFailure {
  message: string;
  /** The route it failed on. Moving to another route clears it. */
  path: string;
  place: LogoutPlace;
}

export interface LogoutDeps {
  /** Re-entry guard: a second tap can land before React re-renders the disabled button. */
  inFlight: { current: boolean };
  request: () => Promise<Response>;
  setPending: (pending: boolean) => void;
  setError: (message: string | null) => void;
  onSignedOut: () => void;
}

export type LogoutOutcome = "skipped" | "signed-out" | "failed" | "navigation-failed";

/**
 * Ends the session once. The guard and the pending state are released in `finally` on every
 * path except a successful hand-off to navigation, so nothing can leave the button stuck.
 * A refused or unreachable request says so and allows a retry.
 */
export async function runLogout(deps: LogoutDeps): Promise<LogoutOutcome> {
  if (deps.inFlight.current) return "skipped";
  deps.inFlight.current = true;
  deps.setPending(true);
  deps.setError(null);
  let leaving = false;
  try {
    const response = await deps.request().catch(() => null);
    if (!response?.ok) {
      deps.setError(LOGOUT_ERROR_MESSAGE);
      return "failed";
    }
    try {
      deps.onSignedOut();
    } catch {
      // The session did end; only the move away failed. The caller falls back to a full load.
      return "navigation-failed";
    }
    leaving = true;
    return "signed-out";
  } finally {
    if (!leaving) {
      deps.inFlight.current = false;
      deps.setPending(false);
    }
  }
}

/** The failure message for one place, or null: shown only where it happened and on the route it happened on. */
export function logoutNoticeFor(failure: LogoutFailure | null, place: LogoutPlace, pathname: string): string | null {
  return failure && failure.place === place && failure.path === pathname ? failure.message : null;
}

/** How long Log out waits before it takes the failure path. A hung request must not leave "Logging out…" up. */
export const LOGOUT_TIMEOUT_MS = 10_000;

/** The sign-out request: unchanged in what it sends, but it gives up after `timeoutMs`. */
export function requestLogout(fetchImpl: typeof fetch = fetch, timeoutMs: number = LOGOUT_TIMEOUT_MS): Promise<Response> {
  return fetchImpl("/api/auth/session", { method: "DELETE", signal: AbortSignal.timeout(timeoutMs) });
}

export interface FailureByRoute {
  failure: LogoutFailure | null;
  /** The route this state was last checked against. */
  path: string;
}

/** On a new route the failure is dropped, not just hidden, so returning to the page does not bring it back. */
export function failureAfterRoute(state: FailureByRoute, pathname: string): FailureByRoute {
  return state.path === pathname ? state : { failure: null, path: pathname };
}

/** Put the notice away and give focus back to the Log out button it belongs to. */
export function dismissLogoutFailure(clear: () => void, trigger: { focus: () => void } | null): void {
  clear();
  trigger?.focus();
}

interface Router {
  push: (href: string) => void;
  refresh: () => void;
}

export interface LogoutState {
  pending: boolean;
  failure: LogoutFailure | null;
  /** `trigger` is the button tapped; focus goes back to it after Dismiss. */
  logout: (place: LogoutPlace, trigger: HTMLElement | null) => void;
  dismiss: () => void;
}

export function useLogout(router: Router, pathname: string): LogoutState {
  const [pending, setPending] = useState(false);
  const [byRoute, setByRoute] = useState<FailureByRoute>({ failure: null, path: pathname });
  const inFlight = useRef(false);
  const trigger = useRef<HTMLElement | null>(null);

  // A route change drops the failure. Adjusted while rendering (React's pattern for state that
  // follows a prop), not in an effect, so the stale notice never paints.
  if (byRoute.path !== pathname) setByRoute(failureAfterRoute(byRoute, pathname));

  const logout = (place: LogoutPlace, tapped: HTMLElement | null) => {
    trigger.current = tapped;
    void runLogout({
      inFlight,
      request: () => requestLogout(),
      setPending,
      setError: (message) => setByRoute({ failure: message ? { message, path: pathname, place } : null, path: pathname }),
      onSignedOut: () => {
        router.push("/");
        router.refresh();
      },
    }).then((outcome) => {
      // The router itself threw after the session ended; a full load is the only way left to leave.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      if (outcome === "navigation-failed") window.location.assign("/");
    });
  };

  const dismiss = () => dismissLogoutFailure(() => setByRoute({ failure: null, path: pathname }), trigger.current);

  return { pending, failure: byRoute.failure, logout, dismiss };
}
