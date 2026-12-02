/**
 * Which RLS shape answers for each table behind a record type, and how each
 * place the database and the permission table disagree is explained (RH1).
 * See rls-model.ts for the shapes themselves.
 */
import type { ClassifiedModel } from "./records";
import type { RlsShapeName } from "./rls-model";
import type { RecordType } from "./vocabulary";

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



/** Total over every classified model: a new table behind a record type fails to compile until it is mapped. */
export const RLS_TABLES: { readonly [M in ClassifiedModel]: RlsTableEntry } = {
  Application: shape("ownerManaged"),
  CareerAssessmentSnapshot: shape("ownerManaged"),
  CareerCampaign: shape("ownerManaged"),
  Certification: shape("ownerManaged"),
  CoachingArc: shape("ownerManaged"),
  CoverLetter: shape("ownerManaged"),
  EventRegistration: shape("ownerManaged"),
  FormResponse: shape("ownerManaged"),
  FormSubmission: shape("ownerManaged"),
  Goal: shape("ownerManaged"),
  GoalResourceLink: shape("ownerManaged"),
  LlmCallLog: shape("ownerManaged"),
  Notification: shape("ownerManaged"),
  NotificationPreference: shape("ownerManaged"),
  OrientationProgress: shape("ownerManaged"),
  PortfolioItem: shape("ownerManaged"),
  Progression: shape("ownerManaged"),
  ProgressionEvent: shape("ownerManaged"),
  PublicCredentialPage: shape("ownerManaged"),
  ResumeData: shape("ownerManaged"),
  ResumeVersion: shape("ownerManaged"),
  SpokesRecord: shape("ownerManaged"),
  StudentSavedJob: shape("ownerManaged"),
  StudentTask: shape("ownerManaged"),
  StudentWorkProfile: shape("ownerManaged"),
  VisionBoardItem: shape("ownerManaged"),
  CareerDiscovery: shape("ownerManagedTreeBlocked"),
  Conversation: shape("ownerManagedTreeBlocked"),
  FileUpload: shape("ownerManagedTreeBlocked"),
  Message: shape("ownerManagedTreeBlocked"),
  MoodEntry: shape("ownerManagedTreeBlocked"),
  SageInsight: shape("ownerManagedTreeBlocked"),
  StudentAlert: shape("ownerManagedTreeBlocked"),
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
  SpokesChecklistProgress: shape("spokesChild"),
  SpokesModuleProgress: shape("spokesChild"),
  SpokesEmploymentFollowUp: shape("spokesChild"),
  SageOperation: shape("sageOperation"),
  Connection: shape("connection"),
  Appointment: shape("appointment"),
  BackgroundJob: shape("adminOnly"),
  ProgramDocument: { status: "by-record-type", shapes: { staffGuides: "staffDocument", studentResources: "everyoneDocument" } },
  DocumentChunk: notProbed("Follows its document's audience through a join; the documents themselves are probed."),
  WagerVerdict: notProbed("Read through its wager (teacher role reads all, finding P19); tree readers blocked."),
  StudentHiddenJob: notProbed("Own rows and admin; the teacher role reads managed students' rows only."),
  SpokesClassInstructor: notProbed("Own instructor rows, enrolled classes for students, reached classes for coordinators."),
  SageSnippet: notProbed("Active rows for everyone, every row for admin and the teacher role (like FormTemplate)."),
  Pathway: notProbed("Active rows for everyone, every row for admin and the teacher role (like FormTemplate)."),
  SagePanel: notProbed("Own rows by student id, managed students for the teacher role; tree readers blocked."),
  SageMemoryEdge: notProbed("Through its memory; the teacher role reads every edge."),
  RegionCoordinator: notProbed("Admin only, plus a coordinator's own rows and every row for a program coordinator."),
  OutboundMessage: notProbed("Through its connection: managed students for the teacher role, or admin."),
  ConnectionEvent: notProbed("Through its connection, as Connection."),
  JobScrapeRun: notProbed("Through its class settings, for the teacher role and admin."),
  JobScrapeSourceResult: notProbed("Through its scrape run, as JobScrapeRun."),
  JobListing: notProbed("Through its class settings, as JobClassConfig."),
  JobLead: notProbed("Read by admin and the teacher role, open leads for enrolled students; written for reached classes or none."),
  FormAssignment: notProbed("Read by admin and the teacher role, and by students for their own or their class's assignments."),
  CertRequirement: notProbed("Through its certification, as the owner-managed tables."),
  CampaignStep: notProbed("Through its campaign, as the owner-managed tables."),
  AdvisorAvailability: notProbed("Active slots for everyone, the advisor's own slots, or admin."),
};
