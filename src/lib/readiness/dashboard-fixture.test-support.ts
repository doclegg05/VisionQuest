/**
 * The fixture student the dashboard measurements share: M1 renders the
 * dashboard for this student (dashboard-query-count.test.tsx) and M2 polls it
 * (dashboard-idle-query-count.test.ts). One fixture, so the two numbers
 * describe the same student and cannot drift apart.
 *
 * The student's branches:
 * - signed in as a real student (not a demo account), session not revoked
 * - recovery questions set, so no redirect to /recovery-setup
 * - the current Sage notice acknowledged, so no redirect to /sage-notice
 * - goals exist and orientation is started but incomplete (3 of 8), so the
 *   page skips its welcome-routing reads (2 more queries on that branch)
 * - no SMS preference row, intake form on file, no saved Sage panel
 * - no mood entry today, so the mood check-in card renders
 */
import { createInitialState } from "@/lib/progression/engine";
import type { QueryFixtures } from "@/lib/query-counter.test-support";
import { SECURITY_QUESTIONS } from "@/lib/security-questions";
import { signToken } from "@/lib/session-token";

export const STUDENT_ID = "stu-readiness-001";
export const NOW = new Date("2026-11-10T15:00:00.000Z");
export const SESSION_COOKIE = "vq-session";

process.env.JWT_SECRET = "readiness-query-count-jwt-secret-for-tests-only";
/** A session token for the fixture student, signed with the test-only secret above. */
export const sessionToken = signToken(STUDENT_ID, "student", 0);

const progressionState = JSON.stringify(createInitialState());

const taskRow = {
  id: "task-1", studentId: STUDENT_ID, createdById: "tch-1", appointmentId: null,
  title: "Finish your resume", description: null, status: "open", priority: "normal",
  dueAt: null, completedAt: null, createdAt: NOW, updatedAt: NOW,
};

/** What each Prisma call on the dashboard path returns for the fixture student. */
export const DASHBOARD_FIXTURES: QueryFixtures = {
  // Session (admin client).
  "admin:sageConfirmationUse.findUnique": null,
  "admin:student.findUnique": {
    id: STUDENT_ID, studentId: "readiness-student", displayName: "Riley Fixture",
    role: "student", sessionVersion: 0, isActive: true, demoAccount: null,
  },
  // Layout and page.
  "goal.count": 2,
  "progression.findUnique": { state: progressionState },
  "orientationProgress.count": 3,
  "securityQuestionAnswer.findMany": SECURITY_QUESTIONS.map((question) => ({ questionKey: question.key })),
  // The Sage notice is acknowledged, so no redirect to /sage-notice (H6).
  "consentRecord.findFirst": { id: "consent-notice" },
  "notificationPreference.findUnique": null,
  "formSubmission.count": 1,
  // Readiness.
  "orientationItem.count": 8,
  "goal.findFirst": null,
  // The same two planning goals "goal.count" answers with, as rows: the
  // dashboard reads its goal counts from one read of them (goal-facts.ts).
  "goal.findMany": [
    { level: "monthly", status: "active", sourceMessageId: null, confirmedAt: NOW },
    { level: "weekly", status: "completed", sourceMessageId: null, confirmedAt: NOW },
  ],
  "certification.count": 0,
  "portfolioItem.count": 1,
  "resumeData.findUnique": { id: "resume-1" },
  "publicCredentialPage.findUnique": null,
  // Overview, activity, tasks.
  "certification.findMany": [{
    id: "cert-1", studentId: STUDENT_ID, certType: "ready-to-work", status: "in_progress",
    verificationStatus: null,
    requirements: [{ id: "req-1", templateId: "tpl-1", completed: true, verifiedBy: null }],
  }],
  "certTemplate.findMany": [{ id: "tpl-1", certType: "ready-to-work", required: true, needsFile: false, needsVerify: true }],
  "studentClassEnrollment.findFirst": { class: { requirements: [{ status: "required" }] } },
  "application.count": 1,
  "formSubmission.findFirst": { status: "approved" },
  "studentTask.findMany": [taskRow],
  "studentTask.count": 1,
  // Support and next step.
  "careerDiscovery.findUnique": { status: "complete" },
  "message.count": 6,
  "studentSavedJob.count": 1,
  "studentAlert.count": 1,
  // The same one visible alert, as the dashboard's single alert read returns it.
  "studentAlert.findMany": [{ type: "overdue_task" }],
  "appointment.findFirst": { id: "appt-1", title: "Advising check-in", startsAt: NOW, locationLabel: "Room 2" },
  "orientationItem.findMany": [{ id: "item-1", label: "Sign the attendance policy" }],
  "sagePanel.findFirst": null,
  "moodEntry.findFirst": null,
};
