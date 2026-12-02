/**
 * The permission table, part 1: a person's records (RH1).
 *
 * Each cell is what a real request gets TODAY through the routes, read from
 * the code on 2026-12-01. Where row-level security would allow more or less,
 * `rls-model.ts` records the database's answer and `findings.ts` explains the
 * gap. "self" is never implied: a cell that reaches the actor's own records
 * says so.
 *
 * Instructors reach a student's records through /api/teacher/students/[id]/**
 * and siblings (withTeacherAuth plus assertStaffCanManageStudent). Their
 * `export` cells come from the student archive (/api/teacher/students/[id]/archive,
 * src/lib/student-archive.ts), which zips nearly the whole record, chats
 * included. Admins reach the same through every scope check and the
 * offboarding route.
 */
import { A, MC, MR, NONE, NOTHING, S, S_A, S_MC, type RoleRules } from "./vocabulary";

/** Any signed-in account keeps these on itself through withAuth routes keyed by session.id. */
const OWN_ONLY = { read: S, create: S, update: S, delete: S, approve: NONE, export: NONE } as const;

export const PEOPLE_TABLE = {
  /** Student row, profile fields: /api/settings/profile (own), /api/teacher/classes/[id]/students (create), /status. */
  studentAccount: {
    student: { read: S, create: NONE, update: S, delete: NONE, approve: NONE, export: NONE },
    teacher: { read: S_MC, create: MC, update: S_MC, delete: NONE, approve: NONE, export: MC },
    admin: { read: S_A, create: A, update: S_A, delete: NONE, approve: NONE, export: A },
    coordinator: { read: S, create: NONE, update: S, delete: NONE, approve: NONE, export: NONE },
    program_coordinator: { read: S, create: NONE, update: S, delete: NONE, approve: NONE, export: NONE },
    cdc: { read: S, create: NONE, update: S, delete: NONE, approve: NONE, export: NONE },
  },

  /**
   * Password, MFA secret, security answers, reset tokens. No route reads them
   * back. /api/settings/password is student-only; /api/settings/security-questions
   * refuses isStaffRole; /api/auth/mfa/* is withTeacherAuth (own);
   * /api/teacher/students/[id]/reset-password resets a managed student's password.
   */
  signInSecrets: {
    student: { read: NONE, create: S, update: S, delete: NONE, approve: NONE, export: NONE },
    teacher: { read: NONE, create: NONE, update: S_MC, delete: NONE, approve: NONE, export: NONE },
    admin: { read: NONE, create: NONE, update: S_A, delete: NONE, approve: NONE, export: NONE },
    coordinator: { read: NONE, create: S, update: S, delete: NONE, approve: NONE, export: NONE },
    program_coordinator: { read: NONE, create: S, update: S, delete: NONE, approve: NONE, export: NONE },
    cdc: { read: NONE, create: S, update: S, delete: NONE, approve: NONE, export: NONE },
  },

  /** Goals, progress, certificates, portfolio, vision board, tasks, events, career plans. */
  studentWork: {
    student: OWN_ONLY,
    teacher: { read: S_MC, create: S_MC, update: S_MC, delete: S_MC, approve: MC, export: MC },
    admin: { read: S_A, create: S_A, update: S_A, delete: S_A, approve: A, export: A },
    coordinator: OWN_ONLY,
    program_coordinator: OWN_ONLY,
    cdc: OWN_ONLY,
  },

  /**
   * Counts per student by name: goals set, goals met, orientation done, and
   * open alerts by urgency. /api/dashboard/* (own), teacher dashboard,
   * /api/coordinator/drilldown/classes/[classId], and Sage's
   * list_students_needing_attention for coordinators (admin client, names and
   * counts only; P24).
   */
  progressCounts: {
    student: { read: S, create: NONE, update: NONE, delete: NONE, approve: NONE, export: NONE },
    teacher: { read: MC, create: NONE, update: NONE, delete: NONE, approve: NONE, export: NONE },
    admin: { read: A, create: NONE, update: NONE, delete: NONE, approve: NONE, export: NONE },
    coordinator: { read: MR, create: NONE, update: NONE, delete: NONE, approve: NONE, export: NONE },
    program_coordinator: { read: A, create: NONE, update: NONE, delete: NONE, approve: NONE, export: NONE },
    cdc: NOTHING,
  },

  /** FileUpload: /api/files (own), /api/files/download (staff: assertStaffCanManageStudent). */
  studentFiles: {
    student: { read: S, create: S, update: NONE, delete: S, approve: NONE, export: NONE },
    teacher: { read: S_MC, create: S, update: NONE, delete: S, approve: NONE, export: MC },
    admin: { read: S_A, create: S, update: NONE, delete: S, approve: NONE, export: A },
    coordinator: { read: S, create: S, update: NONE, delete: S, approve: NONE, export: NONE },
    program_coordinator: { read: S, create: S, update: NONE, delete: S, approve: NONE, export: NONE },
    cdc: { read: S, create: S, update: NONE, delete: S, approve: NONE, export: NONE },
  },

  /**
   * Orientation forms, signatures, structured form answers, assignments,
   * consents. /api/forms/*, /api/student/forms/* (student), /api/teacher/forms/*,
   * /api/settings/consent (own). The intake packets, which coordinators can
   * download, are their own record type below.
   */
  formsAndSignatures: {
    student: { read: S, create: S, update: S, delete: NONE, approve: NONE, export: NONE },
    teacher: { read: MC, create: MC, update: MC, delete: MC, approve: MC, export: MC },
    admin: { read: A, create: A, update: A, delete: A, approve: A, export: A },
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },

  /**
   * The intake packet: the orientation-intake and student-intake submissions
   * and their signed PDF. /api/teacher/classes/export-packets admits teacher,
   * both coordinator roles and admin by its own role list and scopes by
   * listManagedStudentIds over active accounts (a limit): a regional
   * coordinator's region, a program coordinator's whole state. Students,
   * names and submissions come through the RLS client; only each newest
   * packet's file lookup goes through the admin client
   * (src/lib/teacher/cohort-packets.ts). The zip holds the PDFs, named by
   * first and last name, and MISSING_PACKETS.txt with the display name and
   * login ID of every in-scope student with no packet (finding P23). A student
   * opens their own through /api/forms; staff through files/download.
   */
  intakePacket: {
    student: { read: S, create: NONE, update: NONE, delete: NONE, approve: NONE, export: NONE },
    teacher: { read: MC, create: NONE, update: NONE, delete: NONE, approve: NONE, export: MC },
    admin: { read: A, create: NONE, update: NONE, delete: NONE, approve: NONE, export: A },
    coordinator: { read: NONE, create: NONE, update: NONE, delete: NONE, approve: NONE, export: MR },
    program_coordinator: { read: NONE, create: NONE, update: NONE, delete: NONE, approve: NONE, export: A },
    cdc: NOTHING,
  },

  /**
   * SPOKES intake record: demographics, referral, checklists, modules,
   * employment follow-up. /api/teacher/students/[id]/spokes/**. Unlinked
   * referrals (no student yet) are admin-only in /api/teacher/spokes/referrals.
   * No student route reads it.
   */
  spokesRecord: {
    student: NOTHING,
    teacher: { read: MC, create: MC, update: MC, delete: MC, approve: NONE, export: MC },
    admin: { read: A, create: A, update: A, delete: A, approve: NONE, export: A },
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },

  /**
   * Resume, cover letters, work profile, applications, saved and hidden jobs,
   * public credential page. /api/resume, /api/jobs/*, /api/applications,
   * /api/credentials/share (own; /api/work-profile is student-only).
   * Instructors see resume and applications on the student page.
   */
  jobSearch: {
    student: OWN_ONLY,
    teacher: { read: S_MC, create: S, update: S, delete: S, approve: NONE, export: MC },
    admin: { read: S_A, create: S, update: S, delete: S, approve: NONE, export: A },
    coordinator: OWN_ONLY,
    program_coordinator: OWN_ONLY,
    cdc: OWN_ONLY,
  },

  /**
   * A student shared with an employer: Connection, its events and the emails
   * sent. /api/connect/* (student), /api/teacher/connect/connections/** (scoped
   * by buildManagedStudentWhere).
   */
  connections: {
    student: { read: S, create: S, update: S, delete: NONE, approve: NONE, export: NONE },
    teacher: { read: MC, create: MC, update: MC, delete: NONE, approve: NONE, export: MC },
    admin: { read: A, create: A, update: A, delete: NONE, approve: NONE, export: A },
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },

  /**
   * Phone number, email and text settings, and in-app notifications.
   * /api/notifications/preferences and /api/notifications (own). The archive
   * carries a student's settings, phone number included.
   */
  contactSettings: {
    student: { read: S, create: S, update: S, delete: NONE, approve: NONE, export: NONE },
    teacher: { read: S, create: S, update: S, delete: NONE, approve: NONE, export: MC },
    admin: { read: S, create: S, update: S, delete: NONE, approve: NONE, export: A },
    coordinator: { read: S, create: S, update: S, delete: NONE, approve: NONE, export: NONE },
    program_coordinator: { read: S, create: S, update: S, delete: NONE, approve: NONE, export: NONE },
    cdc: { read: S, create: S, update: S, delete: NONE, approve: NONE, export: NONE },
  },

  /** Appointment: /api/appointments/book (student), /api/teacher/appointments/[id], /api/teacher/students/[id]/appointments. */
  appointments: {
    student: { read: S, create: S, update: NONE, delete: NONE, approve: NONE, export: NONE },
    teacher: { read: MC, create: MC, update: MC, delete: NONE, approve: NONE, export: MC },
    admin: { read: A, create: A, update: A, delete: NONE, approve: NONE, export: A },
    coordinator: NOTHING,
    program_coordinator: NOTHING,
    cdc: NOTHING,
  },

  /** An advisor's open times: /api/appointments/availability (withAuth), /api/teacher/availability (own). */
  advisorAvailability: {
    student: { read: A, create: NONE, update: NONE, delete: NONE, approve: NONE, export: NONE },
    teacher: { read: A, create: S, update: NONE, delete: S, approve: NONE, export: NONE },
    admin: { read: A, create: S, update: NONE, delete: S, approve: NONE, export: NONE },
    coordinator: { read: A, create: NONE, update: NONE, delete: NONE, approve: NONE, export: NONE },
    program_coordinator: { read: A, create: NONE, update: NONE, delete: NONE, approve: NONE, export: NONE },
    cdc: { read: A, create: NONE, update: NONE, delete: NONE, approve: NONE, export: NONE },
  },
} as const satisfies Record<
  | "studentAccount"
  | "signInSecrets"
  | "studentWork"
  | "progressCounts"
  | "studentFiles"
  | "formsAndSignatures"
  | "intakePacket"
  | "spokesRecord"
  | "jobSearch"
  | "connections"
  | "contactSettings"
  | "appointments"
  | "advisorAvailability",
  RoleRules
>;

