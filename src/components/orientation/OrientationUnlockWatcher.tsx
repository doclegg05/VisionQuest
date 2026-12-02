"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useNotifications } from "@/components/ui/NotificationProvider";
import { createUnlockCheck, readSessionApproved } from "./unlock-check";

/**
 * FS10: rendered by the student layout only while orientation is locked. It
 * refreshes the layout when the approval's notification arrives (once), or
 * when the tab regains focus or becomes visible and the session says approved
 * (each time), so the menu, the Orientation page and its end screens open
 * without a reload. Once the layout opens it unmounts, so it cannot loop;
 * OrientationUnlockAnnouncer, which stays mounted, says the app is open.
 */
export function OrientationUnlockWatcher() {
  const router = useRouter();
  const { notifications } = useNotifications();
  const [unlock] = useState(() => createUnlockCheck({ readApproved: () => readSessionApproved(), refresh: () => router.refresh() }));

  useEffect(() => {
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
  }, [unlock]);

  useEffect(() => {
    unlock.sawNotifications(notifications.map((n) => n.type));
  }, [notifications, unlock]);

  return null;
}
