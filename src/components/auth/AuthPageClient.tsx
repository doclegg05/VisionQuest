"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { WarningCircle } from "@phosphor-icons/react/dist/ssr";
import { VisionQuestLogo } from "@/components/ui/BrandLockup";
import { LogoPlate } from "@/components/ui/LogoPlate";
import { DemoEntryButtons } from "./DemoEntryButtons";
import { lookupErrorMessage } from "./error-message-lookup";
import { GOOGLE_BRAND_COLORS } from "./google-brand";
import { LOGIN_FIELD_LABEL } from "./login-label";
import { StudentPasswordField } from "@/components/settings/StudentPasswordField";

const ERROR_MESSAGES: Record<string, string> = {
  oauth_not_configured: "Google sign-in is not set up here. Use the form below to sign in.",
  oauth_denied: "Google sign-in was cancelled. You can still use the form below.",
  oauth_invalid: "Google sign-in returned an invalid response. Please try again or use the form below.",
  oauth_state_mismatch: "Google sign-in session expired. Please try again or use the form below.",
  oauth_token_failed: "Google sign-in failed to authenticate. Please try again or use the form below.",
  oauth_userinfo_failed: "Could not retrieve your Google account info. Please try again or use the form below.",
  oauth_failed: "Google sign-in failed. Please try again or use the form below.",
  oauth_email_unverified: "Google has not confirmed this email address yet. Confirm it in your Google account, or use the form below to sign in.",
  oauth_account_mismatch: "This email is already linked to a different Google account. Use the form below to sign in, or ask your teacher for help.",
  auth_failed: "Google sign-in failed. Please try again or use the form below.",
};

/** The "or" rule between the password form and a second way in. */
function OrDivider() {
  return (
    <div className="my-5 flex items-center gap-3">
      <div className="h-px flex-1 bg-[var(--border)]" />
      <span className="text-xs font-semibold uppercase tracking-[0.22em] text-[var(--ink-muted)]">or</span>
      <div className="h-px flex-1 bg-[var(--border)]" />
    </div>
  );
}

/**
 * A server error under the form. The text sits in its own span so a long,
 * multi-sentence message wraps inside the box on a 375px screen, and the icon
 * keeps its size beside it.
 */
export function AuthErrorLine({ message }: { message: string }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger">
      <WarningCircle size={20} weight="bold" aria-hidden="true" className="shrink-0" />
      <span className="min-w-0 break-words">{message}</span>
    </p>
  );
}

interface AuthPageClientProps {
  googleAuthEnabled: boolean;
  /** Cohort demo mode: the demo block replaces the Google block, the instructor note and the staff link. */
  demoEnabled: boolean;
}

