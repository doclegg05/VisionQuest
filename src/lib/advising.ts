import { syncInterventionNotifications } from "./advising-interventions";
import {
  buildBookableAdvisorSlots,
} from "./advising-scheduling";
import { prisma, prismaAdmin } from "./db";
import { errorForLog } from "./log-error";
import { logger } from "./logger";
import { withStudentRlsContext } from "./rls-context";
import { studentLogKey } from "@/lib/log-keys";
import { deferAfterResponse, deferPerStudent } from "./after-response";
import type { BookingAudience } from "@/lib/demo/guards";
export { buildStudentAlertDescriptors } from "./advising-alerts";
export {
  buildBookableAdvisorSlots,
  formatMinutesLabel,
  minutesFromTimeInput,
  timeInputFromMinutes,
} from "./advising-scheduling";
export {
  sendAppointmentConfirmation,
  sendPendingAppointmentReminders,
} from "./advising-appointments";

export const APPOINTMENT_STATUSES = ["scheduled", "completed", "cancelled", "missed"] as const;
export const TASK_STATUSES = ["open", "in_progress", "completed"] as const;
export const TASK_PRIORITIES = ["low", "normal", "high"] as const;
export const NOTE_CATEGORIES = ["general", "check_in", "risk", "career", "celebration"] as const;
export const NOTE_VISIBILITIES = ["teacher"] as const;
export const AVAILABILITY_LOCATION_TYPES = ["virtual", "in_person", "phone"] as const;
export const WEEKDAY_OPTIONS = [
  { value: 0, label: "Sunday" },
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
] as const;

export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export type NoteCategory = (typeof NOTE_CATEGORIES)[number];
export type AvailabilityLocationType = (typeof AVAILABILITY_LOCATION_TYPES)[number];

function isValueInSet<T extends readonly string[]>(values: T, value: string): value is T[number] {
  return values.includes(value as T[number]);
}

export function isAppointmentStatus(value: string): value is AppointmentStatus {
  return isValueInSet(APPOINTMENT_STATUSES, value);
}

export function isTaskStatus(value: string): value is TaskStatus {
  return isValueInSet(TASK_STATUSES, value);
}

export function isTaskPriority(value: string): value is TaskPriority {
  return isValueInSet(TASK_PRIORITIES, value);
}

export function isNoteCategory(value: string): value is NoteCategory {
  return isValueInSet(NOTE_CATEGORIES, value);
}

export function isAvailabilityLocationType(value: string): value is AvailabilityLocationType {
  return isValueInSet(AVAILABILITY_LOCATION_TYPES, value);
}

function startOfDay(value: Date) {
  const day = new Date(value);
  day.setUTCHours(0, 0, 0, 0);
  return day;
}

function addDays(value: Date, amount: number) {
  const day = new Date(value);
  day.setUTCDate(day.getUTCDate() + amount);
  return day;
}

/**
 * Which advisors a booking audience may see. The demo audience sees only the
 * shared demo instructor; the standard audience sees every real teacher and
 * never the demo instructor.
 */
function advisorFilterFor(audience: BookingAudience) {
  return audience === "demo"
    ? ({ role: "teacher", demoAccount: "instructor" } as const)
    : ({ role: "teacher", demoAccount: null } as const);
}

