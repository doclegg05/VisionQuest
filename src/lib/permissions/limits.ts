/**
 * What the permission table does not say, kept beside it so the task that
 * moves routes onto `can()` (RH3) reads it, and the owner's page shows it
 * (RH1). Plain words, for docs/permissions/who-can-do-what.md.
 */

/** Rules today's code enforces that the table's cells do not model. */
export const TABLE_LIMITS: readonly string[] = [
  "A student sees only some kinds of follow-up alerts about themselves, not all of them.",
  "Every \"my classes\" rule also requires the record to belong to a student account. Staff accounts in a class are not reached that way.",
  "\"My classes\" counts a student's current, finished and withdrawn enrollments, but not archived ones. A class that is itself archived still counts.",
  "The shared demo instructor account is refused a few extra things: changing sign-in settings, sharing a public page, and sending messages.",
  "An instructor can create a class only as one of its instructors, and only in a region they are allowed to use.",
  "A new staff invite must name an active region when the role needs one. Only an administrator can make an invite link that works without an emailed code.",
  "A regional coordinator can place only instructors who have no region yet or are already in one of their regions.",
  "A job lead tied to one class can be changed only by that class's instructors. The database enforces this, not the routes.",
  "The form-answers spreadsheet is administrators only, even though instructors can download signed form packets for their classes.",
  "Downloading a student's archive needs a fresh log entry first. If the log entry cannot be written, the download is refused.",
  "The intake-packet download includes only students whose accounts are active.",
];

export interface NonRoleAccess {
  readonly what: string;
  readonly exposes: string;
  readonly guard: string;
}

/** Access that does not depend on a signed-in role. */
export const NON_ROLE_ACCESS: readonly NonRoleAccess[] = [
  {
    what: "A student's public credential page",
    exposes: "The credentials the student chose to share, with their name.",
    guard: "A link the student creates and can switch off. Anyone with the link can see it while it is on.",
  },
  {
    what: "An employer's page about a shared student",
    exposes: "The student's packet and resume, without contact details, and buttons to reply.",
    guard: "A secret link sent to that employer, which stops working when it expires or once the employer has answered.",
  },
  {
    what: "Checking that a document is real",
    exposes: "Whether a document VisionQuest issued is genuine. It shows nothing about the person.",
    guard: "A token in the QR code printed on the document.",
  },
  {
    what: "Accepting a staff invite",
    exposes: "The invited role and region.",
    guard: "A single-use link valid for 14 days, plus a 6-digit emailed code unless an administrator made a link-only invite.",
  },
  {
    what: "Making a staff account with the shared staff key",
    exposes:
      "Anyone who holds the instructor key can create an instructor account, and anyone who holds the administrator key an administrator account. The email is never checked, and the new account is signed in at once, before it has a second sign-in step. The record of the sign-up names the new account itself, so the only trace of who held the key is an internet address. With the administrator key and the exact email of an active instructor, it instead makes that instructor an administrator: the instructor's password is not needed, the instructor is signed out everywhere and is not told, and the record of it is written afterwards and may be missing.",
    guard:
      "Two secret keys, and three limits per 15 minutes: 5 tries from one internet address; 20 tries in total from everyone, right or wrong; and 5 uses of any one key, correct uses included. Because the 20 is shared, anyone with no account can close staff sign-up for everyone for 15 minutes.",
  },
  {
    what: "The public intake form",
    exposes: "Creates an applicant's records from what they type. It hands back no account and no session.",
    guard: "A limit on how often one internet address can send it.",
  },
  {
    what: "Signing in and getting back into an account",
    exposes: "Password sign-in, the forgotten-password and security-question resets, and Google sign-in.",
    guard: "The password, the security answers or the Google account, with limits on repeated tries.",
  },
  {
    what: "The health check",
    exposes: "Whether the app, the database and Sage are up. It shows nothing about any person.",
    guard: "Nothing: anyone can ask.",
  },
  {
    what: "Scheduled jobs (coaching messages, alerts, reminders, memory clean-up, job board updates)",
    exposes: "Whatever each job reads to do its work, across the program.",
    guard: "A secret token only the server's scheduler holds.",
  },
  {
    what: "The intake form webhook and incoming text messages",
    exposes: "New applicant details, and text replies from students.",
    guard: "A secret token for the intake form, and the text provider's signature on each text.",
  },
];

export interface AdminClientGroup {
  readonly what: string;
  readonly limits: string;
  readonly files: readonly string[];
}

/**
 * Code that reads or writes through the admin database client, which skips
 * row-level security. table.test.ts fails when a file under src/ uses
 * `prismaAdmin` and is not listed here.
 */
