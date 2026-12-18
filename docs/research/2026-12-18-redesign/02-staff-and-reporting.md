# 02. Staff screens and reporting inventory

Research for the VisionQuest redesign, 2026-12-18. Static reading of the worktree at `94e2bb75`. Nothing was run against a database or the network.

## Summary

- The staff side is about 40,000 lines of app code: 26,982 in staff components, 11,962 in 115 staff API routes and 1,605 in 19 staff pages. Another 11,385 lines of tests cover the routes alone.
- Instructors work from one queue (`/teacher`), one student record in three places (StudentDetail with 4 tabs, a separate SPOKES workspace, and a student's-eye dashboard), class setup, and "Program Setup", a 6-tab page that mixes 12 content editors with 5 report panels and 3 AI panels.
- I count 29 reports, exports, rollups and KPI surfaces. Only 6 produce a file. The rest are on-screen panels, and 3 of them are a second or third "students needing attention" list.
- "Placement" has four code definitions, retention has three cadences, and the readiness score includes a streak bonus. No two state-facing numbers are guaranteed to agree.
- 21 staff API routes (1,545 lines) have no caller in the app. One (form assignment) is a feature with no UI; the grant-KPI trend writer has no enqueuer, so its chart has never drawn.
- Policies live in at least six places: `catalog/` markdown, hard-coded TypeScript lists, and five database tables, each with its own editor. Teachers see edit controls on three of those tables that the database refuses them.
- Staff Sage reads one student's record on request and ranks the queue. It cannot run any report. The admin `/report`, `/outcomes` and `/usage` commands only prefill text.
- Recommendation: a staff product of four screens (queue, one student record, class setup, a reports page of five fixed, verified exports) plus a file-based program handbook. About 13,000 to 15,000 lines become deletable or replaceable (counted in R-section tables).

## Method

Counts use `wc -l` on non-test `.ts`/`.tsx` files. "Called" means a non-test file under `src/` (outside `src/app/api/`, the route registry, the permission tables and the demo policy list) contains the route path; the script is reproduced in the appendix. Import reachability was computed from every `page`, `layout`, `route`, `error` and `loading` file through static imports. Where I relied on `.claude/MEMORY.md` or `docs/`, I say so.

## 1. Surfaces

Navigation is defined once in `src/components/ui/NavBar.tsx:43-91`. Teachers get Students & Classes, Classes, Library, Connect, Program Setup, AI Review and Sage (`:43-56`). Coordinators get Coordinator and Sage (`:58-62`). Admins get Sage, Admin, Library, Benchmarks, then the roster, coordinator and staff items (`:69-91`). The (teacher) layout admits `teacher` and `admin` only (`src/app/(teacher)/layout.tsx:18`); the (coordinator) layout admits both coordinator roles and admin (`src/app/(coordinator)/layout.tsx:20`).

| Route | Purpose | Main components (lines) | API routes it calls | Data shown | Actions |
|---|---|---|---|---|---|
| `/teacher` | Home: queue and roster | InterventionQueuePanel 694, DashboardActionPanel 661, queue-undo 609, QueueRowIssues 206, QueueStudentRow 200, ClassOverview 328 + class-overview/ 612, TodayRoster 98, ClassContextSwitcher 145 | `intervention-queue`, `alerts/[id]`, `students/[id]/{notes,tasks,appointments,forms}`, `dashboard`, `export`, `classes/export-packets`, `goal-resource-links` | Ranked students with reasons and open alerts; roster with intake status; "present" from last chat (`TodayRoster.tsx:42`) | Resolve, snooze, dismiss, undo; note, task, appointment, review forms, assign support, Ask Sage; roster CSV; cohort packet ZIP |
| `/teacher/classes` | Class setup | ClassRosterManager 810, ClassRequirementEditor 247, CreateClassForm 217, ClassIntakeFlyerModal 168 | `classes`, `classes/[id]`, `classes/[id]/students`, `.../enrollments/[id]`, `classes/[id]/requirements` | Classes, rosters, requirement matrix | Create class, enroll, move, archive, set requirements, print intake flyer |
| `/teacher/students/[id]` | Student record | StudentDetail 752 + student-detail/ 3,711, GoalSupportPlanner 405, GoalPathwayAssigner 300, GoalTree 129 | 20 routes under `students/[id]`, `certifications`, `outcomes/verify`, `orientation` | Tabs Coach, Progress, Forms, Admin (`StudentDetailTabs.tsx:25-28`): goals, evidence, forms, appointments, tasks, case notes, memory, Sage activity | Confirm goals, assign pathways, verify outcomes, reset password, archive ZIP, notes, tasks |
| `/teacher/students/[id]/spokes` | SPOKES case record | SpokesStudentWorkspace 1,126 | `students/[id]/spokes{,/checklist,/modules,/follow-up}` | Referral, checklists, modules, employment follow-ups | Edit SPOKES record and follow-ups |
| `/teacher/students/[id]/dashboard` | Student's own dashboard, as staff see it | page 142 | (server reads) | Next step, tasks, activity | None |
| `/teacher/orientation` | Orientation review across a class | TeacherOrientationWorkspace 352 | `classes`, `forms/orientation-packet` | Who has finished which step | Download packet |
| `/teacher/manage` ("Program Setup") | Content, reports, AI | ManageDashboard 185 plus 20 panels (see section 6) | 25 routes | See section 3 and 4 | CRUD on program content; view reports |
| `/teacher/connect`, `/teacher/connect/report` | Employer brokering and its funnel | connect/ 1,517; report page 418 | `connect/*`, `reports/connect/export.csv` | Leads, employers, connections, funnel | Add lead, propose connection, send, close, DoHS CSV |
| `/teacher/failed-extractions` ("AI Review") | Dead-lettered Sage extractions | FailedExtractionsPanel 219, Details 56 | `failed-extractions{,/[id]}` | Failed items with source text | Retry, dismiss |
| `/teacher/library`, `/admin/library` | Program document browser | LibraryBrowser 453 (shared) | `/api/documents` | Documents by category | View, download (no upload) |
| `/teacher/chat`, `/admin/chat`, `/coordinator/chat` | Staff Sage | ChatWindow (shared) | `/api/chat/*` | Chat | See section 5 |
| `/teacher/settings` | MFA and account | SettingsView (shared) | | | |
| `/teacher/admin/benchmarks` | Engineering benchmark results (admin) | page 113, benchmarks/ 362 | (server reads repo files) | Suite pass/fail | None |
| `/coordinator` | Region results | CoordinatorDashboardClient 272, GrantProgressPanel 285, CoordinatorRegionMap 244, FormRollupList 141, RegionDrilldown 92, ClassRosterList 77, InstructorGrid 66, RegionRollupCard 59, MonthlyReportExporter 13; StaffInvitePanel, OrgPlacementSection | `coordinator/rollup`, `drilldown/*`, `forms/[regionId]`, `grant-goals`, `reports/monthly` | Enrollments, certifications, placements, GED, grant targets, instructor metrics, Sage effectiveness and wager hit rate (`CoordinatorDashboardClient.tsx:87-165`), map, drilldown to student names | Set grant targets, download monthly CSV, invite staff, place staff |
| `/admin` | Organization | RegionsCard + 20 region files (1,516 total), ClassRosterManager (with `manageRegions`), OrgPlacementSection, StaffInvitePanel | `admin/regions*`, `admin/org-placement/region-instructors`, `staff-invites*`, `teacher/classes` | Regions, coordinators, classes, staff invites | Create regions, assign coordinators, move classes, invite staff |
| `/cdc` | Stub for "Career Development Consultant" | page 28 | | "Coming Soon" (`src/app/cdc/page.tsx:4-7`) | None |

## 2. The intervention queue

**How an alert is created.** Alerts are rows in `StudentAlert` (`prisma/schema.prisma:890-914`), keyed by a unique `alertKey`. Nine modules write them: `advising-sync.ts`, `evidence-gap-detection.ts`, `goal-stale-detection.ts`, `alert-hold.ts`, `intake/provision.ts`, `teacher/alert-actions.ts`, `nudges/alerts.ts`, `sage/classroom-confirmation.ts`, `sage/crisis-detection.ts` (command: `grep -rlnE "studentAlert\.(create|upsert|createMany|update)" src`).

The main writer is `syncStudentAlerts` in `src/lib/advising-sync.ts`. It recomputes a desired set from `advising-alerts.ts` (489 lines), goal evidence (`goal-evidence.ts`) and the placement bridge, then upserts and resolves (`advising-sync.ts:290-322`). It runs inline from 19 API routes (orientation, forms, appointments, resume, portfolio, certifications, applications and several teacher routes; 29 files reference it in total) and from three pg_cron jobs: `alert-sync` at 10:25 UTC, `evidence-gap-detection` at 10:35, `goal-stale-detection` at 10:45 (from the `cron.schedule` calls in `prisma/migrations`).

**Alert types and sources.** About 36 types from these sources:

| Source | Types |
|---|---|
| `advising-alerts.ts` (sync) | orientation_not_started, orientation_overdue, orientation_item_incomplete, orientation_form_missing, orientation_form_pending_review, orientation_form_revision_needed, orientation_verification_pending, goal_missing_confirmed, goal_missing_monthly, goal_unconfirmed, goal_review_stale, overdue_task, missed_appointment, certification_stalled, certification_unverified, career_inactive, requirement_noncompliant, profile_birthdate_missing |
| `goal-evidence.ts` via sync | goal_review_pending, goal_needs_resource, goal_resource_stale, goal_platform_stale |
| `advising-sync.ts:208` | motivation_declining |
| `placement-bridge.ts:211` (off unless a class is listed in `placement_bridge_classes`) | placement_outcome_pending |
| cron detectors | evidence_gap (`evidence-gap-detection.ts:204`), goal_stale (`goal-stale-detection.ts:49`) |
| Sage | wellbeing_concern (crisis detector, the only `critical` severity), classroom_mismatch (`classroom-confirmation.ts:228`) |
| Public intake | duplicate_intake_submission (`intake/provision.ts:251`) |
| SMS nudges and Connect | connect_employer_no_view, connect_employer_no_response, connect_interview_unconfirmed, connect_retention_confirm, connect_retention_unanswered, connect_retention_lost, connect_weekly_jobs_ready (`nudges/schedule-shared.ts:82-111`) |

**Ordering.** Two levels. Within a student, alerts sort by severity, then a type priority table of 21 types (unlisted types get 0), then newest (`src/lib/teacher/intervention-queue.ts:117-176`). Across students, a student whose top alert is `critical` comes first, then by an urgency score (`:358-366`). Students with score 0 are dropped (`src/lib/teacher/dashboard.ts:130-132`). The score (`src/lib/intervention-scoring.ts:37-111`) adds 15 per stalled goal, 20 per high-severity alert, 5 per other alert, 3 per day past 7 days inactive, 2 per day past 14 days since goal review, 10 per overdue task, 10 per goal without a pathway, 8 per evidence gap, up to 25 for unfinished orientation, and up to 30 when readiness is under 40. "Inactive" means the newest of chat, goal, orientation, portfolio, file, form, application or event timestamps (`intervention-queue.ts:227-238`). The queue loads every managed student with no limit (`dashboard.ts:141-147`).

**Row actions.** From a row an instructor can: take the recommended action (review forms, create task or assign support, chosen by alert type in `intervention-notifications.ts:20-24`), add a note, schedule an appointment, assign a task, or Ask Sage (`QueueStudentRow.tsx:152-190`). Per alert: Resolved, Snooze (default hours), Dismiss, and Undo, each a conditional write that checks the state it expects (`src/app/api/teacher/alerts/[id]/route.ts:18-24`, `src/lib/teacher/alert-actions.ts:32-163`). The queue's undo machinery alone is 609 + 132 + 154 (test support) lines.

**Duplicates.** The same "who needs attention" question is answered four more times with different rules: the Outcomes report's `attentionQueue` (open alerts or 7+ days idle, top 10, `src/lib/reporting.ts:357-368`), the SPOKES report's attention list (`SpokesReport.tsx:163-174`), the Today roster, and the Sage tool `list_students_needing_attention` (which does reuse the queue, `src/lib/sage/agent/teacher-tools.ts:91-100`).

## 3. Reports, exports, rollups and KPIs

Who-can-run uses the route wrapper: `withTeacherAuth` admits teacher and admin only (`src/lib/api-error.ts:165-209`); `withCoordinatorAuth` admits both coordinator roles and admin.

| # | Name | Route or script | Who | Data source | Output | Consumer | Status |
|---|---|---|---|---|---|---|---|
| 1 | Intervention queue | `/api/teacher/intervention-queue` | teacher, admin; coordinators via Sage tool | Student, alerts, goals, tasks | JSON | Instructor | Screen |
| 2 | Today roster | server read, `lib/teacher/today.ts` | teacher, admin | Last chat activity | Screen | Instructor | Screen |
| 3 | Roster CSV | `/api/teacher/export` (242 lines) | teacher, admin | Student, goals, certs, alerts, tasks, applications | CSV, ~30 columns incl. XP, level, streak (`export/route.ts:117-147`) | Instructor | Screen (ClassOverview) |
| 4 | Cohort intake packet | `/api/teacher/classes/export-packets` | teacher, both coordinators, admin (inline check, `:23-26`) | Archived signed intake PDFs from storage | ZIP | Instructor, coordinator, case office | Screen |
| 5 | Per-student archive | `/api/teacher/students/[id]/archive` + `lib/student-archive.ts` 1,169 | teacher, admin | Every student-linked model | ZIP | Offboarding, records request | Screen (StudentDetail) |
| 6 | Monthly KPI dashboard | `/api/teacher/reports/readiness-monthly` 205 | teacher, admin | Readiness, goals, requirement compliance, pathway coverage | JSON. Despite the name it is a live snapshot: "not a historical report" (`:36-38`) | Instructor | Screen (Program Setup) |
| 7 | Outcomes report | `/api/teacher/reports/outcomes` + `reporting.ts` 426 | teacher, admin | Student activity, applications, Ready-to-Work cert only (`reporting.ts:118-126`) | JSON | Instructor | Screen |
| 8 | SPOKES report | `/api/teacher/reports/spokes` 118 | teacher, admin | SpokesRecord, checklists, modules, follow-ups | JSON, no file | Instructor | Screen |
| 9 | Academic KPI | `/api/teacher/reports/academic-kpi` + `academic-kpi.ts` 344 | teacher, admin | Goals, resource links, readiness | JSON | Instructor, owner | Screen |
| 10 | Grant KPI | `/api/teacher/reports/grant-kpi` (+ `/students` drill) + `grant-kpi.ts` 172 | teacher, admin | SpokesRecord, SpokesEmploymentFollowUp | JSON and CSV (`?format=csv`) | Funder, state | Screen; CSV always current program year, no class filter (`GrantKpiReport.tsx:293-297`) |
| 11 | Grant KPI trend | `/grant-kpi/history` + `grant-kpi-history.ts` 111 | teacher, admin | GrantKpiSnapshot | JSON | Funder | Dead: the `snapshot_grant_kpis` handler (`src/lib/jobs-registry.ts:75`) has no enqueuer anywhere in `src/` or `scripts/` |
| 12 | Connect funnel | `/teacher/connect/report` page; `/api/teacher/reports/connect` | teacher, admin | Connection stages (`connect/funnel-shared.ts:24-37`) | Screen; the JSON route has no caller | Instructor | Screen (route dead) |
| 13 | Pathway placement report | same page; `/api/teacher/reports/pathway-outcomes`; `npm run report:pathway-outcomes` | teacher, admin; operator | SpokesRecord joined to Application | Screen; script output | Owner | Screen + script (route dead) |
| 14 | DoHS statistical export | `/api/teacher/reports/connect/export.csv`; `scripts/dohs-spokes-report.ts` 274 | teacher (own students); operator (program-wide) | SpokesRecord, follow-ups, Connections | CSV, 15 columns "best guess" pending the state's field list (`connect/dohs-export-shared.ts:4-12, 41-57`) | State office | Screen + script |
| 15 | Form template responses | `/api/teacher/forms/[templateId]/export` 194 | admin only in practice (teacher wrapper intersected with elevated tier, `:22-31`) | FormResponse | CSV | Admin | Screen for admin |
| 16 | Region rollup | `/api/coordinator/rollup/[regionId]` + `grant-metrics.ts` 312 | coordinators, admin | Enrollments, certs, accepted applications in the month | JSON | Coordinator | Screen |
| 17 | Instructor metrics | `instructor-metrics.ts` 141 | coordinators, admin | Active students, cert pass rate, form completion, alert response days | In rollup and monthly CSV | Coordinator | Screen |
| 18 | Coordinator monthly report | `/api/coordinator/reports/monthly/[regionId]` 115 | coordinators, admin | Rollup + targets + instructor metrics | CSV (`:41-66`) | Coordinator, state | Screen |
| 19 | Region forms rollup | `/api/coordinator/forms/[regionId]` + `forms/region-rollup.ts` 257 | coordinators, admin | Form responses per template, suppressed under 5 students (`region-rollup.ts:54`) | JSON | Coordinator | Screen |
| 20 | Region and class drilldown | `/api/coordinator/drilldown/*` + `coordinator/drilldown.ts` 156 | coordinators, admin | Per-student goals set and achieved (`drilldown.ts:117-153`), names included | JSON | Coordinator | Screen |
| 21 | Grant targets | `/api/coordinator/grant-goals` | coordinators, admin | GrantGoal | JSON | Coordinator | Screen, but RLS lets only admin read or write GrantGoal (`baseline/migration.sql:4176-4179`) and coordinators run as RLS role `teacher` (`src/lib/rls-headers.ts:13-16`). Owner decision R3 (regional coordinators edit targets) is not implemented in the database. `[id]` PATCH/DELETE has no caller |
| 22 | Sage effectiveness, wager hit rate | in rollup; `sage/closed-loop-metrics.ts` 117, `wager-metrics.ts` 51 | coordinators, admin | Sage outcomes | Screen cards | Coordinator | Screen |
| 23 | Audit trail | `/api/teacher/audit` | admin | AuditLog | JSON | Admin | Screen |
| 24 | AI safety audit | `/api/admin/ai-safety-report` | admin | AI audit events | JSON | Admin | Screen |
| 25 | Class readiness check, unmatched goals | `/api/teacher/classes/[id]/readiness-check`, `/unmatched-goals` | teacher, admin | Goals | JSON | Instructor | Dead (no caller) |
| 26 | Student LLM usage | `/api/teacher/students/[id]/usage` 114 | teacher, admin | LLM usage | JSON | Admin | Dead |
| 27 | Class requirements (student) | `/api/class/requirements`, `/api/class/progress` | any signed-in user | Compliance, class progress | JSON | Student | Dead |
| 28 | Benchmarks dashboard | `/teacher/admin/benchmarks` | admin | Repo benchmark results | Screen | Developer | Screen (not program data) |
| 29 | Sage ops scripts | `sage:ai:accountability` 508, `sage:briefing:report` 327 | operator | AI audit, briefings | Console | Developer | Script |

**KPI definitions from the code.**

- Readiness score, 0 to 100 (`src/lib/progression/readiness-score.ts:15-80`): orientation 10 (pro-rated), goal planning 3 per completed goal level among bhag, monthly, weekly, daily, task (max 15), BHAG completed 20, certifications `round(earned/19 × 25)` (catalog default 19, `:27`), portfolio 20 (resume 8, 2 per item up to 8, shared 4), consistency 10 from longest streak (7, 14, 30 days, `:66`). Every surface now routes through one reconciled mapping (`readiness-consumers.ts:1-40`), which takes the larger of stored state and live rows (`teacher/readiness-snapshot.ts:56-63`).
- Grant KPI (`src/lib/grant-kpi.ts:114-160`), all within the program year by `referralDate`: Enrollment rate = enrolled / referred, target 60. Job placement = records with `unsubsidizedEmploymentAt` / enrolled, target 30. High-wage = placed with wage ≥ $15 / placed. Post-secondary = `postSecondaryEnteredAt` / enrolled, target 5. 3- and 6-month retention = follow-ups with `checkpointMonths` exactly 3 or 6 and status employed / all such follow-ups. "Program of the Year" = the three targets met. The route counts only records linked to a managed student (`grant-kpi/route.ts:34`), while the dead snapshot writer counted all records, linked or not.
- Outcomes funnel (`reporting.ts:329-356`): enrolled, orientation complete, Ready-to-Work certification complete, career activity started (application applied, interviewing or offer, or an event registration), interviewing, offer received, public credential live.
- Academic KPI (`academic-kpi.ts:44-100, 255-341`): share with BHAG, monthly and weekly goals; goals with linked resources; resource links with activity and completed; median days to first goal, goal to resource, resource to activity; readiness distribution in 5 buckets; an 8-step funnel ending at readiness ≥ 50.
- Coordinator headline (`grant-metrics.ts:70-134`): enrollments = enrollments with `enrolledAt` in the month, status active or completed; certifications = completed with `completedAt` in month; placements = applications with status `accepted` and `updatedAt` in month; GED earned and custom always 0.
- Connect funnel: 12 stages from proposed to retained_90 (`funnel-shared.ts:24-37`).

**Disagreements between those definitions.**

| Concept | Definitions in code |
|---|---|
| Placement | `SpokesRecord.unsubsidizedEmploymentAt` set (grant KPI, DoHS "Placed", `dohs-export-shared.ts:97-99`); application status `accepted` updated in month (coordinator, `grant-metrics.ts:108-121`); application `offer` (outcomes funnel, `reporting.ts:348`); Connection reached `hired` (Connect funnel) |
| Retention | follow-ups at exactly 3 and 6 months (grant KPI, `grant-kpi.ts:127`); a schedule of 1, 3 and 6 months (SPOKES report, `src/lib/spokes.ts:103`); 30, 60 and 90 days derived from `checkedAt` (DoHS export, `dohs-export-shared.ts:210-240`). The follow-up route accepts any positive integer month (`spokes/follow-up/route.ts:14-17`), so a 2- or 4-month entry counts for DoHS and not for the grant KPI |
| Certification | Ready-to-Work only, first row (outcomes); any completed cert (coordinator); in progress or completed (academic funnel); earned / 19 (readiness) |

## 4. Policies (S2)

| What | Where it lives | Who edits it, and how |
|---|---|---|
| Handbook and program documents | `ProgramDocument` table plus files in storage; 523 active rows per MEMORY (not re-checked). The markdown `catalog/` (43 files: 19 documents, 19 forms, platforms, certifications) is a second copy for Sage | No upload UI. Rows come from `scripts/seed-documents.mjs` and `lib/sage/ingest.ts`, whose sync route has no caller. `/teacher/library` and `/admin/library` are read-only browsers; Program Setup embeds a third browser (DocumentBrowser 311) |
| SPOKES forms | `src/lib/spokes/forms.ts` (28 hard-coded forms, 556 lines) and `catalog/forms/*.md` | Code change only |
| Custom forms | `FormTemplate`, `FormAssignment`, `FormResponse` | FormBuilder 450, FormTemplatesList 198, FormResponsesReview 309. The assign routes (`forms/templates/[id]/assign`, `forms/assignments/[id]`) have no caller, so no screen can assign a form |
| Orientation steps | `OrientationItem` table, plus `orientation-step-resources.ts` 397 | OrientationManager 423 |
| SPOKES checklists and modules | `SpokesChecklistTemplate`, `SpokesModuleTemplate` | SpokesManager 943 |
| Certifications | `src/lib/spokes/certifications.ts` (20 entries), `CertTemplate` table, `catalog/certifications/` | CertManager 241 |
| Learning platforms | `src/lib/spokes/platforms.ts` (11), `LmsLink` table, `catalog/platforms/` | LmsManager 278 |
| Class requirements | `ClassRequirement`, items drawn from `class-requirement-catalog.ts` | ClassRequirementEditor 247 inside Classes |
| Pathways, events, opportunities, advising slots, job board | `Pathway`, `CareerEvent`, `Opportunity`, availability, `JobClassConfig` | PathwayManager 346, CareerManager 622, AdvisingManager 357, JobConfigSection 624 |
| Welcome letter | route `teacher/welcome-letter` | OrientationManager |

What is fragmented, exactly:

- Certifications, platforms and forms each exist as a TypeScript list, a database table and a catalog markdown file. Nothing in the code reconciles them.
- Three of the editors are shown to every teacher in Program Setup, but RLS lets only admin write `OrientationItem`, `SpokesChecklistTemplate` and `CertTemplate` (`baseline/migration.sql:3978-3981, 4002-4005, 4026-4029`), and the routes use `withTeacherAuth` (`src/app/api/teacher/orientation/route.ts:21-30`). A teacher's save fails in the database. `LmsLink` admits teachers (`:3990-3993`).
- Policies are edited per row in forms. There is no single readable handbook, no version history beyond the audit log, and no review step.
- Job postings live in three tables a staff member can touch: `Opportunity` (CareerManager), `JobListing` (scraped board) and `JobLead` (Connect).

## 5. Staff use of Sage

Staff chat runs the same `/api/chat/send` with role-gated tools. Counted from `requiredRoles` in `src/lib/sage/agent/*.ts`:

| Role | Tools | Count |
|---|---|---|
| teacher | `list_students_needing_attention`; five `career_*` grounding tools; `present_form`, `search_forms`, `find_certification`, `open_resource`, `lookup_program_info`, `lookup_cert_progress`, `review_portfolio`, `lookup_appointment`, `find_appointment_slots`, `classify_attachment`; writes `submit_form`, `file_document`, `update_goal_status` | 19 |
| admin | the teacher 19 plus `get_system_status`, `set_system_config` (`admin-tools.ts:111, 154`) | 21 |
| both coordinator roles | `list_students_needing_attention` (counts only, no reasons), five `career_*`, `present_form`, `search_forms`, `find_certification`, `open_resource`, `lookup_program_info` | 11 |

A staff member can point a student-capable tool at one managed student; the executor checks `assertStaffCanManageStudent` (`executor.ts:103-110`). Separately, when a staff message names a student by login id or name, `buildStaffStudentContext` (`src/lib/sage/staff-student-context.ts:546`, 591 lines) loads that student's record into the prompt: class, readiness breakdown, orientation, goals, forms, alerts, tasks, notes, appointments, portfolio, applications, career discovery.

Gaps: no tool runs any report in section 3, and no tool writes a task, note or appointment for a student. The admin slash commands `/usage`, `/report`, `/outcomes`, `/audit` and the teacher `/class` only prefill a sentence (`src/lib/chat/commands.ts:88-161`); the admin chat page advertises "generate reports" (`src/app/(admin)/admin/chat/page.tsx:9`).

## 6. Weight, duplication and dead code

Teacher components (23,310 lines) by area, summed with `wc -l`:

| Area | Lines |
|---|---|
| Program Setup content editors (12 panels incl. forms and job board) | 5,350 |
| Student record (StudentDetail, 4 tabs, goal planners) | 5,297 |
| Queue (panel, rows, action panel, undo) | 2,855 |
| Report panels (5) | 1,754 |
| Class setup | 1,632 |
| Connect | 1,517 |
| AI panels (provider, config, safety) | 1,316 |
| Home roster and class overview | 1,216 |
| SPOKES workspace | 1,126 |
| Benchmarks, orientation workspace, AI Review, audit | 1,093 |

Staff API routes by group: `teacher/students` 3,024 lines in 21 routes; `admin` 1,335 in 15; `teacher/classes` 1,101 in 8; `teacher/connect` 864 in 11; `teacher/reports` 838 in 10; `teacher/forms` 656 in 7; `coordinator` 564 in 8.

Supporting lib weight: `lib/connect` 8,839; `lib/permissions` 4,002; `lib/demo` 3,266; `lib/registry` 2,509; `lib/intake` 2,158; `lib/teacher` 2,000; `student-archive.ts` 1,169.

Uncalled staff routes (21 routes, 1,545 lines):

| Route | Methods | Lines |
|---|---|---|
| admin/org-placement | GET | 16 |
| admin/placement-bridge | GET, PUT | 77 |
| admin/registry | GET | 83 |
| admin/students/[id]/offboard | POST | 192 |
| admin/webhooks | GET, POST, PATCH, DELETE | 117 |
| class/progress, class/requirements | GET | 44 |
| coordinator/grant-goals/[id] | PATCH, DELETE | 96 |
| coordinator/regions | GET | 9 |
| teacher/classes/[id]/readiness-check, /unmatched-goals | GET | 169 |
| teacher/connect/employers, /employers/[id]/contacts | GET, POST, PUT | 151 |
| teacher/documents/sage-context, /sync | GET, PATCH, POST | 134 |
| teacher/forms/assignments/[id], /templates/[id]/assign | DELETE, POST | 106 |
| teacher/reports/connect, /pathway-outcomes | GET | 83 |
| teacher/sage-snippets | all four | 154 (e2e test only) |
| teacher/students/[id]/usage | GET | 114 |

Unreachable by import from any page or route: `src/components/spokes/StudentSpokesHub.tsx` (294) and three `lib/readiness` helpers plus a fake (266).

Other duplication: three student views for one student (StudentDetail, the SPOKES workspace, the staff-side student dashboard); two document browsers (LibraryBrowser 453, DocumentBrowser 311); five attention lists (section 2). The route registry declares 193 entries (`grep -cE '^    id: "' src/lib/registry/tools.ts`) but `withRegistry` gates only 16 route files; 126 route files use `withTeacherAuth` instead, and the registry's only reader besides that middleware is the uncalled `admin/registry` route.

## 7. Roles

| Role | Home | Sees | Does |
|---|---|---|---|
| teacher | `/teacher` | Students in classes they teach (`buildManagedStudentWhere`), program content, own reports | Everything in section 1 except admin-only panels; edits rejected by RLS on three program tables |
| admin | `/admin` | Whole program; also every teacher page (`(teacher)/layout.tsx:18`) and `/coordinator` | Regions, staff invites, AI config, audit, form CSV, grant targets, benchmarks |
| regional coordinator (`coordinator`) | `/coordinator` | Their regions' rollups and drilldown; reads through `prismaAdmin` with explicit region scope (`dashboard.ts:153-210`) | Monthly CSV, invites instructors to region, cohort packet ZIP. Cannot open `/teacher` |
| program coordinator | `/coordinator` | Whole state (`org-roles.ts:15-18`) | Same as regional plus org placement |
| demo instructor | `/teacher` | A real teacher account with `demoAccount = "instructor"`; a demo guide banner (`(teacher)/layout.tsx:31-44`) | Default-deny write policy enforced in `src/proxy.ts` from `lib/demo/instructor-policy.ts` (393 lines) |
| cdc | `/cdc` | A stub page | Nothing |

Cost of the role model, counted: `lib/permissions` 4,002 lines (a permission table, RLS probes and a generated doc), `lib/registry` 2,509, `lib/demo` 3,266, plus `classroom.ts` 340, `staff-invites.ts` 472, `org-placement.ts` 189, `rbac.ts` 199, `region.ts` 135, `rls-headers.ts` 86, `coordinator-auth.ts` 43, `org-roles.ts` 32, about 11,270 in all, before tests. Six authorization layers coexist: route wrappers, the registry, DB-backed RBAC (`Role`, `Permission`, `RolePermission`, `rbac.ts`), Postgres RLS, the demo proxy policy, and per-route inline checks such as `export-packets/route.ts:23-26`. Coordinators run as RLS role `teacher` scoped by region, so several coordinator reads bypass RLS through `prismaAdmin` with hand-written scope.

## 8. Recommendation

Findings first, then the proposal.

**Findings.**

- F1. The staff product is roughly 40,000 app lines across 19 pages and 115 routes, for a program with no staff users yet.
- F2. Only six outputs are files a state office or funder could receive: grant KPI CSV, DoHS CSV (route and script), coordinator monthly CSV, cohort packet ZIP, per-student archive ZIP, form responses CSV. Everything else is an on-screen panel.
- F3. Placement has four definitions and retention three (section 3). No state-facing number is defined once.
- F4. The "Monthly KPI dashboard" is a live snapshot, the grant trend chart has never drawn, and the coordinator "GED earned" and "custom" metrics always read 0 (`grant-metrics.ts:124-131`).
- F5. Five lists answer "who needs attention" with different rules.
- F6. Policy content is stored in three forms (code, table, markdown) with editors that RLS partly refuses, and no way to upload a document or assign a custom form from a screen.
- F7. Staff Sage can look up one student and rank the queue, but cannot produce any report or take any staff action.
- F8. The reporting requirements note (`docs/vision-quest-2/reporting-requirements.md`, proposed) asks for daily attendance, credited hours, monthly timesheets and assignment completion. No Prisma model stores attendance, hours or timesheets (`grep -n "^model" prisma/schema.prisma | grep -iE "attend|timesheet|hour"` returns nothing), and "present" on the roster comes from chat activity.
- F9. Coordinator grant targets are blocked by RLS for coordinators, contradicting owner decision R3 in `docs/PRODUCT_DECISIONS.md` (2026-11-06 entry).

**Proposed minimum staff product (S1 to S4).**

1. **Queue** (S1). Keep one queue with one ranking. Fold the Today roster into its header. Delete the outcomes and SPOKES attention lists.
2. **One student record** (S1). Merge StudentDetail, the SPOKES workspace and the staff-side student dashboard into one page: header with readiness and the top alerts, then goals and evidence, forms and signatures, SPOKES record and follow-ups, notes and tasks. Memory inspector, Sage activity, discovery picker and work availability become "ask Sage about this student".
3. **Class setup** (S1, S2). Keep ClassRosterManager, requirements and invites.
4. **Reports page** (S3, S4). Five fixed exports, each with one written definition, a fixed column list, a period and scope picker, an audit row, and small-cell suppression for regional files:
   - State outcome file: one file that replaces the grant KPI CSV and the DoHS CSV, with one placement and one retention definition (D1, D2).
   - Region monthly report (coordinator), suppressed under 5.
   - Cohort intake packet ZIP.
   - Per-student archive ZIP.
   - Form responses CSV.
   If attendance is a real requirement (D4), the timesheet becomes the sixth fixed export.
5. **Program handbook** (S2). Replace the per-row content editors with versioned files: one folder of markdown and PDFs for policies, forms, certifications, platforms and orientation steps, read by both the app and Sage. This joins the RAG replacement question in other reports. Admin edits files; the app validates them at load.

**Becomes "ask Sage".** Outcomes report, academic KPI, the live readiness snapshot, SPOKES report summary, instructor metrics, Sage effectiveness and wager cards, the region map, class drilldown, LLM usage, audit trail queries, and the student-record panels named above. This needs report tools that call the same library functions as the fixed exports (read-only, scoped by the existing managed-student filter), and a rule that Sage numbers are labelled as not for submission.

**Candidates to delete or replace, with line counts.**

| Item | Lines | Note |
|---|---|---|
| Five report panels + their routes + `reporting.ts`, `academic-kpi.ts`, `grant-kpi-history.ts` | 3,201 | 1,754 UI, 566 routes, 881 lib; logic moves to Sage tools where still wanted |
| Uncalled staff routes | 1,545 | Offboard (192) and form assignment (106) are missing UI, not dead: decide (D5) |
| Unreachable components and helpers | 560 | StudentSpokesHub and readiness helpers |
| Program Setup content editors | 5,350 | Replaced by the handbook folder and a validator |
| Second document browser in Program Setup | 311 | Keep one library |
| SPOKES workspace and staff student dashboard, merged into one record | 1,268 | Merge, not pure delete |
| Coordinator map, instructor grid, Sage and wager cards and their libs | 573 | 244 + 16 + 66 + 79 + 168 |
| Route registry and its admin route | 2,592 | Keep the route wrappers and RLS (D6) |
| `/cdc` stub | 28 | |
| Total | about 15,400 | Before tests; about half of it is replacement, not removal |

**Risks.**

- R1. Collapsing reports into Sage gives coordinators and the owner numbers from a local 8,192-token model. Any number that leaves the program must come from a fixed export, not chat.
- R2. The DoHS columns are a guess (`dohs-export-shared.ts:4-12`); building the unified state file before the state's field list arrives may need a second change.
- R3. Moving policy to files removes the per-row audit trail the editors write today; git history or a document version table has to replace it.
- R4. The four placement definitions feed live screens today; unifying them changes numbers that earlier demos showed.
- R5. Teachers currently see edit buttons that fail. If the redesign keeps any in-app editing, the UI, route wrapper and RLS must agree.

**Decisions for the owner.**

- D1. Which placement definition is official: SPOKES employment date, accepted application, or Connect hire.
- D2. Which retention cadence is official: 3 and 6 months, 1/3/6 months, or 30/60/90 days.
- D3. Whether coordinators edit grant targets (R3 says yes; the database says no).
- D4. Whether attendance, credited hours and timesheets (the proposed reporting requirements) are in scope.
- D5. Whether admin offboarding and form assignment get a screen, a Sage action, or are removed.
- D6. Whether to keep both the route registry and DB RBAC, or authorize only through route wrappers plus RLS.
- D7. Whether the Career Development Consultant role stays in the model.

## Unknowns

- Whether teacher edits to orientation, checklist and cert templates throw or silently write nothing: depends on the Prisma call shape and was not run.
- Live data volumes (documents, alerts) were not read; the 523-document figure is from `.claude/MEMORY.md`.
- Whether anyone downstream has used any export; the product is pre-launch.

## Appendix: caller check

```
node $TMPDIR/callers.mjs   # for each route in src/app/api/{teacher,coordinator,admin,staff-invites,class},
                           # regex-match the path (dynamic segments as [^/"'`?]+) in non-test files under
                           # src/ and e2e/, excluding src/app/api/, src/lib/registry/, src/lib/permissions/
                           # and src/lib/demo/instructor-policy.ts; then each hit was checked by hand.
```

Four routes the regex missed are called through template strings and are excluded above: `connect/connections/[id]/close` and `/send` (`ConnectionsBoard.tsx`), and `admin/regions/[id]/coordinators{,/[coordinatorId]}` (`regions-api.ts:119-126`).
