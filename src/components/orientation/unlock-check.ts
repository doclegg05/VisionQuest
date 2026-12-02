import { ORIENTATION_APPROVED_NOTIFICATION } from "@/lib/orientation-gate";

/**
 * FS10: when the page frame of a locked student learns the student is now
 * approved, it refreshes the server-rendered layout, so the menu opens
 * without a reload. Two ways to learn it: the approval's notification
 * arriving (refreshes once), or a session read when the tab regains focus or
 * becomes visible (refreshes each time it says approved, so a refresh that
 * landed before the server saw the approval is not the last chance). The
 * watcher checks only while locked, so this cannot loop. Pure, so the rule is
 * tested without a browser.
 */
export interface UnlockCheckDeps {
  /** Reads whether the session now says approved. May throw (offline). */
  readApproved: () => Promise<boolean>;
  /** Re-renders the server components once (router.refresh). */
  refresh: () => void;
}

export interface UnlockCheck {
  /** Reads the session; refreshes if it says approved. A failed read waits for the next focus. */
  check: () => Promise<void>;
  /** Refreshes once when the list holds the approval's notification. */
  sawNotifications: (types: readonly string[]) => void;
}

export function createUnlockCheck(deps: UnlockCheckDeps): UnlockCheck {
  let notified = false;
  return {
    async check() {
      let approved = false;
      try {
        approved = await deps.readApproved();
      } catch {
        // Offline or the server is busy: the next focus asks again.
        approved = false;
      }
      if (approved) deps.refresh();
    },
    sawNotifications(types) {
      if (notified || !types.includes(ORIENTATION_APPROVED_NOTIFICATION.type)) return;
      notified = true;
      deps.refresh();
    },
  };
}

/** The session read the check uses: GET /api/auth/session, open while locked. */
export async function readSessionApproved(fetchFn: typeof fetch = fetch): Promise<boolean> {
  const res = await fetchFn("/api/auth/session", { cache: "no-store" });
  if (!res.ok) return false;
  const body: unknown = await res.json();
  const student = (body as { student?: { orientationApproved?: unknown } } | null)?.student;
  return student?.orientationApproved === true;
}

/**
 * The sentence the page frame announces when this page saw the student go
 * from locked to open, or null. A student who opens a page already approved
 * hears nothing.
 */
export function unlockAnnouncement(wasLocked: boolean, locked: boolean): string | null {
  return wasLocked && !locked ? ORIENTATION_APPROVED_NOTIFICATION.title : null;
}

/**
 * The announcer's state: the live region's sentence, and whether the visible
 * note shows. Dismiss hides the note but keeps the sentence, so the polite live
 * region's text never changes again and a screen reader reads it only once.
 */
export interface UnlockNote {
  readonly sentence: string | null;
  readonly visible: boolean;
}

export const NO_UNLOCK_NOTE: UnlockNote = { sentence: null, visible: false };

/** The note after the locked flag moves from `wasLocked` to `locked`. */
export function nextUnlockNote(note: UnlockNote, wasLocked: boolean, locked: boolean): UnlockNote {
  const sentence = unlockAnnouncement(wasLocked, locked);
  return sentence ? { sentence, visible: true } : note;
}

/** The note after the student presses Dismiss. No timer: some students read slowly. */
export function dismissUnlockNote(note: UnlockNote): UnlockNote {
  return { ...note, visible: false };
}
