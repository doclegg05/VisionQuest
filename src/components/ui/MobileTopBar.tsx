"use client";

import type { MouseEvent } from "react";
import BrandLockup from "./BrandLockup";
import NotificationBell from "./NotificationBell";
import { ThemeToggle } from "./ThemeToggle";
import { LogoutButton } from "./LogoutControls";

interface MobileTopBarProps {
  homeHref: string;
  studentName: string;
  loggingOut: boolean;
  onLogout: (event: MouseEvent<HTMLButtonElement>) => void;
}

/**
 * Phone top bar, one row from 320px up. What gives way, in order: the WVAE logo, then the
 * SPOKES logo (BrandLockup size="bar" measures this itself), and only then the end of
 * "VisionQuest". "Log out" keeps its word, sits 0.75rem (12px at 100%) from the bell so a
 * missed tap on the bell does not end the session, and has a fixed 5rem width: "Logging out…"
 * wraps to two lines inside it instead of widening the pill and pushing the title. The name
 * joins only when the bar is at least 37rem wide, a container query in rem, so a raised text
 * size hides it before it crowds the title.
 */
export function MobileTopBar({ homeHref, studentName, loggingOut, onLogout }: MobileTopBarProps) {
  return (
    <div className="app-mobile-topbar @container fixed left-2 right-2 top-3 z-50 flex items-center gap-2 rounded-3xl border border-[var(--border)] bg-[var(--surface-base)]/95 px-2 py-3 shadow-[var(--shadow-card)] backdrop-blur-xl md:hidden">
      <div className="min-w-0 flex-1">
        <BrandLockup href={homeHref} size="bar" title="VisionQuest" subtitle="Portal" />
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <span className="hidden max-w-[11rem] break-words text-right text-sm font-medium leading-4 text-[var(--ink-muted)] @min-[37rem]:block">
          {studentName}
        </span>
        <ThemeToggle className="hidden min-[390px]:block" />
        <div className="mr-1.5 text-[var(--ink-strong)]">
          <NotificationBell />
        </div>
        <LogoutButton
          pending={loggingOut}
          onClick={onLogout}
          className="inline-flex min-h-11 w-20 shrink-0 items-center justify-center rounded-2xl border border-[var(--border)] px-2 py-1 text-center text-xs font-semibold leading-tight text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-overlay)] hover:text-[var(--ink-strong)] disabled:cursor-wait disabled:opacity-70"
        />
      </div>
    </div>
  );
}