function AuthForm({ googleAuthEnabled, demoEnabled }: AuthPageClientProps) {
  const [studentId, setStudentId] = useState("");
  const [password, setPassword] = useState("");
  const [mfaToken, setMfaToken] = useState("");
  // MFA challenge now uses an httpOnly cookie; this flag only tracks whether
  // the login step returned `requiresMfa: true` so the UI can flip modes.
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaMessage, setMfaMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const searchParams = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
  const oauthErrorMessage = lookupErrorMessage(ERROR_MESSAGES, searchParams.get("error"));

  // A Google sign-in on an MFA-enabled account lands here with `?mfa=1`. The
  // param only flips this form into code-entry mode; the httpOnly challenge
  // cookie the callback set is the real gate, and /api/auth/mfa/challenge
  // refuses without it. Read on mount so the server render stays unchanged.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("mfa") !== "1") return;
    setMfaRequired(true);
    setMfaMessage("Google sign-in accepted. Enter your 6-digit authenticator code or a saved backup code to finish signing in.");
  }, []);

  const finishLogin = (role: string) => {
    const nextPath =
      role === "admin"
        ? "/admin"
        : role === "teacher"
          ? "/teacher"
          : "/dashboard";

    router.push(nextPath);
    router.refresh();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMfaMessage("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId, password }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Something went wrong.");
        return;
      }

      if (data.requiresMfa) {
        setMfaRequired(true);
        setMfaToken("");
        setMfaMessage("Password accepted. Enter your 6-digit authenticator code or a saved backup code to finish signing in.");
        return;
      }

      finishLogin(data?.student?.role);
    } catch {
      setError("Could not connect to server.");
    } finally {
      setLoading(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaRequired) return;

    setError("");
    setLoading(true);
    setMfaMessage("");

    try {
      const res = await fetch("/api/auth/mfa/challenge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // MFA session token rides in an httpOnly cookie set at login time.
        body: JSON.stringify({
          token: mfaToken,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not verify your MFA code.");
        return;
      }

      if (data.backupCodeUsed) {
        setMfaMessage(
          `Backup code accepted. ${data.backupCodesRemaining} backup code${data.backupCodesRemaining === 1 ? "" : "s"} remaining.`,
        );
        window.setTimeout(() => finishLogin(data?.student?.role), 1200);
        return;
      }

      finishLogin(data?.student?.role);
    } catch {
      setError("Could not connect to server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main id="main-content" className="vq-entry">
      <div className="grid min-h-dvh lg:grid-cols-[1.15fr_0.85fr]">
        <section className="auth-hero-panel order-2 lg:order-1">
          <div className="hidden lg:block">
            <VisionQuestLogo reverse priority />
          </div>
          <div className="vq-intro">
            <p className="vq-kicker">SPOKES · Skills for Life</p>
            <h1>Take the next step toward a job.</h1>
            <p>Set a goal, practice new skills with Sage, and keep your work in one place.</p>
          </div>
        </section>

        <section className="panel-strong order-1 lg:order-2 vq-access">
          <div className="vq-mobile-banner lg:hidden">
            <VisionQuestLogo reverse priority />
          </div>
          <div className="vq-form">
            <div className="mb-6">
              <h2 className="text-4xl font-semibold tracking-tight text-[var(--ink-strong)]">
                {mfaRequired ? "Two-step verification" : "Welcome back"}
              </h2>
              <p className="mt-2 text-base leading-6 text-[var(--ink-muted)]">
                {mfaRequired
                  ? "Enter the 6-digit code from your authenticator app, or use a saved backup code."
                  : "Sign in with your username or email and password."}
              </p>
            </div>

            {oauthErrorMessage && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2 rounded-2xl border border-danger bg-danger-soft px-4 py-3 text-sm text-danger"
              >
                <WarningCircle size={20} weight="bold" aria-hidden="true" className="shrink-0" />
                {oauthErrorMessage}
              </div>
            )}

            {mfaRequired ? (
              <form onSubmit={handleMfaSubmit} className="space-y-4" aria-label="MFA sign in">
                {studentId && (
                  <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-3 text-sm text-[var(--ink-muted)]">
                    Signing in as <span className="font-semibold text-[var(--ink-strong)]">{studentId}</span>.
                  </div>
                )}

                <div>
                  <label htmlFor="mfaToken" className="mb-1.5 block text-sm font-medium text-[var(--ink-strong)]">Authenticator code or backup code</label>
                  <input
                    id="mfaToken"
                    type="text"
                    value={mfaToken}
                    onChange={(e) => setMfaToken(e.target.value)}
                    placeholder="123456 or ABCD-EFGH-IJKL-MNOP"
                    autoComplete="one-time-code"
                    required
                    className="field px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-[var(--accent-strong)]"
                  />
                  <p className="mt-2 text-xs leading-5 text-[var(--ink-muted)]">
                    Each backup code works only once. You can skip the dashes.
                  </p>
                </div>

                {mfaMessage && (
                  <p className="rounded-2xl border border-[rgba(0,123,175,0.18)] bg-[rgba(0,123,175,0.08)] px-4 py-3 text-sm text-[var(--ink-strong)]">
                    {mfaMessage}
                  </p>
                )}

                {error && <AuthErrorLine message={error} />}

                <button
                  type="submit"
                  disabled={loading}
                  className="primary-button w-full px-6 py-3.5 text-base disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loading ? "Verifying..." : "Finish Sign In"}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMfaRequired(false);
                    setMfaToken("");
                    setMfaMessage("");
                    setError("");
                  }}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-4 py-3 text-base font-semibold text-[var(--ink-strong)] transition-colors hover:bg-[var(--surface-interactive-hover)]"
                >
                  Use a different account
                </button>
              </form>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4" aria-label="Sign in">
                <div>
                  <label htmlFor="studentId" className="mb-1.5 block text-sm font-medium text-[var(--ink-strong)]">{LOGIN_FIELD_LABEL}</label>
                  <input
                    id="studentId"
                    type="text"
                    value={studentId}
                    onChange={(e) => setStudentId(e.target.value)}
                    placeholder="e.g., john.doe or john@example.com"
                    autoComplete="username"
                    required
                    className="field px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-[var(--accent-strong)]"
                  />
                </div>

                <StudentPasswordField
                  id="password"
                  label="Password"
                  value={password}
                  onChange={setPassword}
                  autoComplete="current-password"
                />

                {error && <AuthErrorLine message={error} />}

                <button
                  type="submit"
                  disabled={loading}
                  className="primary-button w-full px-6 py-3.5 text-base disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loading ? "Please wait..." : "Sign in to see what to do today."}
                </button>

                <a
                  href="/forgot-password"
                  className="flex min-h-11 items-center justify-center text-sm font-medium text-success transition-colors hover:text-[var(--ink-strong)] hover:underline"
                >
                  Forgot your password?
                </a>
              </form>
            )}

            {!mfaRequired && demoEnabled && (
              <>
                <OrDivider />
                <DemoEntryButtons />
              </>
            )}

            {!mfaRequired && !demoEnabled && googleAuthEnabled ? (
              <>
                <OrDivider />

                <a
                  href="/api/auth/google"
                  className="flex w-full items-center justify-center gap-3 rounded-xl border border-[var(--border)]
                             bg-[var(--surface-raised)] px-4 py-3 text-base font-semibold text-[var(--ink-strong)] transition-colors
                             hover:bg-[var(--surface-interactive-hover)]"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill={GOOGLE_BRAND_COLORS.blue} d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"/>
                    <path fill={GOOGLE_BRAND_COLORS.green} d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill={GOOGLE_BRAND_COLORS.yellow} d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                    <path fill={GOOGLE_BRAND_COLORS.red} d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                  </svg>
                  Sign in with Google
                </a>
              </>
            ) : null}

            {!demoEnabled && (
              <div className="mt-4 text-center text-sm text-[var(--ink-muted)]">
                Your instructor will provide your username and password.
              </div>
            )}

            <div className="vq-support">
              {!demoEnabled && (
                <a
                  href="/teacher-register"
                  className="inline-flex min-h-11 items-center text-sm font-medium text-success transition-colors hover:text-[var(--ink-strong)] hover:underline"
                >
                  Staff? Register here
                </a>
              )}
              <a
                href="/about-sage"
                className="inline-flex min-h-11 items-center text-sm font-medium text-success transition-colors hover:text-[var(--ink-strong)] hover:underline"
              >
                About Sage
              </a>
              <div className="vq-partners">
                <LogoPlate>
                  <Image src="/wvae-logo.png" alt="WVAE Logo" width={80} height={40} className="object-contain" />
                </LogoPlate>
                <LogoPlate>
                  <Image src="/spokes-logo.png" alt="SPOKES Logo" width={110} height={55} className="object-contain" />
                </LogoPlate>
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

export default function AuthPageClient({ googleAuthEnabled, demoEnabled }: AuthPageClientProps) {
  return (
    <Suspense fallback={null}>
      <AuthForm googleAuthEnabled={googleAuthEnabled} demoEnabled={demoEnabled} />
    </Suspense>
  );
}
