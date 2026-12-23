import { z } from "zod";
import { badRequest } from "./api-error";
import { MAX_CHAT_ATTACHMENTS } from "./chat/commands";
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  PASSWORD_TOO_LONG_MESSAGE,
  PASSWORD_TOO_SHORT_MESSAGE,
  STUDENT_PASSWORD_TOO_SHORT_MESSAGE,
} from "./password-policy";

/**
 * Parse and validate a request body against a Zod schema.
 * Throws badRequest() with the first validation error on failure.
 *
 * Usage:
 *   const data = await parseBody(req, loginSchema);
 *   // data is fully typed
 */
export async function parseBody<T extends z.ZodTypeAny>(
  req: Request,
  schema: T,
): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw badRequest("Invalid JSON body.");
  }

  const result = schema.safeParse(raw);
  if (!result.success) {
    const first = result.error.issues[0];
    throw badRequest(first?.message || "Invalid request body.");
  }
  return result.data;
}

// ─── Class Schemas ──────────────────────────────────────────────────────────

const optionalIsoDate = z
  .string()
  .trim()
  .refine((value) => !Number.isNaN(new Date(value).getTime()), "Enter a valid date.")
  .optional()
  .nullable()
  .or(z.literal(""));

export const createClassSchema = z.object({
  name: z.string().trim().min(1, "Class name is required.").max(120, "Class name must be 120 characters or fewer."),
  code: z.string().optional(),
  description: z.string().optional(),
  instructorIds: z
    .array(z.string().cuid("One or more selected instructors are invalid."))
    .min(1, "Pick at least one instructor."),
  startDate: optionalIsoDate,
  endDate: optionalIsoDate,
  programType: z
    .enum(["spokes", "adult_ed", "ietp"], { message: "programType must be one of: spokes, adult_ed, ietp." })
    .default("spokes"),
  regionId: z.string({ message: "Pick a region for this class." }).cuid("Pick a region for this class."),
});

/**
 * PATCH body for an existing class. Every field is optional; the route keeps
 * the checks that need the stored class (blank name, status values, region
 * rules). `regionId: null` means "remove the region", which only an admin may do.
 */
export const updateClassSchema = z.object({
  name: z.string().optional(),
  code: z.string().optional(),
  status: z.string().optional(),
  description: z.string().optional(),
  programType: z.string({ message: "programType must be one of: spokes, adult_ed, ietp." }).optional(),
  regionId: z
    .string({ message: "regionId must be a non-empty string or null." })
    .nullable()
    .optional(),
  instructorIds: z.array(z.string()).optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
});

// ─── Auth Schemas ───────────────────────────────────────────────────────────

/**
 * A password being set, on every route that sets one. It is trimmed first, as
 * sign-in trims what is typed, so the length rule measures the password that
 * will be stored and typed again: eleven characters and a space is eleven.
 * Spaces inside a password stay. The route receives the trimmed value.
 */
function newPassword(tooShortMessage: string = PASSWORD_TOO_SHORT_MESSAGE) {
  return z
    .string()
    .trim()
    .min(MIN_PASSWORD_LENGTH, tooShortMessage)
    .max(MAX_PASSWORD_LENGTH, PASSWORD_TOO_LONG_MESSAGE);
}

export const loginSchema = z.object({
  studentId: z.string().min(1, "Student ID is required.").max(50, "Student ID is too long."),
  password: z.string().min(1, "Password is required.").max(MAX_PASSWORD_LENGTH, "Password is too long."),
});

export const createStudentSchema = z.object({
  studentId: z.string().min(3, "Username must be at least 3 characters.").max(50, "Username must be 50 characters or fewer."),
  displayName: z.string().min(1, "Name is required.").max(100, "Name must be 100 characters or fewer."),
  email: z.string().email("A valid email address is required.").max(200, "Email is too long.").optional().or(z.literal("")),
  password: newPassword(),
});

// ─── Teacher Registration Schema ────────────────────────────────────────────

export const registerTeacherSchema = z.object({
  teacherKey: z.string().min(1, "Teacher key is required."),
  displayName: z.string().min(1, "Display name is required.").max(100, "Display name must be 100 characters or fewer."),
  email: z.string().email("A valid email address is required.").max(200, "Email is too long."),
  password: newPassword(),
});

// ─── Staff Registration Schema ──────────────────────────────────────────────

export const registerStaffSchema = z.object({
  registrationKey: z.string().min(1, "Registration key is required."),
  role: z.enum(["teacher", "admin"], { message: "Role must be teacher or admin." }),
  displayName: z.string().min(1, "Display name is required.").max(100, "Display name must be 100 characters or fewer."),
  email: z.string().email("A valid email address is required.").max(200, "Email is too long."),
  password: newPassword(),
});

// ─── Password Reset Schema ─────────────────────────────────────────────────

export const resetPasswordSchema = z.object({
  token: z.string().min(1, "Reset token is required."),
  password: newPassword(),
});

// ─── Change Password Schema (a signed-in student) ───────────────────────────

