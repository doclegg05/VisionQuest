"use client";

import { useState, useEffect, useCallback, useRef, useId } from "react";
import Link from "next/link";
import { useProgression } from "@/components/progression/ProgressionProvider";
import { getOrientationStepDetail } from "@/lib/orientation-step-resources";
import {
  buildFormDownloadUrl,
  hasDownloadableFormDocument,
  type SpokesForm,
} from "@/lib/spokes/forms";
import SignaturePad from "@/components/ui/SignaturePad";
import StudentProfileFormStep from "./StudentProfileFormStep";
import WizardStepIndicator from "./WizardStepIndicator";
import WizardCompletion from "./WizardCompletion";
import { WELCOME_VIDEO_ORIENTATION_ITEM_ID } from "@/lib/orientation-welcome-video";

export interface OrientationItem {
  id: string;
  label: string;
  description: string | null;
  section: string | null;
  required: boolean;
  completed: boolean;
  verificationStatus: string | null;
}

type StepType = "sign" | "acknowledge" | "read-only" | "no-pdf" | "instructor-led" | "profile-form";

interface WizardStep {
  orientationItemId: string;
  form?: SpokesForm;
  type: StepType;
  stepTitle: string;
  stepDescription: string | null;
  isLastForItem: boolean;
  /** The instructor declined this item's earlier claim — student redoes it. */
  needsRedo?: boolean;
}

function classifyStep(form: SpokesForm): StepType {
  // The Student Profile is completed as an in-browser form that writes the
  // student's SpokesRecord — not read as a PDF (2026-07-13; the PDF stays
  // available from the Documents page and the instructor print packet).
  if (form.id === "student-profile") return "profile-form";
  if (!hasDownloadableFormDocument(form)) return "no-pdf";
  if (form.requiresSignature) return "sign";
  if (form.acceptsSubmission) return "acknowledge";
  return "read-only";
}

async function requestOrientationItems(fetchFn: typeof fetch): Promise<OrientationItem[]> {
  const res = await fetchFn("/api/orientation");
  if (!res.ok) throw new Error("Failed to load");
  const data = await res.json();
  return data.items || [];
}

// The orientation page mounts the wizard and the welcome video together and
// both need this list. Callers that ask while a request is still running share
// it; once it settles the slot clears, so a later call (a retry, a refresh)
// always reads fresh data.
let inFlightItems: Promise<OrientationItem[]> | null = null;

export function fetchOrientationWizardItems(
  fetchFn: typeof fetch = fetch
): Promise<OrientationItem[]> {
  if (inFlightItems) return inFlightItems;
  const request = requestOrientationItems(fetchFn);
  inFlightItems = request;
  const release = () => {
    if (inFlightItems === request) inFlightItems = null;
  };
  request.then(release, release);
  return request;
}

/**
 * Posts the idempotent orientation-completion sync and reports whether it
 * saved. Never throws — a network failure reads the same as a non-2xx
 * response so callers can offer a retry. Exported for tests.
 */
