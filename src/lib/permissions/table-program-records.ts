/**
 * The permission table, part 2: classes, regions, program settings and staff
 * records (RH1). Same rules as part 1: each cell is what a real request gets
 * today, and disagreements with row-level security are in `findings.ts` and
 * `rls-divergence.ts`.
 *
 * Row order: read, create, update, delete, approve, export (see `row`).
 */
import { NOTHING, row, type RoleScopes } from "./vocabulary";

const READ_ONLY_ALL = row("all", "none", "none", "none", "none", "none");
const ALL_WRITES = row("all", "all", "all", "all", "none", "none");

export const PROGRAM_RECORD_TABLE = {
  /**
   * SpokesClass and StudentClassEnrollment, with each student's orientation
   * and goal counts. /api/class/progress (own class), /api/teacher/classes/**
   * (assertStaffCanManageClass), /api/coordinator/drilldown/** (region).
   * A teacher creates a class only with themselves as an instructor
   * (`!seesWholeState(role) && !instructorIds.includes(session.id)`).
   * No route deletes a class; archiving is an update.
   */
  classRoster: {
    student: row("own", "none", "none", "none", "none", "none"),
    teacher: row("my-classes", "own", "my-classes", "none", "none", "my-classes"),
    admin: row("all", "all", "all", "none", "none", "all"),
    coordinator: row("my-region", "none", "none", "none", "none", "none"),
    program_coordinator: row("all", "none", "none", "none", "none", "none"),
    cdc: NOTHING,
  },

  /**
   * Regional rollups, instructor numbers and monthly reports:
   * /api/coordinator/rollup, /regions, /drilldown, /forms, /reports/monthly
   * (withCoordinatorAuth plus coordinatorHasRegion).
   */
  regionReports: {
    student: NOTHING,
    teacher: NOTHING,
    admin: row("all", "none", "none", "none", "none", "all"),
    coordinator: row("my-region", "none", "none", "none", "none", "my-region"),
    program_coordinator: row("all", "none", "none", "none", "none", "all"),
    cdc: NOTHING,
  },

  /**
   * GrantGoal: /api/coordinator/grant-goals. The route reads and writes through
   * the row-level-security client, and GrantGoal's only policy is admin-only,
   * so a coordinator's read returns an empty list and a write fails.
   */
  grantGoals: {
    student: NOTHING,
    teacher: NOTHING,
    admin: row("all", "all", "all", "all", "none", "none"),
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },

  /**
   * ProgramDocument with audience TEACHER, through /api/documents. That route
   * drops the audience filter only for `isStaffRole` (teacher, admin), so a
   * coordinator is shown student documents only. No route creates or deletes
   * a program document.
   */
  staffGuides: {
    student: NOTHING,
    teacher: READ_ONLY_ALL,
    admin: READ_ONLY_ALL,
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },

  /**
   * ProgramDocument with audience BOTH, learning-platform links (LmsLink) and
   * Help, through /api/documents and /api/lms (withAuth). A teacher adds links
   * and changes or removes only links they created; an admin changes any.
   */
  studentResources: {
    student: READ_ONLY_ALL,
    teacher: row("all", "all", "own", "own", "none", "none"),
    admin: row("all", "all", "all", "all", "none", "none"),
    coordinator: READ_ONLY_ALL,
    program_coordinator: READ_ONLY_ALL,
    cdc: READ_ONLY_ALL,
  },

  /**
   * Program-wide settings an instructor can change from Program Setup:
   * career events, career pathways, job opportunities, Sage snippets, form
   * templates and which documents Sage reads. withTeacherAuth with no class
   * scope, and RLS allows teachers to write these tables.
   */
  programSetup: {
    student: READ_ONLY_ALL,
    teacher: ALL_WRITES,
    admin: ALL_WRITES,
    coordinator: READ_ONLY_ALL,
    program_coordinator: READ_ONLY_ALL,
    cdc: READ_ONLY_ALL,
  },

  /**
   * OrientationItem, SpokesChecklistTemplate, SpokesModuleTemplate. The
   * /api/teacher/orientation and /api/teacher/spokes/config routes admit
   * teachers, but RLS lets only admin write these tables, so a teacher's
   * change fails.
   */
  curriculumTemplates: {
    student: READ_ONLY_ALL,
    teacher: READ_ONLY_ALL,
    admin: ALL_WRITES,
    coordinator: READ_ONLY_ALL,
    program_coordinator: READ_ONLY_ALL,
    cdc: READ_ONLY_ALL,
  },

  /** SystemConfig AI keys and provider: /api/admin/ai-config, /api/admin/ai-provider (withAdminAuth). */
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
    admin: row("all", "none", "none", "none", "none", "none"),
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },

  /**
   * StaffInvite: /api/staff-invites (assertInviterRole, canInviteRole,
   * coordinatorHasRegion), written through prismaAdmin. A regional
   * coordinator lists only invites they sent and invites instructors to their
   * own regions; a program coordinator invites anyone but another program
   * coordinator.
   */
  staffInvites: {
    student: NOTHING,
    teacher: NOTHING,
    admin: row("all", "all", "none", "all", "none", "none"),
    coordinator: row("own", "my-region", "none", "my-region", "none", "none"),
    program_coordinator: row("all", "all", "none", "all", "none", "none"),
    cdc: NOTHING,
  },
} as const satisfies Record<
  | "classRoster"
  | "regionReports"
  | "grantGoals"
  | "staffGuides"
  | "studentResources"
  | "programSetup"
  | "curriculumTemplates"
  | "aiSettings"
  | "auditLog"
  | "staffInvites",
  RoleScopes
>;
