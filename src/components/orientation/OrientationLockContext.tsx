"use client";

import { createContext, useContext } from "react";

/**
 * FS10: whether the signed-in student's orientation waits on an instructor,
 * for client components that cannot read the session (the error pages). The
 * student layout works it out once from the session and provides it. Outside
 * a provider (the staff sides) it reads false.
 */
const OrientationLockContext = createContext(false);

export function OrientationLockProvider({ locked, children }: { locked: boolean; children: React.ReactNode }) {
  return <OrientationLockContext.Provider value={locked}>{children}</OrientationLockContext.Provider>;
}

export function useOrientationLocked(): boolean {
  return useContext(OrientationLockContext);
}

/** The words an error page says while locked: home is closed, so Help is the way out. */
export const LOCKED_ERROR_MESSAGE = "Try again, or go to Help. If you need help right now, call or text 988.";
