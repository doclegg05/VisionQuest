/**
 * The permission table, part 1: records about one student (RH1).
 *
 * Each cell says what a real request gets TODAY, through the route that
 * serves it, read from the code on 2026-12-01. Where the route and row-level
 * security disagree, the cell follows the route (what a person actually gets)
 * and the disagreement is in `findings.ts` and `rls-divergence.ts`.
 *
 * Row order: read, create, update, delete, approve, export (see `row`).
 */
import { NOTHING, row, type RoleScopes } from "./vocabulary";

/**
 * Any signed-in account has `/api/files`, `/api/portfolio`, `/api/vision-board`
 * and `/api/resume` (withAuth), each keyed by `session.id`. So every role can
 * keep records on its own account, and nothing more, unless a staff route
 * below says otherwise.
 */
const OWN_ACCOUNT_ONLY = row("own", "own", "own", "own", "none", "none");

export const STUDENT_RECORD_TABLE = {
  /**
   * Goal, FileUpload, PortfolioItem, Certification, Progression, orientation
   * forms. Staff routes: /api/teacher/students/[id]/** (withTeacherAuth plus
   * assertStaffCanManageStudent), /api/files/download, /api/goal-resource-links,
   * /api/teacher/certifications, /api/teacher/outcomes/verify, /api/teacher/export.
   */
  studentWork: {
    student: OWN_ACCOUNT_ONLY,
    teacher: row("my-classes", "my-classes", "my-classes", "my-classes", "my-classes", "my-classes"),
    admin: row("all", "all", "all", "all", "all", "all"),
    // withTeacherAuth refuses coordinators on every /api/teacher route, though
    // RLS would let them read their region (see findings).
    coordinator: OWN_ACCOUNT_ONLY,
    program_coordinator: OWN_ACCOUNT_ONLY,
    cdc: OWN_ACCOUNT_ONLY,
  },

  /**
   * Student row: name, sign-in, active flag, password reset, archive.
   * /api/settings/* (own), /api/teacher/classes/[id]/students POST (create in a
   * managed class), /api/teacher/students/[id]/status and /reset-password
   * (update), /archive (teacher delete), /api/admin/students/[id]/offboard
   * (admin delete with export).
   */
  studentAccount: {
    student: row("own", "none", "own", "none", "none", "none"),
    teacher: row("my-classes", "my-classes", "my-classes", "my-classes", "none", "none"),
    admin: row("all", "all", "all", "all", "none", "all"),
    coordinator: row("own", "none", "own", "none", "none", "none"),
    program_coordinator: row("own", "none", "own", "none", "none", "none"),
    cdc: row("own", "none", "own", "none", "none", "none"),
  },

  /**
   * The list of a student's Sage chats with title, message count and the
   * first 150 characters of the newest message: /api/chat/conversations
   * (own), and the conversation summaries in /api/teacher/students/[id] GET.
   */
  chatList: {
    student: row("own", "own", "none", "own", "none", "none"),
    teacher: row("my-classes", "own", "none", "own", "none", "none"),
    admin: row("all", "own", "none", "own", "none", "none"),
    coordinator: row("own", "own", "none", "own", "none", "none"),
    program_coordinator: row("own", "own", "none", "own", "none", "none"),
    // The sage.* registry entries leave cdc out of requiredRoles.
    cdc: NOTHING,
  },

  /**
   * The full messages of a chat: /api/chat/history (where studentId =
   * session.id) and /api/chat/send. No route returns another person's full
   * transcript, to any role.
   */
  chatTranscript: {
    student: row("own", "own", "none", "own", "none", "none"),
    teacher: row("own", "own", "none", "own", "none", "none"),
    admin: row("own", "own", "none", "own", "none", "none"),
    coordinator: row("own", "own", "none", "own", "none", "none"),
    program_coordinator: row("own", "own", "none", "own", "none", "none"),
    cdc: NOTHING,
  },

  /** MoodEntry: /api/mood (learning.mood, student only), /api/teacher/students/[id]/mood GET. */
  wellbeing: {
    student: row("own", "own", "none", "none", "none", "none"),
    teacher: row("my-classes", "none", "none", "none", "none", "none"),
    admin: row("all", "none", "none", "none", "none", "none"),
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },

  /** SageMemory: /api/student/memories (role student), /api/teacher/students/[id]/memories GET, PATCH, DELETE. */
  sageMemory: {
    student: row("own", "none", "none", "none", "none", "none"),
    teacher: row("my-classes", "none", "my-classes", "my-classes", "none", "none"),
    admin: row("all", "none", "all", "all", "none", "none"),
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },

  /**
   * CaseNote: /api/teacher/students/[id]/notes. A teacher reads and writes
   * notes on students in their classes, but edits or deletes only notes they
   * wrote (`existing.authorId !== session.id && session.role !== "admin"`).
   */
  caseNotes: {
    student: NOTHING,
    teacher: row("my-classes", "my-classes", "own", "own", "none", "none"),
    admin: row("all", "all", "all", "all", "none", "none"),
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },

  /**
   * StudentAlert, the follow-up queue: /api/teacher/intervention-queue,
   * /api/teacher/alerts/[id] PATCH. A student reads only their own alerts of
   * the allowlisted types (STUDENT_VISIBLE_ALERT_TYPES).
   */
  followUpQueue: {
    student: row("own", "none", "none", "none", "none", "none"),
    teacher: row("my-classes", "none", "my-classes", "none", "none", "none"),
    admin: row("all", "none", "all", "none", "none", "none"),
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },
} as const satisfies Record<
  | "studentWork"
  | "studentAccount"
  | "chatList"
  | "chatTranscript"
  | "wellbeing"
  | "sageMemory"
  | "caseNotes"
  | "followUpQueue",
  RoleScopes
>;
