"use client";

import { useRef, useState } from "react";
import { Briefcase, MapPin, CurrencyDollar, BookmarkSimple, ArrowSquareOut, X, EyeSlash } from "@phosphor-icons/react";
import type { JobMatchReason, JobWorkMode, SavedJobStatus } from "@/lib/job-board/types";
import { formatJobWorkMode } from "@/lib/job-board/work-mode";
import { JOB_SOURCE_OPTIONS } from "@/lib/job-board/source-options";
import {
  MACC_APPLY_HINT,
  WORKFORCE_WV_BADGE,
  isWorkForceWvPosting,
} from "@/lib/job-board/wv-employer";
import { ReadAloudButton } from "@/components/ui/ReadAloudButton";
import { describeSaveError, SaveJobError } from "@/lib/job-board/save-error";

export interface JobTrackingUpdate {
  status?: SavedJobStatus;
  notes?: string;
}

interface JobCardProps {
  id: string;
  title: string;
  company: string;
  location: string;
  workMode: JobWorkMode;
  salary: string | null;
  matchScore: number;
  matchLabel: "Strong match" | "Good match" | null;
  clusters: string[];
  skillOverlap?: string[];
  matchReasons?: JobMatchReason[];
  savedStatus: SavedJobStatus | null;
  savedNotes?: string | null;
  savedAppliedAt?: string | null;
  url: string;
  postedAt?: string | null;
  createdAt?: string | null;
  source?: string | null;
  compact?: boolean;
  onSave?: (jobId: string, updates?: JobTrackingUpdate) => void | Promise<void>;
  /** W4: "Not interested". Absent when hiding is off (job_hide_enabled = off). */
  onHide?: (jobId: string) => Promise<void>;
}

/** Plain-language copy when a "Not interested" tap fails. */
export const HIDE_ERROR_MESSAGE = "We couldn't hide that job. Try again.";

// Theme-aware badge pairs (light and dark values, 4.5:1 or better together).
const SUCCESS_PILL = "bg-[var(--badge-success-bg)] text-[var(--badge-success-text)]";
const INFO_PILL = "bg-[var(--badge-info-bg)] text-[var(--badge-info-text)]";
const WARNING_PILL = "bg-[var(--badge-warning-bg)] text-[var(--badge-warning-text)]";

const CLUSTER_LABELS: Record<string, string> = {
  "office-admin": "Office & Admin",
  "finance-bookkeeping": "Finance",
  "tech-digital": "Technology",
  "creative-design": "Creative",
  "customer-service": "Customer Service",
  "career-readiness": "Workforce Ready",
  "language-esl": "ESL",
};

const TRACKING_STATUSES: Array<{ value: SavedJobStatus; label: string }> = [
  { value: "saved", label: "Saved" },
  { value: "applied", label: "Applied" },
  { value: "interviewing", label: "Interviewing" },
  { value: "offered", label: "Offered" },
  { value: "withdrawn", label: "Withdrawn" },
];

/**
 * VQ-R-016: the pure decision behind the Save/Update error banner, exported
 * so the mapping from "what onSave did" to "what the student sees" is
 * testable without a DOM (see JobCard.save-error.test.ts). Returns the
 * plain-language message to show, or null when there is nothing to show.
 */
export async function runSaveAndDescribeError(
  onSave: JobCardProps["onSave"],
  id: string,
  update: JobTrackingUpdate,
): Promise<string | null> {
  if (!onSave) return null;
  try {
    await onSave(id, update);
    return null;
  } catch (err) {
    // Only a SaveJobError's message is student-facing copy we authored
    // ourselves (see save-error.ts); anything else (a network failure, a
    // thrown non-Error) falls back to the generic message rather than
    // leaking a raw error string onto the page.
    return err instanceof SaveJobError ? err.message : describeSaveError();
  }
}

/**
 * W4: the pure decision behind the "Not interested" error banner. Returns
 * the message to show, or null when the hide worked.
 */
export async function runHideAndDescribeError(
  onHide: JobCardProps["onHide"],
  id: string,
): Promise<string | null> {
  if (!onHide) return null;
  try {
    await onHide(id);
    return null;
  } catch {
    // The failure is shown to the student here; the route already logged it.
    return HIDE_ERROR_MESSAGE;
  }
}

/**
 * UX review WARNING (2026-09-07): the save-error message had no dismiss
 * control. Icon-only 44px button (p-2.5 padding around a 24px X) clears the
 * error; the message itself reads at text-sm rather than text-xs.
 */
export function SaveErrorBanner({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <div role="alert" className="flex items-start justify-between gap-2">
      <p className="text-sm leading-5 text-danger">{message}</p>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss error"
        className="min-h-11 min-w-11 shrink-0 rounded-lg p-2.5 text-danger transition-colors hover:bg-[var(--surface-raised)]"
      >
        <X size={24} aria-hidden="true" />
      </button>
    </div>
  );
}

