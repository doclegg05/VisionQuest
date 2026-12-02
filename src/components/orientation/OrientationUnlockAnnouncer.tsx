"use client";

import { useEffect, useRef, useState } from "react";
import { dismissUnlockNote, nextUnlockNote, NO_UNLOCK_NOTE } from "./unlock-check";

/**
 * Phone: below the fixed top bar (it ends near 80px, where the page starts),
 * so the note never covers Log out or the bell. Desktop: to the right of the
 * sidebar.
 */
const NOTE_CLASS =
  "fixed inset-x-4 top-[5.5rem] z-[90] mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-raised)] px-4 py-3 shadow-lg md:left-[19rem] md:top-6";

const DISMISS_CLASS =
  "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] px-3 text-sm font-semibold text-[var(--ink-strong)] hover:bg-[var(--surface-overlay)]";

/**
 * FS10: rendered by the student layout for every student, and kept mounted
 * across the refresh that opens the app (OrientationUnlockWatcher makes that
 * refresh) and across in-app navigation. When `locked` turns false during the
 * same mount, it says so in a polite live region and shows a note until the
 * student dismisses it. Dismiss hides the note only; the live region's words
 * stay the same, so nothing is read again. It uses no router and no
 * notifications, so it renders anywhere the layout does.
 */
export function OrientationUnlockAnnouncer({ locked }: { locked: boolean }) {
  const wasLocked = useRef(locked);
  const [note, setNote] = useState(NO_UNLOCK_NOTE);

  useEffect(() => {
    setNote((current) => nextUnlockNote(current, wasLocked.current, locked));
    wasLocked.current = locked;
  }, [locked]);

  return (
    <div className={note.visible ? NOTE_CLASS : undefined}>
      <p
        role="status"
        aria-live="polite"
        className={note.visible ? "flex-1 text-sm font-semibold text-[var(--ink-strong)]" : "sr-only"}
      >
        {note.sentence}
      </p>
      {note.visible && (
        <button type="button" className={DISMISS_CLASS} onClick={() => setNote(dismissUnlockNote)}>
          Dismiss
        </button>
      )}
    </div>
  );
}
