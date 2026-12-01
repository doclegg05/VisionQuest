import { type StudentStatusSignals } from "./student-status";
import { getDaysSinceActivity, getInactivityStage } from "./inactivity";
import { buildGoalStaleAlert } from "./stale-goal-rules";

export interface AlertDescriptor {
  alertKey: string;
  type: string;
  severity: string;
  title: string;
  summary: string;
  sourceType: string;
  sourceId: string;
}

export interface AlertInputs {
  tasks: Array<{
    id: string;
    title: string;
    dueAt: Date | null;
  }>;
  appointments: Array<{
    id: string;
    title: string;
    startsAt: Date;
    endsAt: Date;
  }>;
  signals?: {
    studentId?: string;
    studentCreatedAt?: Date | null;
    lastActivityAt?: Date | null;
    applicationCount?: number;
    eventRegistrationCount?: number;
    orientationStatus?: StudentStatusSignals | null;
    certification?: {
      status: string | null;
      startedAt: Date | null;
      lastProgressAt: Date | null;
      completedRequiredCount: number;
      requiredCount: number;
      /** P1-4: null = legacy, "self_reported" = unverified claim, "verified". */
      verificationStatus?: string | null;
    } | null;
    goals?: {
      id: string;
      level: string;
      status: string;
      updatedAt: Date;
      createdAt?: Date | null;
      sourceMessageId?: string | null;
      lastReviewedAt?: Date | null;
      confirmedAt?: Date | null;
    }[];
    lastConversationAt?: Date | null;
    /**
     * The progression's orientation milestone, saved when an approval
     * finishes. Required: the ready-for-approval alert is gated on it, so a
     * caller that left it out would raise that alert for every finished
     * student.
     */
    orientationComplete: boolean;
    /**
     * The student has any orientation progress: a step completed or sent for
     * a check. Required, so no caller can leave it out by accident.
     */
    orientationStarted: boolean;
    /**
     * FS10: when an orientation approval was recorded (Student's mirror
     * column), or null. Required: a caller that left it out would raise
     * "ready for approval" for students already approved.
     */
    orientationApprovedAt: Date | null;
    birthDate?: Date | null;
    requirementCompliance?: {
      requiredCount: number;
      requiredMet: number;
      missingTitles: string[];
    } | null;
  };
  now?: Date;
}