export async function postOrientationCompletion(
  fetchFn: typeof fetch = fetch
): Promise<boolean> {
  try {
    const res = await fetchFn("/api/orientation/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function deriveSteps(items: OrientationItem[]): WizardStep[] {
  const steps: WizardStep[] = [];
  for (const item of items) {
    // The welcome video is a required Orientation milestone, but it is
    // completed from the dedicated player above the wizard rather than as a
    // generic instructor-led document step.
    if (item.id === WELCOME_VIDEO_ORIENTATION_ITEM_ID) continue;
    // Pending-verification items were already claimed by the student and are
    // waiting on the instructor — no step to redo, and never a blocker.
    if (item.completed || item.verificationStatus === "pending") continue;
    const needsRedo = item.verificationStatus === "declined";
    const detail = getOrientationStepDetail(item.label);
    if (detail.forms.length === 0) {
      steps.push({
        orientationItemId: item.id,
        type: "instructor-led",
        stepTitle: item.label,
        stepDescription: item.description || detail.note,
        isLastForItem: true,
        needsRedo,
      });
      continue;
    }
    const formSteps: WizardStep[] = [];
    for (const form of detail.forms) {
      formSteps.push({
        orientationItemId: item.id,
        form,
        type: classifyStep(form),
        stepTitle: form.title,
        stepDescription: form.description,
        isLastForItem: false,
        needsRedo,
      });
    }
    if (formSteps.length > 0) {
      formSteps[formSteps.length - 1].isLastForItem = true;
    }
    steps.push(...formSteps);
  }
  return steps;
}

/** Style for the numbered "1. / 2. / 3." lines that say the steps in order. */
const STEP_LEAD_CLASS = "text-sm font-semibold text-[var(--ink-strong)]";

interface DocumentOpenState {
  hasRead: boolean;
  /** Whether the student pressed "Open the document" during this visit. */
  openedDocument: boolean;
}

/**
 * The gentle "you have not opened it yet" nudge. Not a block: some students
 * read a paper copy in class, so ticking the box still lets them sign.
 */
export function shouldPromptToOpenDocument({ hasRead, openedDocument }: DocumentOpenState): boolean {
  return hasRead && !openedDocument;
}

/**
 * What a document step asks for after the reading: a signature, a ticked box,
 * or nothing. The pane and the nudge are shared by all three, so their words
 * must not promise a signature the step never asks for.
 */
type DocumentStepKind = "sign" | "acknowledge" | "read-only";

interface OrientationDocumentPaneProps {
  /** Address of the document, from `buildFormDownloadUrl(form, "view")`. */
  url: string;
  title: string;
  kind: DocumentStepKind;
  /** The instructor sent this form back to be done again. */
  needsRedo?: boolean;
  /** Called when the student presses the link, so the wizard can stop nudging. */
  onOpen: () => void;
}

/**
 * The document a student reads before they tick "I opened and read this document".
 *
 * Phones usually show an embedded PDF as its first page or not at all, so the
 * link is always there and the frame appears only from the `md` breakpoint up.
 * Both are plain CSS (no script reads the screen size), which keeps the page
 * right before JavaScript runs.
 */
export function OrientationDocumentPane({ url, title, kind, needsRedo = false, onOpen }: OrientationDocumentPaneProps) {
  const helperId = useId();
  // A read-only step is this one action, so it gets no number.
  const lead = kind === "read-only" ? "Open and read the document." : "1. Open and read the document.";
  const comeBack = kind === "sign" ? "Then come back to this page to sign." : "Then come back to this page.";
  return (
    <div className="space-y-3">
      <div className="flex flex-col items-start gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-4">
        <p className={STEP_LEAD_CLASS}>{lead}</p>
        {needsRedo && (
          <p className="rounded-lg bg-warning-soft px-3 py-1.5 text-xs text-warning">
            Your instructor asked you to do this form again.
          </p>
        )}
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onOpen}
          aria-describedby={helperId}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-info px-4 py-2 text-sm font-semibold text-on-info hover:bg-brand-dark"
        >
          Open the document<span className="sr-only">{`: ${title}`}</span>
        </a>
        <p id={helperId} className="text-sm text-[var(--ink-muted)]">
          {`It opens on a new page. Read all of it. ${comeBack} If it downloads instead, open it from your downloads.`}
        </p>
        <p className="hidden text-sm text-[var(--ink-muted)] md:block">You can also read it below.</p>
      </div>
      {/* Lazy: hiding the frame below md does not stop a phone fetching the PDF; a lazy frame that is never laid out is not fetched. */}
      <iframe
        src={url}
        title={title}
        loading="lazy"
        className="hidden h-[500px] w-full rounded-2xl border border-[var(--border)] bg-[var(--surface-raised)] md:block"
      />
    </div>
  );
}

interface DocumentReadCheckboxProps {
  checked: boolean;
  openedDocument: boolean;
  kind: "sign" | "acknowledge";
  onChange: (checked: boolean) => void;
}

/**
 * Step 2 of a document step. The status line is always in the page so screen
 * readers hear the nudge when it appears; it shows only below `md`, where the
 * frame is hidden and the link is the only way to see the document.
 */
export function DocumentReadCheckbox({ checked, openedDocument, kind, onChange }: DocumentReadCheckboxProps) {
  const prompt = shouldPromptToOpenDocument({ hasRead: checked, openedDocument });
  const before = kind === "sign" ? "before you sign" : "before you go on";
  return (
    <div className="space-y-2">
      <p className={STEP_LEAD_CLASS}>2. Tick the box.</p>
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="h-6 w-6 shrink-0 rounded border-[var(--border-strong)] text-success focus:ring-success"
        />
        <span className="text-sm text-[var(--ink-strong)]">I opened and read this document</span>
      </label>
      <p role="status" className="text-sm text-[var(--ink-strong)] md:hidden">
        {prompt ? `You have not opened the document yet. Tap Open the document and read it ${before}.` : ""}
      </p>
    </div>
  );
}

interface SignStartButtonProps {
  onClick: () => void;
}

/** Step 3 of a sign step: opens the signature pad. */
export function SignStartButton({ onClick }: SignStartButtonProps) {
  return (
    <div className="space-y-2">
      <p className={STEP_LEAD_CLASS}>3. Sign.</p>
      <button type="button" onClick={onClick} className="primary-button min-h-11 px-6 py-2.5 text-sm">
        Sign & Continue →
      </button>
    </div>
  );
}

interface CompletedForm {
  title: string;
  type: "signed" | "acknowledged" | "read";
}

/** How orientation ends for the student once the wizard has no steps left to show. */
export type OrientationEndState = "complete" | "waitingOnInstructor" | "studentStepsLeft";

/** What this visit finished before the item list is read again. */
interface FinishedThisVisit {
  completedIds?: ReadonlySet<string>;
  pendingIds?: ReadonlySet<string>;
}

/**
 * Where orientation stands over EVERY item, the welcome video included (the
 * wizard's own steps leave the video out; it has its own player on the page).
 * Complete when every item is completed; waiting on the instructor when every
 * item is completed or pending and at least one is pending; otherwise the
 * student still has a step. The same rule as the next step's
 * `orientationWaitsForInstructor` (src/lib/progression/student-next-step.ts),
 * which this client component cannot import because that module reads the
 * database. Pure; exported for tests.
 */
export function orientationEndState(
  items: readonly Pick<OrientationItem, "id" | "completed" | "verificationStatus">[],
  finished: FinishedThisVisit = {},
): OrientationEndState {
  const isCompleted = (item: Pick<OrientationItem, "id" | "completed">) =>
    item.completed || Boolean(finished.completedIds?.has(item.id));
  const isPending = (item: Pick<OrientationItem, "id" | "verificationStatus">) =>
    item.verificationStatus === "pending" || Boolean(finished.pendingIds?.has(item.id));
  if (items.every(isCompleted)) return "complete";
  return items.every((item) => isCompleted(item) || isPending(item)) ? "waitingOnInstructor" : "studentStepsLeft";
}

/** The welcome video's heading on the orientation page (OrientationWelcomeVideo). */
const WELCOME_VIDEO_ANCHOR = "#orientation-welcome-title";

/**
 * The last screen when the wizard's steps are done but the welcome video is
 * not: the student still has one step, so this must not say they did their
 * part (FS7). The video plays above the wizard on the same page.
 */
export function WizardWatchVideo() {
  return (
    <div className="mx-auto max-w-xl py-10 text-center">
      <h2 className="font-display text-2xl text-[var(--ink-strong)]">One more step</h2>
      <p className="mt-3 text-base text-[var(--ink-muted)]">
        Watch the welcome video at the top of this page. Then this part of your orientation is done.
      </p>
      <a href={WELCOME_VIDEO_ANCHOR} className="primary-button mt-6 inline-flex min-h-11 items-center justify-center px-8 py-3 text-sm">
        Go to the video
      </a>
    </div>
  );
}

interface WizardAwaitingInstructorProps {
  /** The steps the student sent that the instructor still has to check. */
  pendingItems: readonly Pick<OrientationItem, "id" | "label">[];
}

/**
 * The last screen when the student has done every step they can and only the
 * instructor's checks are left (FS7). It says what happens next and offers
 * one way home; before FS7 it ended on "Almost there!" with no way out.
 */
export function WizardAwaitingInstructor({ pendingItems }: WizardAwaitingInstructorProps) {
  const count = pendingItems.length;
  return (
    <div className="mx-auto max-w-xl py-10 text-center">
      <div className="mb-4 text-5xl" aria-hidden="true">⏳</div>
      <h2 className="font-display text-2xl text-[var(--ink-strong)]">
        You did your part
      </h2>
      <p className="mt-3 text-base text-[var(--ink-muted)]">
        {`Your instructor needs to check ${count} ${count === 1 ? "step" : "steps"}. When they do, your orientation is done.`}
      </p>
      <div className="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-4 text-left">
        <p className="mb-2 text-xs font-bold uppercase tracking-widest text-[var(--ink-muted)]">
          Waiting on your instructor
        </p>
        <ul className="space-y-1.5">
          {pendingItems.map((item) => (
            <li key={item.id} className="flex items-center gap-2 text-sm text-[var(--ink-strong)]">
              <span aria-hidden="true">✓</span>
              <span className="truncate">{item.label}</span>
              <span className="ml-auto shrink-0 text-xs text-[var(--ink-muted)]">sent</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-4 text-sm text-[var(--ink-muted)]">
        You do not need to wait here. You can come back to this page from the menu.
      </p>
      <Link href="/dashboard" className="primary-button mt-6 inline-flex min-h-11 items-center justify-center px-8 py-3 text-sm">
        Go to Home
      </Link>
    </div>
  );
}

export default function OrientationWizard() {
  const { checkProgression } = useProgression();
  const [items, setItems] = useState<OrientationItem[]>([]);
  const [steps, setSteps] = useState<WizardStep[]>([]);
  const [currentStep, setCurrentStep] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasRead, setHasRead] = useState(false);
  // Whether "Open the document" was pressed for the current step, this visit
  // only. Drives the gentle nudge; nothing is stored or sent.
  const [openedDocument, setOpenedDocument] = useState(false);
  const [showSignature, setShowSignature] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [completedForms, setCompletedForms] = useState<CompletedForm[]>([]);
  const [allAlreadyDone, setAllAlreadyDone] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [syncing, setSyncing] = useState(false);
  // Items claimed done and waiting on instructor verification (P1-1) —
  // seeded from the server, grown as the student marks honor-system steps.
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  // Non-null once every remaining step is finished but N items still await
  // instructor verification — renders WizardAwaitingInstructor.
  const [awaitingCount, setAwaitingCount] = useState<number | null>(null);
  // True once the wizard's steps are done but the welcome video is not watched.
  const [videoLeft, setVideoLeft] = useState(false);
  // Transient "✓ sent" notice shown after an honor-system step is marked.
  const [justSentTitle, setJustSentTitle] = useState<string | null>(null);

  // Shared completion sync — used by the normal wizard-finish path and by the
  // all-already-done path so the progression flag can never be left behind.
  const syncCompletion = useCallback(async () => {
    setSyncing(true);
    setSyncError(false);
    const saved = await postOrientationCompletion();
    setSyncing(false);
    if (saved) {
      // Give the server a moment to award XP before refreshing progression.
      setTimeout(() => checkProgression(), 500);
    } else {
      // The completion flag did NOT save. Per-item progress is already
      // stored, so don't block the student — surface a retry notice instead.
      setSyncError(true);
    }
  }, [checkProgression]);

  // If every item was finished in a prior session, the completion flag may
  // still be unset (the original sync call could have failed). The server
  // route is idempotent, so re-run the sync whenever this state is detected.
  useEffect(() => {
    if (!allAlreadyDone) return;
    void syncCompletion();
  }, [allAlreadyDone, syncCompletion]);

  // Shared by initial load and retry: seeds items, pending-verification
  // state, derived steps, and the correct empty-steps end state.
  const applyFetchedItems = useCallback((fetchedItems: OrientationItem[]) => {
    setItems(fetchedItems);

    const pending = fetchedItems.filter(
      (item) => !item.completed && item.verificationStatus === "pending",
    );
    setPendingIds(new Set(pending.map((item) => item.id)));

    const derivedSteps = deriveSteps(fetchedItems);
    if (derivedSteps.length === 0) {
      const end = orientationEndState(fetchedItems);
      // Nothing left for the student: the instructor still has to verify.
      if (end === "waitingOnInstructor") setAwaitingCount(pending.length);
      // Every item, the welcome video included, is completed.
      else if (end === "complete") setAllAlreadyDone(true);
      // No wizard step is left, so the one left is the welcome video.
      else setVideoLeft(true);
    }
    setSteps(derivedSteps);
  }, []);

  const fetchData = useCallback(async () => {
    try {
      const fetchedItems = await fetchOrientationWizardItems();
      applyFetchedItems(fetchedItems);
    } catch {
      setError("Failed to load orientation. Please refresh.");
    } finally {
      setLoading(false);
    }
  }, [applyFetchedItems]);

  useEffect(() => {
    let cancelled = false;
    fetchOrientationWizardItems()
      .then((fetchedItems) => {
        if (cancelled) return;
        applyFetchedItems(fetchedItems);
      })
      .catch(() => {
        if (!cancelled) setError("Failed to load orientation. Please refresh.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [applyFetchedItems]);

  async function markItemComplete(itemId: string): Promise<{ pendingVerification: boolean }> {
    const res = await fetch("/api/orientation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemId, completed: true }),
    });
    if (!res.ok) {
      throw new Error("Failed to save progress");
    }
    const body = (await res.json().catch(() => ({}))) as {
      data?: { pendingVerification?: boolean };
    };
    return { pendingVerification: Boolean(body?.data?.pendingVerification) };
  }

  /**
   * Finish the current step: mark the item complete when this is its last
   * step, record pending-verification claims, and advance. Never blocks —
   * honor-system steps advance immediately with a "✓ sent" notice.
   */
  async function finishStep(step: WizardStep, completedForm: CompletedForm) {
    setJustSentTitle(null);
    let nextPendingIds: ReadonlySet<string> = pendingIds;
    let form: CompletedForm | null = completedForm;

    if (step.isLastForItem) {
      const { pendingVerification } = await markItemComplete(step.orientationItemId);
      if (pendingVerification) {
        const nextPending = new Set(pendingIds).add(step.orientationItemId);
        setPendingIds(nextPending);
        nextPendingIds = nextPending;
        form = null;
        setJustSentTitle(step.stepTitle);
      }
    }
    advanceStep(form, nextPendingIds);
  }

  // A second tap that lands before React has re-rendered with
  // `submitting=true` would start a second submit; the ref closes that gap.
  const signInFlightRef = useRef(false);

  async function handleSign(dataUrl: string) {
    const step = steps[currentStep];
    if (!step) return;
    if (signInFlightRef.current) return;
    signInFlightRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const signRes = await fetch("/api/forms/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ formId: step.form!.id, signature: dataUrl }),
      });
      if (!signRes.ok) {
        const data = await signRes.json().catch(() => ({}));
        setError(data.error || "We couldn't save your signature. Please try again.");
        return;
      }
      await finishStep(step, { title: step.stepTitle, type: "signed" });
    } catch {
      setError("We couldn't save your signature. Please try again.");
    } finally {
      signInFlightRef.current = false;
      setSubmitting(false);
    }
  }

  async function handleAcknowledge() {
    const step = steps[currentStep];
    if (!step) return;
    setSubmitting(true);
    setError(null);
    try {
      const type = step.type === "acknowledge" ? "acknowledged" : "read";
      await finishStep(step, { title: step.stepTitle, type });
    } catch {
      setError("Failed to save. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleProfileSaved() {
    const step = steps[currentStep];
    if (!step) return;
    // The profile itself is already saved by the form component; here we
    // only record orientation progress and advance.
    await finishStep(step, { title: step.stepTitle, type: "acknowledged" });
  }

  async function handleSkipNoPdf() {
    const step = steps[currentStep];
    if (!step) return;
    setSubmitting(true);
    try {
      await finishStep(step, { title: step.stepTitle, type: "read" });
    } catch {
      setError("Failed to save. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  function advanceStep(completedForm: CompletedForm | null, nextPendingIds: ReadonlySet<string>) {
    const newCompleted = completedForm ? [...completedForms, completedForm] : completedForms;
    setCompletedForms(newCompleted);
    setHasRead(false);
    setOpenedDocument(false);
    setShowSignature(false);
    setError(null);

    if (currentStep + 1 >= steps.length) {
      // Every step's item is now completed or sent; the item list still has
      // them as they were when it was read, so tell the rule what changed.
      const stepItemIds = steps.map((s) => s.orientationItemId);
      const completedIds = new Set(stepItemIds.filter((id) => !nextPendingIds.has(id)));
      const end = orientationEndState(items, { completedIds, pendingIds: nextPendingIds });
      if (end === "waitingOnInstructor") {
        // Every item is done or waiting on the instructor: show the
        // waiting-on-your-instructor screen instead of the completion celebration.
        setAwaitingCount(nextPendingIds.size);
      } else if (end === "complete") {
        // All done — fire completion
        completeOrientation(newCompleted);
      } else {
        // Only the welcome video is left.
        setVideoLeft(true);
      }
    } else {
      setCurrentStep(currentStep + 1);
    }
  }

  function completeOrientation(forms: CompletedForm[]) {
    // The student finished every step — show the completion screen right
    // away and run the sync in the background. If the sync fails the shared
    // handler shows a non-blocking retry notice on the completion screen.
    setCompletedForms(forms);
    setCompleted(true);
    void syncCompletion();
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <p className="text-sm text-[var(--ink-faint)]">Loading orientation...</p>
      </div>
    );
  }

  if (error && steps.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-danger mb-4">{error}</p>
        <button
          type="button"
          onClick={() => { setError(null); setLoading(true); void fetchData(); }}
          className="inline-flex min-h-11 items-center px-4 py-2 bg-info text-on-info rounded-lg hover:bg-brand-dark"
        >
          Try Again
        </button>
      </div>
    );
  }

  const syncNotice = syncError ? (
    <div
      role="alert"
      className="mx-auto mb-6 flex max-w-xl flex-wrap items-center justify-center gap-3 rounded-2xl border border-warning bg-warning-soft px-4 py-3"
    >
      <p className="text-sm text-warning">
        We couldn&apos;t save your completion. Your progress is safe.
      </p>
      <button
        type="button"
        onClick={() => void syncCompletion()}
        disabled={syncing}
        className="min-h-11 rounded-lg border border-warning px-4 py-2 text-sm font-medium text-warning hover:bg-warning-soft disabled:cursor-not-allowed disabled:opacity-50"
      >
        {syncing ? "Saving..." : "Try again"}
      </button>
    </div>
  ) : null;

  if (allAlreadyDone) {
    return (
      <div>
        {syncNotice}
        <WizardCompletion
          completedForms={items
            .filter((i) => i.completed)
            .map((i) => ({ title: i.label, type: "read" as const }))}
        />
      </div>
    );
  }

  if (awaitingCount !== null) {
    return (
      <WizardAwaitingInstructor
        pendingItems={items.filter((item) => pendingIds.has(item.id))}
      />
    );
  }

  if (videoLeft) return <WizardWatchVideo />;

  if (completed) {
    return (
      <div>
        {syncNotice}
        <WizardCompletion completedForms={completedForms} />
      </div>
    );
  }

  const step = steps[currentStep];
  if (!step) return null;

  const pdfUrl = step.form && hasDownloadableFormDocument(step.form)
    ? buildFormDownloadUrl(step.form, "view")
    : null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {justSentTitle && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-success bg-success-soft px-4 py-3"
        >
          <span className="text-success" aria-hidden>✓</span>
          <p className="text-sm text-success">
            {`Sent. Your instructor will check "${justSentTitle}".`}
          </p>
        </div>
      )}

      <WizardStepIndicator
        totalSteps={steps.length}
        currentStep={currentStep}
        currentTitle={step.stepTitle}
      />

      {/* PDF Viewer / in-browser form / instructor-led placeholder */}
      {step.type === "profile-form" ? (
        <StudentProfileFormStep onComplete={handleProfileSaved} />
      ) : step.type === "instructor-led" ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] py-16 gap-3">
          <p className="text-base font-medium text-[var(--ink-strong)]">{step.stepTitle}</p>
          {step.stepDescription && (
            <p className="text-sm text-[var(--ink-muted)] text-center max-w-md">{step.stepDescription}</p>
          )}
          {step.needsRedo && (
            <p className="rounded-lg bg-warning-soft px-3 py-1.5 text-xs text-warning">
              Your instructor asked you to redo this step.
            </p>
          )}
          <p className="mt-2 text-xs text-[var(--ink-faint)]">
            Your instructor will lead this step.
          </p>
        </div>
      ) : step.type === "no-pdf" ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] py-16">
          <p className="text-sm text-[var(--ink-muted)]">
            This form is not yet available digitally.
          </p>
          <p className="mt-1 text-xs text-[var(--ink-faint)]">
            Your instructor will provide a paper copy.
          </p>
          {step.needsRedo && (
            <p className="mt-3 rounded-lg bg-warning-soft px-3 py-1.5 text-xs text-warning">
              Your instructor asked you to redo this step.
            </p>
          )}
        </div>
      ) : (
        <OrientationDocumentPane
          key={step.form!.id}
          url={pdfUrl!}
          title={step.form!.title}
          kind={step.type}
          needsRedo={step.needsRedo}
          onOpen={() => setOpenedDocument(true)}
        />
      )}

      {/* Action area (the profile form carries its own submit button) */}
      {step.type !== "profile-form" && (
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-5 space-y-4">
        {/* Mark-done button (instructor-led type) — records a pending
            verification claim; the instructor confirms it later. */}
        {step.type === "instructor-led" && (
          <button
            type="button"
            onClick={handleAcknowledge}
            disabled={submitting}
            className="primary-button min-h-11 px-6 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "Sending..." : "Mark done. Your instructor will check it."}
          </button>
        )}

        {/* Read checkbox (for sign and acknowledge types) */}
        {(step.type === "sign" || step.type === "acknowledge") && (
          <DocumentReadCheckbox
            checked={hasRead}
            openedDocument={openedDocument}
            kind={step.type}
            onChange={setHasRead}
          />
        )}

        {/* Signature area (sign type only) */}
        {step.type === "sign" && hasRead && (
          showSignature ? (
            <div>
              <p role="status" aria-live="polite" className="mb-2 text-sm text-[var(--ink-muted)]">
                {submitting ? "Saving your signature. This can take a few seconds." : ""}
              </p>
              <SignaturePad
                onSign={handleSign}
                onCancel={() => setShowSignature(false)}
                submitting={submitting}
              />
            </div>
          ) : (
            <SignStartButton onClick={() => setShowSignature(true)} />
          )
        )}

        {/* Continue button (acknowledge type) */}
        {step.type === "acknowledge" && (
          <button
            type="button"
            onClick={handleAcknowledge}
            disabled={!hasRead || submitting}
            className="primary-button min-h-11 px-6 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "Saving..." : "Continue →"}
          </button>
        )}

        {/* Continue button (read-only type) */}
        {step.type === "read-only" && (
          <button
            type="button"
            onClick={handleAcknowledge}
            disabled={submitting}
            className="primary-button min-h-11 px-6 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "Saving..." : "Continue →"}
          </button>
        )}

        {/* Skip / mark-done button (no-pdf type). When this paper step is the
            item's last step, marking it files a pending verification claim. */}
        {step.type === "no-pdf" && (
          <button
            type="button"
            onClick={handleSkipNoPdf}
            disabled={submitting}
            className="primary-button min-h-11 px-6 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting
              ? step.isLastForItem ? "Sending..." : "Saving..."
              : step.isLastForItem
                ? "Mark done. Your instructor will check it."
                : "Skip & Continue →"}
          </button>
        )}

        {error && (
          <p role="alert" className="text-sm text-danger">{error}</p>
        )}
      </div>
      )}
    </div>
  );
}
