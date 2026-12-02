/**
 * The permission table, part 3: classes, regions, program settings and staff
 * records (RH1). Same rules as part 1 (table-people.ts).
 */
import {
  A,
  CBM,
  E,
  MC,
  MR,
  NONE,
  NOTHING,
  P,
  type ActionRules,
  type Cell,
  type InvitedRole,
  type RoleRules,
} from "./vocabulary";

const READ_ALL: ActionRules = { read: A, create: NONE, update: NONE, delete: NONE, approve: NONE, export: NONE };
const READ_PUBLISHED: ActionRules = { read: P, create: NONE, update: NONE, delete: NONE, approve: NONE, export: NONE };
const ALL_WRITES: ActionRules = { read: A, create: A, update: A, delete: A, approve: NONE, export: NONE };

function invite(reach: "my-region" | "all", roles: readonly InvitedRole[]): Cell {
  return [{ kind: "invite", reach, roles }];
}

export const PROGRAM_TABLE = {
  /**
   * Employers, their contacts and job leads: /api/teacher/connect/employers,
   * /leads (withTeacherAuth, no class scope). No route deletes them.
   */
  employers: {
    student: NOTHING,
    teacher: { read: A, create: A, update: A, delete: NONE, approve: NONE, export: NONE },
    admin: { read: A, create: A, update: A, delete: NONE, approve: NONE, export: NONE },
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },

  /**
   * SpokesClass, enrollments, instructor links, class requirements.
   * /api/class/* (enrolled), /api/teacher/classes/** (assertStaffCanManageClass),
   * /api/coordinator/drilldown/** and /api/teacher/classes/export-packets
   * (coordinators, region-scoped). A teacher creates a class only as one of its
   * instructors. No route deletes a class; archiving is an update.
   */
  classRoster: {
    student: { read: E, create: NONE, update: NONE, delete: NONE, approve: NONE, export: NONE },
    teacher: { read: MC, create: CBM, update: MC, delete: NONE, approve: NONE, export: MC },
    admin: { read: A, create: A, update: A, delete: NONE, approve: NONE, export: A },
    coordinator: { read: MR, create: NONE, update: NONE, delete: NONE, approve: NONE, export: MR },
    program_coordinator: { read: A, create: NONE, update: NONE, delete: NONE, approve: NONE, export: A },
    cdc: NOTHING,
  },

  /** A class's job-board settings and scraped listings: /api/jobs (enrolled), /api/teacher/jobs/**. */
  classJobBoard: {
    student: { read: E, create: NONE, update: NONE, delete: NONE, approve: NONE, export: NONE },
    teacher: { read: MC, create: NONE, update: MC, delete: NONE, approve: NONE, export: NONE },
    admin: { read: A, create: NONE, update: A, delete: NONE, approve: NONE, export: NONE },
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },

  /**
   * Which coordinators and instructors belong to which region:
   * /api/admin/regions/** (withAdminAuth), /api/admin/org-placement (whole
   * state only), /region-instructors (whole state, or a coordinator for their
   * own regions; src/lib/org-placement.ts, admin client).
   */
  regionAssignments: {
    student: NOTHING,
    teacher: NOTHING,
    admin: { read: A, create: A, update: NONE, delete: A, approve: NONE, export: NONE },
    coordinator: { read: NONE, create: MR, update: NONE, delete: MR, approve: NONE, export: NONE },
    program_coordinator: { read: A, create: A, update: NONE, delete: A, approve: NONE, export: NONE },
    cdc: NOTHING,
  },

  /** Region rollups and monthly reports: /api/coordinator/** (withCoordinatorAuth plus coordinatorHasRegion). */
  regionReports: {
    student: NOTHING,
    teacher: NOTHING,
    admin: { read: A, create: NONE, update: NONE, delete: NONE, approve: NONE, export: A },
    coordinator: { read: MR, create: NONE, update: NONE, delete: NONE, approve: NONE, export: MR },
    program_coordinator: { read: A, create: NONE, update: NONE, delete: NONE, approve: NONE, export: A },
    cdc: NOTHING,
  },

  /**
   * GrantGoal and GrantKpiSnapshot. /api/coordinator/grant-goals reads and
   * writes through the row-level-security client and both tables are
   * admin-only there, so only admins get an answer (finding P2).
   */
  grantGoals: {
    student: NOTHING,
    teacher: NOTHING,
    admin: { read: A, create: A, update: A, delete: A, approve: NONE, export: NONE },
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },

  /** ProgramDocument with audience TEACHER, through /api/documents (unfiltered only for isStaffRole). */
  staffGuides: {
    student: NOTHING,
    teacher: READ_ALL,
    admin: READ_ALL,
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },

  /**
   * ProgramDocument with audience BOTH, learning-platform links and Help.
   * /api/documents, /api/lms (withAuth); /api/teacher/lms (a teacher changes
   * or removes only links they created).
   */
  studentResources: {
    student: READ_ALL,
    teacher: { read: A, create: A, update: CBM, delete: CBM, approve: NONE, export: NONE },
    admin: ALL_WRITES,
    coordinator: READ_ALL,
    program_coordinator: READ_ALL,
    cdc: READ_ALL,
  },

  /**
   * Career events, pathways, job openings, Sage snippets, form templates, and
   * which documents Sage reads. Instructors change them from Program Setup
   * (withTeacherAuth, no class scope). Everyone else sees only the ones in use.
   */
  programSetup: {
    student: READ_PUBLISHED,
    teacher: ALL_WRITES,
    admin: ALL_WRITES,
    coordinator: READ_PUBLISHED,
    program_coordinator: READ_PUBLISHED,
    cdc: READ_PUBLISHED,
  },

  /**
   * Orientation steps, SPOKES checklist and module lists, certificate
   * templates. The teacher routes admit instructors but RLS lets only admin
   * write these tables, so an instructor's change fails (finding P3).
   */
  curriculumTemplates: {
    student: READ_ALL,
    teacher: READ_ALL,
    admin: ALL_WRITES,
    coordinator: READ_ALL,
    program_coordinator: READ_ALL,
    cdc: READ_ALL,
  },

  /** SystemConfig: /api/admin/ai-config, /api/admin/ai-provider (withAdminAuth). */
  aiSettings: {
    student: NOTHING,
    teacher: NOTHING,
    admin: ALL_WRITES,
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },

  /** AuditLog: /api/teacher/audit (withAdminAuth). */
  auditLog: {
    student: NOTHING,
    teacher: NOTHING,
    admin: READ_ALL,
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },

  /**
   * StaffInvite: /api/staff-invites (assertInviterRole, then assertMayInvite =
   * canInviteRole plus coordinatorHasRegion for invites that need a region),
   * through the admin client. Revoking runs the same check as creating.
   */
  staffInvites: {
    student: NOTHING,
    teacher: NOTHING,
    admin: {
      read: A,
      create: invite("all", ["program_coordinator", "coordinator", "teacher"]),
      update: NONE,
      delete: invite("all", ["program_coordinator", "coordinator", "teacher"]),
      approve: NONE,
      export: NONE,
    },
    coordinator: {
      read: CBM,
      create: invite("my-region", ["teacher"]),
      update: NONE,
      delete: invite("my-region", ["teacher"]),
      approve: NONE,
      export: NONE,
    },
    program_coordinator: {
      read: A,
      create: invite("all", ["coordinator", "teacher"]),
      update: NONE,
      delete: invite("all", ["coordinator", "teacher"]),
      approve: NONE,
      export: NONE,
    },
    cdc: NOTHING,
  },

  /**
   * BackgroundJob: queued work, including notification deliveries whose
   * payload holds the recipient's email address or phone, the subject and the
   * message text (src/lib/notification-channel-delivery.ts). Only the server
   * reads it; RLS is admin-only and no route serves it.
   *
   * These cells say who may READ a queued message. They do not gate code that
   * enqueues one: sending a notification is the job of the feature that sends
   * it, and nothing should ever block a send on this record type.
   */
  messageQueue: {
    student: NOTHING,
    teacher: NOTHING,
    admin: NOTHING,
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },
} as const satisfies Record<
  | "messageQueue"
  | "employers"
  | "classRoster"
  | "classJobBoard"
  | "regionAssignments"
  | "regionReports"
  | "grantGoals"
  | "staffGuides"
  | "studentResources"
  | "programSetup"
  | "curriculumTemplates"
  | "aiSettings"
  | "auditLog"
  | "staffInvites",
  RoleRules
>;
