"use client";

import { useCallback, useEffect, useState } from "react";
import { Check } from "@phosphor-icons/react";
import { LoadFailed } from "@/components/ui/LoadFailed";
import PageIntro from "@/components/ui/PageIntro";
import StaffMfaPanel from "@/components/auth/StaffMfaPanel";
import SecurityQuestionAnswerFields from "@/components/auth/SecurityQuestionAnswerFields";
import { api } from "@/lib/api";
import { createEmptySecurityQuestionAnswers } from "@/lib/security-questions";
import { ChangePasswordSection } from "@/components/settings/ChangePasswordSection";
import { ConsentSection } from "@/components/settings/ConsentSection";
import { WorkAvailabilitySection } from "@/components/settings/WorkAvailabilitySection";
import { ApiKeySection, showsPersonalKeySection } from "@/components/settings/ApiKeySection";
import {
  SMS_CONSENT_CHECKBOX_LABEL,
  SMS_CONSENT_CONFIRM_HEADING,
  SMS_CONSENT_CONFIRM_NOTICE,
  SMS_CONSENT_HEADING,
  SMS_CONSENT_POINTS,
} from "@/lib/nudges/sms-policy-shared";

const PHONE_REGEX = /^\+?[1-9]\d{1,14}$/;

/** Each part of the page loads on its own, so one that fails does not blank the rest. */
type LoadStatus = "loading" | "ready" | "failed";

interface NotificationChoices {
  email?: { enabled: boolean };
  sms?: { enabled: boolean; destination: string | null; consented: boolean };
}

function logLoadFailure(part: string, error: unknown): void {
  console.error(`Failed to load ${part}:`, error instanceof Error ? error.message : "Unknown error");
}

interface SettingsViewProps {
  /**
   * Role known on the server at render time. The (teacher) route passes it so
   * staff see the MFA panel on first paint instead of a flash of student-only
   * sections; the (student) route omits it and lets the session fetch below
   * resolve the role after mount, exactly as this page behaved before it was
   * shared between two route groups.
   */
  initialRole?: string | null;
}

/**
 * The settings surface, shared by /settings (the (student) route group) and
 * /teacher/settings (the (teacher) group). It must live outside both groups:
 * the (student) layout redirects every non-student role away, so a staff-only
 * section mounted there — StaffMfaPanel — is unreachable for the very roles
 * it exists for.
 */
/**
 * Is the "Text Messages" switch unavailable?
 *
 * Extracted so the rule is testable rather than buried in JSX, because getting
 * it wrong is invisible: the earlier version also admitted `consentChecked`,
 * so ticking the consent box made the switch look available while the API
 * still refused it — the student flipped it and got a server error. Ticking
 * the box is not the gate. Only a code that came back from the handset is
 * (`smsConsented`), and "Text me a code" is the one forward path.
 *
 * Turning the channel OFF is always allowed, whatever the state of consent.
 */
export function smsToggleDisabled(input: {
  smsEnabled: boolean;
  isStudentSurface: boolean;
  smsConsented: boolean;
}): boolean {
  if (input.smsEnabled) return false;
  return input.isStudentSurface && !input.smsConsented;
}

