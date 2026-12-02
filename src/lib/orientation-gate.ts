/**
 * FS10: orientation unlocks everything else.
 *
 * A student whose orientation an instructor has not approved may use only
 * Orientation, the welcome tour, Help and Settings, plus the few API routes
 * those pages and the page frame call. Everything else is closed.
 *
 * The API gate works by declaration. A route is open to a locked student only
 * when it says so: `withAuth(handler, OPEN_DURING_ORIENTATION)`, or a registry
 * tool with `openDuringOrientation: true`. Every other route is closed, so a
 * route added tomorrow is closed until someone opens it on purpose.
 * `orientation-gate.routes.test.ts` walks `src/app/api` and fails when the
 * declared routes and the list below disagree, or when a route reads the
 * session by hand.
 *
 * The page gate is `requireOrientationApproval()` (orientation-gate-guard.ts),
 * the first awaited statement in every closed student page.
 *
 * This file imports nothing that touches the database: the wrappers, the
 * client and the tests all read it.
 */
import { shouldLeaveWelcome, type WelcomeRoutingFacts } from "./progression/welcome-routing";

/** The `code` on the 403 a closed route answers a locked student with. */
export const ORIENTATION_APPROVAL_REQUIRED_CODE = "ORIENTATION_APPROVAL_REQUIRED";

/** The words on that 403. A screen that shows the error shows these. */
export const ORIENTATION_APPROVAL_REQUIRED_MESSAGE =
  "This part opens after your instructor approves your orientation.";

/** Under the locked menu, on the phone's More sheet and the sidebar: why the app is so small. */
export const LOCKED_MENU_NOTE = "More pages open after your instructor approves your orientation.";

/** The Orientation page's intro while locked. */
export const LOCKED_ORIENTATION_INTRO = "Finish these steps. Then your instructor checks them, and the rest of VisionQuest opens.";

export const ORIENTATION_PATH = "/orientation";
export const WELCOME_PATH = "/welcome";

/** The student pages a locked student may open. Every other page calls the guard first. */
export const OPEN_STUDENT_PAGES: readonly string[] = [ORIENTATION_PATH, WELCOME_PATH, "/help", "/settings"];

/**
 * Every API route open to a locked student, as "<METHOD> <route pattern>".
 * Only the methods the open pages and the page frame call.
 */
export const OPEN_DURING_ORIENTATION_ROUTES: readonly string[] = [
  // Orientation: the checklist, the wizard, its forms, uploads and profile step.
  "GET /api/orientation",
  "POST /api/orientation",
  "POST /api/orientation/welcome-video",
  "POST /api/forms/sign",
  "GET /api/forms/status",
  "POST /api/forms/upload",
  "GET /api/forms/download",
  "GET /api/settings/profile",
  "POST /api/settings/profile",
  // Settings. Ending the session (DELETE /api/auth/session) reads no session
  // and is open to everyone, so it is not declared here.
  "GET /api/auth/session",
  "GET /api/notifications/preferences",
  "PUT /api/notifications/preferences",
  "POST /api/notifications/preferences/verify-phone",
  "POST /api/notifications/preferences/verify-phone/confirm",
  "GET /api/settings/security-questions",
  "POST /api/settings/security-questions",
  "GET /api/settings/consent",
  "POST /api/settings/consent",
  "POST /api/settings/password",
  "GET /api/work-profile",
  "PUT /api/work-profile",
  // The page before the app. Without it no new student gets past the notice.
  "POST /api/sage-notice",
  // The tour.
  "POST /api/welcome/complete",
  // The page frame, on every page: progression and the daily check-in,
  // notifications (registry tools), marking one read, and the stream.
  "GET /api/progression",
  "POST /api/progression/checkin",
  "GET /api/notifications",
  "POST /api/notifications",
  "GET /api/notifications/stream",
];

/**
 * The in-app notification the approve route sends the student once the
 * approval is finished. The bell links it to home, and the page frame refreshes
 * when it arrives, so the menu opens without a reload.
 */
export const ORIENTATION_APPROVED_NOTIFICATION = {
  type: "orientation_approved",
  title: "Your instructor approved your orientation. The rest of VisionQuest is open.",
  href: "/dashboard",
} as const;

/** The option a route passes to `withAuth` to stay open to a locked student. */
export const OPEN_DURING_ORIENTATION = { openDuringOrientation: true } as const;

export interface OrientationGateOptions {
  openDuringOrientation?: true;
}

/** The two session facts the gate reads. */
export interface OrientationGateSession {
  role: string;
  /** Undefined (a session built by hand) means not approved. */
  orientationApproved?: boolean;
}

/**
 * The roles never held by the lock: staff, coordinators and cdc. Fail closed:
 * any other role, an unknown one included, is locked until its orientation is
 * approved. The database treats an unrecognised role as a student, so the
 * gate does too.
 */
export const NEVER_LOCKED_ROLES: ReadonlySet<string> = new Set([
  "teacher",
  "admin",
  "coordinator",
  "program_coordinator",
  "cdc",
]);

/** Whether this session is held to the open pages and routes. */
export function isOrientationLocked(session: OrientationGateSession): boolean {
  return !NEVER_LOCKED_ROLES.has(session.role) && session.orientationApproved !== true;
}

/**
 * The same rule for a Student row, for code that runs with no session (the
 * alert sync, scheduled senders): locked unless the role is never locked or
 * the approval mirror is set.
 */
export function isStudentRowLocked(row: { role: string; orientationApprovedAt: Date | null }): boolean {
  return isOrientationLocked({ role: row.role, orientationApproved: row.orientationApprovedAt != null });
}

/**
 * Where a locked student belongs: the welcome tour until it is done or no
 * longer applies, then Orientation. Never `/dashboard`.
 */
export function lockedStudentHome(facts: WelcomeRoutingFacts): typeof ORIENTATION_PATH | typeof WELCOME_PATH {
  return shouldLeaveWelcome(facts) ? ORIENTATION_PATH : WELCOME_PATH;
}

/**
 * Where `/welcome` sends a student instead of showing the tour, or null to
 * show it. A locked student who is past the tour goes to Orientation, never
 * to `/dashboard`, so the two pages cannot send a locked student in a circle.
 */
export function welcomePageExit(facts: WelcomeRoutingFacts, locked: boolean): string | null {
  if (!shouldLeaveWelcome(facts)) return null;
  return locked ? lockedStudentHome(facts) : "/dashboard";
}