const WORK_MODE_STYLES: Record<JobWorkMode, string> = {
  onsite: SUCCESS_PILL,
  remote: INFO_PILL,
  hybrid: WARNING_PILL,
};

function formatStatusLabel(status: string): string {
  return TRACKING_STATUSES.find((option) => option.value === status)?.label ?? status;
}

/** Returns "Posted X ago" or "Posted recently" from an ISO string. Falls back to createdAt. */
function formatPostedAt(postedAt: string | null | undefined, createdAt: string | null | undefined): string {
  const raw = postedAt ?? createdAt;
  if (!raw) return "Posted recently";
  try {
    const ms = Date.now() - new Date(raw).getTime();
    if (ms < 0) return "Posted recently";
    const days = Math.floor(ms / 86_400_000);
    if (days === 0) return "Posted today";
    if (days === 1) return "Posted yesterday";
    if (days < 30) return `Posted ${days} days ago`;
    const weeks = Math.floor(days / 7);
    if (weeks < 8) return `Posted ${weeks} week${weeks === 1 ? "" : "s"} ago`;
    return "Posted recently";
  } catch {
    return "Posted recently";
  }
}

function formatSourceLabel(source: string | null | undefined): string | null {
  if (!source) return null;
  return JOB_SOURCE_OPTIONS.find((opt) => opt.value === source)?.label.split(" (")[0] ?? source;
}