export async function listBookableAdvisors({
  now = new Date(),
  days = 14,
  maxSlotsPerAdvisor = 12,
  minimumLeadMinutes = 60,
  audience = "standard",
}: {
  now?: Date;
  days?: number;
  maxSlotsPerAdvisor?: number;
  minimumLeadMinutes?: number;
  /** Defaults to "standard", so a caller that forgets it never offers the demo instructor. */
  audience?: BookingAudience;
} = {}) {
  const upperBound = addDays(startOfDay(now), days + 1);
  const [blocks, appointments] = await Promise.all([
    prisma.advisorAvailability.findMany({
      where: {
        active: true,
        advisor: advisorFilterFor(audience),
      },
      select: {
        id: true,
        advisorId: true,
        weekday: true,
        startMinutes: true,
        endMinutes: true,
        slotMinutes: true,
        locationType: true,
        locationLabel: true,
        meetingUrl: true,
        active: true,
        advisor: {
          select: {
            displayName: true,
            email: true,
          },
        },
      },
      orderBy: [{ advisor: { displayName: "asc" } }, { weekday: "asc" }, { startMinutes: "asc" }],
    }),
    prisma.appointment.findMany({
      where: {
        status: "scheduled",
        startsAt: {
          gte: now,
          lte: upperBound,
        },
      },
      select: {
        advisorId: true,
        startsAt: true,
        endsAt: true,
        status: true,
      },
    }),
  ]);

  return buildBookableAdvisorSlots({
    advisors: blocks.map((block) => ({
      ...block,
      locationType: block.locationType as AvailabilityLocationType,
      advisorName: block.advisor.displayName,
      advisorEmail: block.advisor.email,
    })),
    appointments,
    now,
    days,
    maxSlotsPerAdvisor,
    minimumLeadMinutes,
  });
}

export interface SyncStudentAlertsOptions {
  /**
   * Send intervention nudges (in-app plus queued email) for the alerts this
   * sync finds. Default true: syncs that follow a student's or teacher's
   * action are when a nudge is timely. The scheduled sweep passes false.
   */
  notify?: boolean;
}

/**
 * How long the one retry of a skipped sync waits. A skip means another writer
 * held the student's alert-sync lock for ALERT_SYNC_LOCK_TIMEOUT_MS (3 s);
 * a few seconds later it has normally committed.
 */
export const ALERT_SYNC_RETRY_DELAY_MS = 5_000;

export async function syncStudentAlerts(
  studentId: string,
  { notify = true }: SyncStudentAlertsOptions = {},
) {
  await runStudentAlertSync(studentId, notify, "first");
}

type SyncPlan = ReturnType<typeof import("./advising-sync").buildStudentAlertSyncPlan>;

/** The intervention nudges for the alerts a sync found. A failure is logged, never thrown. */
async function sendSyncNudges(
  studentId: string,
  studentSignals: NonNullable<SyncPlan["studentSignals"]>,
  plan: Pick<SyncPlan, "desiredAlerts" | "goalEvidenceEntries" | "goalReviewItems">,
  now: Date,
): Promise<void> {
  try {
    await syncInterventionNotifications({
      studentId,
      studentName: studentSignals.displayName,
      studentLabel: studentSignals.studentId,
      studentEmail: studentSignals.email,
      alerts: plan.desiredAlerts,
      evidenceEntries: plan.goalEvidenceEntries,
      reviewQueue: plan.goalReviewItems,
      now,
    });
  } catch (error) {
    logger.error("Failed to sync intervention notifications", {
      student: studentLogKey(studentId),
      error: errorForLog(error),
    });
  }
}

/**
 * The one retry of a skipped sync. The wait is a plain deferred effect, which
 * holds nothing; only then is the retry's sync handed to deferPerStudent, so
 * it shares the per-student queue key the route-level deferred syncs use
 * ("syncStudentAlerts:<student>") and counts against
 * DEFERRED_EFFECT_CONCURRENCY. A wait inside that capped section would hold
 * one of its two places for five seconds. After a sweep that skipped many
 * students, their retries therefore run two at a time, not all at once.
 *
 * deferAfterResponse runs the wait after the response inside a request, and
 * at once, detached, where there is none (the scheduled sweep and job
 * handlers). Either way it keeps the caller's RLS context.
 */
function scheduleRetry(studentId: string, notify: boolean): void {
  deferAfterResponse(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, ALERT_SYNC_RETRY_DELAY_MS));
    deferPerStudent(studentId, { surface: "alert_sync_retry", effect: "syncStudentAlerts" }, () =>
      runStudentAlertSync(studentId, notify, "retry"),
    );
  });
}

