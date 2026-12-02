"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { filterCommands, type ChatRole, type SlashCommand } from "@/lib/chat/commands";
import { cn } from "@/lib/utils";
import { pointerMoved, type PointerPoint } from "./pointer-moved";

interface CommandPaletteProps {
  listboxId?: string;
  open: boolean;
  input: string;
  role: ChatRole;
  commands?: SlashCommand[];
  onSelect: (command: SlashCommand) => void;
  onClose: () => void;
}

export function CommandPalette({
  listboxId = "sage-command-listbox",
  open,
  input,
  role,
  commands,
  onSelect,
  onClose,
}: CommandPaletteProps) {
  const [highlightIndex, setHighlightIndex] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const lastPointer = useRef<PointerPoint | null>(null);

  // Hover highlights a row only when the pointer itself moved, so the keyboard keeps its choice.
  const hoverRow = (index: number, event: ReactMouseEvent) => {
    const point = { x: event.clientX, y: event.clientY };
    if (!pointerMoved(lastPointer.current, point)) return;
    lastPointer.current = point;
    setHighlightIndex(index);
  };

  // The last tap or click, such as the one that opened the list, is where the pointer rests until it
  // moves again. Listened for while mounted, since the opening click comes before `open`.
  useEffect(() => {
    // Tests that run effects inside a server render have no window.
    if (typeof window === "undefined") return;
    const remember = (event: PointerEvent) => {
      lastPointer.current = { x: event.clientX, y: event.clientY };
    };
    window.addEventListener("pointerdown", remember, true);
    return () => window.removeEventListener("pointerdown", remember, true);
  }, []);

  const matches = useMemo(() => filterCommands(input, role, commands), [input, role, commands]);

  // Reset highlight when matches change
  const safeHighlightIndex = Math.min(highlightIndex, Math.max(0, matches.length - 1));

  // Keep the keyboard highlight in view as it moves through a list longer than its box.
  useEffect(() => {
    if (open) listRef.current?.children[safeHighlightIndex]?.scrollIntoView({ block: "nearest" });
  }, [open, safeHighlightIndex]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlightIndex((i) => (matches.length === 0 ? 0 : (i + 1) % matches.length));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlightIndex((i) => (matches.length === 0 ? 0 : (i - 1 + matches.length) % matches.length));
      } else if (e.key === "Enter") {
        if (matches[safeHighlightIndex]) {
          e.preventDefault();
          onSelect(matches[safeHighlightIndex]);
        }
      } else if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open, matches, safeHighlightIndex, onSelect, onClose]);

  if (!open) return null;

  return (
    <div
      // On a phone the list sits in the page above the box, so the page scrolls and nothing is cut (SH3).
      className="absolute bottom-full left-0 right-0 mb-2 overflow-hidden rounded-2xl border max-md:static max-md:mb-1 max-md:basis-full max-md:shadow-none border-[var(--border)] bg-[var(--surface-raised)] shadow-[0_24px_64px_rgba(0,19,63,0.18)] backdrop-blur-md"
      role="dialog"
      aria-label="Sage command palette"
    >
      {matches.length === 0 ? (
        <div className="px-4 py-3 text-sm text-[var(--ink-muted)]">
          No matching commands. Keep typing to send a regular message.
        </div>
      ) : (
        <ul
          ref={listRef}
          id={listboxId}
          role="listbox"
          aria-label="Available commands"
          className="max-h-64 overflow-y-auto py-1"
        >
          {matches.map((cmd, i) => (
            <li
              key={cmd.slash}
              role="option"
              aria-selected={i === safeHighlightIndex}
              onMouseMove={(event) => hoverRow(i, event)}
              onClick={() => onSelect(cmd)}
              className={cn(
                "flex cursor-pointer items-baseline gap-3 px-4 py-2.5 text-sm max-md:min-h-11 max-md:flex-wrap max-md:gap-x-3 max-md:gap-y-0.5",
                i === safeHighlightIndex
                  ? "bg-[var(--surface-interactive-hover)] text-[var(--ink-strong)]"
                  : "text-[var(--ink-strong)]",
              )}
            >
              <span className="font-mono text-[13px] font-semibold text-success">
                {cmd.slash}
              </span>
              <span className="font-medium">{cmd.label}</span>
              <span className="min-w-0 truncate text-xs text-[var(--ink-muted)] max-md:whitespace-normal">
                {cmd.description}
              </span>
            </li>
          ))}
        </ul>
      )}
      {/* A phone has no Escape key, so the list closes from a button; focus goes back to the box (SH3). */}
      <button
        type="button"
        onClick={onClose}
        className="min-h-11 w-full border-t border-[var(--border)] px-4 text-sm font-semibold text-[var(--ink-strong)] hover:bg-[var(--surface-interactive)] md:hidden"
      >
        Close
      </button>
    </div>
  );
}
