import { ORIENTATION_APPROVED_NOTIFICATION } from "@/lib/orientation-gate";

/**
 * FS10: when the page frame of a locked student learns the student is now
 * approved, it refreshes the server-rendered layout once, so the menu opens
 * without a reload. Two ways to learn it: the approval's notification
 * arriving, or a session read when the tab regains focus. Pure, so the rule
 * is tested without a browser.
 */
export interface UnlockCheckDeps {
  /** Reads whether the session now says approved. May throw (offline). */
  readApproved: () => Promise<boolean>;
  /** Re-renders the server components once (router.refresh). */
  refresh: () => void;
}

export interface UnlockCheck {
  /** Reads the session; refreshes once if it says approved. A failed read waits for the next focus. */
  check: () => Promise<void>;
  /** Refreshes once when the list holds the approval's notification. */
  sawNotifications: (types: readonly string[]) => void;
}

export function createUnlockCheck(deps: UnlockCheckDeps): UnlockCheck {
  let refreshed = false;
  const refreshOnce = () => {
    if (refreshed) return;
    refreshed = true;
    deps.refresh();
  };
  return {
    async check() {
      if (refreshed) return;
      let approved = false;
      try {
        approved = await deps.readApproved();
      } catch {
        // Offline or the server is busy: the next focus asks again.
        approved = false;
      }
      if (approved) refreshOnce();
    },
    sawNotifications(types) {
      if (types.includes(ORIENTATION_APPROVED_NOTIFICATION.type)) refreshOnce();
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
