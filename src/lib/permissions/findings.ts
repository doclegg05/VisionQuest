/**
 * Places where today's behaviour is inconsistent, surprising or looks unsafe,
 * found while writing the permission table (RH1, 2026-12-01). Each is encoded
 * in the table exactly as it behaves; none is fixed here.
 *
 * `plainWords` entries appear on docs/permissions/who-can-do-what.md under
 * "Things the code does today that you may not expect".
 */
export type Severity = "high" | "medium" | "low" | "note";

export interface Finding {
  readonly id: string;
  readonly severity: Severity;
  readonly file: string;
  readonly symbol: string;
  /** What a real request gets today, for an engineer. */
  readonly today: string;
  /** One or two plain sentences for the owner, or null when it is internal only. */
  readonly plainWords: string | null;
}

export const FINDINGS: readonly Finding[] = [
  {
    id: "P1",
    severity: "medium",
    file: "src/app/api/teacher/students/[id]/route.ts",
    symbol: "GET (admin.student_detail), conversationSummaries",
    today:
      "An instructor (and an admin) opening a student gets each Sage chat's title, message count and the first 150 characters of its newest message. No route returns a student's full transcript to any staff role. Row-level security is wider: conversation_access and message_access let the RLS teacher role read every message of a managed student, and admin every message.",
    plainWords:
      "An instructor cannot read a student's whole chat with Sage. They do see the chat titles and the first 150 letters of the latest message in each chat, for students in their classes.",
  },
  {
    id: "P2",
    severity: "high",
    file: "src/app/api/coordinator/grant-goals/route.ts",
    symbol: "GET, POST (and [id] PATCH, DELETE)",
    today:
      "The grant-goal routes read and write GrantGoal through the RLS client, and GrantGoal's only policy is grant_goal_admin_only. A coordinator's GET returns an empty list and a create fails with a database permission error (500). Only admins can use grant goals. This contradicts owner decision R3 (docs/PRODUCT_DECISIONS.md, 2026-11-06 entry), which keeps grant-goal editing with regional coordinators.",
    plainWords:
      "Regional coordinators cannot see or set grant targets. The screen exists, but the database refuses them, so only an administrator can use it.",
  },
  {
    id: "P3",
    severity: "medium",
    file: "src/app/api/teacher/orientation/route.ts, src/app/api/teacher/spokes/config/route.ts",
    symbol: "POST, PUT, DELETE",
    today:
      "The routes admit teachers (withTeacherAuth) but write OrientationItem, SpokesChecklistTemplate and SpokesModuleTemplate through the RLS client, whose write policies are admin-only. A teacher's change fails with a database error.",
    plainWords:
      "Program Setup shows instructors the orientation steps and the SPOKES checklists as if they could edit them, but only an administrator's changes save.",
  },
  {
    id: "P4",
    severity: "low",
    file: "src/app/api/teacher/events, pathways, opportunities, sage-snippets, forms/templates, documents/sage-context",
    symbol: "withTeacherAuth handlers",
    today:
      "Any instructor can create, change and delete career events, career pathways, job opportunities, Sage snippets and form templates, and choose which documents Sage reads. These are program-wide: no class or region limits the change.",
    plainWords:
      "Any instructor can change program-wide settings that every class sees: career events, career pathways, job openings, form templates and which documents Sage reads.",
  },
  {
    id: "P5",
    severity: "medium",
    file: "src/lib/api-error.ts",
    symbol: "isStaffRole, withTeacherAuth",
    today:
      "isStaffRole is teacher or admin, so every /api/teacher route refuses both coordinator roles with 403. Coordinators reach students only through /api/coordinator (counts, class rosters with orientation and goal counts). Row-level security maps coordinators to the teacher role and would let them read their region's goals, student rows and case notes.",
    plainWords:
      "Regional and program coordinators cannot open a student's record. They see class lists with names and progress counts for their region, and region reports.",
  },
  {
    id: "P6",
    severity: "medium",
    file: "prisma/migrations/20261107120000_org_tree_managed_student_ids/migration.sql",
    symbol: "CaseNote policies",
    today:
      "The tree-reader restriction on CaseNote covers INSERT, UPDATE and DELETE only. Under RLS a coordinator could SELECT instructor case notes for students in their region, and a program coordinator for every student. No route does this today (P5), so it is a backstop gap, not a live leak.",
    plainWords: null,
  },
  {
    id: "P7",
    severity: "low",
    file: "src/lib/rls-headers.ts, .claude/MEMORY.md, src/lib/sage/agent/teacher-tools.ts",
    symbol: "rlsRoleFor; listStudentsNeedingAttention comment",
    today:
      "Coordinator sessions no longer collapse to the RLS student role: rlsRoleFor maps coordinator and program_coordinator to teacher, and migration 20261107120000 scopes them to their regions. The project memory entry and the comment in teacher-tools.ts still say they collapse to student.",
    plainWords: null,
  },
  {
    id: "P8",
    severity: "low",
    file: "src/app/api/documents/route.ts; baseline migration program_document_read",
    symbol: "GET audience filter",
    today:
      "Coordinators are not isStaffRole, so /api/documents shows them only STUDENT and BOTH documents; RLS then hides STUDENT documents from the RLS teacher role, so they see BOTH only. Instructors likewise cannot see documents marked for students only (RLS admits STUDENT audience only for the RLS student role).",
    plainWords:
      "Coordinators cannot open the staff guides. Instructors and coordinators cannot open documents marked for students only, so they cannot see exactly what a student sees.",
  },
  {
    id: "P9",
    severity: "low",
    file: "src/app/api/teacher/forms/[templateId]/export/route.ts",
    symbol: "GET",
    today:
      "withTeacherAuth admits teacher and admin; canPerformElevatedStaffAction admits admin and both coordinators. Only admin passes both, though the refusal copy says admins and coordinators may export.",
    plainWords: "Only an administrator can download form answers as a spreadsheet.",
  },
  {
    id: "P10",
    severity: "low",
    file: "src/app/api/teacher/students/[id]/reassign-class/route.ts",
    symbol: "POST",
    today:
      "Coordinators are refused first, teachers fail the elevated tier, so only admin can move a student between classes. The second refusal copy, 'Only admins and coordinators can reassign students', can never be true for a coordinator.",
    plainWords: "Only an administrator can move a student from one class to another.",
  },
  {
    id: "P11",
    severity: "low",
    file: "src/lib/role-home.ts, src/lib/rls-headers.ts, src/lib/registry/tools.ts, src/lib/sage/agent/types.ts",
    symbol: "cdc role",
    today:
      "cdc is seeded as a Role row and has a placeholder home (/cdc). rlsRoleFor treats it as a student. The registry leaves it out of every sage.* and goals.* entry and the Sage tool type cannot name it, so a cdc cannot chat with Sage. withAuth routes still serve a cdc its own files and portfolio rows. No code path gives a cdc any student's records.",
    plainWords:
      "The Career Development Consultant role exists but can do almost nothing yet: no student records and no Sage.",
  },
  {
    id: "P12",
    severity: "low",
    file: "prisma/migrations/00000000000000_baseline/migration.sql",
    symbol: "student_self_access",
    today:
      "The RLS teacher branch on Student also matches role IN ('teacher','admin','coordinator','cdc'), so any RLS-teacher session (coordinators included) reads every staff account row. program_coordinator is missing from that list, so their rows are hidden from instructors and coordinators.",
    plainWords: null,
  },
  {
    id: "P13",
    severity: "low",
    file: "src/lib/registry/middleware.ts, src/lib/rbac.ts, scripts/seed-rbac.ts",
    symbol: "withRegistry, resolvePermission",
    today:
      "A registry route answers from the RolePermission table when its permission key has grants, and from the code's requiredRoles otherwise. Migrations seed only the coordinator.* keys; scripts/seed-rbac.ts (run by hand) seeds the rest. Whether it was run in production cannot be read from the repository. The table assumes requiredRoles decide. hasPermission has one call site, withCoordinatorAuth.",
    plainWords: null,
  },
  {
    id: "P14",
    severity: "low",
    file: "src/lib/staff-invites.ts",
    symbol: "createStaffInvite, revokeStaffInvite, listStaffInvites",
    today:
      "StaffInvite's RLS policy is admin-only, and invites are read and written through prismaAdmin. A coordinator's right to invite comes only from canInviteRole and coordinatorHasRegion; the database is no backstop there.",
    plainWords: null,
  },
  {
    id: "P15",
    severity: "note",
    file: "src/components/ui/NavBar.tsx",
    symbol: "STAFF_ITEMS",
    today:
      "The review says the menu shows admin tools to instructors. Program Setup (/teacher/manage) is mostly instructor work (see P3, P4); its AI settings and audit panels are hidden unless the viewer is admin (canViewAiConfig, canViewAudit). AI Review (/teacher/failed-extractions) is withTeacherAuth. So the menu matches what the routes allow, apart from P3.",
    plainWords: null,
  },
  {
    id: "P16",
    severity: "note",
    file: "src/app/api/teacher/students/[id]/notes/route.ts",
    symbol: "PATCH, DELETE",
    today:
      "An instructor edits or deletes only case notes they wrote; an admin any. Row-level security lets any instructor of the student change any note on them.",
    plainWords: "An instructor can only change or delete case notes they wrote themselves.",
  },
];
