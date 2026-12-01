"use client";

import type { MouseEvent, ReactNode } from "react";
import { WarningCircle } from "@phosphor-icons/react";

interface LogoutButtonProps {
  pending: boolean;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  className: string;
  role?: string;
  icon?: ReactNode;
}

/** A Log out button that is disabled and says so while the request runs. */
export function LogoutButton({ pending, onClick, className, role, icon }: LogoutButtonProps) {
  return (
    <button onClick={onClick} type="button" disabled={pending} role={role} className={className}>
      {icon}
      {pending ? "Logging out…" : "Log out"}
    </button>
  );
}

interface LogoutErrorNoticeProps {
  message: string | null;
  onDismiss: () => void;
  /** Fixed to the page. Off inside a dialog or menu, where it must sit beside the button. */
  floating?: boolean;
}

const FLOATING = "fixed left-2 right-2 top-24 z-[70] shadow-[var(--shadow-card)] md:left-[19rem] md:right-5 md:top-5";

/** The failure, announced (role="alert"), with a way to put it away. */
export function LogoutErrorNotice({ message, onDismiss, floating = false }: LogoutErrorNoticeProps) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className={`${floating ? FLOATING : "mt-2"} flex items-center gap-2 rounded-2xl border border-danger bg-[var(--surface-raised)] py-1 pl-3 pr-1 text-sm font-medium text-[var(--ink-strong)]`}
    >
      <WarningCircle aria-hidden="true" size={20} weight="fill" className="shrink-0 text-danger" />
      <span className="min-w-0 flex-1">{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl px-2 text-sm font-semibold hover:bg-[var(--surface-overlay)]"
      >
        Dismiss
      </button>
    </div>
  );
}

/** Whose account is open, for a shared phone. First name only; nothing when there is no name. */
export function SignedInAs({ name, className = "" }: { name: string; className?: string }) {
  const first = name.trim().split(/\s+/)[0];
  if (!first) return null;
  return <p className={`text-sm text-[var(--ink-muted)] ${className}`}>Signed in as {first}</p>;
}
