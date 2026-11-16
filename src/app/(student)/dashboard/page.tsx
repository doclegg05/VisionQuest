import { redirect } from "next/navigation";
import Link from "next/link";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fetchStudentReadinessData } from "@/lib/progression/fetch-readiness-data";
import { getWelcomeCompletedAt } from "@/lib/progression/welcome-completion";
import { shouldEnterWelcome } from "@/lib/progression/welcome-routing";
import DashboardClient from "./DashboardClient";
import { MoodCheckIn } from "@/components/dashboard/MoodCheckIn";
import { readOverview, readActivity } from "@/lib/dashboard/readers";
import { readSupport } from "@/lib/dashboard/support";
import { studentRequestReads } from "@/lib/dashboard/request-reads";
import { readOrientationItemCount } from "@/lib/dashboard/global-rows";
import { readTasks } from "@/lib/dashboard/tasks";
import { taskQuerySchema } from "@/lib/dashboard/task-schemas";
import { SagePanels } from "@/components/dashboard/sage/SagePanels";
import { getLatestPanelSpec } from "@/lib/sage/panel-data";
import styles from "@/components/dashboard/dashboard.module.css";
import { SmsReconsentNotice } from "@/components/student/SmsReconsentNotice";

/** Dashboard-first home; exactly one next-action engine, in readSupport.
 * /dashboard/classic still redirects here. Sage streaming stays in /chat.
 */
export default async function DashboardPage() {
  const session = await getSession();
  if (!session) return null;
  // Rows the layout above has already read for this request, and rows two
  // readers below both need: each is read once (src/lib/dashboard/request-reads.ts).
  const reads = await studentRequestReads(session.id);
  const [goalCount, readinessData, smsPreference] = await Promise.all([
    reads.planningGoalCount(),
    fetchStudentReadinessData(session.id, { progression: reads.progression, orientationDoneCount: reads.orientationDoneCount, orientationTotalCount: readOrientationItemCount, resumeData: reads.resume }),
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

  // Independent failures never erase other regions. API retries share these readers.
  const [overview, activity, taskPage, support, sagePanel] = await Promise.allSettled([
    readOverview(session.id, { resume: reads.resume, applicationCount: reads.applicationCount }),
    readActivity(session.id), readTasks(session.id, taskQuerySchema.parse({})),
    readSupport(session.id, readinessData, { goalCount: reads.planningGoalCount, applicationCount: reads.applicationCount, openAlertCount: reads.visibleAlertCount }),
    getLatestPanelSpec(session.id),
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
