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

interface Router {
  push: (href: string) => void;
  refresh: () => void;
}

export interface LogoutState {
  pending: boolean;
  failure: LogoutFailure | null;
  logout: (place: LogoutPlace) => void;
  dismiss: () => void;
}

export function useLogout(router: Router, pathname: string): LogoutState {
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<LogoutFailure | null>(null);
  const inFlight = useRef(false);

  const logout = (place: LogoutPlace) => {
    void runLogout({
      inFlight,
      request: () => fetch("/api/auth/session", { method: "DELETE" }),
      setPending,
      setError: (message) => setFailure(message ? { message, path: pathname, place } : null),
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

  return { pending, failure, logout, dismiss: () => setFailure(null) };
}