export function SettingsView({ initialRole = null }: SettingsViewProps = {}) {
  const [sessionRole, setSessionRole] = useState<string | null>(initialRole);

  const [securityQuestions, setSecurityQuestions] = useState(createEmptySecurityQuestionAnswers());
  const [recoveryConfigured, setRecoveryConfigured] = useState(false);
  const [recoveryLoad, setRecoveryLoad] = useState<LoadStatus>("loading");
  const [recoveryStatus, setRecoveryStatus] = useState<"idle" | "saving" | "success" | "error">("idle");
  const [recoveryError, setRecoveryError] = useState("");

  // Notification preferences state. The switches read "off" until the stored
  // choices arrive, and each save sends both, so they stay hidden until then:
  // turning on email would also turn texts off and end the consent to them.
  const [notifLoad, setNotifLoad] = useState<LoadStatus>("loading");
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [smsEnabled, setSmsEnabled] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState("");
  const [phoneError, setPhoneError] = useState("");
  // SMS consent is separate from the toggle: `smsEnabled` is a preference,
  // `smsConsented` is permission (see the SMS policy in src/lib/nudges).
  const [smsConsented, setSmsConsented] = useState(false);
  const [consentChecked, setConsentChecked] = useState(false);
  // The verify-by-code flow: send a 6-digit code to the number on file, then
  // confirm it. Consent is stamped by the server on confirm and nowhere else.
  const [verifyStep, setVerifyStep] = useState<"idle" | "sent">("idle");
  const [verifyCode, setVerifyCode] = useState("");
  const [verifyError, setVerifyError] = useState("");
  const [verifyBusy, setVerifyBusy] = useState(false);
  /**
   * The same predicate the other student-only sections use, so the consent
   * copy appears wherever ConsentSection and the work-availability intake do.
   * It defaults to true before the session resolves, which is the safe
   * direction here: showing the consent step to someone who turns out to be
   * staff costs a paragraph, hiding it from a student would let the toggle
   * sit permanently disabled with nothing explaining why.
   */
  const isStudentSurface = sessionRole !== "teacher" && sessionRole !== "admin";
  const [notifStatus, setNotifStatus] = useState<"idle" | "saving" | "success" | "error">("idle");
  const [notifError, setNotifError] = useState("");

  // Profile state (student-only)
  const [profileLoad, setProfileLoad] = useState<LoadStatus>("loading");
  const [birthDate, setBirthDate] = useState("");
  const [savedBirthDate, setSavedBirthDate] = useState<string | null>(null);
  const [profileStatus, setProfileStatus] = useState<"idle" | "saving" | "success" | "error">("idle");
  const [profileError, setProfileError] = useState("");

  const loadNotifications = useCallback(async () => {
    try {
      const { email, sms } = await api.get<NotificationChoices>("/api/notifications/preferences");
      if (!email) throw new Error("The answer had no choices in it");
      setEmailEnabled(email.enabled);
      setSmsEnabled(Boolean(sms?.enabled));
      setPhoneNumber(sms?.destination ?? "");
      setSmsConsented(Boolean(sms?.consented));
      setNotifLoad("ready");
    } catch (error) {
      logLoadFailure("notification choices", error);
      setNotifLoad("failed");
    }
  }, []);

  const loadRecovery = useCallback(async () => {
    try {
      const { configured } = await api.get<{ configured?: boolean }>("/api/settings/security-questions");
      setRecoveryConfigured(Boolean(configured));
      setRecoveryLoad("ready");
    } catch (error) {
      logLoadFailure("recovery questions", error);
      setRecoveryLoad("failed");
    }
  }, []);

  const loadProfile = useCallback(async () => {
    try {
      const profile = await api.get<{ birthDate: string | null }>("/api/settings/profile");
      setBirthDate(profile.birthDate ?? "");
      setSavedBirthDate(profile.birthDate);
      setProfileLoad("ready");
    } catch (error) {
      logLoadFailure("birthdate", error);
      setProfileLoad("failed");
    }
  }, []);

  useEffect(() => {
    async function loadStudentParts() {
      // Each route group admits only its own roles, so a sign-in check that
      // fails still leaves a role that is safe to show.
      let role = initialRole ?? "student";
      try {
        const session = await api.get<{ student?: { role?: string } | null }>("/api/auth/session");
        role = session.student?.role ?? role;
      } catch (error) {
        logLoadFailure("the sign-in", error);
      }
      setSessionRole(role);
      if (role !== "teacher" && role !== "admin") await Promise.all([loadRecovery(), loadProfile()]);
    }

    void loadNotifications();
    void loadStudentParts();
  }, [initialRole, loadNotifications, loadRecovery, loadProfile]);

  /**
   * Step 1 of consent: text a code to the number on file.
   *
   * The number is saved first, because the server sends to the row's
   * destination rather than to anything this request supplies — that is what
   * stops the endpoint being a way to text an arbitrary phone.
   */
  const sendPhoneCode = async () => {
    if (!PHONE_REGEX.test(phoneNumber)) {
      setPhoneError("Enter a valid phone number, e.g. +12125551234");
      return;
    }
    setVerifyBusy(true);
    setVerifyError("");
    try {
      await saveNotificationPreferences({ phone: phoneNumber });
      const res = await fetch("/api/notifications/preferences/verify-phone", {
        method: "POST",
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setVerifyError(data.error ?? "We could not send a code. Try again.");
        return;
      }
      setVerifyStep("sent");
      setVerifyCode("");
    } catch {
      setVerifyError("We could not reach the server. Try again.");
    } finally {
      setVerifyBusy(false);
    }
  };

  /** Step 2: the code comes back, and the SERVER stamps consent. */
  const confirmPhoneCode = async () => {
    setVerifyBusy(true);
    setVerifyError("");
    try {
      const res = await fetch("/api/notifications/preferences/verify-phone/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: verifyCode }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setVerifyError(data.error ?? "That code is not right. Try again.");
        return;
      }
      setSmsConsented(true);
      setSmsEnabled(true);
      setConsentChecked(false);
      setVerifyStep("idle");
      setVerifyCode("");
    } catch {
      setVerifyError("We could not reach the server. Try again.");
    } finally {
      setVerifyBusy(false);
    }
  };

  const saveNotificationPreferences = async (
    overrides: { email?: boolean; sms?: boolean; phone?: string } = {},
  ) => {
    const resolvedEmail = overrides.email ?? emailEnabled;
    const resolvedSms = overrides.sms ?? smsEnabled;
    const resolvedPhone = overrides.phone ?? phoneNumber;

    // Every failure branch below puts the toggles back the way they were.
    // The switches are updated optimistically so they feel instant; leaving
    // one showing "on" after a save that failed tells the student they are
    // signed up for texts they will never get.
    const revert = () => {
      setEmailEnabled(emailEnabled);
      setSmsEnabled(smsEnabled);
    };

    if (resolvedSms && resolvedPhone && !PHONE_REGEX.test(resolvedPhone)) {
      setPhoneError("Enter a valid phone number, e.g. +12125551234");
      revert();
      return;
    }
    setPhoneError("");
    setNotifStatus("saving");
    setNotifError("");

    try {
      const res = await fetch("/api/notifications/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: { enabled: resolvedEmail },
          sms: {
            enabled: resolvedSms,
            ...(resolvedPhone ? { phoneNumber: resolvedPhone } : {}),
          },
        }),
      });

      if (!res.ok) {
        const data = await res.json() as { error?: string };
        revert();
        setNotifStatus("error");
        setNotifError(data.error ?? "Could not save notification preferences.");
        return;
      }

      // Consent is stamped only by the verify-code confirm, so turning the
      // channel OFF is the only thing this save can change about it.
      if (!resolvedSms) setSmsConsented(false);
      setNotifStatus("success");
      setTimeout(() => setNotifStatus("idle"), 3000);
    } catch {
      revert();
      setNotifStatus("error");
      setNotifError("Could not contact the server. Please try again.");
    }
  };

  const handleSaveBirthdate = async () => {
    setProfileStatus("saving");
    setProfileError("");

    try {
      const res = await fetch("/api/settings/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ birthDate: birthDate || null }),
      });

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setProfileStatus("error");
        setProfileError(data.error || "We could not save your birthdate.");
        return;
      }

      const data = (await res.json()) as { birthDate: string | null };
      setSavedBirthDate(data.birthDate);
      setProfileLoad("ready");
      setProfileStatus("success");
      setTimeout(() => setProfileStatus("idle"), 3000);
    } catch {
      setProfileStatus("error");
      setProfileError("We could not contact the server. Please try again.");
    }
  };

  const handleSaveRecovery = async () => {
    setRecoveryStatus("saving");
    setRecoveryError("");

    try {
      const res = await fetch("/api/settings/security-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ securityQuestions }),
      });

      const data = await res.json();
      if (!res.ok) {
        setRecoveryStatus("error");
        setRecoveryError(data.error || "We could not save your classroom recovery questions.");
        return;
      }

      setRecoveryConfigured(true);
      setRecoveryLoad("ready");
      setRecoveryStatus("success");
      setSecurityQuestions(createEmptySecurityQuestionAnswers());
      setTimeout(() => setRecoveryStatus("idle"), 3000);
    } catch {
      setRecoveryStatus("error");
      setRecoveryError("We could not contact the server. Please try again.");
    }
  };

  return (
    <div className="page-shell">
      <PageIntro
        eyebrow="Configuration"
        title="Settings"
        description={
          sessionRole === "teacher" || sessionRole === "admin"
            ? "Manage staff account security and your personal Sage access."
            : "Manage Sage access and your classroom recovery questions for password resets."
        }
      />

      {(sessionRole === "teacher" || sessionRole === "admin") && (
        <div className="mb-6">
          <StaffMfaPanel />
        </div>
      )}

      {sessionRole !== "teacher" && sessionRole !== "admin" && (
        <div className="surface-section mb-6 p-6">
          <div className="mb-4">
            <p className="page-eyebrow text-[var(--ink-muted)]">Profile</p>
            <h2 className="mt-1 font-display text-2xl text-[var(--ink-strong)]">Personal Info</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--ink-muted)]">
              Your birthdate helps your teacher report your enrollment to DoHS.
              We only share it with SPOKES staff.
            </p>
          </div>

          {profileLoad === "failed" && (
            <div className="mb-4">
              <LoadFailed message="We could not check if we have your birthdate." onRetry={loadProfile} />
            </div>
          )}

          <div className="flex flex-col gap-3 md:flex-row md:items-end">
            <div className="flex-1">
              <label
                htmlFor="birthdate-input"
                className="mb-1.5 block text-sm font-medium text-[var(--ink-strong)]"
              >
                Birthdate
              </label>
              <input
                id="birthdate-input"
                type="date"
                max={new Date().toISOString().slice(0, 10)}
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="field w-full px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-strong)]"
              />
            </div>
            <button
              type="button"
              onClick={handleSaveBirthdate}
              disabled={
                profileStatus === "saving" ||
                // Disable when there's nothing to save (empty + nothing stored,
                // or value equals what's already on file).
                (!birthDate && !savedBirthDate) ||
                birthDate === (savedBirthDate ?? "")
              }
              className="primary-button px-6 py-3 text-sm disabled:cursor-not-allowed disabled:opacity-60"
            >
              {profileStatus === "saving" ? "Saving..." : "Save"}
            </button>
          </div>

          <div className="mt-3 flex items-center gap-3">
            {profileStatus === "success" && (
              <p className="text-sm text-success">Birthdate saved.</p>
            )}
            {profileStatus === "error" && (
              <p className="text-sm text-danger">{profileError}</p>
            )}
          </div>
        </div>
      )}

      {/* Match & Connect Phase 2: the form fallback for Sage's five-question
          work intake. Gated on the student role specifically, not on
          "not staff": /api/work-profile refuses every non-student, so a
          coordinator would have been shown a form whose Save button 403s. */}
      {sessionRole === "student" && <WorkAvailabilitySection />}
      {sessionRole === "student" && <ChangePasswordSection />}

      {sessionRole !== "teacher" && sessionRole !== "admin" && (
      <div className="surface-section mb-6 p-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <p className="page-eyebrow text-[var(--ink-muted)]">Classroom recovery</p>
            <h2 className="mt-1 font-display text-2xl text-[var(--ink-strong)]">
              Recovery Questions
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--ink-muted)]">
              This reset option is only for your classroom account. If you forget your password, answer these questions to choose a new one. No email needed.
            </p>
          </div>
          {recoveryLoad === "ready" && (
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] ${
                recoveryConfigured
                  ? "bg-[var(--badge-success-bg)] text-[var(--badge-success-text)]"
                  : "bg-[var(--badge-warning-bg)] text-[var(--badge-warning-text)]"
              }`}
            >
              {recoveryConfigured ? "Configured" : "Not set up yet"}
            </span>
          )}
        </div>

        {recoveryLoad === "failed" && (
          <div className="mt-4">
            <LoadFailed message="We could not check if your recovery questions are set up." onRetry={loadRecovery} />
          </div>
        )}

        {recoveryConfigured && (
          <p className="mt-4 text-sm text-[var(--ink-muted)]">
            Updating these questions replaces your old answers. You will need to enter all three again to save.
          </p>
        )}

        <div className="mt-6">
          <SecurityQuestionAnswerFields
            answers={securityQuestions}
            onChange={setSecurityQuestions}
            idPrefix="settings-security-question"
            title="Save your three recovery answers"
            description="Keep the answers memorable but not obvious. Answers are stored as hashes, not plain text."
          />
        </div>

        <div className="mt-4 flex items-center gap-3 flex-wrap">
          <button
            onClick={handleSaveRecovery}
            disabled={recoveryStatus === "saving"}
            type="button"
            className="primary-button px-6 py-3 text-sm disabled:cursor-not-allowed disabled:opacity-60"
          >
            {recoveryStatus === "saving"
              ? "Saving..."
              : recoveryConfigured
                ? "Update recovery questions"
                : "Save recovery questions"}
          </button>

          {recoveryStatus === "success" && (
            <p className="text-sm text-success">Recovery questions saved.</p>
          )}
          {recoveryStatus === "error" && (
            <p className="text-sm text-danger">{recoveryError}</p>
          )}
        </div>
      </div>
      )}

      {/* Student-only: the consent copy describes chat-upload cloud processing,
          which `api/chat/upload` gates on role === "student". Staff flipping it
          would change nothing there while still affecting classify_attachment,
          so the control would promise more than it delivers. */}
      {sessionRole !== "teacher" && sessionRole !== "admin" && <ConsentSection />}

      {/* Student-only for the same reason, and student-owned in a stronger
          sense: this is the student's blanket permission to be introduced to
          employers. Turning it OFF withdraws every introduction that has not
          already ended (src/lib/consent.ts), which is why the copy says so
          rather than leaving them to find out. */}
      {sessionRole !== "teacher" && sessionRole !== "admin" && (
        <ConsentSection
          scope="employer_referral"
          eyebrow="Job introductions"
          title="Let your teacher introduce you to employers"
          description="When this is on, your teacher can ask you about sending your résumé to a real job."
          points={[
            "You see exactly what would be sent.",
            "Nothing goes out until you tap OK on that card.",
            "Turn it off and we take back any introduction that has not finished.",
            "You can change this any time.",
          ]}
        />
      )}

      {/* Owner decision R9: no student is ever shown how to add or manage a
          personal AI key. The feature stays for staff pending a policy call. */}
      {showsPersonalKeySection(sessionRole) && <ApiKeySection />}

      {/* Notification Preferences */}
      <div className="surface-section mt-6 p-6">
        <div className="mb-6">
          <p className="page-eyebrow text-[var(--ink-muted)]">Alerts &amp; reminders</p>
          <h2 className="mt-1 font-display text-2xl text-[var(--ink-strong)]">
            Notification Preferences
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--ink-muted)]">
            Choose how you want to receive daily coaching prompts and reminders from Sage.
          </p>
        </div>

        {notifLoad === "loading" && <p className="text-sm text-[var(--ink-muted)]">Loading your choices...</p>}
        {notifLoad === "failed" && (
          <LoadFailed message="We could not load your notification choices." onRetry={loadNotifications} />
        )}

        <div hidden={notifLoad !== "ready"} className="divide-y divide-[var(--border)]">
          {/* Email toggle */}
          <div className="flex items-start justify-between gap-4 py-4">
            <div>
              <p className="text-sm font-semibold text-[var(--ink-strong)]">Email Notifications</p>
              <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
                Receive daily coaching prompts and reminders by email
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={emailEnabled}
              onClick={() => {
                const next = !emailEnabled;
                setEmailEnabled(next);
                void saveNotificationPreferences({ email: next });
              }}
              // The visible track is 28x48; the BUTTON is the touch target, so
              // it carries the 44px minimum (the repo's touch-target rule) as
              // padding around an unchanged track.
              className="-m-2 inline-flex min-h-11 min-w-11 flex-shrink-0 cursor-pointer items-center justify-center rounded-full p-2 focus:outline-none focus:ring-2 focus:ring-[var(--accent-strong)] focus:ring-offset-2"
            >
              <span
                className={`relative inline-flex h-7 w-12 flex-shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ${
                  emailEnabled ? "bg-[var(--accent-strong)]" : "bg-[var(--surface-muted)]"
                }`}
              >
                <span
                  className={`inline-block h-6 w-6 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                    emailEnabled ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </span>
            </button>
          </div>

          {/* SMS toggle + phone field */}
          <div className="py-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-[var(--ink-strong)]">Text Messages</p>
                <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
                  Get reminders and job news by text
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={smsEnabled}
                disabled={smsToggleDisabled({ smsEnabled, isStudentSurface, smsConsented })}
                onClick={() => {
                  const next = !smsEnabled;
                  setSmsEnabled(next);
                  void saveNotificationPreferences({ sms: next });
                }}
                className="-m-2 inline-flex min-h-11 min-w-11 flex-shrink-0 cursor-pointer items-center justify-center rounded-full p-2 focus:outline-none focus:ring-2 focus:ring-[var(--accent-strong)] focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span
                  className={`relative inline-flex h-7 w-12 flex-shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ${
                    smsEnabled ? "bg-[var(--accent-strong)]" : "bg-[var(--surface-muted)]"
                  }`}
                >
                  <span
                    className={`inline-block h-6 w-6 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      smsEnabled ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </span>
              </button>
            </div>

            {isStudentSurface && !smsConsented && (
              <div className="mt-4 rounded-xl border border-[var(--border)] p-4">
                <p className="text-sm font-semibold text-[var(--ink-strong)]">
                  {smsEnabled ? SMS_CONSENT_CONFIRM_HEADING : SMS_CONSENT_HEADING}
                </p>
                {smsEnabled && (
                  // Nobody's consent was backfilled — a checkbox nobody ticked
                  // is not consent — so anyone who opted in before this shipped
                  // lands here and is asked once.
                  <p className="mt-2 text-sm text-[var(--ink-muted)]">
                    {SMS_CONSENT_CONFIRM_NOTICE}
                  </p>
                )}
                <ul className="mt-2 space-y-1.5 text-sm text-[var(--ink-muted)]">
                  {SMS_CONSENT_POINTS.map((point) => (
                    <li key={point} className="flex gap-2">
                      <span aria-hidden="true">&bull;</span>
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
                <label className="mt-4 flex min-h-11 items-center gap-3 text-sm text-[var(--ink-strong)]">
                  {/*
                    The touch-targets collector measures the raw <input>'s own
                    bounding box, not its wrapping <label> — so a visually
                    small checkbox with only a taller label around it still
                    reports as a 20x20 violation. This is the standard
                    accessible-custom-control pattern instead: the real
                    checkbox is `sr-only` (a 1x1 clipped box the collector's
                    own exclusion recognizes as "not a touch target a sighted
                    user could tap"), the <label> is the actual 44px tap
                    target, and a sibling `peer`-styled span carries the
                    visible checkbox appearance so the control still looks
                    like a normal small checkbox rather than being scaled up.
                  */}
                  <span className="relative inline-flex h-5 w-5 shrink-0">
                    <input
                      type="checkbox"
                      checked={consentChecked}
                      onChange={(event) => setConsentChecked(event.target.checked)}
                      className="peer sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 rounded border-2 border-[var(--border-strong)] bg-[var(--surface-raised)] transition-colors peer-checked:border-[var(--accent-strong)] peer-checked:bg-[var(--accent-strong)] peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--accent-strong)]"
                    />
                    <Check
                      aria-hidden="true"
                      size={13}
                      weight="bold"
                      className="absolute inset-0 m-auto text-white opacity-0 transition-opacity peer-checked:opacity-100"
                    />
                  </span>
                  <span>{SMS_CONSENT_CHECKBOX_LABEL}</span>
                </label>

                {/* Consent has its OWN save, separate from the toggles: a code
                    that comes back from the handset is what proves the number
                    belongs to the person ticking the box. */}
                {verifyStep === "idle" ? (
                  <button
                    type="button"
                    onClick={() => void sendPhoneCode()}
                    disabled={!consentChecked || !phoneNumber || verifyBusy}
                    className="primary-button mt-4 min-h-11 px-5 py-3 text-sm disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {verifyBusy ? "Sending..." : "Text me a code"}
                  </button>
                ) : (
                  <div className="mt-4">
                    <label
                      htmlFor="sms-verify-code"
                      className="mb-1.5 block text-sm font-medium text-[var(--ink-strong)]"
                    >
                      Enter the 6-digit code we texted you
                    </label>
                    <div className="flex flex-col gap-3 md:flex-row">
                      <input
                        id="sms-verify-code"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        value={verifyCode}
                        onChange={(event) => {
                          setVerifyCode(event.target.value.replace(/\D/g, ""));
                          setVerifyError("");
                        }}
                        className="field min-h-11 flex-1 px-4 py-3 text-sm tracking-[0.3em] focus:outline-none focus:ring-2 focus:ring-[var(--accent-strong)]"
                      />
                      <button
                        type="button"
                        onClick={() => void confirmPhoneCode()}
                        disabled={verifyCode.length !== 6 || verifyBusy}
                        className="primary-button min-h-11 px-6 py-3 text-sm disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {verifyBusy ? "Checking..." : "Turn on texts"}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => void sendPhoneCode()}
                      disabled={verifyBusy}
                      className="mt-2 min-h-11 text-sm underline"
                    >
                      Send a new code
                    </button>
                  </div>
                )}
                {verifyError && (
                  <p className="mt-2 text-sm text-danger">{verifyError}</p>
                )}
              </div>
            )}

            {smsEnabled && (
              <div className="mt-4">
                <label
                  htmlFor="phone-number"
                  className="mb-1.5 block text-sm font-medium text-[var(--ink-strong)]"
                >
                  Phone number
                </label>
                <div className="flex flex-col gap-3 md:flex-row">
                  <input
                    id="phone-number"
                    type="tel"
                    value={phoneNumber}
                    onChange={(e) => {
                      setPhoneNumber(e.target.value);
                      setPhoneError("");
                    }}
                    placeholder="+12125551234"
                    className="field flex-1 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-strong)]"
                  />
                  <button
                    type="button"
                    onClick={() => void saveNotificationPreferences()}
                    disabled={!phoneNumber || notifStatus === "saving"}
                    className="primary-button px-6 py-3 text-sm disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {notifStatus === "saving" ? "Saving..." : "Save number"}
                  </button>
                </div>
                {phoneError && (
                  <p className="mt-1.5 text-xs text-danger">{phoneError}</p>
                )}
                <p className="mt-1.5 text-xs text-[var(--ink-muted)]">
                  Standard messaging rates may apply. Use international format, e.g. +12125551234.
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="mt-4 flex items-center gap-3">
          {notifStatus === "success" && (
            <p className="text-sm text-success">Notification preferences saved.</p>
          )}
          {notifStatus === "error" && (
            <p className="text-sm text-danger">{notifError}</p>
          )}
        </div>
      </div>

    </div>
  );
}