export function JobCard({
  id,
  title,
  company,
  location,
  workMode,
  salary,
  matchLabel,
  clusters,
  matchReasons = [],
  savedStatus,
  savedNotes,
  savedAppliedAt,
  url,
  postedAt,
  createdAt,
  source,
  compact = false,
  onSave,
  onHide,
}: JobCardProps) {
  const primaryCluster = clusters[0];
  const visibleReasons = matchReasons.slice(0, 3);
  const workForceWv = isWorkForceWvPosting({ company, source });
  const [draftStatus, setDraftStatus] = useState<SavedJobStatus>(savedStatus ?? "saved");
  const [draftNotes, setDraftNotes] = useState(savedNotes ?? "");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const statusMenuRef = useRef<HTMLSelectElement>(null);

  // Adjust-during-render: keep the drafts in sync with the saved* props
  // without an effect (React's documented pattern for resetting state when
  // a prop changes on the same render pass).
  const [prevSavedStatus, setPrevSavedStatus] = useState(savedStatus);
  const [prevSavedNotes, setPrevSavedNotes] = useState(savedNotes);
  if (prevSavedStatus !== savedStatus || prevSavedNotes !== savedNotes) {
    setPrevSavedStatus(savedStatus);
    setPrevSavedNotes(savedNotes);
    setDraftStatus(savedStatus ?? "saved");
    setDraftNotes(savedNotes ?? "");
  }

  async function hideJob() {
    setSaving(true);
    setSaveError(null);
    const message = await runHideAndDescribeError(onHide, id);
    setSaveError(message);
    setSaving(false);
  }

  async function persistTracking(update: JobTrackingUpdate) {
    if (!onSave) return;
    setSaving(true);
    setSaveError(null);
    const message = await runSaveAndDescribeError(onSave, id, update);
    setSaveError(message);
    setSaving(false);
  }

  return (
    <div className={`surface-section rounded-xl border border-[var(--border)] ${compact ? "p-3" : "p-4"} relative`}>
      {/* Match label */}
      {matchLabel && (
        <span className={`absolute top-2 right-2 text-xs font-medium px-2 py-0.5 rounded-full ${
          matchLabel === "Strong match" ? SUCCESS_PILL : INFO_PILL
        }`}>
          {matchLabel}
        </span>
      )}

      <div className="mb-2 flex flex-wrap gap-1.5 pr-24">
        <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${
          WORK_MODE_STYLES[workMode] ?? "bg-[var(--surface-interactive)] text-[var(--ink-faint)]"
        }`}>
          {formatJobWorkMode(workMode)}
        </span>
        {primaryCluster && (
          <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${INFO_PILL}`}>
            {CLUSTER_LABELS[primaryCluster] ?? primaryCluster}
          </span>
        )}
      </div>

      {/* Job info */}
      <h3 className={["font-semibold text-[var(--ink-strong)]", compact ? "text-sm" : "text-base", "leading-tight"].join(" ")}>
        {title}
      </h3>
      <div className="flex items-center gap-1 text-sm text-[var(--ink-muted)] mt-1">
        <Briefcase size={14} />
        <span>{company}</span>
      </div>
      <div className="flex items-center gap-1 text-sm text-[var(--ink-muted)] mt-0.5">
        <MapPin size={14} />
        <span>{location}</span>
      </div>

      {/* Salary */}
      {salary && (
        <div className="flex items-center gap-1 mt-2 text-[var(--badge-success-text)] font-semibold text-sm">
          <CurrencyDollar size={16} weight="bold" />
          <span>{salary}</span>
        </div>
      )}

      {/* Posted date + source badge */}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="text-xs text-[var(--ink-muted)]">
          {formatPostedAt(postedAt, createdAt)}
        </span>
        {formatSourceLabel(source) && (
          <span className="rounded-full bg-[var(--surface-raised)] px-2 py-0.5 text-xs text-[var(--ink-muted)]">
            {formatSourceLabel(source)}
          </span>
        )}
        {workForceWv && (
          <span className="rounded-full bg-[var(--badge-success-bg)] text-[var(--badge-success-text)] px-2 py-0.5 text-xs font-semibold">
            {WORKFORCE_WV_BADGE}
          </span>
        )}
      </div>

      {workForceWv && (
        <p className="mt-2 text-xs leading-snug text-[var(--ink-muted)]">
          {MACC_APPLY_HINT}
        </p>
      )}

      {/* Read the posting's own facts out loud — title, employer, place, pay.
          Hidden where the browser has no speech synthesis. */}
      {!compact && (
        <div className="mt-2">
          <ReadAloudButton
            text={`${title} at ${company}. ${location}.${salary ? ` Pay: ${salary}.` : ""}`}
          />
        </div>
      )}

      {!compact && visibleReasons.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1">
          {visibleReasons.map((reason) => (
            <span
              key={`${reason.type}:${reason.value ?? reason.label}`}
              className="rounded-full bg-[var(--surface-raised)] px-2 py-0.5 text-xs text-[var(--ink-muted)]"
            >
              {reason.label}
            </span>
          ))}
        </div>
      )}

      {/* Actions */}
      {!compact && (
        <div className="mt-3 space-y-3">
          {saveError && <SaveErrorBanner message={saveError} onDismiss={() => setSaveError(null)} />}
          {savedStatus ? (
            <div className="grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)_auto]">
              <select
                ref={statusMenuRef}
                value={draftStatus}
                onChange={(event) => setDraftStatus(event.target.value as SavedJobStatus)}
                aria-label="Application status"
                className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 text-xs text-[var(--ink-strong)]"
              >
                {TRACKING_STATUSES.map((status) => (
                  <option key={status.value} value={status.value}>
                    {status.label}
                  </option>
                ))}
              </select>
              <textarea
                value={draftNotes}
                onChange={(event) => setDraftNotes(event.target.value)}
                rows={2}
                maxLength={10000}
                aria-label="Application notes"
                placeholder="Notes, next step, or follow-up date"
                className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 text-xs text-[var(--ink-strong)]"
              />
              <button
                type="button"
                onClick={() => void persistTracking({ status: draftStatus, notes: draftNotes })}
                disabled={saving}
                className="primary-button min-h-11 px-3 py-2 text-xs disabled:opacity-50 sm:self-start"
              >
                {saving ? "Saving..." : "Update"}
              </button>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            {/* On a tracked job this shows the status. It must not save: that sent "saved" and undid "Applied". */}
            <button
              type="button"
              onClick={() => (savedStatus ? statusMenuRef.current?.focus() : void persistTracking({ status: "saved" }))}
              disabled={saving}
              className={`flex min-h-11 items-center gap-1 text-xs px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50 ${
                savedStatus
                  ? SUCCESS_PILL
                  : "bg-[var(--surface-raised)] text-[var(--ink-muted)] hover:text-[var(--badge-success-text)]"
              }`}
            >
              <BookmarkSimple size={14} weight={savedStatus ? "fill" : "regular"} />
              {savedStatus ? formatStatusLabel(savedStatus) : "Save"}
            </button>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-11 items-center gap-1 text-xs px-3 py-1.5 rounded-lg bg-[var(--surface-raised)] text-[var(--ink-muted)] hover:text-[var(--badge-info-text)] transition-colors"
            >
              <ArrowSquareOut size={14} />
              View
            </a>
            {onHide ? (
              <button
                type="button"
                onClick={() => void hideJob()}
                disabled={saving}
                aria-label={`Not interested in ${title}`}
                className="flex min-h-11 items-center gap-1 rounded-lg bg-[var(--surface-raised)] px-3 py-1.5 text-xs text-[var(--ink-muted)] transition-colors hover:text-[var(--ink-strong)] disabled:opacity-50"
              >
                <EyeSlash size={14} aria-hidden="true" />
                Not interested
              </button>
            ) : null}
            {savedAppliedAt ? (
              <span className="text-xs text-[var(--ink-muted)]">
                Applied {new Date(savedAppliedAt).toLocaleDateString()}
              </span>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
