/**
 * What each record type is, in one typed place (RH1).
 *
 * RECORD_SHAPE says what a record of the type is about, which fixes the facts
 * `can()` needs and the facts a caller must supply (see `Resource` in
 * policy.ts). A caller cannot choose the subject: the shape decides it.
 *
 *   person           about one person (a student, or a staff member's own
 *                    chats and settings); subject = that person
 *   authored-person  about one student, written by someone; both matter
 *   class            a class (or something tied to one)
 *   region           a region
 *   invite           a staff invite: inviter, region and invited role matter
 *   program          program-wide; may have a creator; may be switched off
 *
 * RECORD_TABLES lists the Prisma models behind each type. `table.test.ts`
 * fails when a model in prisma/schema.prisma is neither behind a record type
 * nor in UNCLASSIFIED_MODELS with a reason.
 */
import type { Prisma } from "@prisma/client";
import type { RecordType } from "./vocabulary";

export type ModelName = Prisma.ModelName;

export const SHAPES = ["person", "authored-person", "class", "region", "invite", "program"] as const;
export type Shape = (typeof SHAPES)[number];

export const RECORD_SHAPE = {
  studentAccount: "person",
  signInSecrets: "person",
  studentWork: "person",
  progressCounts: "person",
  studentFiles: "person",
  formsAndSignatures: "person",
  intakePacket: "person",
  spokesRecord: "person",
  jobSearch: "person",
  connections: "person",
  employers: "program",
  contactSettings: "person",
  appointments: "person",
  advisorAvailability: "person",
  chatList: "person",
  chatTranscript: "person",
  wellbeing: "person",
  sageMemory: "person",
  sageSuggestions: "person",
  failedExtractions: "person",
  caseNotes: "authored-person",
  followUpQueue: "person",
  classRoster: "class",
  classJobBoard: "class",
  regionAssignments: "region",
  regionReports: "region",
  grantGoals: "region",
  staffGuides: "program",
  studentResources: "program",
  programSetup: "program",
  curriculumTemplates: "program",
  aiSettings: "program",
  auditLog: "program",
  staffInvites: "invite",
  messageQueue: "program",
} as const satisfies { readonly [T in RecordType]: Shape };

/** The record types of one shape. */
export type TypeOfShape<S extends Shape> = {
  [T in RecordType]: (typeof RECORD_SHAPE)[T] extends S ? T : never;
}[RecordType];

/**
 * Models behind each record type. A model may sit behind two types when its
 * columns or rows answer differently (Student: profile and sign-in secrets;
 * ProgramDocument: staff guides and documents for everyone). An empty list
 * means the record type is computed from other tables, not stored.
 */
export const RECORD_TABLES = {
  studentAccount: ["Student"],
  signInSecrets: ["Student", "PasswordResetToken", "SecurityQuestionAnswer"],
  studentWork: [
    "Goal", "GoalResourceLink", "Progression", "ProgressionEvent", "Certification", "CertRequirement",
    "PortfolioItem", "VisionBoardItem", "OrientationProgress", "StudentTask", "EventRegistration",
    "Wager", "WagerVerdict", "CareerDiscovery", "CareerAssessmentSnapshot", "CoachingArc",
    "CareerCampaign", "CampaignStep",
  ],
  progressCounts: [],
  studentFiles: ["FileUpload"],
  formsAndSignatures: ["FormSubmission", "FormResponse", "FormAssignment", "ConsentRecord"],
  // The orientation-intake and student-intake submissions and their signed PDF files.
  intakePacket: ["FormSubmission", "FileUpload"],
  spokesRecord: ["SpokesRecord", "SpokesChecklistProgress", "SpokesModuleProgress", "SpokesEmploymentFollowUp"],
  jobSearch: [
    "ResumeData", "ResumeVersion", "CoverLetter", "StudentWorkProfile", "Application",
    "StudentSavedJob", "StudentHiddenJob", "PublicCredentialPage",
  ],
  connections: ["Connection", "ConnectionEvent", "OutboundMessage"],
  employers: ["Employer", "EmployerContact", "JobLead"],
  contactSettings: ["NotificationPreference", "Notification"],
  appointments: ["Appointment"],
  advisorAvailability: ["AdvisorAvailability"],
  chatList: ["Conversation"],
  chatTranscript: ["Message"],
  wellbeing: ["MoodEntry"],
  sageMemory: ["SageMemory", "SageMemoryEdge"],
  sageSuggestions: ["SageInsight", "SagePanel", "SageOperation", "LlmCallLog"],
  failedExtractions: ["FailedExtraction"],
  caseNotes: ["CaseNote"],
  followUpQueue: ["StudentAlert"],
  classRoster: ["SpokesClass", "StudentClassEnrollment", "SpokesClassInstructor", "ClassRequirement"],
  classJobBoard: ["JobClassConfig", "JobListing", "JobScrapeRun", "JobScrapeSourceResult"],
  regionAssignments: ["RegionCoordinator", "RegionInstructor"],
  regionReports: [],
  grantGoals: ["GrantGoal", "GrantKpiSnapshot"],
  staffGuides: ["ProgramDocument", "DocumentChunk"],
  studentResources: ["ProgramDocument", "DocumentChunk", "LmsLink"],
  programSetup: ["CareerEvent", "Pathway", "Opportunity", "SageSnippet", "FormTemplate"],
  curriculumTemplates: ["OrientationItem", "SpokesChecklistTemplate", "SpokesModuleTemplate", "CertTemplate", "ProgressionEdge"],
  aiSettings: ["SystemConfig"],
  auditLog: ["AuditLog"],
  staffInvites: ["StaffInvite"],
  messageQueue: ["BackgroundJob"],
} as const satisfies { readonly [T in RecordType]: readonly ModelName[] };

/** Every model behind some record type. */
export type ClassifiedModel = (typeof RECORD_TABLES)[RecordType][number];

/** Models deliberately outside the table, each with the reason, in plain words for the owner's page. */
export const UNCLASSIFIED_MODELS = {
  RateLimitEntry:
    "Counters that slow down repeated sign-in attempts. They hold internet addresses and account ids, and only the server reads them.",
  SageConfirmationUse: "Single-use markers for Sage's confirm buttons. Only the server reads them.",
  WebhookSubscription:
    "Settings for sending program events to another system: an address and a signing secret. Administrators only, and nothing uses them today.",
  Role: "Role names for the database's permission lists. They hold no person's data.",
  Permission: "Permission names for the database's permission lists. They hold no person's data.",
  RolePermission: "Which role holds which permission. It holds no person's data.",
  Region: "Region names and codes. They hold no person's data, and everyone signed in can read them.",
  JobBrowseListing: "Public job postings fetched from job boards. They hold no student's data.",
} as const satisfies Partial<Record<ModelName, string>>;

type UnclassifiedModel = keyof typeof UNCLASSIFIED_MODELS;

/** Fails to compile when a Prisma model is neither behind a record type nor listed above. */
type UnclassifiedButMissing = Exclude<ModelName, ClassifiedModel | UnclassifiedModel>;
export const EVERY_MODEL_IS_CLASSIFIED: [UnclassifiedButMissing] extends [never] ? true : never = true;

/** Fails to compile when a model is both behind a record type and listed above. */
export const NO_MODEL_IS_BOTH: [Extract<ClassifiedModel, UnclassifiedModel>] extends [never] ? true : never = true;

/** Narrows a record type to the types of one shape, by reading RECORD_SHAPE. */
export function hasShape<S extends Shape>(type: RecordType, shape: S): type is TypeOfShape<S> {
  return RECORD_SHAPE[type] === shape;
}
