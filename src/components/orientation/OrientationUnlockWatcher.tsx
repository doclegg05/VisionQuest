"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useNotifications } from "@/components/ui/NotificationProvider";
import { createUnlockCheck, readSessionApproved, unlockAnnouncement } from "./unlock-check";

/**
 * FS10: rendered by the student layout for every student. While `locked`, it
 * refreshes the layout when the approval's notification arrives (once), or
 * when the tab regains focus or becomes visible and the session says approved
 * (each time), so the menu, the Orientation page and its end screens open
 * without a reload. Mounted across the refresh, it sees `locked` turn false
 * and says so in a polite live region, so a screen-reader user, and a student
 * sitting on Help, both learn that the rest is open.
 */
export function OrientationUnlockWatcher({ locked }: { locked: boolean }) {
  const router = useRouter();
  const { notifications } = useNotifications();
  const [unlock] = useState(() => createUnlockCheck({ readApproved: () => readSessionApproved(), refresh: () => router.refresh() }));
  const wasLocked = useRef(locked);
  const [announcement, setAnnouncement] = useState<string | null>(null);

  useEffect(() => {
    const sentence = unlockAnnouncement(wasLocked.current, locked);
    if (sentence) setAnnouncement(sentence);
    wasLocked.current = locked;
  }, [locked]);

  useEffect(() => {
    if (!locked) return;
    const onFocus = () => void unlock.check();
    const onVisible = () => {
      if (document.visibilityState === "visible") void unlock.check();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [locked, unlock]);

  useEffect(() => {
    if (locked) unlock.sawNotifications(notifications.map((n) => n.type));
  }, [locked, notifications, unlock]);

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
