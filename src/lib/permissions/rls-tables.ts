/**
 * Which RLS shape answers for each table behind a record type, and how each
 * place the database and the permission table disagree is explained (RH1).
 * See rls-model.ts for the shapes themselves.
 */
import type { FindingId } from "./findings";
import type { ModelName } from "./records";
import type { RlsShapeName } from "./rls-model";
import type { RecordType, Role } from "./vocabulary";

/**
 * Every table behind a record type: the shape its policies match, or why the
 * database test does not probe it. ProgramDocument and DocumentChunk sit
 * behind two record types and answer by audience, so the record type picks
 * the shape.
 */
export type RlsTableEntry =
  | { readonly status: "shape"; readonly shape: RlsShapeName }
  | { readonly status: "by-record-type"; readonly shapes: Partial<Record<RecordType, RlsShapeName>> }
  | { readonly status: "not-probed"; readonly reason: string };

const shape = (name: RlsShapeName): RlsTableEntry => ({ status: "shape", shape: name });
const notProbed = (reason: string): RlsTableEntry => ({ status: "not-probed", reason });

const OWNER_MANAGED_TABLES = [
  "Application", "CareerAssessmentSnapshot", "CareerCampaign", "Certification", "CoachingArc", "CoverLetter",
  "EventRegistration", "FormResponse", "FormSubmission", "Goal", "GoalResourceLink", "LlmCallLog",
  "Notification", "NotificationPreference", "OrientationProgress", "PortfolioItem", "Progression",
  "ProgressionEvent", "PublicCredentialPage", "ResumeData", "ResumeVersion", "SpokesRecord",
  "StudentSavedJob", "StudentTask", "StudentWorkProfile", "VisionBoardItem",
] as const satisfies readonly ModelName[];

const TREE_BLOCKED_TABLES = [
  "CareerDiscovery", "Conversation", "FileUpload", "Message", "MoodEntry", "SageInsight", "StudentAlert",
] as const satisfies readonly ModelName[];

export const RLS_TABLES: Partial<Record<ModelName, RlsTableEntry>> = {
  ...Object.fromEntries(OWNER_MANAGED_TABLES.map((table) => [table, shape("ownerManaged")])),
  ...Object.fromEntries(TREE_BLOCKED_TABLES.map((table) => [table, shape("ownerManagedTreeBlocked")])),
  CaseNote: shape("caseNote"),
  FailedExtraction: shape("failedExtraction"),
  Wager: shape("teacherReadsAll"),
  ConsentRecord: shape("consent"),
  SecurityQuestionAnswer: shape("ownerOnly"),
  PasswordResetToken: shape("ownerOnly"),
  Student: shape("studentRow"),
  SageMemory: shape("sageMemory"),
  StudentClassEnrollment: shape("enrollment"),
  SpokesClass: shape("spokesClass"),
  JobClassConfig: shape("classScoped"),
  ClassRequirement: shape("classScoped"),
  RegionInstructor: shape("regionInstructor"),
  GrantGoal: shape("adminOnly"),
  GrantKpiSnapshot: shape("adminOnly"),
  SystemConfig: shape("adminOnly"),
  AuditLog: shape("adminOnly"),
  StaffInvite: shape("adminOnly"),
  OrientationItem: shape("readAllWriteAdmin"),
  SpokesChecklistTemplate: shape("readAllWriteAdmin"),
  SpokesModuleTemplate: shape("readAllWriteAdmin"),
  CertTemplate: shape("readAllWriteAdmin"),
  ProgressionEdge: shape("readAllWriteAdmin"),
  CareerEvent: shape("readAllWriteTeacher"),
  LmsLink: shape("readAllWriteTeacher"),
  Opportunity: shape("readAllWriteTeacher"),
  Employer: shape("staffOnly"),
  EmployerContact: shape("staffOnly"),
  FormTemplate: shape("formTemplate"),
  ProgramDocument: { status: "by-record-type", shapes: { staffGuides: "staffDocument", studentResources: "everyoneDocument" } },
  DocumentChunk: notProbed("Follows its document's audience through a join; the documents themselves are probed."),
  WagerVerdict: notProbed("Read through its wager (teacher role reads all, finding P19); tree readers blocked."),
  StudentHiddenJob: notProbed("Own rows and admin; the teacher role reads managed students' rows only."),
  SpokesClassInstructor: notProbed("Own instructor rows, enrolled classes for students, reached classes for coordinators."),
  SpokesChecklistProgress: notProbed("Through the SPOKES record, and any teacher-role session reaches unlinked records (finding P19)."),
  SpokesModuleProgress: notProbed("Same policy text as SpokesChecklistProgress."),
  SpokesEmploymentFollowUp: notProbed("Same policy text as SpokesChecklistProgress."),
  SageSnippet: notProbed("Active rows for everyone, every row for admin and the teacher role (like FormTemplate)."),
  Pathway: notProbed("Active rows for everyone, every row for admin and the teacher role (like FormTemplate)."),
  SagePanel: notProbed("Own rows by student id, managed students for the teacher role; tree readers blocked."),
  SageOperation: notProbed("By actor and target student; staff-actor rows open to the teacher role (finding P19)."),
  SageMemoryEdge: notProbed("Through its memory; the teacher role reads every edge."),
  RegionCoordinator: notProbed("Admin only, plus a coordinator's own rows and every row for a program coordinator."),
  OutboundMessage: notProbed("Through its connection: managed students for the teacher role, or admin."),
  ConnectionEvent: notProbed("Through its connection, as Connection."),
  Connection: notProbed("Own rows (a student may propose and withdraw), managed students for the teacher role, or admin."),
  JobScrapeRun: notProbed("Through its class settings, for the teacher role and admin."),
  JobScrapeSourceResult: notProbed("Through its scrape run, as JobScrapeRun."),
  JobListing: notProbed("Through its class settings, as JobClassConfig."),
  JobLead: notProbed("Read by admin and the teacher role, open leads for enrolled students; written for reached classes or none."),
  FormAssignment: notProbed("Read by admin and the teacher role, and by students for their own or their class's assignments."),
  CertRequirement: notProbed("Through its certification, as the owner-managed tables."),
  CampaignStep: notProbed("Through its campaign, as the owner-managed tables."),
  Appointment: notProbed("Own rows, the advisor's rows and managed students for the teacher role, or admin."),
  AdvisorAvailability: notProbed("Active slots for everyone, the advisor's own slots, or admin."),
};

