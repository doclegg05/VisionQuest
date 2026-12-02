/**
 * The permission table, part 2: chats with Sage, what Sage derives from them,
 * and the staff's own notes and alerts about a student (RH1). Same rules as
 * part 1 (table-people.ts).
 */
import {
  A,
  MC,
  NONE,
  NOTHING,
  S,
  S_A,
  S_MC,
  WROTE_IT_AND_MY_CLASSES,
  type RoleRules,
} from "./vocabulary";

const OWN_CHATS = { read: S, create: S, update: NONE, delete: S, approve: NONE, export: NONE } as const;

export const CONVERSATION_TABLE = {
  /**
   * Chat titles, message counts and the first 150 characters of the newest
   * message: /api/chat/conversations (own) and the summaries in
   * /api/teacher/students/[id]. The sage.* registry entries leave cdc out.
   */
  chatList: {
    student: OWN_CHATS,
    teacher: { read: S_MC, create: S, update: NONE, delete: S, approve: NONE, export: MC },
    admin: { read: S_A, create: S, update: NONE, delete: S, approve: NONE, export: A },
    coordinator: OWN_CHATS,
    program_coordinator: OWN_CHATS,
    cdc: NOTHING,
  },

  /**
   * The full messages of a chat. Own: /api/chat/history, /api/chat/send.
   * A student's, for staff: the student archive zips every chat (up to 20,000
   * messages each), and /api/teacher/failed-extractions/[id]?include=payload
   * shows up to 8,000 characters of the conversation an extraction read.
   */
  chatTranscript: {
    student: OWN_CHATS,
    teacher: { read: S_MC, create: S, update: NONE, delete: S, approve: NONE, export: MC },
    admin: { read: S_A, create: S, update: NONE, delete: S, approve: NONE, export: A },
    coordinator: OWN_CHATS,
    program_coordinator: OWN_CHATS,
    cdc: NOTHING,
  },

  /** MoodEntry: /api/mood (learning.mood, student only), /api/teacher/students/[id]/mood, the archive. */
  wellbeing: {
    student: { read: S, create: S, update: NONE, delete: NONE, approve: NONE, export: NONE },
    teacher: { read: MC, create: NONE, update: NONE, delete: NONE, approve: NONE, export: MC },
    admin: { read: A, create: NONE, update: NONE, delete: NONE, approve: NONE, export: A },
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },

  /** SageMemory: /api/student/memories (student), /api/teacher/students/[id]/memories. Not in the archive. */
  sageMemory: {
    student: { read: S, create: NONE, update: NONE, delete: NONE, approve: NONE, export: NONE },
    teacher: { read: MC, create: NONE, update: MC, delete: MC, approve: NONE, export: NONE },
    admin: { read: A, create: NONE, update: A, delete: A, approve: NONE, export: NONE },
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },

  /**
   * Sage's notes about a student (SageInsight), daily panels, its action
   * ledger (SageOperation) and model-call usage (LlmCallLog). /api/sage/insights,
   * /api/sage/panel/*, /api/teacher/students/[id]/sage-operations and /usage.
   */
  sageSuggestions: {
    student: { read: S, create: NONE, update: S, delete: NONE, approve: NONE, export: NONE },
    teacher: { read: MC, create: MC, update: MC, delete: MC, approve: NONE, export: MC },
    admin: { read: A, create: A, update: A, delete: A, approve: NONE, export: A },
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },

  /** FailedExtraction ("AI Review"): /api/teacher/failed-extractions/**. Its payload is chat text. */
  failedExtractions: {
    student: NOTHING,
    teacher: { read: MC, create: NONE, update: MC, delete: NONE, approve: NONE, export: MC },
    admin: { read: A, create: NONE, update: A, delete: NONE, approve: NONE, export: A },
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },

  /**
   * CaseNote: /api/teacher/students/[id]/notes. Every action first passes
   * assertStaffCanManageStudent; editing or deleting also needs the actor to
   * be the author (`existing.authorId !== session.id && session.role !== "admin"`).
   */
  caseNotes: {
    student: NOTHING,
    teacher: {
      read: MC,
      create: MC,
      update: [WROTE_IT_AND_MY_CLASSES],
      delete: [WROTE_IT_AND_MY_CLASSES],
      approve: NONE,
      export: MC,
    },
    admin: { read: A, create: A, update: A, delete: A, approve: NONE, export: A },
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },

  /**
   * StudentAlert, the follow-up list: /api/teacher/intervention-queue,
   * /api/teacher/alerts/[id]. A student reads only the student-visible types
   * (a limit, see limits.ts).
   */
  followUpQueue: {
    student: { read: S, create: NONE, update: NONE, delete: NONE, approve: NONE, export: NONE },
    teacher: { read: MC, create: NONE, update: MC, delete: NONE, approve: NONE, export: MC },
    admin: { read: A, create: NONE, update: A, delete: NONE, approve: NONE, export: A },
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },
} as const satisfies Record<
  | "chatList"
  | "chatTranscript"
  | "wellbeing"
  | "sageMemory"
  | "sageSuggestions"
  | "failedExtractions"
  | "caseNotes"
  | "followUpQueue",
  RoleRules
>;
