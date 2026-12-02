/**
 * Plain words for the permission table, used to generate the two pages under
 * docs/permissions/. Keyed by the table's own unions, so a new role, record
 * type or grant without a label fails `tsc`.
 */
import { ROLES, type Action, type Cell, type Grant, type InvitedRole, type RecordType, type Role } from "./vocabulary";

/** Column order on the pages. Every role has a place, so the columns are exactly ROLES. */
const COLUMN_PLACE: { readonly [R in Role]: number } = {
  student: 0,
  teacher: 1,
  coordinator: 2,
  program_coordinator: 3,
  admin: 4,
  cdc: 5,
};

export const ROLE_COLUMNS: readonly Role[] = [...ROLES].sort((a, b) => COLUMN_PLACE[a] - COLUMN_PLACE[b]);

export const ROLE_LABELS: { readonly [R in Role]: string } = {
  student: "Student",
  teacher: "Instructor",
  coordinator: "Regional coordinator",
  program_coordinator: "Program coordinator",
  admin: "Admin",
  cdc: "Career Development Consultant",
};

export const RECORD_LABELS: { readonly [T in RecordType]: string } = {
  studentAccount: "A student's account: name, email, active or not",
  signInSecrets: "Sign-in secrets: password, sign-in codes, security answers",
  studentWork: "A student's goals, progress, certificates, portfolio, tasks and career plans",
  progressCounts:
    "Each student's progress counts by name: goals set, goals met, orientation done, and how many open alerts",
  studentFiles: "A student's uploaded files",
  formsAndSignatures: "A student's forms, signatures and consents",
  intakePacket:
    "A student's signed intake packet: name, date of birth, home address, phone, email, emergency contact, " +
    "gender, race, ethnicity, household, language, education, TANF case number, signature and the internet address it was signed from",
  spokesRecord: "A student's SPOKES record: referral, background, checklists, job follow-up",
  jobSearch: "A student's resume, cover letters, job applications and saved jobs",
  connections: "A student's introductions to employers",
  employers: "Employers and job leads",
  contactSettings: "Phone number, text and email settings, and in-app notices",
  appointments: "A student's appointments",
  advisorAvailability: "Open appointment times",
  chatList: "A list of chats with Sage: titles and the first 150 letters of the newest message",
  chatTranscript: "The whole of a chat with Sage (may an instructor read a student's?)",
  wellbeing: "A student's mood check-ins",
  sageMemory: "What Sage remembers about a student",
  sageSuggestions: "Sage's notes about a student, its daily panel, its action log and usage",
  failedExtractions: "AI Review items: things Sage could not file, with the chat text they came from",
  caseNotes: "Instructor notes about a student",
  followUpQueue: "The follow-up list of students who need attention",
  classRoster: "Classes and who is in them",
  classJobBoard: "A class's job board settings and listings",
  regionAssignments: "Which coordinators and instructors belong to which region",
  regionReports: "Region reports: numbers by class and instructor, monthly reports",
  grantGoals: "Grant targets for a region",
  staffGuides: "Guides written for staff",
  studentResources: "Program documents for everyone, links to the learning platforms, Help",
  programSetup: "Program-wide settings: career events, career pathways, job openings, form templates, which documents Sage reads",
  curriculumTemplates: "Orientation steps, SPOKES checklists and certificate templates",
  aiSettings: "Sage's AI settings and keys",
  auditLog: "The audit log of who looked at or changed what",
  staffInvites: "Invitations for new staff accounts",
  messageQueue: "Emails and texts waiting to be sent: address or phone, subject and message",
};

export const ACTION_LABELS: { readonly [A in Action]: string } = {
  read: "See",
  create: "Add",
  update: "Change",
  delete: "Remove",
  approve: "Confirm",
  export: "Download",
};

const INVITED_ROLE_LABELS: { readonly [R in InvitedRole]: string } = {
  program_coordinator: "program coordinators",
  coordinator: "regional coordinators",
  teacher: "instructors",
};

function joinWords(words: readonly string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

function grantLabel(grant: Grant, role: Role): string {
  switch (grant.kind) {
    case "self":
      return role === "student" ? "own" : "their own";
    case "enrolled":
      return "classes they are in";
    case "my-classes":
      return "my classes";
    case "my-region":
      return "my region";
    case "all":
      return "all";
    case "published":
      return "all in use";
    case "created-by-me":
      return "ones they made";
    case "wrote-it-and-my-classes":
      return "notes they wrote, in my classes";
    case "invite": {
      const who = joinWords(grant.roles.map((invited) => INVITED_ROLE_LABELS[invited]));
      return grant.reach === "all" ? `${who}, anywhere` : `${who}, in my region`;
    }
  }
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * One cell in words. A staff member's own records alone read "Their own only",
 * so no staff cell reads "Own" on a student's records.
 */
export function cellLabel(cell: Cell, role: Role): string {
  if (cell.length === 0) return "None";
  if (cell.some((grant) => grant.kind === "all")) return "All";
  if (cell.length === 1 && cell[0]?.kind === "self") return role === "student" ? "Own" : "Their own only";
  const ordered = [...cell].sort((a, b) => Number(a.kind === "self") - Number(b.kind === "self"));
  return capitalize(joinWords([...new Set(ordered.map((grant) => grantLabel(grant, role)))]));
}
