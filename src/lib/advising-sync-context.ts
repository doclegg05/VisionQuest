import "server-only";

import { checkStudentCompliance } from "./class-requirement-compliance";
import { prisma } from "./db";
import { ALL_INACTIVITY_ALERT_TYPES } from "./inactivity";
import { getPlacementBridgeScope, PLACEMENT_ALERT_TYPE } from "./placement-bridge";

/**
 * The alert types the sync loads, so it can respect a teacher's dismiss or
 * snooze and resolve an open alert it no longer wants. It must equal the set
 * of types the sync can write (pinned by advising-sync-alert-types.test.ts):
 * a type missing here is reopened after every dismiss and never resolved.
 */
export const SYNC_ALERT_TYPES = [
  "overdue_task",
  "missed_appointment",
  "career_inactive",
  "certification_stalled",
  "certification_unverified",
  "goal_needs_resource",
  "goal_resource_stale",
  "goal_review_pending",
  "goal_platform_stale",
  "goal_missing_confirmed",
  "goal_missing_monthly",
  "goal_review_stale",
  "goal_unconfirmed",
  "orientation_form_missing",
  "orientation_form_pending_review",
  "orientation_form_revision_needed",
  "orientation_item_incomplete",
  "orientation_verification_pending",
  "orientation_ready_for_approval",
  "goal_stale",
  "orientation_not_started",
  "orientation_overdue",
  "motivation_declining",
  "profile_birthdate_missing",
  "requirement_noncompliant",
  PLACEMENT_ALERT_TYPE,
  ...ALL_INACTIVITY_ALERT_TYPES,
] as const;

export async function loadStudentAlertSyncContext(studentId: string, now: Date) {
  // Six independent reads, each with the caller's RLS context. Promise.all,
  // not the array form of $transaction: under RLS injection the wrapper gave
  // each element a batch of its own anyway, so it was never one snapshot,
  // and lint now bans the array form on the app client (review findings DB2).
  // withAppReadTransaction would give one snapshot but refuses to run with no
  // context, which scripts and development rely on here.
  const [tasks, appointments, studentSignals, orientationItems, existing, recentMoodEntries] = await Promise.all([
    prisma.studentTask.findMany({
      where: {
        studentId,
        status: { in: ["open", "in_progress"] },
        dueAt: { not: null, lt: now },
      },
      select: { id: true, title: true, dueAt: true },
    }),
    prisma.appointment.findMany({
      where: {
        studentId,
        OR: [
          {
            status: "scheduled",
            endsAt: { lt: now },
          },
          {
            status: "missed",
          },
        ],
      },
      select: { id: true, title: true, startsAt: true, endsAt: true },
    }),
    prisma.student.findUnique({
      where: { id: studentId },
      select: {
        id: true,
        studentId: true,
        displayName: true,
        email: true,
        createdAt: true,
        // FS10: a scalar on this read, so the ready-for-approval alert costs
        // no query of its own (the dashboard pins count this sync's reads).
        orientationApprovedAt: true,
        // FS14: the lock rule needs the role too; a scalar, so no new query.
        role: true,
        progression: {
          select: { state: true },
        },
        conversations: {
          select: { updatedAt: true },
          orderBy: { updatedAt: "desc" },
          take: 1,
        },
        goals: {
          select: {
            id: true,
            level: true,
            content: true,
            status: true,
            sourceMessageId: true,
            createdAt: true,
            updatedAt: true,
            lastReviewedAt: true,
            confirmedAt: true,
          },
          orderBy: { updatedAt: "desc" },
        },
        goalResourceLinks: {
          select: {
            id: true,
            goalId: true,
            resourceType: true,
            resourceId: true,
            title: true,
            description: true,
            url: true,
            linkType: true,
            status: true,
            dueAt: true,
            notes: true,
            assignedById: true,
            createdAt: true,
            updatedAt: true,
          },
          orderBy: { createdAt: "asc" },
        },
        formSubmissions: {
          select: {
            id: true,
            formId: true,
            status: true,
            createdAt: true,
            updatedAt: true,
            reviewedAt: true,
            notes: true,
          },
          orderBy: { updatedAt: "desc" },
        },
        orientationProgress: {
          select: {
            itemId: true,
            completed: true,
            completedAt: true,
            verificationStatus: true,
          },
        },
        portfolioItems: {
          select: {
            id: true,
            title: true,
            type: true,
            createdAt: true,
            updatedAt: true,
          },
          orderBy: { updatedAt: "desc" },
        },
        resumeData: {
          select: { id: true },
        },
        publicCredentialPage: {
          select: {
            isPublic: true,
            updatedAt: true,
          },
        },
        spokesRecord: {
          select: {
            birthDate: true,
            // Phase 0A placement bridge: recorded employment (any provenance)
            // retires the placement queue item.
            placementApplicationId: true,
            unsubsidizedEmploymentAt: true,
          },
        },
        classEnrollments: {
          where: { status: "active" },
          select: { classId: true },
        },
        files: {
          select: { uploadedAt: true },
          orderBy: { uploadedAt: "desc" },
          take: 1,
        },
        appointments: {
          select: { updatedAt: true },
          orderBy: { updatedAt: "desc" },
          take: 1,
        },
        assignedTasks: {
          select: { updatedAt: true },
          orderBy: { updatedAt: "desc" },
          take: 1,
        },
        eventRegistrations: {
          select: {
            id: true,
            eventId: true,
            status: true,
            updatedAt: true,
            registeredAt: true,
          },
          orderBy: { updatedAt: "desc" },
        },
        applications: {
          select: {
            id: true,
            opportunityId: true,
            status: true,
            updatedAt: true,
            appliedAt: true,
            // Phase 0A placement bridge: verified accepted applications raise
            // the "Record employment outcome" queue item.
            verificationStatus: true,
            verifiedAt: true,
            opportunity: {
              select: { title: true, company: true },
            },
          },
          orderBy: { updatedAt: "desc" },
        },
        certifications: {
          select: {
            certType: true,
            status: true,
            startedAt: true,
            completedAt: true,
            // P1-4: drives the certification_unverified alert.
            verificationStatus: true,
            requirements: {
              select: {
                templateId: true,
                completed: true,
                completedAt: true,
                verifiedAt: true,
                verifiedBy: true,
                template: {
                  select: {
                    required: true,
                  },
                },
              },
            },
          },
        },
        _count: {
          select: {
            applications: true,
            eventRegistrations: true,
          },
        },
      },
    }),
    prisma.orientationItem.findMany({
      select: {
        id: true,
        label: true,
        required: true,
      },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.studentAlert.findMany({
      where: {
        studentId,
        status: { in: ["open", "snoozed", "dismissed"] },
        type: { in: [...SYNC_ALERT_TYPES] },
      },
      select: { id: true, alertKey: true, status: true, snoozedUntil: true },
    }),
    prisma.moodEntry.findMany({
      where: { studentId },
      orderBy: { extractedAt: "desc" },
      take: 3,
      select: { score: true, extractedAt: true },
    }),
  ]);

  // Check class requirement compliance (outside the transaction since it's read-only)
  const compliance = await checkStudentCompliance(studentId);

  // Phase 0A placement bridge pilot scope (SystemConfig, cached 60s).
  const placementBridgeScope = await getPlacementBridgeScope();

  return {
    tasks,
    appointments,
    studentSignals,
    orientationItems,
    existing,
    recentMoodEntries,
    compliance,
    placementBridgeScope,
  };
}
