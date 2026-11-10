import { redirect } from "next/navigation";
import Link from "next/link";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { GOAL_PLANNING_STATUSES } from "@/lib/goals";
import { fetchStudentReadinessData } from "@/lib/progression/fetch-readiness-data";
import { getWelcomeCompletedAt } from "@/lib/progression/welcome-completion";
import { shouldEnterWelcome } from "@/lib/progression/welcome-routing";
import DashboardClient from "./DashboardClient";
import { MoodCheckIn } from "@/components/dashboard/MoodCheckIn";
import { readOverview, readActivity } from "@/lib/dashboard/readers";
import { readSupport } from "@/lib/dashboard/support";
import { readTasks } from "@/lib/dashboard/tasks";
import { taskQuerySchema } from "@/lib/dashboard/task-schemas";
import { SagePanels } from "@/components/dashboard/sage/SagePanels";
import { getLatestPanelSpec } from "@/lib/sage/panel-data";
import styles from "@/components/dashboard/dashboard.module.css";
import { SmsReconsentNotice } from "@/components/student/SmsReconsentNotice";
import { INTAKE_SIGNATURE_SELECT, intakeSignatureFacts, needsIntakeSignature } from "@/lib/intake/needs-intake-signature";

/** Dashboard-first home; exactly one next-action engine, in readSupport.
 * /dashboard/classic still redirects here. Sage streaming stays in /chat.
 */
export default async function DashboardPage() {
  const session = await getSession();
  if (!session) return null;
  const [goalCount, readinessData, smsPreference] = await Promise.all([
    prisma.goal.count({ where: { studentId: session.id, status: { in: [...GOAL_PLANNING_STATUSES] } } }),
    fetchStudentReadinessData(session.id),
    // Read here, on the student's own page: DashboardClient is also mounted by
    // the teacher's student-detail dashboard, where "your" preferences would
    // mean the teacher's (upstream f801ed69, W4).
    prisma.notificationPreference.findUnique({
      where: { studentId_channel: { studentId: session.id, channel: "sms" } },
      select: { enabled: true, smsConsentAt: true, smsRevokedAt: true },
    }),
  ]);
  const { orientationProgress } = readinessData;
  // Enabled but unconfirmed: the channel is on and nothing is being delivered.
  // A revoked row is not this case; that student chose to stop.
  const smsAwaitingConfirmation =
    smsPreference?.enabled === true &&
    smsPreference.smsConsentAt === null &&
    smsPreference.smsRevokedAt === null;
  // A Progression row is created by the app's check-in; it is not evidence
  // the student has completed welcome. Preserve the recorded-fact predicate.
  if (goalCount === 0 && orientationProgress.completed === 0) {
    const [conversationCount, welcomeCompletedAt] = await Promise.all([
      prisma.conversation.count({ where: { studentId: session.id } }),
      getWelcomeCompletedAt(session.id),
    ]);
    if (shouldEnterWelcome({ welcomeCompletedAt, goalCount, conversationCount, orientationCompletedCount: orientationProgress.completed })) redirect("/welcome");
  }

  // Signed-form banner (owner decision R5): only for an account intake made, and
  // only while no signed intake packet is on file. No page a student can open
  // writes that packet, so the banner sends them to their instructor.
  const showSignedFormBanner = needsIntakeSignature(intakeSignatureFacts(
    await prisma.student.findUnique({ where: { id: session.id }, select: INTAKE_SIGNATURE_SELECT }),
  ));

  // Independent failures never erase other regions. API retries share these readers.
  const [overview, activity, taskPage, support, sagePanel] = await Promise.allSettled([
    readOverview(session.id), readActivity(session.id), readTasks(session.id, taskQuerySchema.parse({})),
    readSupport(session.id, readinessData), getLatestPanelSpec(session.id),
  ]);
  return <div className={`${styles.workspace} page-shell page-shell-wide min-w-0 space-y-6`}>
    <SmsReconsentNotice show={smsAwaitingConfirmation} />
    {/* The intro renders below the next-step card: at 375px the next step must fit in the first screen. */}
    <DashboardClient sessionId={session.id} moodContent={<MoodCheckIn />}
      intro={<>
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div><h1 className="font-display text-2xl text-[var(--ink-strong)]">Your Dashboard</h1><p className="mt-1 text-[var(--ink-muted)]">Your next action, plans, and recorded progress in one place.</p></div>
          <Link href="/chat" className="secondary-button px-4 py-3">Talk to Sage</Link>
        </header>
        {showSignedFormBanner && <section aria-labelledby="signed-form-banner-title" className="rounded-2xl border border-[var(--border)] bg-[var(--surface-raised)] p-5">
          <h2 id="signed-form-banner-title" className="font-semibold text-[var(--ink-strong)]">We need your signed form</h2>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">We do not have your signed Student Profile form yet. Ask your instructor to help you sign it.</p>
        </section>}
      </>}
      initialOverview={overview.status === "fulfilled" ? overview.value : undefined}
      initialActivity={activity.status === "fulfilled" ? activity.value : undefined}
      initialTasks={taskPage.status === "fulfilled" ? taskPage.value : undefined}
      initialSupport={support.status === "fulfilled" ? support.value : undefined}
    />
    {sagePanel.status === "fulfilled" && sagePanel.value && <SagePanels panel={sagePanel.value} showActions />}
    {sagePanel.status === "rejected" && <p className="text-sm text-[var(--ink-muted)]">Sage’s saved suggestions could not load. <Link className="inline-flex items-center min-h-11 underline" href="/chat">Open Sage</Link> or refresh this dashboard to try again.</p>}
  </div>;
}
