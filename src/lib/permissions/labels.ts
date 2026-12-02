/**
 * Plain words for the permission table, used to generate
 * docs/permissions/who-can-do-what.md. Keyed by the table's own unions, so a
 * new role, record type, action or scope without a label fails `tsc`.
 */
import type { Action, RecordType, Role, Scope } from "./vocabulary";

/** Column order on the page. */
export const ROLE_COLUMNS: readonly Role[] = [
  "student",
  "teacher",
  "coordinator",
  "program_coordinator",
  "admin",
  "cdc",
];

export const ROLE_LABELS: { readonly [R in Role]: string } = {
  student: "Student",
  teacher: "Instructor",
  coordinator: "Regional coordinator",
  program_coordinator: "Program coordinator",
  admin: "Admin",
  cdc: "Career Development Consultant",
};

export const RECORD_LABELS: { readonly [T in RecordType]: string } = {
  studentWork: "A student's goals, progress, files and portfolio",
  studentAccount: "A student's account: name, sign-in, active or not, password reset",
  chatList: "A list of a student's chats with Sage, with the first 150 letters of the newest message",
  chatTranscript: "A student's whole chat with Sage (may an instructor read it?)",
  wellbeing: "A student's mood check-ins",
  sageMemory: "What Sage remembers about a student",
  caseNotes: "Instructor notes about a student",
  followUpQueue: "The follow-up list of students who need attention",
  classRoster: "Classes and who is in them, with each student's progress counts",
  regionReports: "Region reports: numbers by class and instructor, monthly reports",
  grantGoals: "Grant targets for a region",
  staffGuides: "Guides written for staff",
  studentResources: "Program documents for everyone, links to the learning platforms, Help",
  programSetup: "Program-wide settings: career events, career pathways, job openings, form templates, which documents Sage reads",
  curriculumTemplates: "Orientation steps and the SPOKES checklists",
  aiSettings: "Sage's AI settings and keys",
  auditLog: "The audit log of who looked at or changed what",
  staffInvites: "Invitations for new staff accounts",
};

export const ACTION_LABELS: { readonly [A in Action]: string } = {
  read: "See",
  create: "Add",
  update: "Change",
  delete: "Remove",
  approve: "Confirm",
  export: "Download",
};

export const SCOPE_LABELS: { readonly [S in Scope]: string } = {
  none: "None",
  own: "Own",
  "my-classes": "My classes",
  "my-region": "My region",
  all: "All",
};
