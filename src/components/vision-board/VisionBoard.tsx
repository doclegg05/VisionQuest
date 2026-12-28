"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import CorkboardCanvas from "./CorkboardCanvas";
import VisionBoardToolbar from "./VisionBoardToolbar";
import { removePinLabel } from "./VisionBoardPin";
import { useProgression } from "@/components/progression/ProgressionProvider";
import { useUndo } from "@/components/ui/useUndo";

export interface VisionBoardItemData {
  id: string;
  type: "image" | "note" | "goal";
  content: string | null;
  fileId: string | null;
  goalId: string | null;
  posX: number;
  posY: number;
  width: number;
  rotation: number;
  color: string | null;
  pinColor: string;
  zIndex: number;
}

type PinLayout = Pick<VisionBoardItemData, "posX" | "posY" | "width" | "zIndex">;

const LOAD_FAILED_MESSAGE = "Failed to load vision board.";
const LAYOUT_FAILED_MESSAGE = "Your last change to the board was not saved. Press Save again before you leave this page.";
const REMOVE_FAILED_MESSAGE = "We couldn't remove that pin, so it is back on your board. Please try again.";

/** Sends the real delete. Rejects on any failure so the undo queue restores the pin. */
export async function deletePin(id: string): Promise<void> {
  const res = await fetch("/api/vision-board", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
    keepalive: true,
  });
  if (!res.ok) throw new Error(`Removing pin failed with status ${res.status}`);
}

/** Saves where a pin sits. Rejects on any failure so the board can say the change was not saved. */
export async function savePinLayout(id: string, { posX, posY, width, zIndex }: PinLayout): Promise<void> {
  const res = await fetch("/api/vision-board", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, posX, posY, width, zIndex }),
  });
  if (!res.ok) throw new Error(`Saving pin layout failed with status ${res.status}`);
}

/** Returns the list with the pin back at its old position, or the same list if it is already there. */
export function reinsertPin(items: VisionBoardItemData[], pin: VisionBoardItemData, index: number): VisionBoardItemData[] {
  if (items.some((entry) => entry.id === pin.id)) return items;
  return [...items.slice(0, index), pin, ...items.slice(index)];
}

