"use client";

import { useState, useRef, useEffect, useId } from "react";
import { GOAL_LEVEL_META, GOAL_PLANNING_STATUSES } from "@/lib/goals";

interface VisionBoardToolbarProps {
  onItemAdded: () => void;
}

interface GoalOption {
  id: string;
  level: string;
  content: string;
}

/** Which control failed, so the message shows next to it. */
interface ToolbarFailure {
  at: "image" | "note" | "goal" | "goalList";
  text: string;
}

const IMAGE_FAILED = "We couldn't add that picture. Please try again.";
const NOTE_FAILED = "We couldn't pin that note. Your words are still here. Please try again.";
const GOAL_FAILED = "We couldn't pin that goal. Please try again.";
const GOAL_LIST_FAILED = "We couldn't load your goals. Please try again.";

const NOTE_COLOR_OPTIONS = [
  { id: "yellow", label: "Yellow", className: "bg-warning-soft border-warning" },
  { id: "pink", label: "Pink", className: "bg-danger-soft border-danger" },
  { id: "blue", label: "Blue", className: "bg-info-soft border-info" },
  { id: "green", label: "Green", className: "bg-success-soft border-success" },
  { id: "white", label: "White", className: "bg-[var(--surface-raised)] border-[var(--border-strong)]" },
];

