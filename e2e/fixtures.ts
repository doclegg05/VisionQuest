/**
 * Shared E2E fixture constants — the single source of truth for the marker
 * users/class that scripts/seed-e2e-users.ts creates and the authenticated
 * specs (a11y-authenticated, student-journey, teacher-loop) log in as.
 *
 * Marker conventions: e2e-* logins, *@test.local emails, "E2E " label
 * prefixes — everything is removable with
 * `npx tsx scripts/seed-e2e-users.ts --clean`.
 *
 * These are test fixtures on e2e databases, not real credentials.
 */

export interface E2eUserFixture {
  login: string;
  email: string;
  displayName: string;
  password: string;
}

/** Staff account (Student row with role "teacher"). */
export const E2E_TEACHER: E2eUserFixture = {
  login: "e2e-a11y-teacher",
  email: "e2e-teacher@test.local",
  displayName: "E2E A11y Teacher",
  password: "E2e-a11y-teach-1!",
};

/**
 * "Established" student: enrolled, every orientation item complete and the
 * orientation approved (FS10), and one confirmed big goal with no pathway, so
 * authenticated pages render real content and the intervention queue includes
 * them for a deliberate reason (an unmatched goal). The seed asserts all three.
 */
export const E2E_STUDENT: E2eUserFixture = {
  login: "e2e-a11y-student",
  email: "e2e-student@test.local",
  displayName: "E2E A11y Student",
  password: "E2e-a11y-stud-1!",
};

/**
 * "Day-1" student: enrolled but with NO goals, conversations, progression,
 * or orientation progress — the seed resets them every run so /welcome
 * always renders for them.
 */
export const E2E_JOURNEY_STUDENT: E2eUserFixture = {
  login: "e2e-journey-student",
  email: "e2e-journey-student@test.local",
  displayName: "E2E Journey Student",
  password: "E2e-journey-stud-1!",
};

/**
 * "Waiting" student: finished every orientation step they can, with one step
 * sent for the instructor's check, so orientation is not approved and they are
 * locked (FS10). The teacher loop's verification surface ("Student says done",
 * Confirm, Send back) and the queue's orientation signal come from them. The
 * seed asserts the pending step and the missing approval.
 */
export const E2E_WAITING_STUDENT: E2eUserFixture = {
  login: "e2e-waiting-student",
  email: "e2e-waiting-student@test.local",
  displayName: "E2E Waiting Student",
  password: "E2e-waiting-stud-1!",
};

export const E2E_CLASS = {
  code: "e2e-a11y-class",
  name: "E2E A11y Class",
} as const;