export default function VisionBoard() {
  const { checkProgression } = useProgression();
  const { scheduleRemoval, undoToast } = useUndo();
  const [items, setItems] = useState<VisionBoardItemData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [unsavedPinIds, setUnsavedPinIds] = useState<string[]>([]);
  const saveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  // The newest layout of each pin that the server has not confirmed. A refetch must not undo these.
  const unsavedLayoutsRef = useRef<Map<string, PinLayout>>(new Map());
  // Pins hidden while their delete waits out the undo window. A refetch in that window must not bring them back.
  const pendingRemovalsRef = useRef<Set<string>>(new Set());

  const fetchItems = useCallback(async () => {
    try {
      const res = await fetch("/api/vision-board");
      if (res.ok) {
        const data: { items?: VisionBoardItemData[] } = await res.json();
        setItems(
          (data.items ?? [])
            .filter((entry) => !pendingRemovalsRef.current.has(entry.id))
            .map((entry) => ({ ...entry, ...unsavedLayoutsRef.current.get(entry.id) })),
        );
        setError(null);
      } else {
        // Without this the page shows an empty board, as if the student's pins were gone.
        setError(LOAD_FAILED_MESSAGE);
      }
    } catch {
      setError(LOAD_FAILED_MESSAGE);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await fetchItems();
    })();
  }, [fetchItems]);

  useEffect(() => {
    const timers = saveTimersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const scheduleLayoutSave = useCallback((id: string, layout: PinLayout) => {
    const unsaved = unsavedLayoutsRef.current;
    unsaved.set(id, layout);
    const existingTimer = saveTimersRef.current.get(id);
    if (existingTimer) clearTimeout(existingTimer);

    const nextTimer = setTimeout(async () => {
      saveTimersRef.current.delete(id);
      try {
        await savePinLayout(id, layout);
        // A newer change to this pin has its own save, which decides.
        if (unsaved.get(id) !== layout) return;
        unsaved.delete(id);
        setUnsavedPinIds((prev) => prev.filter((entry) => entry !== id));
      } catch (err) {
        console.error("Save pin layout failed:", err instanceof Error ? err.message : "Unknown error");
        if (unsaved.get(id) !== layout) return;
        setUnsavedPinIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
      }
    }, 350);

    saveTimersRef.current.set(id, nextTimer);
  }, []);

  /**
   * Applies a move or resize, brings the pin to the front and saves it. The new
   * layout is worked out here, not inside a setItems updater: React may run an
   * updater later, and reading its result early saved every resized pin at the
   * left edge (posX 0) and every pin at zIndex 1.
   */
  const changeLayout = useCallback((id: string, change: (pin: VisionBoardItemData) => Partial<PinLayout>) => {
    const pin = items.find((entry) => entry.id === id);
    if (!pin) return;
    const { posX, posY, width } = { ...pin, ...change(pin) };
    const layout: PinLayout = { posX, posY, width, zIndex: Math.max(...items.map((entry) => entry.zIndex), 0) + 1 };
    setItems((prev) => prev.map((entry) => (entry.id === id ? { ...entry, ...layout } : entry)));
    scheduleLayoutSave(id, layout);
  }, [items, scheduleLayoutSave]);

  const handleMove = useCallback((id: string, posX: number, posY: number) => {
    changeLayout(id, () => ({ posX, posY }));
  }, [changeLayout]);

  const handleResize = useCallback((id: string, width: number) => {
    changeLayout(id, (pin) => ({ width, posX: Math.max(0, Math.min(100 - width, pin.posX)) }));
  }, [changeLayout]);

  const handleDelete = useCallback((id: string) => {
    const index = items.findIndex((entry) => entry.id === id);
    if (index === -1) return;
    const pin = items[index];
    const pending = pendingRemovalsRef.current;

    pending.add(id);
    setRemoveError(null);
    setItems((prev) => prev.filter((entry) => entry.id !== id));
    scheduleRemoval({
      label: "Pin removed.",
      restoredLabel: "Pin restored.",
      // The board and the phone list each render the pin; focus whichever Remove is on screen.
      focusAfterRestore: () =>
        [...document.querySelectorAll<HTMLElement>("button[aria-label]")].find(
          (button) => button.getAttribute("aria-label") === removePinLabel(pin) && button.offsetParent !== null,
        ) ?? null,
      commit: async () => {
        try {
          await deletePin(id);
        } finally {
          pending.delete(id);
        }
      },
      restore: () => {
        pending.delete(id);
        setItems((prev) => reinsertPin(prev, pin, index));
      },
      onCommitError: (err) => {
        console.error("Remove pin failed:", err instanceof Error ? err.message : "Unknown error");
        setRemoveError(REMOVE_FAILED_MESSAGE);
      },
    });
  }, [items, scheduleRemoval]);

  const handleItemAdded = useCallback(() => {
    fetchItems();
    setTimeout(() => checkProgression(), 1000);
  }, [fetchItems, checkProgression]);

  // A pin removed since its save failed has nothing left to save.
  const unsavedPins = items.filter((entry) => unsavedPinIds.includes(entry.id));

  function saveAgain() {
    // Cleared first, so a second failure is a new alert and screen readers announce it.
    setUnsavedPinIds([]);
    for (const pin of unsavedPins) scheduleLayoutSave(pin.id, unsavedLayoutsRef.current.get(pin.id) ?? pin);
  }

  if (loading) return <p className="text-sm text-[var(--ink-muted)]">Loading your vision board...</p>;
  if (error) return (
    <div className="text-center py-12">
      <p role="alert" className="mb-4 text-[var(--badge-error-text)]">{error}</p>
      <button onClick={fetchItems} className="primary-button min-h-11 px-4 py-2 text-sm">Try Again</button>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="surface-section overflow-hidden p-3 sm:p-4">
        <div className="mb-3 flex flex-col gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface-raised)] px-4 py-3 text-sm text-[var(--ink-muted)] sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-2xl">
            Drag pins anywhere on the board. Use the corner grip to resize notes, images, and linked goals.
          </p>
          <span className="rounded-full bg-[rgba(0,123,175,0.1)] px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-info">
            {items.length} pinned
          </span>
        </div>
        {removeError && (
          <p role="alert" className="mb-3 rounded-xl bg-[var(--badge-error-bg)] px-4 py-3 text-sm text-[var(--badge-error-text)]">
            {removeError}
          </p>
        )}
        {unsavedPins.length > 0 && (
          <div role="alert" className="mb-3 flex flex-col items-start gap-2 rounded-xl bg-[var(--badge-error-bg)] px-4 py-3 text-sm text-[var(--badge-error-text)] sm:flex-row sm:items-center sm:justify-between">
            <p>{LAYOUT_FAILED_MESSAGE}</p>
            <button type="button" onClick={saveAgain} className="inline-flex min-h-11 shrink-0 items-center font-semibold underline underline-offset-4">
              Save again
            </button>
          </div>
        )}
        <CorkboardCanvas items={items} onMove={handleMove} onResize={handleResize} onDelete={handleDelete} />
      </div>
      <VisionBoardToolbar onItemAdded={handleItemAdded} />
      {undoToast}
    </div>
  );
}
