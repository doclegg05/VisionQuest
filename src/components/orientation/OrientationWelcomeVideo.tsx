"use client";

import { useEffect, useState } from "react";
import { useProgression } from "@/components/progression/ProgressionProvider";
import {
  WELCOME_VIDEO_ORIENTATION_ITEM_ID,
  WELCOME_VIDEO_XP,
} from "@/lib/orientation-welcome-video";
import { fetchOrientationWizardItems } from "./OrientationWizard";
import { WELCOME_VIDEO_COMPLETED_EVENT } from "./orientation-end-state";
import { WELCOME_VIDEO_SECTION_ID } from "./WizardEndScreens";

/**
 * Tells the orientation wizard on this page that the video's completion is
 * saved, so its ending is decided from that fact (FS7). Exported for tests.
 */
export function announceWelcomeVideoCompleted(target: EventTarget = window): void {
  target.dispatchEvent(new Event(WELCOME_VIDEO_COMPLETED_EVENT));
}

export default function OrientationWelcomeVideo() {
  const { checkProgression } = useProgression();
  const [completed, setCompleted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [awarded, setAwarded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Shares one request with the wizard rendered beside this video.
    fetchOrientationWizardItems()
      .then((items) => {
        if (cancelled) return;
        const item = items.find((candidate) => candidate.id === WELCOME_VIDEO_ORIENTATION_ITEM_ID);
        setCompleted(Boolean(item?.completed));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  async function markVideoComplete() {
    if (completed || saving) return;

    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/orientation/welcome-video", { method: "POST" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || "We couldn't record your video completion. Please try again.");
        return;
      }
      setCompleted(true);
      setAwarded(Boolean(data.awarded));
      // The wizard decides whether this finished orientation and saves the
      // completion once; this component no longer posts it as well.
      announceWelcomeVideoCompleted();
      await checkProgression();
    } catch {
      setError("We couldn't record your video completion. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      id={WELCOME_VIDEO_SECTION_ID}
      tabIndex={-1}
      aria-labelledby="orientation-welcome-title"
      className="surface-section mb-6 scroll-mt-28 overflow-hidden p-5 sm:p-6"
    >
      <div className="max-w-3xl">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-info">
          Meet Sage
        </p>
        <h2 id="orientation-welcome-title" className="mt-1 font-display text-2xl text-[var(--ink-strong)]">
          Welcome to VisionQuest
        </h2>
        <p className="mt-2 text-sm leading-6 text-[var(--ink-muted)]">
          Watch this short video to complete the Sage welcome step in Orientation. You&apos;ll earn a one-time {WELCOME_VIDEO_XP} XP reward.
        </p>
      </div>

      <video
        className="mt-5 aspect-video w-full rounded-xl bg-black shadow-sm"
        controls
        playsInline
        preload="metadata"
        poster="/media/sage-welcome-orientation-poster-v2.jpg"
        onEnded={markVideoComplete}
      >
        <source src="/media/sage-welcome-orientation-720p-v2.mp4" type="video/mp4" />
        <track
          kind="captions"
          src="/media/sage-welcome-orientation-captions-v1.vtt"
          srcLang="en"
          label="English"
          default
        />
        Your browser does not support the welcome video. You can download it below.
      </video>

      <div className="mt-3" aria-live="polite">
        {completed ? (
          <p className="text-sm font-semibold text-success">
            {awarded ? `Welcome video complete — ${WELCOME_VIDEO_XP} XP added.` : "Welcome video complete."}
          </p>
        ) : (
          <p className="text-sm text-[var(--ink-muted)]">Finish the video to complete this Orientation step and earn {WELCOME_VIDEO_XP} XP.</p>
        )}
        {error && <p role="alert" className="mt-1 text-sm text-danger">{error}</p>}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <a
          href="/media/sage-welcome-orientation-720p-v2.mp4"
          download
          className="inline-flex min-h-11 items-center font-semibold text-info hover:underline"
        >
          Download the welcome video
        </a>
        <details className="text-[var(--ink-muted)]">
          <summary className="cursor-pointer font-semibold text-info hover:underline">
            Read the welcome transcript
          </summary>
          <div className="mt-3 max-w-3xl space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-4 text-sm leading-6">
            <p>Welcome to VisionQuest — your starting point for building a path toward your goals.</p>
            <p>Through SPOKES, you&apos;ll have the support, skills, and structure to move forward.</p>
            <p>This is true if you&apos;re preparing for work. It&apos;s true if you&apos;re continuing your education. And it&apos;s true if you want more stability for your family.</p>
            <p>I&apos;m Sage. I&apos;m here to guide you, answer your questions, and help you stay on track.</p>
            <p>Your Dashboard is your home base. Set goals that matter to you, track your progress, and always see what comes next.</p>
            <p>Together, we&apos;ll find courses and chances that fit your goals.</p>
            <p>We&apos;ll help you earn your SPOKES Ready to Work Certification.</p>
            <p>One clear next step at a time. Every step you take matters — and you don&apos;t have to figure it out alone.</p>
            <p>Welcome to VisionQuest. Let&apos;s begin building your path forward.</p>
          </div>
        </details>
      </div>
    </section>
  );
}