export const ADMIN_CLIENT_GROUPS: readonly AdminClientGroup[] = [
  {
    what: "Signing in, password reset, sign-in codes and session checks",
    limits: "Each reads only the account signing in, found by its own login.",
    files: [
      "app/api/auth/forgot-password/route.ts", "app/api/auth/google/callback/route.ts", "app/api/auth/login/route.ts",
      "app/api/auth/mfa/backup-codes/route.ts", "app/api/auth/mfa/challenge/route.ts", "app/api/auth/mfa/disable/route.ts",
      "app/api/auth/mfa/setup/route.ts", "app/api/auth/mfa/status/route.ts", "app/api/auth/mfa/verify/route.ts",
      "app/api/auth/reset-password/questions/route.ts", "app/api/auth/reset-password/route.ts", "lib/auth.ts", "lib/mfa.ts",
      "lib/password-change.ts", "lib/session-revocation.ts", "lib/rate-limit.ts",
    ],
  },
  {
    what: "Staff accounts, invites, region placement and promotion",
    limits: "The code checks who may invite or place whom, and in which region, first. The database does not check it again.",
    files: [
      "app/api/auth/register-teacher/route.ts", "app/api/staff-invites/accept/route.ts", "lib/staff-invites.ts",
      "lib/staff-invite-email.ts", "lib/staff-invite-list.ts", "lib/org-placement.ts", "lib/promote-staff-account.ts",
      "lib/region.ts", "lib/class-create.ts", "app/api/teacher/classes/route.ts",
    ],
  },
  {
    what: "An instructor resetting a student's password",
    limits: "Only after checking the student is in one of the instructor's classes.",
    files: ["app/api/teacher/students/[id]/reset-password/route.ts"],
  },
  {
    what: "Coordinator views: the follow-up list, signed form packets, form rollups",
    limits: "Each lookup is limited to a regional coordinator's own regions; a program coordinator's reaches the whole state.",
    files: ["lib/teacher/dashboard.ts", "lib/teacher/cohort-packets.ts", "lib/forms/region-rollup.ts", "lib/sage/agent/teacher-tools.ts"],
  },
  {
    what: "Offboarding a student",
    limits: "Administrators only.",
    files: ["app/api/admin/students/[id]/offboard/route.ts"],
  },
  {
    what: "Crisis alerts, alert recipients and notifications to staff",
    limits: "Finds the student's assigned instructors; sends a category, never chat text.",
    files: [
      "lib/chat/crisis-scan.ts", "lib/sage/crisis-detection.ts", "lib/staff-recipients.ts", "lib/notifications.ts",
      "lib/notification-channel-delivery.ts", "lib/advising.ts", "lib/advising-appointments.ts", "lib/advising-interventions.ts",
    ],
  },
  {
    what: "Scheduled and background work: coaching, daily briefing, memory, alert sweeps, nudges, wagers, job boards",
    limits: "Runs without a person signed in. Each job works on one student at a time or on program-wide data.",
    files: [
      "app/api/internal/coaching/daily/route.ts", "app/api/internal/memory/consolidate/route.ts",
      "app/api/internal/nudges/run/route.ts", "app/api/internal/sage/briefing/route.ts", "lib/sage/briefing.ts",
      "lib/sage/memory/jobs.ts", "lib/sage/panel-data.ts", "lib/sage/wager-diagnosis.ts", "lib/sage/wager-metrics.ts",
      "lib/sage/wagers.ts", "lib/sage/failed-extraction.ts", "lib/evidence-gap-detection.ts", "lib/goal-stale-detection.ts",
      "lib/grant-kpi-history.ts", "lib/jobs.ts", "lib/job-board/browse-scrape.ts", "lib/job-board/job-preferences.ts",
      "lib/job-board/scrape-engine.ts", "lib/job-board/scrape-runs.ts", "lib/nudges/admin-guard.ts",
      "lib/nudges/phone-verification.ts", "lib/nudges/replies.ts", "lib/nudges/schedule.ts", "lib/nudges/sms-policy.ts",
      "lib/dashboard/signals.ts", "lib/dashboard/student-cache.ts", "lib/chat-context-write-through.ts",
    ],
  },
  {
    what: "Employer sharing and public pages",
    limits: "Found by the secret link or the connection, never by a search.",
    files: [
      "lib/connect/connections.ts", "lib/connect/employer-actions-shared.ts", "lib/connect/employer-actions.ts",
      "lib/connect/employer-link.ts", "lib/connect/pipeline.ts", "app/connect/[token]/page.tsx",
      "app/credentials/[slug]/page.tsx", "app/api/verify/document/route.ts",
    ],
  },
  {
    what: "Intake of new applicants",
    limits: "Creates the applicant's own records from the intake form.",
    files: ["lib/intake/provision.ts", "lib/intake/pdf-stamped-packet.ts"],
  },
  {
    what: "AI settings, the AI safety report and the name hiding for cloud AI",
    limits: "Settings and reports are administrators only; name hiding reads one student's names for one request.",
    files: ["lib/system-config.ts", "lib/ai/safety-report.ts", "lib/ai/identity.ts"],
  },
  {
    what: "System plumbing: audit writes, permission tables, Sage confirm cards, webhooks, demo accounts, start-up checks",
    limits: "No person's records are read for a person.",
    files: [
      "lib/audit.ts", "lib/rbac.ts", "lib/sage/agent/confirmation-use.ts", "lib/webhooks.ts", "lib/demo/accounts.ts",
      "lib/demo/bootstrap.ts", "lib/demo/create-student.ts", "lib/demo/instructor-session.ts", "lib/boot-probes.ts",
      "lib/classroom.ts", "lib/rls-context.ts", "lib/db.ts", "app/api/health/route.ts",
      "lib/ops-status/collect.ts", "lib/ops-status/migrations.ts",
    ],
  },
];

/** Files that mention `prismaAdmin` only to test or describe it. */
export const ADMIN_CLIENT_NOT_CALL_SITES: readonly string[] = [
  "app/api/chat/send/__tests__/route-harness.ts",
  "lib/connect/__fixtures__/pipeline-fake-client.ts",
  "lib/query-counter.test-support.ts",
  "lib/db.admin-write-through.exemptions.json",
];

/** How each part of the table is proven, in words; render-doc.ts adds the numbers from coverage.ts. */
export const COVERAGE = {
  agreement:
    "Agreement tests run the same checks those routes call, with a fake database, and compare each answer with the table for every role. They run the real archive and packet downloads with storage, logging and the packet lookup faked, the real case-note change and removal, and the real staff-invite code.",
  database:
    "The database test checks the database's own rules against a written model of them kept in the code, table by table. It runs only in CI, on a test database. A separate test compares that model with this table and names a reason for every place they differ.",
  reading: "Every other cell was set by reading the routes.",
} as const;
