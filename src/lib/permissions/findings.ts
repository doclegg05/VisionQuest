/**
 * Places where today's behaviour is inconsistent, surprising or looks unsafe,
 * found while writing the permission table (RH1, 2026-12-01; revised after
 * review the same day). Each is encoded in the table exactly as it behaves;
 * none is fixed here.
 *
 * `plainWords` entries appear on docs/permissions/who-can-do-what.md under
 * "Things the code does today that you may not expect", in this order.
 */
export const FINDING_IDS = [
  "P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8", "P9", "P10", "P11", "P12",
  "P13", "P14", "P15", "P16", "P17", "P18", "P19", "P20", "P21", "P22", "P23", "P24", "P25", "P26",
  "P27", "P28", "P29", "P30", "P31", "P32", "P33", "P34", "P35",
] as const;
export type FindingId = (typeof FINDING_IDS)[number];

export type Severity = "high" | "medium" | "low" | "note";

export interface Finding {
  readonly id: FindingId;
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
    severity: "high",
    file: "src/app/api/teacher/students/[id]/archive/route.ts; src/lib/student-archive.ts; src/app/api/teacher/failed-extractions/[id]/route.ts",
    symbol: "archive POST and GET; generateStudentArchive; failed-extractions GET ?include=payload",
    today:
      "An instructor (withTeacherAuth plus assertStaffCanManageStudent) can build and download a student's archive, a ZIP of nearly the whole record read through the RLS client: every chat with its messages (role and content, up to 20,000 a conversation), mood entries, case notes, alert text, failed extractions, notification settings with the phone number, connections, forms and files. Each download writes an unsampled view row first. Deactivating a student (/status) builds an archive too, and admin offboarding does. Separately, AI Review (/api/teacher/failed-extractions/[id]?include=payload, also logged) shows up to 8,000 characters of the conversation an extraction read; its own comment calls teacher access to chat text an open owner decision. The owner decision of 2026-07-20 reads 'no teacher transcript access'. The student page itself shows only chat titles, counts and a 150-character preview.",
    plainWords:
      "An instructor can get the whole of a student's chats with Sage today. Downloading the student's archive gives every chat in full, and the AI Review page shows up to 8,000 letters of a chat. Your 2026-07-20 decision says instructors get no access to chats. Each download is logged.",
  },
  {
    id: "P23",
    severity: "high",
    file: "src/app/api/teacher/classes/export-packets/route.ts; src/lib/teacher/cohort-packets.ts; src/lib/intake/pdf-stamped-packet.ts",
    symbol: "export-packets GET; listCohortPacketStudents",
    today:
      "The route admits teacher, coordinator, program_coordinator and admin by its own role list and scopes by listManagedStudentIds over active accounts: a regional coordinator's region, and for a program coordinator every active student in the state, applicants not yet in a class included. Students, their names and their submissions come through the RLS client; only the lookup of each newest packet file goes through the admin client, because RLS hides FileUpload from tree readers. The zip holds each packet PDF, named by first and last name, and MISSING_PACKETS.txt, which lists the display name and login ID of every in-scope student with no packet. A packet prints the full legal name and preferred name, date of birth, home address, county and ZIP code, phone and email, emergency contact and phone, gender, race, ethnicity, household, primary language, highest education, TANF or other assistance status with the case number, the drawn signature, and the time and internet address it was signed from. Each export writes one audit row with counts only. This sits against decision R10 (coordinators do not read alert text or upload summaries, because they can carry sensitive content). The owner accepted this export for the demo and single-site pilot on 2026-10-26 (docs/decisions/engineering-log.md), a decision about its in-memory size and missing rate limit, not about who receives it.",
    plainWords:
      "Regional coordinators can download the signed intake packets of every active student in their region, and program coordinators of every active student in the state, including applicants not yet in a class. A packet shows the student's full legal name and preferred name, date of birth, home address, county and ZIP code, phone and email, emergency contact and phone, gender, race, ethnicity, household, primary language, highest education, TANF or other assistance status with the case number, the drawn signature, and the time and internet address it was signed from. The download also lists, by name and login ID, every student with no packet on file. This sits against your decision R10, and your 2026-10-26 acceptance of this download covered its size, not who gets it.",
  },
  {
    id: "P2",
    severity: "high",
    file: "src/app/api/coordinator/grant-goals/route.ts; src/lib/grant-metrics.ts",
    symbol: "grant-goals GET, POST ([id] PATCH, DELETE); grant-metrics grantGoal.findMany",
    today:
      "Both read and write GrantGoal through the RLS client, and GrantGoal's only policy is admin-only. A coordinator's GET returns an empty list, a create fails with a database permission error (500), and coordinator rollups built by grant-metrics.ts show no targets. Only admins can use grant goals. This contradicts owner decision R3 (2026-11-06), which keeps grant-goal editing with regional coordinators.",
    plainWords:
      "Regional coordinators cannot see or set grant targets. The screen exists, but the database refuses them, so only an administrator can use it. This goes against your decision that regional coordinators edit grant targets.",
  },
  {
    id: "P3",
    severity: "medium",
    file: "src/app/api/teacher/orientation/route.ts; src/app/api/teacher/spokes/config/route.ts",
    symbol: "POST, PUT, DELETE",
    today:
      "The routes admit teachers (withTeacherAuth) but write OrientationItem, SpokesChecklistTemplate and SpokesModuleTemplate through the RLS client, whose write policies are admin-only. A teacher's change fails with a database error.",
    plainWords:
      "Program Setup shows instructors the orientation steps and the SPOKES checklists as if they could edit them, but only an administrator's changes save.",
  },
  {
    id: "P4",
    severity: "low",
    file: "src/app/api/teacher/events, pathways, opportunities, sage-snippets, forms/templates, documents/sage-context, connect/employers, connect/leads",
    symbol: "withTeacherAuth handlers",
    today:
      "Any instructor can create, change and delete career events, career pathways, job openings, Sage snippets and form templates, choose which documents Sage reads, and add or change employers and job leads. These are program-wide: no class or region limits the change.",
    plainWords:
      "Any instructor can change program-wide settings that every class sees: career events, career pathways, job openings, form templates, employers and which documents Sage reads.",
  },
  {
    id: "P5",
    severity: "medium",
    file: "src/lib/api-error.ts; src/app/api/coordinator/drilldown; src/app/api/teacher/classes/export-packets/route.ts",
    symbol: "isStaffRole, withTeacherAuth; classRoster; export-packets GET",
    today:
      "isStaffRole is teacher or admin, so every withTeacherAuth route refuses both coordinator roles. Coordinators get, by student name, goal and orientation counts through the class drilldown, and the signed form packets of their region's students through export-packets (admin client, scoped by listManagedStudentIds). Row-level security maps coordinators to the teacher role and would let them read their region's goals, student rows, case notes, form submissions, SPOKES records, job-search records, notification settings (phone numbers) and model-call logs, and every consent record (P19).",
    plainWords:
      "Regional and program coordinators cannot open a student's record in the app. They see each student's name with goal, orientation and alert counts, regional coordinators for their region and program coordinators for the whole state, and they can download the intake packets described above.",
  },
  {
    id: "P6",
    severity: "medium",
    file: "prisma/migrations/20261107120000_org_tree_managed_student_ids/migration.sql",
    symbol: "CaseNote policies",
    today:
      "The tree-reader restriction on CaseNote covers INSERT, UPDATE and DELETE only, so under RLS a coordinator could SELECT instructor case notes for students in their region, and a program coordinator for every student. No route does this (P5), so it is a backstop gap, not a live leak. It follows the migration as designed: its header says coordinators read, and its transcript list does not include case notes. Whether instructor notes belong with transcripts is the owner's call.",
    plainWords: null,
  },
  {
    id: "P7",
    severity: "low",
    file: "src/lib/rls-headers.ts; .claude/MEMORY.md; src/lib/sage/agent/teacher-tools.ts",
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
      "Coordinators are not isStaffRole, so /api/documents shows them only STUDENT and BOTH documents; RLS then hides STUDENT documents from the RLS teacher role, so they see BOTH only. Instructors likewise cannot see documents marked for students only.",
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
      "Coordinators are refused first and teachers fail the elevated tier, so only admin can move a student between classes. The refusal 'Only admins and coordinators can reassign students' can never be true for a coordinator.",
    plainWords: "Only an administrator can move a student from one class to another.",
  },
  {
    id: "P11",
    severity: "low",
    file: "src/lib/role-home.ts; src/lib/rls-headers.ts; src/lib/registry/tools.ts; src/lib/sage/agent/types.ts",
    symbol: "cdc role",
    today:
      "cdc is seeded as a Role row and has a placeholder home (/cdc). rlsRoleFor treats it as a student, so the database would let a cdc read rows it owns in chat, mood, memory and alert tables; the registry leaves cdc out of every sage.* and goals.* entry and the Sage tool type cannot name it, so no route creates or shows them. withAuth routes serve a cdc its own files, portfolio and settings. No code path gives a cdc any student's records.",
    plainWords:
      "The Career Development Consultant role exists but can do almost nothing yet: no student records and no Sage.",
  },
  {
    id: "P12",
    severity: "medium",
    file: "prisma/migrations/00000000000000_baseline/migration.sql (about lines 3846 to 3866)",
    symbol: "student_self_access",
    today:
      "The RLS teacher branch on Student also matches role IN ('teacher','admin','coordinator','cdc'), so any teacher-context session, both coordinator roles included, can SELECT every staff account row, and RLS works on rows, so that includes the password hash and the encrypted MFA secret. Its WITH CHECK has no staff branch, so an UPDATE of another staff row passes USING and fails WITH CHECK with 42501 (pinned in the database test). DELETE was closed by migration 20260923130000. program_coordinator is missing from the role list, so those rows are hidden. No route exposes any of this.",
    plainWords: null,
  },
  {
    id: "P13",
    severity: "low",
    file: "src/lib/registry/middleware.ts; src/lib/rbac.ts; scripts/seed-rbac.ts",
    symbol: "withRegistry, resolvePermission",
    today:
      "A registry route answers from the RolePermission table when its permission key has grants, and from the code's requiredRoles otherwise. Migrations seed only the coordinator.* keys; scripts/seed-rbac.ts (run by hand) seeds the rest. Whether it was run in production cannot be read from the repository. The table assumes requiredRoles decide. hasPermission has one call site, withCoordinatorAuth.",
    plainWords: null,
  },
  {
    id: "P14",
    severity: "low",
    file: "src/lib/staff-invites.ts; src/lib/org-placement.ts",
    symbol: "createStaffInvite, revokeStaffInvite, listStaffInvites; assignInstructorRegion",
    today:
      "StaffInvite and RegionInstructor writes go through the admin client, and their RLS policies are admin-only. A coordinator's right to invite or place instructors comes only from canInviteRole, coordinatorHasRegion and placeableBy; the database is no backstop there.",
    plainWords: null,
  },
  {
    id: "P15",
    severity: "note",
    file: "src/components/ui/NavBar.tsx",
    symbol: "STAFF_ITEMS",
    today:
      "The review says the menu shows admin tools to instructors. Program Setup (/teacher/manage) is mostly instructor work (P3, P4); its AI settings and audit panels are hidden unless the viewer is admin. AI Review (/teacher/failed-extractions) is withTeacherAuth. The menu matches what the routes allow, apart from P3.",
    plainWords: null,
  },
  {
    id: "P16",
    severity: "note",
    file: "src/app/api/teacher/students/[id]/notes/route.ts",
    symbol: "PATCH, DELETE",
    today:
      "Editing or deleting a case note needs both: the actor still manages the student (assertStaffCanManageStudent) and wrote the note (admins are exempt). Row-level security lets any instructor of the student change any note on them.",
    plainWords: "An instructor can only change or delete case notes they wrote themselves, about students still in their classes.",
  },
  {
    id: "P17",
    severity: "medium",
    file: "prisma/migrations/20260701141000_scope_sage_memory_teacher_rls/migration.sql; src/lib/sage/memory/staff-extract.ts",
    symbol: "sage_memory_read, sage_memory_modify, sage_memory_delete",
    today:
      "The teacher branch allows any row whose subjectType is not 'student'. staff-extract.ts writes staff memories with subjectType 'teacher', so any teacher-context session (coordinators' writes aside) can read, change and delete every other staff member's Sage memories at the database layer. No route does this.",
    plainWords: null,
  },
  {
    id: "P18",
    severity: "medium",
    file: "src/app/api/teacher/appointments/reminders/route.ts",
    symbol: "POST",
    today:
      "withTeacherAuth with no scope check: any instructor can trigger reminder emails for every appointment in the program in the next 24 hours. It runs on the admin client and returns counts only.",
    plainWords: "Any instructor can send the reminder emails for every appointment in the program, not only their own students'.",
  },
  {
    id: "P19",
    severity: "medium",
    file: "baseline and later migrations: wager_read, consent_record_read, consent_record_write, sage_operation_read",
    symbol: "teacher-context branches without a student scope",
    today:
      "At the database layer any teacher-context session (coordinators included where no tree-reader policy blocks it) reads every student's wagers and consent records, and staff-actor Sage ledger rows with no target student (CASE ... ELSE true). consent_record_write is FOR ALL, so a teacher context can also insert, change and delete any student's consent record; tree readers write only their own. Wager has no write policy at all, so every wager write goes through the admin client. A student reads only ledger rows they acted in themselves, not rows staff wrote about them. No route exposes these program-wide.",
    plainWords: null,
  },
  {
    id: "P20",
    severity: "low",
    file: "src/app/api/teacher/spokes/referrals/route.ts",
    symbol: "GET",
    today:
      "Owner decision R16 says program coordinators read unlinked referrals. The route is withTeacherAuth, which refuses program coordinators, and lists unlinked referrals only for admin.",
    plainWords: "Program coordinators cannot see referrals waiting for a class, though your decision R16 says they should.",
  },
  {
    id: "P21",
    severity: "low",
    file: "prisma/migrations (tables whose RLS lets a person reach rows no route serves them)",
    symbol: "owner and admin branches",
    today:
      "Most student tables let the database answer yes where no route asks, on the actor's own rows only. On forms, consents, intake packets, SPOKES records, appointments, alerts, enrollments, chat lists, Sage notes, the Sage ledger and Sage memories, any account may read, add and change rows that name itself as the student, staff accounts included, though no staff account has such rows today; an instructor may change their own open appointment times and read their own region-assignment rows; staff can read their own security answers. The rule in rls-compare.ts files exactly these: a read, add or change where the database adds only the actor's own rows. Own-row deletes, own sign-in secrets, chats, mood check-ins and account rows are filed by hand (P27 to P31). None reaches another person's records.",
    plainWords: null,
  },
  {
    id: "P22",
    severity: "low",
    file: "prisma/migrations (teacher and admin branches of the student-scoped policies)",
    symbol: "*_access policies",
    today:
      "The database is a coarser backstop than the routes. On most student tables the teacher role may read, add, change and delete a managed student's rows, and admin any row, where no route does: chats and messages, mood entries, files, alerts, failed extractions, job-search records, notification settings, class job boards. The outbound message queue (BackgroundJob) is admin-only at the database and read by no route. An instructor named as the advisor on an appointment reads and changes it at the database even for a student outside their classes, where the routes ask for the class. On program tables any instructor may change any learning link, document or archived event at the database layer, where routes limit links to their creator and filter archived rows. The rule in rls-compare.ts files a read, add or change that adds only the teacher role's own or class rows, or (admin) all rows; deletes, writes to accounts and the sensitive record types are filed by hand (P27 to P32). Each gap is listed per record type and role in rls-model.ts.",
    plainWords: null,
  },
  {
    id: "P24",
    severity: "note",
    file: "src/lib/sage/agent/teacher-tools.ts; src/lib/teacher/dashboard.ts",
    symbol: "listStudentsNeedingAttention; getCoordinatorInterventionQueue",
    today:
      "Coordinators can ask Sage which students need attention. The tool reads the region's follow-up queue through the admin client and returns names with alert counts, most urgent first, never alert text.",
    plainWords:
      "Coordinators can ask Sage which students in their region need attention most. Sage answers with names and counts of open alerts, never what the alerts say.",
  },
  {
    id: "P25",
    severity: "note",
    file: "src/lib/permissions/records.ts; prisma/migrations",
    symbol: "record types that group tables",
    today:
      "A record type groups tables a person thinks of together, but the database answers table by table. Where a route writes one table of a group (a Sage note, a dismissed panel) the database may refuse the same action on another table of the group (the Sage action ledger has no delete policy). The database also adds conditions the table does not model: a student inserts a connection only as proposed, and changes it only before hired; everyone but admin reads only active open appointment times and their own, where the table says all. Each such entry is pinned in rls-disagreements.json.",
    plainWords: null,
  },
  {
    id: "P26",
    severity: "medium",
    file: "src/app/api/auth/register-teacher/route.ts; src/lib/promote-staff-account.ts",
    symbol: "POST (promotable branch), promoteTeacherToAdmin",
    today:
      "With the instructor key the route creates an instructor; with the administrator key, an administrator. It never verifies the email, and signs the new account in at once, before any second factor exists. The creation audit row names the new account itself as the actor, so nothing identifies who held the key beyond the IP address in its metadata. With the administrator key and the exact email of an account whose role is exactly teacher, active and not offboarded, it instead promotes that account to admin: the instructor's password is not needed, every session of that account is signed out, the account is not told, and the audit row is written after the role change, best effort (a failed write is logged, not retried). Limits per 15 minutes: 5 tries per IP, 20 tries in total across everyone (right or wrong), and 5 uses of any one key value (correct uses included). The shared 20 lets anyone, with no account, close staff sign-up for everyone for that window.",
    plainWords:
      "Anyone who holds the administrator key can turn any active instructor into an administrator by typing that instructor's email. The instructor's password is not needed, the instructor is signed out everywhere and is not told, and the record of who did it shows only an internet address.",
  },
  {
    id: "P27",
    severity: "low",
    file: "prisma/migrations (student_self_access and its later revisions)",
    symbol: "Student DELETE policy",
    today:
      "At the database layer a student, a cdc and both coordinator roles may delete their own account row, an instructor any managed student's row (and their own), and admin any row. Deleting a Student row cascades to most of that student's records. No route deletes an account: offboarding deactivates it. The database test pins each answer. This is a backstop gap only, reachable through a code bug that deletes a Student row on the RLS client.",
    plainWords: null,
  },
  {
    id: "P28",
    severity: "low",
    file: "prisma/migrations (student_self_access; PasswordResetToken and SecurityQuestionAnswer policies)",
    symbol: "sign-in secret policies",
    today:
      "RLS works on rows, not columns, so wherever a role may read or write a Student row it may read or write that row's password hash and MFA secret too. At the database layer admin reads, inserts and deletes every account's secrets, reset tokens and security answers; an instructor inserts and deletes managed students' account rows; everyone reads and deletes their own reset tokens and security answers. Routes only change secrets (a password reset, an MFA enrolment) and never return them. No route reads, adds or deletes them this way.",
    plainWords: null,
  },
  {
    id: "P29",
    severity: "low",
    file: "prisma/migrations (FOR ALL and DELETE policies on student and program tables)",
    symbol: "delete branches",
    today:
      "The database allows deletes no route makes: an owner deletes their own forms, consents, intake packets, SPOKES rows, notification settings, appointments, enrollments, alerts, Sage notes and Sage memories; the teacher role deletes managed students' rows of the same tables, their files, job-search records and failed extractions, and its classes' rosters and job boards; admin deletes any of them, and any employer, staff guide, staff invite (routes revoke, never delete) and queued message. Open appointment times: admin deletes any slot, where the route lets an advisor delete only their own. Each is pinned in rls-disagreements.json. No route makes these deletes.",
    plainWords: null,
  },
  {
    id: "P30",
    severity: "low",
    file: "prisma/migrations (Conversation and Message policies)",
    symbol: "message and conversation write branches",
    today:
      "At the database layer anyone may change messages in their own chats; the teacher role may add, change and delete messages, and delete whole chats, of managed students, and admin of any student. Routes only append messages to the actor's own chat and delete a chat its owner removes. A rewritten message would change the record a crisis card or an AI Review item was built from. No route rewrites or deletes another person's chat.",
    plainWords: null,
  },
  {
    id: "P31",
    severity: "low",
    file: "prisma/migrations (MoodEntry policies)",
    symbol: "mood_entry write branches",
    today:
      "At the database layer anyone may change and delete their own mood check-ins, the teacher role may add, change and delete managed students' check-ins, and admin anyone's. Routes only let a student add their own and let staff read them. Coordinators and cdc accounts may read and write check-ins of their own, which no route serves. No route changes or deletes a check-in.",
    plainWords: null,
  },
  {
    id: "P32",
    severity: "low",
    file: "prisma/migrations (AuditLog policies)",
    symbol: "audit_log admin branch",
    today:
      "AuditLog's admin-only policy is FOR ALL, so an admin-context session may insert, change and delete audit rows at the database layer. Routes write audit rows through the admin client and never change or delete one. Nothing in the database keeps the log append-only.",
    plainWords: null,
  },
  {
    id: "P33",
    severity: "low",
    file: "prisma/migrations (CareerEvent, Opportunity, FormTemplate read policies)",
    symbol: "read branches without an active or published filter",
    today:
      "Routes show students, coordinators and cdc accounts only the career events, job openings and form templates in use. At the database layer all of them read every career event and job opening, archived ones included, and coordinators also every form template, unpublished ones included. A route that forgot its filter would show archived events and openings to students.",
    plainWords: null,
  },
  {
    id: "P34",
    severity: "note",
    file: "src/lib/permissions/rls-unprobed.ts",
    symbol: "progressCounts, regionReports",
    today:
      "Progress counts and region reports have no table of their own: routes build them from goals, orientation, alerts and classes. The database test cannot check them as a record type, so each role's access to them rests on the agreement tests and on reading the routes. The tables they are built from are probed.",
    plainWords: null,
  },
  {
    id: "P35",
    severity: "low",
    file: "prisma/migrations/20261107120000_org_tree_managed_student_ids/migration.sql; src/lib/intake/provision.ts; src/app/api/intake/webhook/route.ts",
    symbol: "managed_student_ids; provisionIntakeStudent (existing-account path)",
    today:
      "managed_student_ids returns anyone enrolled in a class the actor instructs, or in a class whose region the actor coordinates (every region, for a program coordinator), with no check on the enrolled account's role; its third branch adds every role=student account for a program coordinator. So a staff account enrolled in a class becomes a managed student of that class's instructors, of the region's coordinator and of every program coordinator, and the database lets them read (and the instructors write) that account's rows on the student-scoped tables: goals, case notes, appointments, connections, SPOKES rows and the rest. One route can enroll a staff account today: the intake webhook on its bearer-secret path (no session) matches an existing account by email, or by a SPOKES record's name and birth date, with no role filter, upserts a SPOKES record onto it and enrolls it in the class matched by county. The signed-in staff path refuses the match (staffCanManageStudent requires role student), the class roster route creates new student accounts only, reassign-class requires role student, and the seed and demo scripts enroll students only. Routes that list a class or a region filter on role student, so no screen shows the enrolled staff account.",
    plainWords:
      "If an intake form sent in by the outside form service carries a staff member's email, VisionQuest files it under that staff account and enrolls the staff member in a class as if they were a student. No screen shows this, but the database would then let that class's instructors, the region's coordinator and every program coordinator reach the staff member's records the way they reach a student's.",
  },
];