function formatAlertDate(value: Date) {
  return value.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function latestDate(...values: Array<Date | null | undefined>) {
  return values.reduce<Date | null>((latest, value) => {
    if (!value) return latest;
    if (!latest || value.getTime() > latest.getTime()) return value;
    return latest;
  }, null);
}

/**
 * FS10: the instructor's one orientation-approval alert, gated on the
 * milestone (the progression's orientationComplete, saved when an approval
 * finishes). Gone once it is saved.
 *   - No approval yet and every required step complete: ready to approve.
 *     With no required items at all this still fires, on purpose: under the
 *     orientation lock every student waits for an approval, and nobody would
 *     be told otherwise.
 *   - An approval saved but not finished: the same alert, reworded, asking
 *     for Finish the approval. It fires whatever the steps say, because the
 *     route finishes an existing approval whatever they say; sourceType
 *     "orientation_approval" gives it the Finish action in the queue.
 */
function orientationApprovalAlert(
  studentId: string,
  milestoneSaved: boolean,
  approvedAt: Date | null,
  checklist: { completedRequired: number; totalRequired: number },
): AlertDescriptor | null {
  if (milestoneSaved) return null;
  const base = { alertKey: `orientation_ready_for_approval:${studentId}`, type: "orientation_ready_for_approval", severity: "medium", sourceId: studentId };
  if (approvedAt) {
    return {
      ...base,
      title: "Orientation approval did not finish",
      summary: "The approval is saved but did not finish. Open orientation and press Finish the approval.",
      sourceType: "orientation_approval",
    };
  }
  if (checklist.completedRequired < checklist.totalRequired) return null;
  return {
    ...base,
    title: "Orientation ready for your approval",
    summary: "Every required orientation step is done. Approve orientation to open the rest of VisionQuest.",
    sourceType: "student",
  };
}

export function buildStudentAlertDescriptors({
  tasks,
  appointments,
  signals,
  now = new Date(),
}: AlertInputs): AlertDescriptor[] {
  const alerts: AlertDescriptor[] = [];

  for (const task of tasks) {
    if (!task.dueAt || task.dueAt >= now) continue;

    const hoursOverdue = (now.getTime() - task.dueAt.getTime()) / 36e5;
    alerts.push({
      alertKey: `overdue_task:${task.id}`,
      type: "overdue_task",
      severity: hoursOverdue >= 48 ? "high" : "medium",
      title: "Overdue follow-up task",
      summary: `"${task.title}" was due ${formatAlertDate(task.dueAt)}.`,
      sourceType: "task",
      sourceId: task.id,
    });
  }

  for (const appointment of appointments) {
    if (appointment.endsAt >= now) continue;

    alerts.push({
      alertKey: `missed_appointment:${appointment.id}`,
      type: "missed_appointment",
      severity: "high",
      title: "Past-due appointment follow-up",
      summary: `"${appointment.title}" ended ${formatAlertDate(appointment.endsAt)} and still needs a status update.`,
      sourceType: "appointment",
      sourceId: appointment.id,
    });
  }

  const studentKey = signals?.studentId || "student";
  const lastActivityAt = latestDate(signals?.lastActivityAt, signals?.studentCreatedAt);
  if (lastActivityAt) {
    const inactivityStage = getInactivityStage(getDaysSinceActivity(lastActivityAt, now));
    if (inactivityStage) {
      alerts.push({
        alertKey: `inactive_student:${studentKey}`,
        type: inactivityStage.type,
        severity: inactivityStage.severity,
        title: inactivityStage.title,
        summary: `No recorded student activity since ${formatAlertDate(lastActivityAt)}. ${inactivityStage.nextStep}`,
        sourceType: "student",
        sourceId: signals?.studentId || studentKey,
      });
    }
  }

  if (
    signals?.studentCreatedAt &&
    (signals.applicationCount || 0) === 0 &&
    (signals.eventRegistrationCount || 0) === 0
  ) {
    const daysSinceEnrollment =
      (now.getTime() - signals.studentCreatedAt.getTime()) / (1000 * 60 * 60 * 24);
    if (daysSinceEnrollment >= 21) {
      alerts.push({
        alertKey: `career_inactive:${studentKey}`,
        type: "career_inactive",
        severity: daysSinceEnrollment >= 45 ? "high" : "medium",
        title: "Career activity still needs momentum",
        summary: `No job applications or event registrations have been recorded since enrollment on ${formatAlertDate(signals.studentCreatedAt)}.`,
        sourceType: "student",
        sourceId: signals?.studentId || studentKey,
      });
    }
  }

  const certification = signals?.certification;
  if (
    certification &&
    certification.status !== "completed" &&
    certification.requiredCount > 0 &&
    certification.completedRequiredCount < certification.requiredCount
  ) {
    const referenceDate = latestDate(certification.lastProgressAt, certification.startedAt, signals?.studentCreatedAt);
    if (referenceDate) {
      const stalledDays = (now.getTime() - referenceDate.getTime()) / (1000 * 60 * 60 * 24);
      if (stalledDays >= 14) {
        alerts.push({
          alertKey: `certification_stalled:${studentKey}`,
          type: "certification_stalled",
          severity: stalledDays >= 28 ? "high" : "medium",
          title: "Certification progress has stalled",
          summary: `Certification progress has not advanced since ${formatAlertDate(referenceDate)}.`,
          sourceType: "certification",
          sourceId: signals?.studentId || studentKey,
        });
      }
    }
  }

  // P1-4: certification progress recorded as a student self-report that no
  // instructor has verified for 7+ days. Verification flips the status to
  // "verified", which drops this descriptor so the sync auto-resolves it.
  if (certification && certification.verificationStatus === "self_reported") {
    const selfReportedSince = latestDate(certification.lastProgressAt, certification.startedAt);
    if (selfReportedSince) {
      const unverifiedDays = (now.getTime() - selfReportedSince.getTime()) / (1000 * 60 * 60 * 24);
      if (unverifiedDays >= 7) {
        alerts.push({
          alertKey: `certification_unverified:${studentKey}`,
          type: "certification_unverified",
          severity: "medium",
          title: "Self-reported certification progress needs verification",
          summary: `Certification progress marked by the student on ${formatAlertDate(selfReportedSince)} is still waiting on instructor verification.`,
          sourceType: "certification",
          sourceId: signals?.studentId || studentKey,
        });
      }
    }
  }

  if (signals?.goals) {
    const confirmedLongTermGoal = signals.goals.find(
      (goal) =>
        goal.level === "bhag" &&
        (goal.status === "confirmed" || goal.status === "completed") &&
        Boolean(goal.confirmedAt || goal.status === "confirmed"),
    );
    if (!confirmedLongTermGoal) {
      alerts.push({
        alertKey: `goal_missing_confirmed:${studentKey}`,
        type: "goal_missing_confirmed",
        severity: "high",
        title: "Long-term goal needs confirmation",
        summary: "This student does not have a confirmed long-term goal yet.",
        sourceType: "student",
        sourceId: signals.studentId || studentKey,
      });
    }

    const monthlyGoals = signals.goals.filter(
      (goal) =>
        goal.level === "monthly" &&
        (goal.status === "active" || goal.status === "in_progress" || goal.status === "confirmed"),
    );
    if (monthlyGoals.length === 0) {
      alerts.push({
        alertKey: `goal_missing_monthly:${studentKey}`,
        type: "goal_missing_monthly",
        severity: "medium",
        title: "Monthly goal is missing",
        summary: "This student needs an active monthly goal tied to their long-term direction.",
        sourceType: "student",
        sourceId: signals.studentId || studentKey,
      });
    } else {
      const staleMonthly = monthlyGoals
        .map((goal) => {
          const reviewedAt = goal.lastReviewedAt ?? goal.updatedAt;
          return {
            goal,
            reviewedAt,
            daysSinceReview: (now.getTime() - reviewedAt.getTime()) / (1000 * 60 * 60 * 24),
          };
        })
        .filter((item) => item.daysSinceReview >= 14)
        .sort((left, right) => right.daysSinceReview - left.daysSinceReview)[0];

      if (staleMonthly) {
        alerts.push({
          alertKey: `goal_review_stale:${staleMonthly.goal.id}`,
          type: "goal_review_stale",
          severity: staleMonthly.daysSinceReview >= 21 ? "high" : "medium",
          title: "Monthly goal needs review",
          summary: `Monthly goal has not been reviewed in ${Math.round(staleMonthly.daysSinceReview)} days.`,
          sourceType: "goal",
          sourceId: staleMonthly.goal.id,
        });
      }
    }
  }

  // Sage-proposed goals that no instructor has confirmed yet. Students
  // cannot self-confirm these, so a proposal sitting for a week means the
  // confirmation loop has stalled and staff need the nudge.
  if (signals?.goals) {
    const unconfirmedProposals = signals.goals.filter(
      (goal) => goal.status === "proposed" && Boolean(goal.sourceMessageId) && goal.createdAt,
    );
    for (const goal of unconfirmedProposals) {
      const daysWaiting = (now.getTime() - (goal.createdAt as Date).getTime()) / (1000 * 60 * 60 * 24);
      if (daysWaiting < 7) continue;

      const levelLabel = goal.level.charAt(0).toUpperCase() + goal.level.slice(1);
      alerts.push({
        alertKey: `goal_unconfirmed:${goal.id}`,
        type: "goal_unconfirmed",
        severity: daysWaiting >= 14 ? "high" : "medium",
        title: "Sage-proposed goal awaiting confirmation",
        summary: `${levelLabel} goal suggested by Sage has waited ${Math.round(daysWaiting)} days for instructor confirmation. Review it with the student to confirm or replace it.`,
        sourceType: "goal",
        sourceId: goal.id,
      });
    }
  }

  // Same alert, same rule as the daily goal-stale-detection job; see
  // buildGoalStaleAlert for why the two writers must agree.
  for (const goal of signals?.goals ?? []) {
    const staleAlert = buildGoalStaleAlert(
      {
        id: goal.id,
        level: goal.level,
        status: goal.status,
        updatedAt: goal.updatedAt,
        lastReviewedAt: goal.lastReviewedAt ?? null,
      },
      now,
    );
    if (staleAlert) alerts.push(staleAlert);
  }

  // FS10: orientation is finished once it is approved. Until then a student
  // whose required steps are all done or sent for a check is waiting on the
  // instructor, not behind; that is the ready-for-approval and
  // verification-pending alerts' business, not "overdue".
  const orientationApproved = signals?.orientationComplete === true || Boolean(signals?.orientationApprovedAt);
  const onlyWaitingOnInstructor =
    signals?.orientationStatus?.orientationChecklist.incompleteRequired.length === 0;
  if (signals?.studentCreatedAt && !orientationApproved) {
    const enrollDays = (now.getTime() - signals.studentCreatedAt.getTime()) / (1000 * 60 * 60 * 24);
    if (enrollDays >= 3) {
      // Started means any orientation progress. A goal is not a start: a
      // goal can exist before orientation begins.
      const hasStarted = signals.orientationStarted === true;
      if (!hasStarted && enrollDays >= 3 && enrollDays < 7) {
        alerts.push({
          alertKey: `orientation_not_started:${studentKey}`,
          type: "orientation_not_started",
          severity: "medium",
          title: "Student has not started orientation",
          summary: `Enrolled ${Math.round(enrollDays)} days ago but has not begun the orientation checklist. Reach out to help them get started.`,
          sourceType: "student",
          sourceId: signals.studentId || studentKey,
        });
      } else if (enrollDays >= 7 && !onlyWaitingOnInstructor) {
        alerts.push({
          alertKey: `orientation_overdue:${studentKey}`,
          type: "orientation_overdue",
          severity: enrollDays >= 14 ? "high" : "medium",
          title: "Orientation is overdue",
          summary: `Enrolled ${Math.round(enrollDays)} days ago with orientation still incomplete. Follow up to prevent the student from falling behind.`,
          sourceType: "student",
          sourceId: signals.studentId || studentKey,
        });
      }
    }
  }

  const orientationStatus = signals?.orientationStatus;
  const daysSinceEnrollment = signals?.studentCreatedAt
    ? (now.getTime() - signals.studentCreatedAt.getTime()) / (1000 * 60 * 60 * 24)
    : 0;
  if (orientationStatus && signals?.studentId) {
    const orientationStarted =
      orientationStatus.requiredForms.approved.length > 0 ||
      orientationStatus.requiredForms.pendingReview.length > 0 ||
      orientationStatus.requiredForms.needsRevision.length > 0 ||
      orientationStatus.orientationChecklist.completedRequired > 0;

    if (
      orientationStatus.requiredForms.missing.length > 0 &&
      (orientationStarted || daysSinceEnrollment >= 2)
    ) {
      const missingForms = orientationStatus.requiredForms.missing.map((item) => item.title);
      alerts.push({
        alertKey: `orientation_form_missing:${signals.studentId}`,
        type: "orientation_form_missing",
        severity: daysSinceEnrollment >= 7 ? "high" : "medium",
        title: "Required onboarding forms are still missing",
        summary:
          missingForms.length > 3
            ? `${missingForms.slice(0, 3).join(", ")}, and ${missingForms.length - 3} more required onboarding forms are still missing.`
            : `${missingForms.join(", ")} still need to be submitted.`,
        sourceType: "student",
        sourceId: signals.studentId,
      });
    }

    if (orientationStatus.requiredForms.pendingReview.length > 0) {
      const oldestPendingAt = orientationStatus.requiredForms.pendingReview.reduce<Date | null>(
        (oldest, item) => {
          const updatedAt = item.updatedAt instanceof Date ? item.updatedAt : item.updatedAt ? new Date(item.updatedAt) : null;
          if (!updatedAt || Number.isNaN(updatedAt.getTime())) return oldest;
          if (!oldest || updatedAt.getTime() < oldest.getTime()) return updatedAt;
          return oldest;
        },
        null,
      );
      const pendingAgeDays = oldestPendingAt
        ? (now.getTime() - oldestPendingAt.getTime()) / (1000 * 60 * 60 * 24)
        : 0;
      const pendingForms = orientationStatus.requiredForms.pendingReview.map((item) => item.title);
      alerts.push({
        alertKey: `orientation_form_pending_review:${signals.studentId}`,
        type: "orientation_form_pending_review",
        severity: pendingAgeDays >= 3 ? "high" : "medium",
        title: "Submitted onboarding forms need review",
        summary:
          pendingForms.length > 3
            ? `${pendingForms.slice(0, 3).join(", ")}, and ${pendingForms.length - 3} more forms are waiting for instructor review.`
            : `${pendingForms.join(", ")} ${pendingForms.length === 1 ? "is" : "are"} waiting for instructor review.`,
        sourceType: "student",
        sourceId: signals.studentId,
      });
    }

    if (orientationStatus.requiredForms.needsRevision.length > 0) {
      const revisionForms = orientationStatus.requiredForms.needsRevision.map((item) => item.title);
      alerts.push({
        alertKey: `orientation_form_revision_needed:${signals.studentId}`,
        type: "orientation_form_revision_needed",
        severity: "medium",
        title: "Onboarding forms were returned for revision",
        summary:
          revisionForms.length > 3
            ? `${revisionForms.slice(0, 3).join(", ")}, and ${revisionForms.length - 3} more forms were returned and still need student follow-up.`
            : `${revisionForms.join(", ")} ${revisionForms.length === 1 ? "was" : "were"} returned and still need student follow-up.`,
        sourceType: "student",
        sourceId: signals.studentId,
      });
    }

    // P1-1: honor-system checklist items (instructor-led / paper steps) the
    // student marked done. Their completion is blocked until the assigned
    // teacher confirms, so this is direct teacher work — always actionable.
    if (orientationStatus.orientationChecklist.pendingVerification.length > 0) {
      const pendingItems = orientationStatus.orientationChecklist.pendingVerification.map(
        (item) => item.label,
      );
      alerts.push({
        alertKey: `orientation_verification_pending:${signals.studentId}`,
        type: "orientation_verification_pending",
        severity: "medium",
        title: "Orientation steps need your verification",
        summary:
          pendingItems.length > 3
            ? `${pendingItems.slice(0, 3).join(", ")}, and ${pendingItems.length - 3} more steps were marked done by the student and are waiting on instructor verification.`
            : `${pendingItems.join(", ")} ${pendingItems.length === 1 ? "was" : "were"} marked done by the student and ${pendingItems.length === 1 ? "is" : "are"} waiting on instructor verification.`,
        sourceType: "student",
        sourceId: signals.studentId,
      });
    }

    const readyAlert = orientationApprovalAlert(
      signals.studentId,
      signals.orientationComplete,
      signals.orientationApprovedAt,
      orientationStatus.orientationChecklist,
    );
    if (readyAlert) alerts.push(readyAlert);

    if (
      orientationStatus.orientationChecklist.incompleteRequired.length > 0 &&
      orientationStatus.orientationChecklist.totalRequired > 0 &&
      daysSinceEnrollment >= 7
    ) {
      const incompleteItems = orientationStatus.orientationChecklist.incompleteRequired.map((item) => item.label);
      alerts.push({
        alertKey: `orientation_item_incomplete:${signals.studentId}`,
        type: "orientation_item_incomplete",
        severity: daysSinceEnrollment >= 14 ? "high" : "medium",
        title: "Required orientation steps are still incomplete",
        summary:
          incompleteItems.length > 3
            ? `${incompleteItems.slice(0, 3).join(", ")}, and ${incompleteItems.length - 3} more required orientation steps are still incomplete.`
            : `${incompleteItems.join(", ")} ${incompleteItems.length === 1 ? "is" : "are"} still incomplete.`,
        sourceType: "student",
        sourceId: signals.studentId,
      });
    }
  }

  // Profile: birthdate missing after orientation completion. SPOKES
  // reports age to DoHS, so a finished orientation with no birthdate on
  // file is a reporting gap — flag it so staff can follow up.
  if (
    signals?.studentId &&
    signals.orientationComplete === true &&
    (signals.birthDate === null || signals.birthDate === undefined)
  ) {
    alerts.push({
      alertKey: `profile_birthdate_missing:${signals.studentId}`,
      type: "profile_birthdate_missing",
      severity: "medium",
      title: "Birthdate is missing",
      summary:
        "This student finished orientation but hasn't added a birthdate. SPOKES needs it for DoHS enrollment reporting.",
      sourceType: "student",
      sourceId: signals.studentId,
    });
  }

  // Class requirement compliance
  const compliance = signals?.requirementCompliance;
  if (
    compliance &&
    compliance.requiredCount > 0 &&
    compliance.requiredMet < compliance.requiredCount
  ) {
    const missing = compliance.missingTitles;
    alerts.push({
      alertKey: `requirement_noncompliant:${studentKey}`,
      type: "requirement_noncompliant",
      severity: compliance.requiredMet === 0 ? "high" : "medium",
      title: "Missing required class items",
      summary:
        missing.length > 3
          ? `${missing.slice(0, 3).join(", ")}, and ${missing.length - 3} more required items are not yet completed.`
          : `${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} still required.`,
      sourceType: "student",
      sourceId: signals?.studentId || studentKey,
    });
  }

  return alerts;
}