export default function VisionBoardToolbar({ onItemAdded }: VisionBoardToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const noteFieldId = useId();
  const [uploading, setUploading] = useState(false);
  const [showNoteForm, setShowNoteForm] = useState(false);
  const [showGoalPicker, setShowGoalPicker] = useState(false);
  const [noteText, setNoteText] = useState("");
  const [noteColor, setNoteColor] = useState("yellow");
  const [goals, setGoals] = useState<GoalOption[]>([]);
  const [loadingGoals, setLoadingGoals] = useState(false);
  const [failure, setFailure] = useState<ToolbarFailure | null>(null);

  // Upload image
  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setFailure(null);
    try {
      // Step 1: Upload file
      const formData = new FormData();
      formData.append("file", file);
      formData.append("category", "vision-board");
      const fileRes = await fetch("/api/files", { method: "POST", body: formData });
      if (fileRes.status === 400) {
        // The server names what is wrong with the file, such as its size or type.
        const refusal: { error?: string } = await fileRes.json();
        setFailure({ at: "image", text: refusal.error || IMAGE_FAILED });
        return;
      }
      if (!fileRes.ok) throw new Error(`Upload failed with status ${fileRes.status}`);
      const fileData = await fileRes.json();

      // Step 2: Create vision board item
      const itemRes = await fetch("/api/vision-board", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "image", fileId: fileData.file.id }),
      });
      if (!itemRes.ok) throw new Error(`Pinning failed with status ${itemRes.status}`);
      onItemAdded();
    } catch (err) {
      console.error("Image upload failed:", err instanceof Error ? err.message : "Unknown error");
      setFailure({ at: "image", text: IMAGE_FAILED });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  // Add note
  async function handleAddNote() {
    if (!noteText.trim()) return;
    setFailure(null);
    try {
      const res = await fetch("/api/vision-board", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "note", content: noteText.trim(), color: noteColor }),
      });
      if (!res.ok) throw new Error(`Pinning failed with status ${res.status}`);
      setNoteText("");
      setShowNoteForm(false);
      onItemAdded();
    } catch (err) {
      console.error("Add note failed:", err instanceof Error ? err.message : "Unknown error");
      setFailure({ at: "note", text: NOTE_FAILED });
    }
  }

  // Load goals for picker
  async function loadGoals() {
    setLoadingGoals(true);
    setFailure(null);
    try {
      const params = new URLSearchParams();
      for (const status of GOAL_PLANNING_STATUSES) {
        params.append("status", status);
      }
      const res = await fetch(`/api/goals?${params.toString()}`);
      if (!res.ok) throw new Error(`Loading goals failed with status ${res.status}`);
      const data = await res.json();
      setGoals(data.goals || []);
    } catch (err) {
      console.error("Load goals failed:", err instanceof Error ? err.message : "Unknown error");
      setFailure({ at: "goalList", text: GOAL_LIST_FAILED });
    } finally {
      setLoadingGoals(false);
    }
  }

  // Link goal
  async function handleLinkGoal(goal: GoalOption) {
    setFailure(null);
    try {
      const res = await fetch("/api/vision-board", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "goal", goalId: goal.id, content: goal.content }),
      });
      if (!res.ok) throw new Error(`Pinning failed with status ${res.status}`);
      setShowGoalPicker(false);
      onItemAdded();
    } catch (err) {
      console.error("Link goal failed:", err instanceof Error ? err.message : "Unknown error");
      setFailure({ at: "goal", text: GOAL_FAILED });
    }
  }

  // Close popovers on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowNoteForm(false);
        setShowGoalPicker(false);
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, []);

  const failureNote = failure && (
    <p role="alert" className="mt-2 text-sm text-[var(--badge-error-text)]">{failure.text}</p>
  );

  return (
    <div className="relative">
      {/* Toolbar buttons */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Add Image */}
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="inline-flex min-h-11 items-center gap-2 theme-card rounded-xl px-4 py-2.5 text-sm font-semibold text-[var(--ink-strong)] shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md disabled:opacity-50"
        >
          📷 {uploading ? "Uploading..." : "Add Image"}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/gif"
          onChange={handleImageUpload}
          aria-label="Add image"
          className="hidden"
        />

        {/* Add Note */}
        <button
          onClick={() => { setShowNoteForm(!showNoteForm); setShowGoalPicker(false); setFailure(null); }}
          className="inline-flex min-h-11 items-center gap-2 theme-card rounded-xl px-4 py-2.5 text-sm font-semibold text-[var(--ink-strong)] shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"
        >
          📝 Add Note
        </button>

        {/* Link Goal */}
        <button
          onClick={() => {
            setShowGoalPicker(!showGoalPicker);
            setShowNoteForm(false);
            setFailure(null);
            if (!showGoalPicker) loadGoals();
          }}
          className="inline-flex min-h-11 items-center gap-2 theme-card rounded-xl px-4 py-2.5 text-sm font-semibold text-[var(--ink-strong)] shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"
        >
          🎯 Link Goal
        </button>
      </div>

      {failure?.at === "image" && failureNote}

      {/* Note form popover */}
      {showNoteForm && (
        <div className="absolute bottom-full left-0 mb-3 w-80 rounded-2xl border border-[var(--border)] bg-[var(--surface-raised)] p-4 shadow-xl-lg z-50">
          <label htmlFor={noteFieldId} className="mb-2 block text-xs font-semibold text-[var(--ink-muted)]">New note</label>
          <textarea
            id={noteFieldId}
            value={noteText}
            onChange={(e) => setNoteText(e.target.value.slice(0, 200))}
            placeholder="Write your affirmation, reminder, or inspiration..."
            rows={3}
            className="textarea-field w-full resize-none text-sm"
            autoFocus
          />
          <p className="mt-1 text-right text-xs text-[var(--ink-muted)]">{noteText.length}/200</p>

          {/* Color picker */}
          <div className="mt-2 flex items-center gap-1">
            <span className="mr-1 text-xs text-[var(--ink-muted)]">Color:</span>
            {NOTE_COLOR_OPTIONS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setNoteColor(c.id)}
                aria-label={`${c.label} note`}
                aria-pressed={noteColor === c.id}
                className="inline-flex size-11 items-center justify-center rounded-full"
                title={c.label}
              >
                <span
                  aria-hidden="true"
                  className={`size-6 rounded-full border-2 transition-transform ${c.className} ${
                    noteColor === c.id ? "scale-110 ring-2 ring-[var(--accent-strong)] ring-offset-1" : ""
                  }`}
                />
              </button>
            ))}
          </div>

          {failure?.at === "note" && failureNote}

          <div className="mt-3 flex gap-2">
            <button
              onClick={handleAddNote}
              disabled={!noteText.trim()}
              className="primary-button min-h-11 px-4 py-2 text-xs disabled:opacity-50"
            >
              Pin it
            </button>
            <button
              onClick={() => setShowNoteForm(false)}
              className="theme-card-subtle inline-flex min-h-11 items-center justify-center rounded-lg px-4 py-2 text-xs text-[var(--ink-muted)] hover:bg-[var(--surface-soft)]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Goal picker popover */}
      {showGoalPicker && (
        <div className="absolute bottom-full left-0 mb-3 w-80 rounded-2xl border border-[var(--border)] bg-[var(--surface-raised)] p-4 shadow-xl-lg z-50">
          <p className="text-xs font-semibold text-[var(--ink-muted)] mb-2">Link a Goal</p>
          {loadingGoals ? (
            <p className="text-xs text-[var(--ink-muted)]">Loading goals...</p>
          ) : failure?.at === "goalList" ? (
            <>
              {failureNote}
              <button type="button" onClick={loadGoals} className="primary-button mt-2 min-h-11 px-4 py-2 text-xs">
                Try Again
              </button>
            </>
          ) : goals.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)]">No goals in your plan yet. Add one in My Goals or shape one with Sage.</p>
          ) : (
            <div className="max-h-48 space-y-1.5 overflow-y-auto">
              {goals.map((goal) => (
                <button
                  key={goal.id}
                  onClick={() => handleLinkGoal(goal)}
                  className="min-h-11 w-full theme-card-subtle rounded-lg p-2.5 text-left text-xs transition-colors hover:bg-[rgba(0,123,175,0.06)] hover:border-[rgba(0,123,175,0.2)]"
                >
                  <span className="rounded-full bg-[rgba(0,123,175,0.1)] px-2 py-0.5 text-xs font-semibold text-info">
                    {GOAL_LEVEL_META[goal.level as keyof typeof GOAL_LEVEL_META]?.label || goal.level}
                  </span>
                  <p className="mt-1 text-[var(--ink-strong)]">{goal.content}</p>
                </button>
              ))}
            </div>
          )}
          {failure?.at === "goal" && failureNote}
          <button
            onClick={() => setShowGoalPicker(false)}
            className="mt-3 flex min-h-11 items-center justify-center theme-card-subtle rounded-lg px-4 py-2 text-xs text-[var(--ink-muted)] hover:bg-[var(--surface-soft)] w-full"
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
