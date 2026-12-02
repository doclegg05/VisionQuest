"use client";

import { useEffect, useRef, useState } from "react";
import { unlockAnnouncement } from "./unlock-check";

/**
 * FS10: rendered by the student layout for every student, and kept mounted
 * across the refresh that opens the app (OrientationUnlockWatcher makes that
 * refresh). When `locked` turns false during the same mount, it says so in a
 * polite live region, so a screen-reader user, and a student sitting on Help,
 * both learn that the rest is open. It uses no router and no notifications,
 * so it renders anywhere the layout does.
 */
export function OrientationUnlockAnnouncer({ locked }: { locked: boolean }) {
  const wasLocked = useRef(locked);
  const [announcement, setAnnouncement] = useState<string | null>(null);

  useEffect(() => {
    const sentence = unlockAnnouncement(wasLocked.current, locked);
    if (sentence) setAnnouncement(sentence);
    wasLocked.current = locked;
  }, [locked]);

  return (
    <p
      role="status"
      aria-live="polite"
      className={
        announcement
          ? "fixed inset-x-4 top-4 z-[90] mx-auto max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface-raised)] px-4 py-3 text-sm font-semibold text-[var(--ink-strong)] shadow-lg md:top-6"
          : "sr-only"
      }
    >
      {announcement}
    </p>
  );
}