/**
 * One alert sync. When its write is skipped because the student's alert-sync
 * lock stayed busy, the writer holding the lock may have built its plan
 * before the change this sync carried, so the first attempt schedules ONE
 * retry: it waits ALERT_SYNC_RETRY_DELAY_MS, reads the student's state again
 * and rebuilds the plan. The retry never schedules another; a skipped retry
 * is logged once by applyStudentAlertSyncPlan (surface "alert_sync_retry"),
 * and the next sync or the daily sweep catches up. A skipped sync sends no
 * nudges; the retry that runs sends them.
 *
 * See scheduleRetry for where the retry runs.
 */
async function runStudentAlertSync(studentId: string, notify: boolean, attempt: "first" | "retry"): Promise<void> {
  const [{ loadStudentAlertSyncContext }, { applyStudentAlertSyncPlan, buildStudentAlertSyncPlan }] =
    await Promise.all([import("./advising-sync-context"), import("./advising-sync")]);
  const now = new Date();
  const context = await loadStudentAlertSyncContext(studentId, now);
  const { existing } = context;
  const {
    studentSignals,
    goalEvidenceEntries,
    goalReviewItems,
    desiredAlerts,
  } = buildStudentAlertSyncPlan({
    studentId,
    now,
    context,
  });

  const { skipped } = await applyStudentAlertSyncPlan({
    studentId,
    now,
    existing,
    desiredAlerts,
    surface: attempt === "first" ? "alert_sync" : "alert_sync_retry",
  });
  if (skipped) {
    if (attempt === "first") scheduleRetry(studentId, notify);
    return;
  }

  if (notify && studentSignals) {
    await sendSyncNudges(studentId, studentSignals, { desiredAlerts, goalEvidenceEntries, goalReviewItems }, now);
  }
}

/**
 * The roster for the /api/internal/alerts/sync sweep: every active student.
 * The sweep carries no session, so this is a program-wide admin read.
 */
export async function listAlertSweepStudentIds(): Promise<string[]> {
  const students = await prismaAdmin.student.findMany({
    where: { role: "student", isActive: true },
    select: { id: true },
  });
  return students.map((student) => student.id);
}

/**
 * Batch entrypoint for the /api/internal/alerts/sync cron, which carries no
 * session. Each student's sync runs as that student: the StudentAlert rows
 * and the student's own nudge Notification are the student's own rows, and
 * the app client behind syncStudentAlerts fails closed with no context
 * (review F5/F62, 2026-09-01).
 *
 * The sweep writes alerts only. It exists for students who have gone quiet,
 * whose time-based alerts (inactivity, overdue tasks) no activity-triggered
 * sync will ever write. Nudges stay with those activity syncs, both the
 * instructor nudges and the student's own reminders (in-app and email):
 * sent from a daily sweep, each instructor would get one email per affected
 * student every morning, and a student who stopped coming would get a daily
 * email until they returned (docs/plans/2026-10-15-unscheduled-internal-routes.md).
 *
 * One student's failure is logged with a one-way key and counted; the other
 * students still sync.
 */
export interface AlertSweepSummary {
  synced: number;
  failed: number;
}

export async function syncAlertsForStudents(
  studentIds: string[],
  batchSize: number = 4,
): Promise<AlertSweepSummary> {
  let failed = 0;
  for (let index = 0; index < studentIds.length; index += batchSize) {
    const batch = studentIds.slice(index, index + batchSize);
    const results = await Promise.allSettled(
      batch.map((studentId) =>
        withStudentRlsContext(studentId, () => syncStudentAlerts(studentId, { notify: false })),
      ),
    );
    results.forEach((result, position) => {
      if (result.status === "fulfilled") return;
      failed += 1;
      logger.error("Scheduled alert sync failed for a student", {
        student: studentLogKey(batch[position]),
        error: errorForLog(result.reason),
      });
    });
  }
  return { synced: studentIds.length - failed, failed };
}
