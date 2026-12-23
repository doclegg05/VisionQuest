"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import OrientationFormDetail from "./OrientationFormDetail";
import BirthdatePromptModal from "./BirthdatePromptModal";
import { LoadFailed } from "@/components/ui/LoadFailed";
import { useProgression } from "@/components/progression/ProgressionProvider";
import { ActionNotice } from "@/components/teacher/student-detail/ActionNotice";
import { sendStudentAction, type StudentActionRequest, type StudentActionResult } from "@/lib/teacher/student-action";
import { getOrientationStepDetail } from "@/lib/orientation-step-resources";

interface OrientationItem {
  id: string;
  label: string;
  description: string | null;
  section: string | null;
  required: boolean;
  completed: boolean;
  completedAt: string | null;
  verificationStatus: string | null;
}

interface SectionGroup {
  section: string;
  items: OrientationItem[];
}

interface OrientationChecklistProps {
  targetStudentId?: string;
  emptyStateHint?: string;
}

interface SavedChecklist {
  items: OrientationItem[];
  /** The server has orientation marked finished. Every step being ticked does not prove it. */
  finished: boolean;
}

async function fetchChecklist(targetStudentId?: string): Promise<SavedChecklist> {
  const params = targetStudentId ? `?studentId=${encodeURIComponent(targetStudentId)}` : "";
  const res = await fetch(`/api/orientation${params}`);
  if (!res.ok) throw new Error("Failed to load orientation items");
  const data = await res.json();
  return { items: data.items || [], finished: data.orientationComplete === true };
}

async function fetchOrientationFormStatuses(targetStudentId?: string): Promise<Record<string, string>> {
  const params = targetStudentId ? `?studentId=${encodeURIComponent(targetStudentId)}` : "";
  const res = await fetch(`/api/forms/status${params}`);
  if (!res.ok) throw new Error("Failed to load form statuses");
  const data = await res.json();
  const statusMap: Record<string, string> = {};
  for (const sub of data.submissions) {
    statusMap[sub.formId] = sub.status;
  }
  return statusMap;
}

/** A write that failed. `itemId` is the step it was for, or null for marking orientation finished. */
interface Failure {
  itemId: string | null;
  text: string;
}

/** What the server says about a tick: an honor-system step is filed for an instructor to check, not completed. */
function isPendingVerification(payload: unknown): boolean {
  if (typeof payload !== "object" || payload === null || !("data" in payload)) return false;
  const { data } = payload;
  return typeof data === "object" && data !== null && "pendingVerification" in data && data.pendingVerification === true;
}

function groupBySection(items: OrientationItem[]): SectionGroup[] {
  const groups: SectionGroup[] = [];
  let current: SectionGroup | null = null;

  for (const item of items) {
    const section = item.section || "General";
    if (!current || current.section !== section) {
      current = { section, items: [] };
      groups.push(current);
    }
    current.items.push(item);
  }
  return groups;
}