export const changePasswordSchema = z.object({
  // Trimmed as sign-in trims it. Checked against the stored hash, so the only
  // rules here are "not empty" and the one maximum.
  currentPassword: z
    .string()
    .trim()
    .min(1, "Type the password you use now.")
    .max(MAX_PASSWORD_LENGTH, PASSWORD_TOO_LONG_MESSAGE),
  newPassword: newPassword(STUDENT_PASSWORD_TOO_SHORT_MESSAGE),
});

// ─── Forgot Password Schema ───────────────────────────────────────────────

export const forgotPasswordSchema = z.object({
  login: z.string().min(1, "Enter the email address or student ID for your account.").max(200, "Login is too long."),
});

// ─── Reset Password (Security Questions) Schema ──────────────────────────

export const resetPasswordQuestionsSchema = z.object({
  login: z.string().min(1, "Enter the email address or student ID for your account.").max(200, "Login is too long."),
  password: newPassword(),
  securityQuestions: z.record(z.string(), z.string()),
});

// ─── Chat Schemas ───────────────────────────────────────────────────────────

export const chatSendSchema = z.object({
  message: z.string().min(1, "Message is required.").max(10000, "Message too long. Maximum 10,000 characters."),
  conversationId: z.string().cuid("Invalid conversation ID.").nullish(),
  requestedStage: z.string().max(64).optional(),
  targetStudentId: z.string().cuid("Invalid student ID.").nullish(),
  // Phase 3: FileUpload ids attached to this turn (chat uploads). Gists are
  // loaded server-side, ownership-checked — never client-supplied.
  attachmentIds: z.array(z.string().cuid("Invalid attachment ID.")).max(MAX_CHAT_ATTACHMENTS).optional(),
});

// ─── Settings Schemas ───────────────────────────────────────────────────────

export const apiKeySchema = z.object({
  apiKey: z.string().min(1, "API key is required.").max(500, "API key is too long."),
});

// ─── Application Schemas ────────────────────────────────────────────────────

export const applicationSchema = z.object({
  company: z.string().min(1, "Company name is required.").max(200),
  position: z.string().min(1, "Position is required.").max(200),
  status: z.enum(["saved", "applied", "interviewing", "offer", "rejected", "accepted"]).default("saved"),
  url: z.string().url("Invalid URL.").max(500).nullish(),
  notes: z.string().max(2000).nullish(),
});

// ─── Opportunity Application Schema (job-board opportunities) ────────────────
// Distinct from applicationSchema above (manual company/position entries).
// Mirrors the prior manual guards in src/app/api/applications/route.ts.

export const opportunityApplicationSchema = z.object({
  opportunityId: z.string().min(1, "Opportunity is required."),
  status: z
    .enum(["saved", "applied", "interviewing", "offer", "withdrawn"], {
      message: "Application status is invalid.",
    })
    .default("saved"),
  notes: z.string().trim().max(2000).default(""),
  resumeFileId: z.string().default(""),
});

// ─── Teacher Job Board Refresh ──────────────────────────────────────────────
// Unknown or disabled source names pass here; the route drops them against
// the class's own configured sources.

export const jobRefreshSchema = z.object({
  classId: z.string({ error: "classId is required" }).min(1, "classId is required").max(100),
  sources: z
    .array(z.string({ error: "Each source must be a name." }).max(50), {
      error: "sources must be a list of job source names.",
    })
    .max(20)
    .optional(),
});

// ─── Appointment Booking Schema ─────────────────────────────────────────────

export const bookAppointmentSchema = z.object({
  advisorId: z.string().trim().min(1, "Advisor and time slot are required."),
  startsAt: z.string().min(1, "Advisor and time slot are required."),
  title: z.string().trim().max(200).default(""),
  description: z.string().trim().max(2000).default(""),
});

// ─── Credential Share Schema ────────────────────────────────────────────────

export const shareCredentialSchema = z.object({
  isPublic: z.boolean().default(false),
  headline: z.string().trim().max(200).default(""),
  summary: z.string().trim().max(2000).default(""),
});

// ─── File Delete Schema ─────────────────────────────────────────────────────

export const deleteFileSchema = z.object({
  id: z.string().min(1, "id is required"),
});

// ─── Generic Delete-by-CUID Schema ──────────────────────────────────────────
// Shared by DELETE handlers whose only body field is a record id (e.g.
// admin/webhooks, portfolio). Use deleteFileSchema where the id is not a cuid.

export const deleteByIdSchema = z.object({
  id: z.string().cuid("Invalid id."),
});

// ─── Vision Board Schemas ───────────────────────────────────────────────────

export const visionBoardItemSchema = z.object({
  type: z.enum(["image", "text", "quote", "goal"]),
  content: z.string().min(1, "Content is required.").max(2000),
  imageUrl: z.string().url().max(500).nullish(),
  color: z.string().max(20).nullish(),
  positionX: z.number().min(0).max(2000).optional(),
  positionY: z.number().min(0).max(2000).optional(),
  width: z.number().min(50).max(1000).optional(),
  height: z.number().min(50).max(1000).optional(),
  goalId: z.string().nullish(),
});