/**
 * Where a shape and the permission table disagree, keyed "recordType|role",
 * with the findings that explain it. A disagreement where the database only
 * adds the actor's own rows needs no entry: finding P21 covers all of those.
 * table.test.ts fails on a disagreement with no entry, and on an entry with
 * no disagreement.
 */
export const EXPLANATIONS: Partial<Record<`${RecordType}|${Role}`, readonly FindingId[]>> = {
  "auditLog|admin": ["P22"],
  "caseNotes|coordinator": ["P6"],
  "caseNotes|program_coordinator": ["P6"],
  "caseNotes|teacher": ["P16"],
  "chatList|admin": ["P22"],
  "chatList|teacher": ["P22"],
  "chatTranscript|admin": ["P22"],
  "chatTranscript|teacher": ["P22"],
  "classJobBoard|admin": ["P22"],
  "classJobBoard|cdc": ["P11"],
  "classJobBoard|coordinator": ["P5"],
  "classJobBoard|program_coordinator": ["P5"],
  "classJobBoard|teacher": ["P22"],
  "classRoster|admin": ["P22"],
  "classRoster|cdc": ["P11"],
  "classRoster|student": ["P21"],
  "classRoster|teacher": ["P22"],
  "contactSettings|admin": ["P22"],
  "contactSettings|coordinator": ["P5"],
  "contactSettings|program_coordinator": ["P5"],
  "contactSettings|teacher": ["P22"],
  "employers|admin": ["P22"],
  "employers|coordinator": ["P5"],
  "employers|program_coordinator": ["P5"],
  "employers|teacher": ["P22"],
  "failedExtractions|admin": ["P22"],
  "failedExtractions|teacher": ["P22"],
  "followUpQueue|admin": ["P22"],
  "followUpQueue|teacher": ["P22"],
  "formsAndSignatures|coordinator": ["P5", "P19"],
  "formsAndSignatures|program_coordinator": ["P5", "P19"],
  "formsAndSignatures|teacher": ["P19"],
  "jobSearch|admin": ["P22"],
  "jobSearch|coordinator": ["P5"],
  "jobSearch|program_coordinator": ["P5"],
  "jobSearch|teacher": ["P22"],
  "programSetup|cdc": ["P22"],
  "programSetup|coordinator": ["P22"],
  "programSetup|program_coordinator": ["P22"],
  "programSetup|student": ["P22"],
  "regionAssignments|admin": ["P22"],
  "regionAssignments|coordinator": ["P14"],
  "regionAssignments|program_coordinator": ["P14"],
  "sageMemory|admin": ["P22"],
  "sageMemory|teacher": ["P17"],
  "sageSuggestions|coordinator": ["P5"],
  "sageSuggestions|program_coordinator": ["P5"],
  "signInSecrets|admin": ["P22"],
  "signInSecrets|coordinator": ["P12"],
  "signInSecrets|program_coordinator": ["P12"],
  "signInSecrets|teacher": ["P12"],
  "spokesRecord|coordinator": ["P5"],
  "spokesRecord|program_coordinator": ["P5"],
  "staffGuides|admin": ["P22"],
  "staffGuides|coordinator": ["P8"],
  "staffGuides|program_coordinator": ["P8"],
  "staffGuides|teacher": ["P22"],
  "staffInvites|admin": ["P22"],
  "staffInvites|coordinator": ["P14"],
  "staffInvites|program_coordinator": ["P14"],
  "studentAccount|admin": ["P22"],
  "studentAccount|coordinator": ["P5", "P12"],
  "studentAccount|program_coordinator": ["P5", "P12"],
  "studentAccount|teacher": ["P12"],
  "studentFiles|admin": ["P22"],
  "studentFiles|teacher": ["P22"],
  "studentResources|teacher": ["P22"],
  "studentWork|admin": ["P19"],
  "studentWork|cdc": ["P19"],
  "studentWork|coordinator": ["P5", "P19"],
  "studentWork|program_coordinator": ["P5", "P19"],
  "studentWork|student": ["P19"],
  "studentWork|teacher": ["P19"],
  "wellbeing|admin": ["P22"],
  "wellbeing|teacher": ["P22"],
};