export default function OrientationChecklist({
  targetStudentId,
  emptyStateHint = "Your teacher will add items when ready.",
}: OrientationChecklistProps) {
  const { checkProgression } = useProgression();
  const [items, setItems] = useState<OrientationItem[]>([]);
  // The newest list, for a handler that is still waiting on the server after another tick.
  const itemsRef = useRef<OrientationItem[]>([]);
  const ticksInFlightRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [expandedItem, setExpandedItem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formStatuses, setFormStatuses] = useState<Record<string, string>>({});
  /** The last check failed, so a form that shows no status may have been turned in. */
  const [formsUnknown, setFormsUnknown] = useState(false);
  const [showBirthdatePrompt, setShowBirthdatePrompt] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [finished, setFinished] = useState(false);
  // The newest value of `finished`, for the same reason as itemsRef.
  const finishedRef = useRef(false);
  /** Writes with no answer yet. Until they land, the page does not say whether orientation is finished. */
  const [writesInFlight, setWritesInFlight] = useState(0);

  const replaceItems = useCallback((next: OrientationItem[]) => {
    itemsRef.current = next;
    setItems(next);
  }, []);

  const markFinished = useCallback((next: boolean) => {
    finishedRef.current = next;
    setFinished(next);
  }, []);

  // Only the student themselves should ever see the birthdate prompt — when
  // staff complete orientation on behalf of a student, they already capture
  // birthdate through the teacher workspace (SpokesStudentWorkspace).
  const isSelfView = !targetStudentId;

  // Fetch the student's birthdate status to know whether to prompt on
  // completion. Only runs on self-view so we never touch another student's
  // record from the checklist.
  const maybePromptForBirthdate = useCallback(async () => {
    if (!isSelfView) return;
    try {
      const res = await fetch("/api/settings/profile");
      if (!res.ok) return;
      const data = (await res.json()) as { birthDate: string | null };
      if (!data.birthDate) setShowBirthdatePrompt(true);
    } catch {
      // Network hiccup — non-critical, student can add via Settings later.
    }
  }, [isSelfView]);

  const fetchFormStatuses = useCallback(async (isCurrent: () => boolean = () => true) => {
    try {
      const statusMap = await fetchOrientationFormStatuses(targetStudentId);
      if (!isCurrent()) return;
      setFormStatuses(statusMap);
      setFormsUnknown(false);
    } catch (err) {
      if (!isCurrent()) return;
      console.error("Failed to load form statuses:", err instanceof Error ? err.message : "Unknown error");
      setFormsUnknown(true);
    }
  }, [targetStudentId]);

  const fetchItems = useCallback(async () => {
    try {
      const saved = await fetchChecklist(targetStudentId);
      replaceItems(saved.items);
      markFinished(saved.finished);
      setError(null);
    } catch (err) {
      console.error("Failed to load orientation items:", err instanceof Error ? err.message : "Unknown error");
      setError("Failed to load. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [targetStudentId, replaceItems, markFinished]);

  useEffect(() => {
    let cancelled = false;

    fetchChecklist(targetStudentId)
      .then((saved) => {
        if (cancelled) return;
        replaceItems(saved.items);
        markFinished(saved.finished);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("Failed to load orientation items:", err instanceof Error ? err.message : "Unknown error");
        setError("Failed to load. Please try again.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    void fetchFormStatuses(() => !cancelled);

    return () => {
      cancelled = true;
    };
  }, [targetStudentId, replaceItems, markFinished, fetchFormStatuses]);

  function patchItem(itemId: string, change: Partial<OrientationItem>) {
    replaceItems(itemsRef.current.map((item) => (item.id === itemId ? { ...item, ...change } : item)));
  }

  /** Clears the message about one write when it is tried again. A failure of another write stays. */
  function clearFailure(itemId: string | null) {
    setFailure((showing) => (showing?.itemId === itemId ? null : showing));
  }

  async function send(request: StudentActionRequest): Promise<StudentActionResult> {
    setWritesInFlight((count) => count + 1);
    const result = await sendStudentAction(request);
    setWritesInFlight((count) => count - 1);
    return result;
  }

  /** Every step is ticked. Tells the server, which awards the milestone, and says so if it did not. */
  async function finishOrientation() {
    clearFailure(null);
    const result = await send({
      url: "/api/orientation/complete",
      method: "POST",
      body: { studentId: targetStudentId },
      failed: "Every step is checked, but orientation was not marked finished.",
    });
    if (!result.ok) {
      setFailure({ itemId: null, text: result.message });
      return;
    }
    markFinished(true);
    if (!targetStudentId) {
      setTimeout(() => checkProgression(), 500);
    }
    // Student just finished their own orientation. Ask for a birthdate if we
    // don't have one on file — it's required downstream for DoHS age
    // reporting. Staff-view completions are gated out inside
    // maybePromptForBirthdate.
    void maybePromptForBirthdate();
  }

  async function toggleItem(itemId: string, completed: boolean) {
    const before = itemsRef.current.find((item) => item.id === itemId);
    if (!before) return;
    clearFailure(itemId);
    patchItem(itemId, { completed, completedAt: completed ? new Date().toISOString() : null });

    ticksInFlightRef.current += 1;
    const result = await send({
      url: "/api/orientation",
      method: "POST",
      body: { itemId, completed, studentId: targetStudentId },
      failed: completed ? `"${before.label}" was not checked off.` : `"${before.label}" was not unchecked.`,
    });
    ticksInFlightRef.current -= 1;

    if (!result.ok) {
      // The box goes back to what the server still has.
      patchItem(itemId, { completed: before.completed, completedAt: before.completedAt });
      setFailure({ itemId, text: result.message });
    } else if (isPendingVerification(result.payload)) {
      // Honor-system step (P1-1): the claim was filed, not completed —
      // show the waiting state. The open step keeps the completion call back.
      patchItem(itemId, { completed: false, completedAt: null, verificationStatus: "pending" });
    } else if (!completed) {
      // Un-marking also withdraws any pending/declined verification state.
      patchItem(itemId, { verificationStatus: null });
      clearFailure(null);
    }

    // While another tick is still saving, the server would refuse. The last one
    // to land finishes, whatever its own answer was: a refused untick leaves
    // every step ticked too.
    const allSaved = ticksInFlightRef.current === 0 && itemsRef.current.every((item) => item.completed);
    if (allSaved && !finishedRef.current) await finishOrientation();
  }

  if (loading) {
    return <p className="text-sm text-[var(--ink-faint)]">Loading checklist...</p>;
  }

  if (error) return (
    <div className="text-center py-12">
      <p role="alert" className="text-danger mb-4">{error}</p>
      <button onClick={fetchItems} className="inline-flex min-h-11 items-center px-4 py-2 bg-info text-on-info rounded-lg hover:bg-brand-dark">
        Try Again
      </button>
    </div>
  );

  if (items.length === 0) {
    return (
      <div className="text-center text-[var(--ink-faint)] py-8">
        <p className="text-4xl mb-3">📋</p>
        <p className="text-sm">No orientation items have been set up yet.</p>
        <p className="text-xs mt-1">{emptyStateHint}</p>
      </div>
    );
  }

  const done = items.filter((i) => i.completed).length;
  const total = items.length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const sections = groupBySection(items);

  return (
    <div className="space-y-6">
      {/* Section summary strip */}
      <div className="flex flex-wrap items-center gap-2">
        {sections.map((group) => {
          const sDone = group.items.filter((i) => i.completed).length;
          const sTotal = group.items.length;
          const isComplete = sDone === sTotal;
          return (
            <span
              key={group.section}
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                isComplete
                  ? "bg-success-soft text-success"
                  : sDone > 0
                    ? "bg-warning-soft text-warning"
                    : "bg-[var(--surface-interactive)] text-[var(--ink-muted)]"
              }`}
            >
              {isComplete ? "✓" : `${sDone}/${sTotal}`}
              <span className="max-w-24 truncate">{group.section}</span>
            </span>
          );
        })}
      </div>

      {/* Overall progress bar */}
      <div className="space-y-1">
        <div className="flex justify-between text-xs text-[var(--ink-muted)]">
          <span>{done} of {total} completed</span>
          <span>{pct}%</span>
        </div>
        <div className="h-2.5 bg-[var(--surface-strong)] rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-success to-success rounded-full transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Sections */}
      {sections.map((group) => {
        const sectionDone = group.items.filter((i) => i.completed).length;
        const sectionTotal = group.items.length;
        const sectionComplete = sectionDone === sectionTotal;
        const sectionPct = sectionTotal > 0 ? Math.round((sectionDone / sectionTotal) * 100) : 0;

        return (
          <div key={group.section}>
            {/* Section header */}
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-sm font-bold text-[var(--ink-strong)]">
                {group.section}
                {sectionComplete && (
                  <span className="ml-2 text-success">✓</span>
                )}
              </h3>
              <span className="text-xs text-[var(--ink-muted)]">
                {sectionDone}/{sectionTotal}
              </span>
            </div>

            {/* Section progress bar */}
            <div className="mb-3 h-1.5 rounded-full bg-[var(--surface-strong)] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  sectionComplete ? "bg-success" : "bg-warning"
                }`}
                style={{ width: `${sectionPct}%` }}
              />
            </div>

            {/* Section items */}
            <div className="space-y-2">
              {group.items.map((item) => {
                const detail = getOrientationStepDetail(item.label);
                const hasDetails = detail.forms.length > 0 || !!detail.note;

                return (
                  <div key={item.id}>
                    <label
                      className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                        item.completed
                          ? "bg-success-soft border-success"
                          : "bg-[var(--surface-raised)] border-[var(--border)] hover:bg-[var(--surface-soft)] bg-opacity-[86%]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={item.completed}
                        onChange={() => toggleItem(item.id, !item.completed)}
                        className="h-5 w-5 rounded border-[var(--border-strong)] text-success focus:ring-success shrink-0 cursor-pointer"
                      />
                      <div
                        className="flex-1 min-w-0"
                        onClick={(e) => {
                          e.preventDefault();
                          if (hasDetails) {
                            setExpandedItem(expandedItem === item.id ? null : item.id);
                          }
                        }}
                      >
                        <p className={`text-[15px] font-medium ${item.completed ? "text-success line-through" : "text-[var(--ink-strong)]"}`}>
                          {item.label}
                          {item.required && (
                            <span className="ml-1 text-xs text-danger font-normal">*</span>
                          )}
                        </p>
                        {item.description && (
                          <p className="text-sm text-[var(--ink-muted)] mt-0.5">{item.description}</p>
                        )}
                        {!item.completed && item.verificationStatus === "pending" && (
                          <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning">
                            ✓ Sent — waiting on your instructor
                          </p>
                        )}
                        {!item.completed && item.verificationStatus === "declined" && (
                          <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-xs font-medium text-danger">
                            Your instructor asked you to redo this step
                          </p>
                        )}
                      </div>

                      {hasDetails && (
                        <span
                          className={[
                            "text-[var(--ink-muted)] shrink-0 ml-1 text-xs transition-transform",
                            expandedItem === item.id ? "rotate-90" : "",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          ▶
                        </span>
                      )}
                      {item.completed && !hasDetails && (
                        <span className="text-success shrink-0 text-sm ml-1">✓</span>
                      )}
                    </label>
                    {expandedItem === item.id && detail.forms.length > 0 && formsUnknown && (
                      <div className="ml-7 mt-2">
                        <LoadFailed
                          message="We could not check if these forms were turned in."
                          onRetry={() => fetchFormStatuses()}
                        />
                      </div>
                    )}
                    {expandedItem === item.id && hasDetails && (
                      <OrientationFormDetail
                        itemLabel={item.label}
                        formStatuses={formStatuses}
                        onUploadComplete={() => void fetchFormStatuses()}
                        targetStudentId={targetStudentId}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {done === total && !finished && writesInFlight > 0 && (
        <p role="status" className="p-4 text-center text-sm text-[var(--ink-muted)]">Saving...</p>
      )}

      {done === total && !finished && writesInFlight === 0 && (
        <div className="rounded-xl border border-danger bg-danger-soft p-4 text-center">
          <p className="text-sm font-medium text-danger">Every step is checked, but orientation is not marked finished yet.</p>
          <button type="button" onClick={finishOrientation} className="mt-3 inline-flex min-h-11 items-center rounded-lg bg-info px-4 py-2 text-sm text-on-info hover:bg-brand-dark">
            Mark it finished
          </button>
        </div>
      )}

      {done === total && finished && (
        <div className="bg-success-soft border border-success rounded-xl p-4 text-center">
          <p className="text-lg mb-1">🎉</p>
          <p className="text-sm font-medium text-success">Orientation complete!</p>
          <p className="text-xs text-success mt-0.5">You&apos;re all set to get started with SPOKES.</p>
        </div>
      )}

      <ActionNotice notice={failure && { kind: "error", text: failure.text }} onDismiss={() => setFailure(null)} />

      <BirthdatePromptModal
        open={showBirthdatePrompt}
        onClose={() => setShowBirthdatePrompt(false)}
        onSaved={() => setShowBirthdatePrompt(false)}
      />
    </div>
  );
}
