# Review findings: task specs

These are the specs for the [review findings build plan](2026-12-01-review-findings-build-plan.md). A builder is given one section, with the task's row from the plan. Each section says what the user gets, what to change, where, and how the change is proved. Line numbers were read at `65438f46`. When a line has moved, find the symbol.

Every section inherits the readiness plan's rules: write the failing test first and quote the red run, edit only the files the brief names, add no dependency, log no student identifier, and stop and report when the fix needs a file outside the brief or a schema change the brief did not name.

## FS1: a goal Sage wrote down counts

**For the student.** A goal set by talking to Sage shows up as written and waiting for the instructor.

**Today.** The goal counts at `src/lib/progression/student-next-step.ts:334-343` use `GOAL_PLANNING_STATUSES` (`src/lib/goals.ts:23`), which leaves out `proposed`, the status Sage's goals are saved with. A student who reaches the Goal step and sets a goal in chat is still told to set one. The only receipt is a toast (FS4).

**Change.** Add a `proposedGoalCount` query beside `goalCount`. When the Goal step is the active step and the student has only proposed goals, the step and the next-step card read "Your instructor will check your goal", with no button to write another. The path's order and its locks stay as they are (V1, V7).

**Files.** `src/lib/progression/student-next-step.ts`, its tests, and the signals query module if the count lives there.

**Proved by.** Unit tests, red first: discovery complete and one `proposed` goal; no goals at the Goal step; the confirmation intercept at `:132-133`.

**Check before merge.** Run `grep -rn "student-next-step" src/lib/sage`. If Sage's context quotes the next step, follow the `sage-prompt-engineering` skill and report whether a revision bump and an eval run are needed.

## FS2: a tour of VisionQuest that ends at orientation

**For the student.** The first thing after the safety steps is a short tour: what VisionQuest is for, what they will do in it, and where things are. Then it hands them to orientation (V1).

**Today.** `src/app/(student)/welcome/WelcomeFlow.tsx:526-662` runs four steps: a welcome, "Meet Sage", "Your First Wins" and a three-way choice. "Your First Wins" (`:261-300`, fed by `welcome/page.tsx:25-49`) records "I've read this" for a form the screen does not show. The last step marks chat "Recommended" (`:143`), which points a new student away from orientation.

**Change.** Keep the route, its completion flag and the redirect that sends a new student there. Replace the four steps with a tour of at most six stops, in the order the student will live them:

1. Orientation. You finish it with your instructor first. Then the rest opens.
2. Career discovery and your plan. Sage helps you find a direction, and it goes into your Education and Career Plan.
3. Sage. Your coach in VisionQuest, what to ask it, and that it is an AI and can be wrong.
4. Learning and certifications. Where the courses are, how to earn a certification, claim a badge and upload a certificate.
5. Portfolio, resume and interview practice. Your proof builds up here and you can print it.
6. Ready to Work and job search.

Each stop has one heading, two short sentences and a Phosphor icon. The controls are Next, Back, a count such as "2 of 6", and "Skip the tour". The last stop's one button is "Start orientation". Skip goes to orientation too. The Help page gets "Take the tour again".

The stops live in one typed list, `src/lib/tour-stops.ts`, each with the route it describes. Delete the quick-win query and `QuickWinCard`, the three-choice step and the emoji icons.

**Files.** `src/app/(student)/welcome/`, `src/lib/tour-stops.ts`, the Help page, `e2e/first-day-journey.spec.ts`, `e2e/bench-journey-day1.spec.ts` and its benchmark config.

**Proved by.** Component tests: the stops render in order; Back, Skip and the closing button work; a failed completion write shows an alert and keeps the student on the tour. A test checks every stop's route against `src/lib/route-segments.generated.ts`. The first-day spec walks sign-in, new password, password saved, Sage notice, recovery questions, the tour and the first orientation screen in CI. The `journey-day1` baseline is reset with `--reason`. `npm run ui-copy:readability` passes. Britt approves the words.

**Agent.** `frontend-designer` with the `impeccable` skill.

## FS9: copy rewrites

These came from a review pass. Reproduce each string at its line before changing it.

| File and line | Now | Becomes |
| --- | --- | --- |
| `src/app/(student)/welcome/WelcomeFlow.tsx:151` | "Review and complete required SPOKES program forms and onboarding checklist items." | Removed with FS2. If the string survives elsewhere: "Read and sign your SPOKES forms." |
| `src/app/(student)/goals/page.tsx:46` | "Build your goal ladder here, then use Sage whenever you want coaching help refining it." | "Write your goals here. Ask Sage for help." |
| `src/components/goals/GoalsPageClient.tsx:551` | "Status changes stay visible to your instructor and match your dashboard." | "Your instructor can see what you check off." |
| `src/components/goals/GoalsPageClient.tsx:658` | "What is your ultimate dream career?" | "What job do you want most?" |
| `src/components/orientation/OrientationWizard.tsx:585` | "You'll be marked Onboarded as soon as they confirm." | "Orientation is done once they check it." |
| `src/components/orientation/OrientationWizard.tsx:667` | "This form is not yet available digitally." | "This form is on paper." |
| `src/components/orientation/OrientationWizard.tsx:358` | "Failed to load orientation. Please refresh." | "We could not open orientation. Tap Try again." |
| `src/lib/progression/student-next-step.ts:260` | "Resolve advising items and follow-up tasks" | "Do the tasks your instructor sent" |
| `src/components/ui/NavBar.tsx:354` | "Your workspace" | "More pages" |

The page reached at `/dashboard` is called "Home" everywhere a student reads its name: the nav label, the page heading (now "Your Dashboard") and any link text (now "Employment Journey Map" in places).

## FS10: orientation unlocks everything else

**For the school.** Orientation is done and recorded before a student uses anything else, and an instructor is the one who says so (V7).

**Today.** The lock is soft. The path shows later steps as locked, but a new demo student opened Goals and Chat on 2026-12-01. `src/lib/progression/engine.ts:410-416` sets `orientationComplete` through `src/app/api/orientation/complete/route.ts`, and the wizard tells the student "You'll be marked Onboarded as soon as they confirm."

**Scout first.** Report how completion is decided today: which items a student can finish alone, which need an instructor, what `orientation/complete` checks, and where an instructor confirms. The build follows the scout's report.

**Change.**

1. An explicit approval. An instructor's "Approve orientation" action on the student's orientation record writes who approved and when, and an audit row. It is enabled when every required item is done or verified.
2. A hard gate for students who are not approved. Pages: the student layout sends every route to `/orientation` except orientation, the tour, Help, Settings, the forms and uploads orientation needs, and sign-out. API: the student branch of `withAuth` (`src/lib/api-error.ts:178`) refuses every route family outside the same list with one plain message.
3. The menu shows Orientation, Help and Settings while locked.
4. Help stays open and shows the 988 line and how to reach the instructor, because Sage is closed during orientation.
5. The instructor's queue gets a Follow-up alert, "Orientation ready for your approval", when a student has finished their part.
6. Students who already have `orientationComplete` are treated as approved, with the backfill recorded. Demo students are approved at seed so visitors can look around.

**Both wrappers.** Chat and goals routes run through `withRegistry` (`src/lib/registry/middleware.ts:36`), which does not pass through `withAuth`. The gate goes in both, and the route tests call the real wrappers.

**Files.** `src/app/(student)/layout.tsx`, `src/lib/api-error.ts`, `src/lib/registry/middleware.ts`, `src/lib/nav-items.ts`, the orientation routes and teacher orientation page, `prisma/schema.prisma` if the approval needs a column. A schema change is named to Britt before it merges.

**Proved by.** Route tests: a locked student gets the refusal from chat, goals, portfolio, career and jobs routes, and a normal answer from orientation, forms and settings routes. A layout test covers the redirect. A test walks the route tree and fails when a student route is in neither list. The first-day spec ends with an instructor approving and the student reaching home. `sec-spec` reviews the gate, and no finding is open at merge.

**Scout report, 2026-12-01.** What the code does today, read on the FS7 branch.

- Completion is a milestone, not an approval. `src/app/api/orientation/complete/route.ts` checks only that every required item has a completed row, and a student may call it for themselves. An instructor's last "confirm" calls it too (`src/components/teacher/StudentDetail.tsx:317-349`). It sets `orientationComplete` inside the JSON text of `Progression.state`. Nothing records who approved, and nothing sets the flag back.
- Eight checklist items need an instructor to confirm them: the class schedule, accommodations, both TABE items, the career interest assessment, the private interview, "Set up your Sage profile" and the release of information. A student can finish the rest alone, ten of them after signing a form. Instructors confirm one item at a time on the student's Progress tab (`#orientation-review`). No whole-orientation approval exists.
- The database lets a student write their own `Student`, `Progression` and `OrientationProgress` rows (each policy is `FOR ALL` on the student's own row). An approval kept in any of them could be written from the student's own database context.
- The student layout cannot be the gate. It has no path to compare, it does not run again when a student follows a link inside the app, and Career, Learning and Resources read their data in the page itself. No student page lives outside it except the notice, recovery and password screens.
- `withAuth` (`src/lib/api-error.ts:178`) has no student branch today and admits every role. `src/app/api/forms/download/route.ts` uses neither wrapper.
- The forced password change is the shape to copy: one allow list, default deny, one refusal code and sentence, and a test that walks the route tree (`src/lib/password-change-gate.ts`). Its enforcement point cannot be copied. It runs in the proxy from a signed claim, and an approval arrives in the middle of the student's session from someone else's.
- A satisfied gate is already read this way: `src/lib/dashboard/student-gates.ts` reads an unmet gate on every request and keeps only a met one, for ten minutes.
- Help shows no 988 line and names no instructor. Its two links go to Appointments and to Sage, which the lock closes. With chat closed, nothing else in the app shows crisis resources.
- Every seeded student would be locked: the e2e seed, the benchmark cohort, the developer preview seed and the demo students made on demand. Fourteen browser specs sign in as one of them.
- The `orientation_not_started` alert treats "has a goal" as started (`src/lib/advising-alerts.ts:305`), so it would fire for every new student once goals are locked.

**Design review, 2026-12-01.** Security review and database review each read a first design and answered "build after these changes". Four findings would have cost a rebuild, and the design below takes all of them in.

- The first open list left out `POST /api/sage-notice`, so no new student could ever get past the notice page.
- A locked student who already had a goal or a chat would bounce between `/dashboard` and `/welcome` without end.
- Reading the approval with its own query moves both launch-metric pins (34 cold and 7.1 idle), whatever cache it uses, and a relation on an existing query costs a statement too.
- A student can call the completion route today, and about 40 reports and screens read the flag it sets. A locked student would count as onboarded in grant reports.

**Build design.** Three slices, built in this order on one branch, each one checked before the next.

*Slice A: the record and the read.*

1. The record is a new table, `OrientationApproval`: one row per student, with the student, the approver, the time and a source (`instructor`, `backfill`, `seed`, `demo`, as an enum). The database enforces three things. An `instructor` row has an approver and every other row has none. Nobody approves themselves. The time is set by a trigger on insert, so a caller cannot supply it.
2. Who can write it. The app's database role may select and insert, and update, delete and truncate are revoked. A student reads only their own row. A teacher or admin inserts only an `instructor` row with themselves as approver, and a teacher only for a student they manage. Coordinators share the teacher database role, so the generated tree-reader policies block their writes (`node scripts/rls-teacher-branches.mjs --emit-write-blocks`), as on every other teacher-written table. Deleting a student removes their row. A staff account that approved students cannot be deleted while those students exist (`NO ACTION`). The slice A builder ran this on a real Postgres engine: deleting a teacher and a student they approved in one statement passes or fails depending on which row is handled first, so any seed or script that deletes both must delete the approvals first.
3. The read is a mirror column, `Student.orientationApprovedAt`. A trigger on the table is the only thing that sets it. A second trigger refuses any change to it from a role that is under row-level security, which covers every app request. That guard runs on every insert and update of a student row, not only when the column is named, and is named so that it runs last. The function that writes the mirror is owned by the owner of the `Student` table. A test finds no application code that writes the column. It is read as one more scalar in the session's existing account read (`SESSION_ACCOUNT_SELECT` in `src/lib/auth.ts`), so the gate costs no query and the pins do not move. The session gains `orientationApproved`. The pin tests' shared fixture answers with the column set; the two pinned files do not change.
4. Two migrations: `20261202120000_add_orientation_approval` (table, column, triggers, policies, a five-second lock timeout) and `20261202120100_backfill_orientation_approval`. The backfill is separate so it never holds the lock that adding a column to `Student` takes. It reads `Progression.state` with a parser that cannot fail on bad text, and running it twice changes nothing. FS10 merges after the pull request that carries `20261201180000_cron_health_function_hardening`.
5. What the backfill marks is Britt's decision (see below). As built for review: every student whose stored state says orientation is complete gets a `backfill` row, and every existing demo student gets a `demo` row. A `backfill` row means "marked complete before instructor approval existed". It does not mean an instructor confirmed the steps: the completion route is from 2026-03-17 and instructor sign-off arrived on 2026-07-20. If Britt chooses a narrower group, the backfill also clears the completion flag for the students it leaves out, so nobody is counted as onboarded while locked.
6. A counts-only preflight, `scripts/fs10-preflight.mjs`, modelled on `scripts/org-tree-preflight.mjs`, for Britt to run before any deploy. It prints how many students are marked complete, how many of those have every instructor item verified, how many active students are not marked complete and would be locked, how many are demo students, how many have no instructor, and how many student rows have the mirror set with no approval row (which must be none).
7. Lists the new table must be named in: the student archive, the demo closeout's two lists, the chat-context write-through list, and the retention policy document and its JSON.

*Slice B: the approval.*

8. One new staff route under `/api/teacher/students/[id]/`, through `withTeacherAuth`, so coordinators cannot call it. It validates the id, runs `assertStaffCanManageStudent`, requires for a teacher that the student is actively enrolled in a class they teach, applies the required-items rule (moved to one shared function), creates the row from the instructor's own database context and reads the existing row when one is already there, writes an audit row holding ids and the actor's role together with the approval row, clears the student's cached session (`invalidateSessionCache`), and awaits the alert sync as other staff writes do. After awarding the milestone it reads the saved state again and answers with a failure if the milestone did not save; the review then shows the approval as recorded but unfinished, with one button that repeats the call. A failed alert sync does not turn a committed approval into "not approved". The screen tells the instructor it can take up to a minute to reach the student. The demo instructor is denied this route until Britt decides whether the demo should show the lock.
9. One fact for "onboarded". The approve action is the only thing that awards the completion milestone (the Onboarded achievement, the points and `orientationComplete`), after the row is written and safe to repeat, so a failure between the two leaves a row without the flag and never the flag without a row. The student's own call and the instructor's automatic call after a last confirm stop awarding it. `/api/orientation/complete` goes away if nothing needs its answer, or stays as a read of readiness. Everything that says a student's orientation is complete reads the approval from now on. Slice B's review found that this was not yet true: the readiness snapshot, the report builder, the SPOKES report and the coordinator drill-down each counted checklist items, so a locked student with every item done would have counted as complete in grant reports and been sent on to Sage by the home page. Those readers move to the approval. Home, the wizard and the instructor's review use one rule for "the student has done their part": every required item is complete or sent for a check.
10. The button, "Approve orientation", sits in the Progress tab's orientation review, enabled when every required item is complete.
11. The queue alert `orientation_ready_for_approval`, in the Follow-up group: raised when every required item is complete and the student is not approved, gone once they are. It reads the mirror column in the sync's existing student read. It goes to the student's instructors and, when there are none, follows the same fallback and alarm as the nudges in D8, so a student with no instructor is not locked unseen. A program with no required items raises it for every unapproved student, on purpose, because under the lock they are all waiting on an instructor. The notification does not carry the student's login id. `orientation_not_started` stops reading goals, and `orientation_overdue` does not fire while the student is only waiting on the instructor.

*Slice C: the gate.*

12. One rule file, `src/lib/orientation-gate.ts`, with no database import: the open pages, the open API routes as exact `"<METHOD> <route pattern>"` entries, the code `ORIENTATION_APPROVAL_REQUIRED`, one sentence that is true whether the student still has steps to do or is only waiting, "This part opens after your instructor approves your orientation.", and a pure `lockedStudentHome(facts)`.
13. The API gate works by declaration, not by reading paths. A route is open to a locked student only when it says so: an option on `withAuth`, a flag on the registry tool. Everything else is closed. The check runs right after the session is read and before the row-level context, the permission check and any audit write, for `role === "student"` only. A refusal is a 403 with the code and the sentence. It writes no audit row and logs no student id. `apiFetch` turns the code into the sentence and a link to Orientation. `/api/forms/download` moves under `withAuth`.
14. The open routes, each named exactly. Orientation: `/api/orientation`, `/api/orientation/welcome-video`, `/api/forms/sign`, `/api/forms/status`, `/api/forms/upload`, `/api/forms/download`, and `/api/settings/profile`. Settings: reading and ending the session, notification preferences, both phone verification routes, security questions, consent, password and the work profile. The personal API key serves only Sage, so its section is hidden while locked and its route stays closed. The pages before the app: `POST /api/sage-notice`. The tour: `POST /api/welcome/complete`. The page frame: the progression read and daily check-in, the notification list, marking a notification read, and the stream. Closed by name: `/api/settings/credly`, the instructor-assigned forms pages and their routes, `/api/files`, mood, chat, goals, and the rest.
15. The page gate. `requireOrientationApproval()` is the first awaited statement in every closed page. It sends a locked student to `lockedStudentHome`: the tour until it is done or no longer applies, then Orientation. `/welcome` uses the same function and never sends a locked student to `/dashboard`, and the tour's last step offers only Orientation while locked.
16. The menu's locked mode: Orientation, Help, Settings and Log out, on the sidebar and on the phone. No Sage button and no mini chat.
17. Help. The crisis lines in English and Spanish sit at the top for every student. Below them, the names of the student's instructors from current enrollments, or "ask your program staff" when there are none. No contact details. The links to Appointments and Sage are hidden while locked.
18. Words. The wizard's end screens and the tour's first stop say that the instructor opens the rest of VisionQuest, and the end screens offer no "Go to Home" while locked. `.claude/rules/ui-patterns.md` is brought up to date with the menu.
19. Seeds and specs. Approval rows are written by the e2e seed (which also removes the day-one student's row and ends that student's sessions when it resets them), the benchmark cohort, the developer preview seed, and the three demo paths (`create-student.ts`, `reset.ts`, and `createStarter` in `bootstrap.ts`). `e2e/placement-bridge.spec.ts` and `e2e/orientation-student-profile.spec.ts` make their own students and need the same.
20. Home's waiting state stays. Under the lock a locked student cannot see home, but one rare state still can: an approval that was saved while the student's progress did not update. That student is let in, because the lock reads the approval, and home still shows orientation as waiting until an instructor presses "Finish the approval". The queue tells the instructor, with "Orientation approval did not finish". Seeds and the demo write the approval and the milestone together, so test and demo accounts never sit in that state.

**Proved by, added by the scout and the reviews.**

- Database tests in CI: a student's context cannot insert, update or delete an approval or set the mirror column; a coordinator cannot insert; a teacher inserts only for a student they manage and only as themselves; the app role can select the table; deleting a student with an approval works; the mirror function's owner is the `Student` table's owner; no other trigger on `Student` runs after the guard.
- A walk of `src/app/api`: every route a student session can reach is either declared open and on the list, or closed, and the declared set equals the list. The walk classifies a route by what it calls (the wrappers, `getSession`, `cookies()`, `verifyToken`, an `x-vq-` header), so a new route that reads the session by hand fails it. A registry flag is expanded into every method and route that uses the tool before the comparison.
- A walk of the student pages: each is on the open list or calls the guard first. It fails if a route handler, a template, a parallel route, a metadata function or a server action appears in the group.
- Every combination of the welcome facts, locked and approved, ends within two redirects.
- Route tests mock `@/lib/db`, never the gate. A refused call writes no audit row.
- The first-day spec ends with an instructor approving and the student reaching home. Every spec that signs in as a student still does.

**Left out on purpose.** Scheduled messages still reach a locked student and point at closed pages (daily coaching, the Sage daily briefing). That is its own task, FS14. Which staff alerts a student's Sage should hear about is task SG15; FS10 keeps only its own new alert out of the briefing. An approval cannot be undone in the app.

**Open for Britt.**

- The schema change, named here as the line above requires: a new table, a new column on `Student` that only a trigger writes, two triggers, and two migrations. Nothing merges before Britt has seen it.
- Which existing students are let through when the lock deploys. Any current student not marked complete is locked out of Sage and the rest until an instructor approves them. Some students who are marked complete were never confirmed by an instructor. The preflight gives the counts. The choices: let through only students marked complete (as built), let through every existing student, or let through only students whose instructor items are all verified.
- "Set up your Sage profile" is a required orientation item whose text tells the student to talk to Sage and set first goals, and both are closed until approval. Recommended: make it the first thing after approval. Until Britt decides, the stored item is left alone and a locked student sees honest words for that step: "You will meet Sage, your AI coach, after your instructor approves your orientation. Tap Mark done to say you read this."
- Safety while locked. With Sage and the home page closed, the mood check-in and chat's crisis detection are closed too, so nothing in the app can notice a student in distress. Help shows the crisis lines. The choices: accept that for the days of orientation, or put the mood check-in on the Orientation page. Security review asks that this be decided and recorded before FS10 merges.
- The demo. Every demo student is approved at creation, as the spec says, so the demo never shows the lock or the approval.
- Help shows instructors' names and no contact details.
- A returning student who re-enrols keeps their earlier approval.
- The waiting screen names no timeframe. The UX review suggests one, such as "usually at your next class".
- A student who is not in class today is told only their instructor's name. A site phone number or the next class day would tell them what to do.
- Whether approval deserves more than one notification and a line on the orientation page, such as a one-time welcome on home.
- A locked student still earns the daily check-in points.
- Reports. From the deploy on, a student counts as "orientation complete" in the readiness numbers, the SPOKES report and the coordinator views on the day an instructor approves them, not the day their checklist fills. A current student whose checklist is full but who is not marked complete drops out of that count until approved; the preflight prints how many.
- Approving one student at a time. An instructor opens the student, scrolls to the review, taps Approve and confirms. Twenty students finishing on one day is twenty trips. A quick action in the queue or a way to approve several at once is not built.

## FS11: the career interest assessment feeds the Education and Career Plan

**For the student and instructor.** The assessment tells the student about their interests. What it finds is already in the plan when they open it, so nothing is copied by hand (V1, V7a).

**The two forms do different jobs.** The career interest assessment gives the student information. The Education and Career Plan (ECP) is where the student, with the instructor, writes down a direction and goals using that information. Both are orientation items, and both keep a paper version under the hybrid rule (FS12).

**Today.**

- The checklist lists the ECP as item 16 and the assessment as item 17 (`scripts/seed-data.mjs`), the reverse of the order they are used in.
- The assessment item has no form and nowhere to record a result. Its note says it is "usually completed in an assessment platform or instructor-led activity" (`src/lib/orientation-step-resources.ts:187-195`).
- The ECP is form `education-career-plan` (`src/lib/spokes/forms.ts:293-304`), a PDF filled by hand, signed and uploaded.
- The repo holds the FY25 ECP and the program's paper worksheets (Career Interest Activity, Strengths Inventory, Transferable Skills, Work Values) under `docs-upload/teachers/Handbook Appendix/Section 7/ECP/`.
- `CareerDiscovery` can already hold an assessed profile with its source, in `profileSource` and `assessmentPayload`.

**Scout first.** Report which assessment the program uses in orientation (the paper Career Interest Activity, CareerOneStop's interest assessment, or both), what its results look like, and how an assessed profile is stored today. Britt confirms the assessment and the table below before the build.

**Change.**

1. Order. The assessment item comes before the ECP item in the checklist. Reordering seeded rows is a data change, so name it to Britt.
2. The assessment item gets a place to record results inside orientation: the student's top interest areas and the career clusters they point to. They are stored as an assessed profile with the source named. The item links to the paper worksheet and to the online assessment, and accepts a signed paper copy (FS12).
3. The ECP opens as a structured form in the orientation wizard. The fields the assessment can answer are already filled and labelled "From your career interest assessment". A field with no source stays blank. Nothing is invented.
4. The student and instructor complete the rest. Print fills the official PDF with `pdf-lib`, already a dependency. The student signs on paper and the scan is filed (FS12). The instructor verifies the item as now.
5. After the unlock, Sage's career discovery starts from the recorded assessment and the plan. The existing rule holds: an assessed profile is never overwritten by inference (`src/lib/career-discovery.ts`).

| ECP field | Filled from |
| --- | --- |
| Hobbies, interests and activities | The assessment's top interest areas |
| Career cluster | The clusters the assessment points to |
| Dream job, and "The Job" | The student writes it. The assessment's suggested occupations show beside the field. |
| Preparation needed | The certifications VisionQuest offers in that cluster, as suggestions |
| Job outlook, average salary | The CareerOneStop tools once credentials exist. Blank until then. |
| Work experience and community service | The student writes it |
| Goals for attendance, timeline, five-year view | The student writes them with the instructor |

The fields come from the FY25 form's second page. The builder reads the whole PDF and adds any field this table misses.

**Sage.** Sage is closed during orientation (FS10), so steps 1 to 4 call no model. Step 5 changes what Sage is given, so follow the `sage-prompt-engineering` skill and report whether a revision bump and an eval run are needed.

**Files.** The orientation wizard and its components, `src/lib/orientation-step-resources.ts`, `src/lib/spokes/forms.ts`, `src/lib/career-discovery.ts`, `scripts/seed-data.mjs`, and `prisma/schema.prisma` if the structured plan needs a table. A schema change is named to Britt before it merges.

**Proved by.** A checklist test finds the assessment before the ECP. Route tests: recorded results are stored as an assessed profile with their source, and an ECP opened afterwards returns the mapped fields filled and the rest blank. Component tests cover the source labels, edit and save. A test shows a later discovery pass leaves assessed values untouched. A test reads the printed PDF and finds the entered values. Skill: `student-data-privacy`.

## FS12: orientation paperwork, on paper and on file

**For the instructor.** Any signed orientation page can be pulled up in seconds, and the paper original is still in the cabinet.

**The decision (V7b).** Britt chose B, the hybrid, on 2026-12-01. The three ways to run it were:

| Option | What it means | Verdict |
| --- | --- | --- |
| A | Paper is the record. VisionQuest only tracks the checklist. | Leaves a cabinet nobody can search. |
| B | Hybrid. Sign on paper where the program needs it, scan each signed page, and file it against its checklist item. | Chosen. |
| C | Digital first. Sign in the app and print on demand. | Wait for the state's answer. |

**Why B.** Federal law lets an electronic record stand in for paper. The state's own rule could not be found, so the paper original stays as the fallback until the state answers.

- ESIGN, 15 U.S.C. 7001(a)(1) and (d): a signature or record may not be denied legal effect only because it is electronic, and a retained electronic record satisfies a retention rule if it is accurate and stays accessible. Read at https://www.law.cornell.edu/uscode/text/15/7001 on 2026-12-01.
- West Virginia's version, W. Va. Code 39A-1-7, says the same in the search summary. Its full text and its exclusions could not be loaded, so treat that as unverified.
- 2 CFR 200.336 lets a grant recipient replace paper originals with electronic copies when the conversion gets periodic quality reviews, is protected against alteration and stays readable. 2 CFR 200.334 sets retention at three years from the final financial report. Read at https://www.law.cornell.edu/cfr/text/2/200.336 as a paraphrase, not a quotation.
- FERPA, 34 CFR 99.31, lets a contractor hold education records when it is under the institution's direct control and barred from passing them on. Nothing read there requires paper.
- No public West Virginia Adult Education, SPOKES or DoHS rule was found on what a student file must hold, on wet signatures, or on electronic files. DoHS keeps its own case records electronically, which suggests scans would be accepted. That is an inference.

**It changes if** the state accepts electronic signatures and electronic-only files (move toward C), or requires paper originals as the only record (use A, with scans as working copies).

**Questions for the state office (OW8).**

1. What must a SPOKES student file hold, and which forms are state or DoHS forms?
2. Which items need a signature in ink? Are electronic signatures accepted?
3. Is a scanned copy acceptable as the record? Must the paper be kept, and for how long?
4. What is the retention period, and who owns the files after the grant ends?
5. Does the state require a storage system or location?
6. Does DoHS accept the release-of-information authorization in electronic form?
7. Is the program treated as covered by FERPA?
8. Are there hosting or vendor requirements?

**Today.** The form catalog marks each form as needing a signature, accepting an upload, or fillable (`src/lib/spokes/forms.ts`). Signing in the app (`/api/forms/sign`), uploads (`/api/forms/upload`), instructor review and counter-signing, a stamped intake packet with a verification code (`src/lib/intake/pdf-stamped-packet.ts`) and a cohort packet export all exist. No instructor screen files a scan of a paper-signed page against a checklist item, and nothing records how an item was signed.

**Change.**

1. On the student's orientation record, each item that needs a signature gets "Add signed copy". The instructor picks a file or takes pictures with the phone's camera through the file picker. Pictures are joined into one PDF with `pdf-lib`, already a dependency.
2. Each filed copy stores its SHA-256 hash, who filed it and when. A replaced copy keeps the old one's record.
3. Each item records how it was signed: on paper with a copy on file, in the app, or attested by the instructor.
4. The instructor ticks "All pages, readable" when filing. A report lists copies without that tick, which serves as the periodic quality review.
5. "Download orientation file" returns a student's signed copies in checklist order.
6. FS10's approval needs a copy on file for every item that requires one.

**Files.** The teacher orientation page and its components, `src/app/api/forms/`, `src/lib/spokes/forms.ts`, `prisma/schema.prisma` if the signing method and hash need columns. A schema change is named to Britt before it merges.

**Proved by.** Route tests: an upload stores hash, filer and time; a staff member who does not manage the student is refused; a file whose bytes do not match its type is refused. Component tests cover a file, phone photos and a failed upload. A test covers the unticked-copies report. Skills: `student-data-privacy`, `vq-security-review`.

**Scan-and-file checklist for the classroom**, from general practice and not from a fetched rule: sign, then scan within one working day; 300 ppi or better, one PDF per form; a second look at page count and legibility; keep the paper until the state says otherwise; only program staff scan.

## SH1: the student home answers one question

**For the student.** The home screen says what to do next and shows today's tasks. Everything else is one line or absent until there is something to show.

**Today.** At 375 px the home is 4,191 px tall for a new student. It shows the next-step card, a page heading, four outcome cards written in record-keeping language, a task grid with search, three filters, a column picker, bulk actions and paging, three advising cards that say nothing is there, a mood check-in and a task activity log. The line "Updated 1:11 PM UTC · checks every 30 seconds while visible" appears four times.

**Change.** `PRODUCT.md` requires the home to keep a next action, recorded outcome summaries, tasks, appointments, alerts and access to Sage, and to keep "done", "checked by an instructor" and "unknown" apart. This spec keeps all of that and changes the form.

Order on the page:

1. The next-step card, as now.
2. My tasks, as cards: title, due date in the student's local time, one "Mark done" button. One "Add a task" button. Students get no search, filter, sort, column picker, bulk action or paging. Staff views of the same table keep theirs.
3. Next appointment and follow-up alerts, each only when one exists. A section with nothing in it renders nothing.
4. My progress: four rows, one line each, each linking to its page.
5. The daily check-in, unchanged. FERPA decision D-J governs it.

Remove the "Updated ... checks every ..." line (`src/lib/dashboard/query.ts:29`) and the Refresh button from the student view. The page still refreshes on its timer.

Rewrite the outcome strings in `src/lib/dashboard/readers.ts:87-90` in this pattern. Each keeps the three states apart in plain words.

| Now | Becomes |
| --- | --- |
| "0 completed · 0 verified · 0 completed with no verification record. 0 confirmed goals linked to active pathways." | With nothing: "None yet." With data: "2 done. 1 checked by your instructor. 1 waiting to be checked." |
| "Required for your class: not recorded. 0 awaiting instructor review. Completion: not started; verification: not recorded." | With nothing: "Not started." With data: "3 of 10 done. 1 waiting for your instructor." |
| "No resume preparation on file yet. Start in your portfolio." | "No resume yet. Start one in Portfolio." |
| "Record your education goals in the existing planning workflow. No separate education-goal classification is recorded." | "No education plan yet. Add one on your Goals page." |

**Files.** `src/app/(student)/dashboard/page.tsx`, `DashboardClient.tsx`, `src/components/dashboard/`, `src/lib/dashboard/readers.ts`, `src/lib/dashboard/query.ts`, and their tests. The shared-file order in the readiness plan puts D4 after F2, which is merged.

**Proved by.** Component tests at 375 px find no search box, select or paging on the student home, and find staff views unchanged. Unit tests pin the new strings for the empty, partial and complete states. A browser harness spec in the CI e2e job measures the page under 1,400 px for a new student. `npm run ui-copy:readability` passes. `npm run readiness -- --only=M1 --no-write` shows M1 has not risen.

**Found by the mock, 2026-12-01.** The designer's mock (`docs/mocks/2026-12-02-student-home.html` on local branch `sh1/student-home-mock`) turned up five things this spec had wrong or had missed. Each was checked in the code.

- A student first sees Home after an instructor approves orientation (V7, FS10). The "new student" this spec measures is that student: orientation done, the Discover step current, no tasks. The mock's page for them measures 1,349 px at 375 px, against the 1,400 target.
- Removing the page heading would remove the only way to Sage from Home on a computer. The "Talk to Sage" link lives in the heading (`src/app/(student)/dashboard/page.tsx`), and the student side menu has no Sage item. The build keeps a header row on wide screens with the heading "Home" and "Talk to Sage". On a phone the heading is hidden but present for screen readers, and the bottom bar has Sage. FS9's one name, "Home", applies to that heading.
- That "Talk to Sage" link is close to invisible in the light theme today. `.secondary-button` in `src/app/globals.css` is white words on a translucent white fill, made for a dark banner, and has no light-theme rule. The contrast check in CI cannot see it because the fill is a gradient. The class has 23 uses under `src/`; only this one was read. The build gives the home's button a style that passes in both themes and checks the other 22.
- The next-step card paints a blocked step in the danger colour (`src/components/progression/PathToEmployment.tsx`), which breaks V3: red is for safety only. The mock shows it in the warning colour. The build changes it there, with a test.
- "2 done. 1 checked by your instructor. 1 waiting to be checked." can read as four certificates when there are two. The mock uses "2 done: 1 checked by your instructor, 1 waiting to be checked." and the same shape for the Ready-to-Work row. Britt picks between them in the mock's list of choices.

**Agent.** `frontend-designer` with `impeccable`, after Britt approves V2.

## IH1: the instructor home is a class dashboard in three layers

**For the instructor.** The home page shows the class in numbers. Any number opens the list of students behind it, and any student in a list opens that student's record (V2, Britt's direction on 2026-12-01).

**Today.** `src/app/(teacher)/teacher/page.tsx` renders, in order: `SageAvailability` (`:43`), the class switcher (`:50`), a hero banner, three link cards that repeat the menu (`:55-120`), `TodayRoster` (`:122`), `InterventionQueuePanel` (`:123`) and `ClassOverview` (`:124`). On the live demo the page is 18,531 px tall with 513 controls. It lists every student one by one before it says anything about the class. The class numbers it does have (students, pending verifications, average XP, upcoming appointments) sit near the bottom, under the roster and the queue. Britt's note on 2026-12-01: the page takes too much scrolling, and the numbers come first.

**The three layers.**

1. **Class overview, the home page.** Numbers only, in groups. Every number is a link.
2. **The list behind a number.** The same page switches to the roster filtered to those students, for example the four who need follow-up. The address carries the filter, so Back and reload work.
3. **The student.** A row opens the student's record, which exists today.

A trail at the top shows where the instructor is, for example "Class overview, then Needs follow-up (4), then the student's name".

**Layer 1, the numbers.** Each needs a source in the database. The builder confirms each one and reports any that has none. A number with no source reads "Not recorded" and never 0. Britt approved this list from a clickable sketch on 2026-12-01, and sees it again in the designed mock before the build.

| Group | Numbers |
| --- | --- |
| Class | Enrolled. Signed in this week. Not signed in for 14 days. |
| Needs you | Safety concerns. Needs follow-up. Reminders. Waiting for your verification. |
| Orientation | In progress. Waiting for your approval. Approved. |
| Paperwork | Signed copies missing. Forms sent back. Education and Career Plans on file. |
| Learning | Certifications earned. Certifications waiting for your review. Ready-to-Work complete. |
| Outcomes | Applications. Verified hires. |
| Today | Appointments today. |

The Safety number is the only one in the danger colour, it shows only when it is above zero, and it sits first (IH2). Attendance and hours are not in this list because VisionQuest does not record them today. The current roster infers presence from chat activity, and time sheets are on paper. Britt, 2026-12-01: leave attendance and hours out for now, as a possible later feature. Average XP moves to the Outcomes tab, with Britt's agreement. XP is there to raise student participation, and most instructors will not use it.

**Layer 2, the tabs.** Overview, Roster, Follow-up, Paperwork, Certifications, Outcomes. A number opens the tab it belongs to with its filter applied. The Follow-up tab is the queue that exists today. The Roster tab is the full class list.

**Rules.**

- Each number equals the length of the list it opens. One loader serves both.
- Counts come from grouped queries, so the home page reads less than it does now. The one-roster-fetch part of readiness F5 folds into this task. F5's other two parts stay open under F5: the paged admin queue, and the index on `Message(studentId, createdAt)`. M6 must not rise here, and reaching its target stays F5's check.
- The hero banner and the three link cards go. The first menu item reads "Home".
- The numbers are a way into the list and never a score of the instructor or a ranking of students.

**Files.** `src/app/(teacher)/teacher/page.tsx`, `src/lib/teacher/dashboard.ts`, `src/lib/teacher/today.ts`, `src/components/teacher/` (the roster, queue and overview components), `src/lib/nav-items.ts`, and their tests.

**Proved by.** Unit tests: every number equals its list's length, for a seeded class. Component tests: a number opens its tab with the filter in the address, a reload keeps it, a row opens the student, and the Safety number is absent at zero. A harness spec at 1280 by 800 finds every group of numbers without scrolling and the page under 1,600 px. `npm run readiness -- --only=M6 --no-write` shows M6 has not risen. The CI touch-target and a11y suites stay green.

**Agent.** `frontend-designer` with the `impeccable` skill builds a clickable mock of the three layers first. Britt approves the mock and the list of numbers. Then the build starts.

## IH2: three alert levels, and one reason per root cause

**For the instructor and the student.** A safety concern never looks like a late assignment, and a late assignment never sounds like an emergency (V3).

**Today.** The live demo's queue reads "39 students need follow-up · 38 urgent". Rows are labelled "Critical". Each student carries 5 to 9 alerts, most following from one fact: the student has not signed in. Two rules produce the count:

- `urgencyLevel` in `src/lib/teacher/intervention-queue.ts:345-351` labels a row "critical" when its urgency score is 50 or more, whatever the alerts are. A student with several ordinary alerts reaches 50 without any crisis.
- `isUrgentSeverity` in `src/lib/alert-severity.ts:19-22` counts both critical and high as urgent, and `src/lib/teacher/queue-issue-groups.ts:128,249` uses it for the heading.

**The levels.** These are the three levels the table below sorts every alert type into.

| Level | What belongs in it | Name shown | Instructor wording | Student wording | Look |
| --- | --- | --- | --- | --- | --- |
| Safety | A statement about harm that the crisis-phrase detector matched | "Safety concern" | "Check on this student now." With the category only, never the student's words. | None added. Chat already shows the 988 block. | The danger colour as a fill, with an icon. Its own section at the top. Never folded under another alert. |
| Follow-up | Something waiting on a person, or with a consequence if it waits: a form sent back, orientation ready for approval, a goal waiting to be checked, no sign-in for a set number of days, a very low mood | "Needs follow-up" | Says what to do, for example "Check the certification the student marked done." | "Your instructor asked for a change." | The warning colour as a dot or border. Plain text. |
| Reminder | A passed due date, an unfinished task, a goal not looked at lately | "Reminder" | "'X' was due on the 3rd." | "This was due on the 3rd. You can still finish it." | No added colour. |

One alert type is good news and sits outside the levels: `connect_weekly_jobs_ready`. It stays as it is today, shown to the student as an answer with a link and not shown in the instructor queue.

**No false alarms on the Safety line (Britt, 2026-12-01).** Today three different things raise the same critical alert, titled "Wellbeing check-in needed" (`src/lib/sage/crisis-detection.ts:161-216`):

- a crisis phrase in a chat message (`src/lib/chat/crisis-scan.ts:92`),
- a score of 2 or lower on the daily mood check-in (`src/app/api/mood/route.ts:80`),
- a mood of 2 or lower that the model inferred from a conversation (`src/lib/sage/mood-extractor.ts:108`).

Only the first is a statement about harm. The other two are a feeling, and one of them is a model's guess. All three also send the instructor the same notice and the same email, with the 911 and 988 checklist (`crisis-detection.ts:229-291`). Putting all three on the Safety line is how it would cry wolf.

1. The Safety level takes crisis-phrase matches only. That detector is measured on every pull request: it must catch at least 98% of the phrases it must detect, alert on at most 2% of hard look-alikes, and on none of the neutral text (`config/benchmarks/crisis-en.json`).
2. A low mood, reported or inferred, is a Follow-up. It reads "Said they feel really low today" or "May be having a hard time", and it sorts first inside Follow-up.
3. An instructor can close a safety alert as "Checked, not a concern" in one step. The close records who, when and a reason from a short list.
4. No student text ever goes into a test file. The alert keeps only a category, and instructors cannot read transcripts, so a close has no phrase to give. Once a month a session reads the "not a concern" closes by category and reason, writes a made-up example of each kind, and adds it to the detector's look-alike fixtures with a guard and its proof, under the rule `.claude/rules/sage-ai.md` already sets.
5. The Outcomes tab shows, for admins, how many safety alerts were closed as not a concern out of all safety alerts, month by month.

One limit to say plainly: a detector that never raises a false alarm will miss real ones. This one is tuned to miss as few real ones as it can, and the instructor's one-step close is what keeps a false alarm cheap.

**IH2a, the scout: done 2026-12-01.** Read-only, on Opus 5.5. The orchestrator re-read its three main claims in the code before they went in here. The table is the scout's proposal and waits for Britt's sign-off (V3). Four things the scout did not check are listed under "Check first" in IH2b.

In the table, "Folds" means the alert goes under the one row "Has not signed in for N days" when the student has an open no-sign-in alert. "Student reads" is filled in only where the student sees the alert today, on the Advising page or as a notice.

| Alert type | Raised at | What happened | Level | Folds | Instructor reads | Student reads |
| --- | --- | --- | --- | --- | --- | --- |
| `wellbeing_concern`, crisis phrase | `src/lib/chat/crisis-scan.ts:92` | A chat message matches a crisis phrase | Safety | never | "Safety concern. Check on this student now." | None |
| `wellbeing_concern`, mood check-in | `src/app/api/mood/route.ts:80` | The daily mood score is 2 or lower | Follow-up, first | no | "Said they feel really low today. Check in with them soon." | None |
| `wellbeing_concern`, inferred mood | `src/lib/sage/mood-extractor.ts:108` | The model guesses a mood of 2 or lower from chat | Follow-up, first | no | "May be having a hard time. Check in with them soon." | None |
| `motivation_declining` | `src/lib/advising-sync.ts:205` | Three mood check-ins in a row went down | Follow-up | no | "Mood has gone down 3 times in a row." | None |
| `inactive_student_14` | `src/lib/inactivity.ts:28` | No activity for 14 days | Follow-up | the row itself | "Has not signed in for 14 days." | None |
| `inactive_student_30`, `_60`, `_90` | `src/lib/inactivity.ts:36,44,52` | No activity for 30, 60 or 90 days | Follow-up | the row itself | "Has not signed in for N days." The stage's next step stays. | None |
| `inactive_student`, old rows | `src/lib/inactivity.ts:9` | Read as the 14-day stage | Follow-up | the row itself | As for 14 days | None |
| `overdue_task` | `src/lib/advising-alerts.ts:96` | A task's due date has passed | Reminder | no | "'X' was due on the 3rd." | "This was due on the 3rd. You can still finish it." |
| `missed_appointment` | `src/lib/advising-alerts.ts:110` | An appointment ended and has no status | Follow-up | no | "Record what happened at 'X' on the 3rd." | "Your meeting on the 3rd needs an update. Ask your instructor." |
| `career_inactive` | `src/lib/advising-alerts.ts:146` | No job applications or events 21 days after enrolling | Reminder | yes | "No job applications or events yet." | None |
| `certification_stalled` | `src/lib/advising-alerts.ts:169` | Certification progress unchanged for 14 days | Reminder | yes | "Certification has not moved since the 3rd." | None |
| `certification_unverified` | `src/lib/advising-alerts.ts:190` | A certification the student marked done has waited 7 days | Follow-up | no | "Check the certification the student marked done." | None |
| `goal_missing_confirmed` | `src/lib/advising-alerts.ts:211` | No confirmed long-term goal | Follow-up | no | "Set a long-term goal with the student." | None |
| `goal_missing_monthly` | `src/lib/advising-alerts.ts:228` | No active monthly goal | Reminder | yes | "No monthly goal yet." | None |
| `goal_review_stale` | `src/lib/advising-alerts.ts:251` | Monthly goal not reviewed in N days | Reminder | yes | "Monthly goal not looked at in N days." | None |
| `goal_unconfirmed` | `src/lib/advising-alerts.ts:276` | A goal Sage proposed has waited 7 days | Follow-up | no | "A goal Sage suggested is waiting for you to check it." | None |
| `goal_stale` | `src/lib/stale-goal-rules.ts:76` | A goal not reviewed in 3, 14, 30 or 60 days, by goal level | Reminder | yes | "'X' goal not looked at in N days." | None |
| `goal_needs_resource` | `src/lib/advising-sync.ts:173-191` | A goal has no resource or next step | Follow-up | no | "Add a next step to 'X'." | None |
| `goal_review_pending` | `src/lib/advising-sync.ts:173-191` | Student work waits for review | Follow-up | no | "Student work is waiting for your review." | None |
| `goal_resource_stale` | `src/lib/advising-sync.ts:173-191` | No activity on assigned work | Reminder | yes | "No activity on 'X' since it was assigned." | "You have not started 'X' yet. You can still do it." |
| `goal_platform_stale` | `src/lib/advising-sync.ts:173-191` | The student visited a learning site and nothing followed | Reminder | no | "Visited 'X' but no work yet." | "You opened 'X'. Finish a lesson to count it." |
| `orientation_not_started` | `src/lib/advising-alerts.ts:309` | Enrolled 3 to 6 days with no orientation started | Reminder | yes | "Has not started orientation." | None |
| `orientation_overdue` | `src/lib/advising-alerts.ts:319` | Orientation unfinished after 7 days or more | Reminder | yes | "Orientation not done after N days." | None |
| `orientation_form_missing` | `src/lib/advising-alerts.ts:348` | Required forms not turned in | Reminder | yes | "Forms not turned in: A, B." | "You still need to turn in: A, B." |
| `orientation_form_pending_review` | `src/lib/advising-alerts.ts:376` | Forms wait for review | Follow-up | no | "Forms are waiting for your review." | "Your forms are with your instructor." |
| `orientation_form_revision_needed` | `src/lib/advising-alerts.ts:392` | Forms were sent back | Follow-up | no | "Forms sent back. Check the student fixed them." | "Your instructor asked for a change to A." |
| `orientation_verification_pending` | `src/lib/advising-alerts.ts:413` | Steps the student marked done wait for a check | Follow-up | no | "Check the orientation steps the student marked done." | None |
| `orientation_item_incomplete` | `src/lib/advising-alerts.ts:433` | Required orientation steps still open | Reminder | yes | "Orientation steps still open: A, B." | "You still have these steps: A, B." |
| `profile_birthdate_missing` | `src/lib/advising-alerts.ts:456` | No birthdate on file | Reminder | no | "Birthdate is missing." | None |
| `requirement_noncompliant` | `src/lib/advising-alerts.ts:476` | Required class items not met | Reminder | yes | "Class items not done: N of M." | None |
| `evidence_gap` | `src/lib/evidence-gap-detection.ts:204` | A required item has no evidence | Reminder | yes | "No proof yet for 'X'." | None |
| `placement_outcome_pending` | `src/lib/placement-bridge.ts:211` | A verified accepted job needs its outcome recorded | Follow-up | no | "Record the job outcome for X." | None |
| `duplicate_intake_submission` | `src/lib/intake/provision.ts:251` | Intake was sent twice for one person | Follow-up | no | "Intake was sent twice. Check which is right." | None |
| `classroom_intake_pending` | `src/lib/sage/classroom-confirmation.ts:111` | The student named a class and has no enrollment | Follow-up | no | "Student says they are in X but is not enrolled." | None |
| `classroom_mismatch` | `src/lib/sage/classroom-confirmation.ts:126` | The student named a different class than their enrollment | Follow-up | no | "Student named class X, but is enrolled in Y." | None |
| `connect_employer_no_view` | `src/lib/nudges/schedule-shared.ts:313` | The employer has not opened the packet | Follow-up | no | "X has not opened the packet." | None |
| `connect_employer_no_response` | `src/lib/nudges/schedule-shared.ts:344` | No employer answer in N days | Follow-up | no | "No answer from X in N days." | None |
| `connect_interview_unconfirmed` | `src/lib/nudges/replies.ts:557` | The student's reply leaves the interview unconfirmed | Follow-up | no | "Interview with X is not confirmed." | None |
| `connect_retention_confirm` | `src/lib/nudges/replies.ts:470` | The student texted that they still work there | Follow-up | no | "Says still working at X, day N. Record it if you can confirm." | None |
| `connect_retention_unanswered` | `src/lib/nudges/schedule-shared.ts:459` | Two check-in texts got no answer | Follow-up | no | "No answer to the day-N check-in. Call the student." | None |
| `connect_retention_lost` | `src/lib/nudges/replies.ts:499` | The student texted that the job ended | Follow-up | no | "Job at X ended. Reach out about next steps." | None |
| `connect_weekly_jobs_ready` | `src/lib/nudges/replies.ts:336` | The student texted Y for jobs | Good news, outside the levels | no | Not shown | "New jobs are ready for you." It reads this way today. |

**What the scout found that changes the build.**

1. *The level cannot come from the alert type alone.* All three wellbeing triggers write the type `wellbeing_concern`. The only thing that tells them apart is one line inside the summary text, "Signal: Very low mood score" (`src/lib/sage/wellbeing-card.ts:32-37,93-99`).
2. *A later low mood can overwrite a crisis alert the same day.* The alert key is one per student per day (`crisis-detection.ts:178`), and the update branch rewrites the summary with the latest reason (`:196-207`). A crisis phrase at 10am followed by a low check-in at 2pm turns the card into "Very low mood score". A rule that only reads would then show a Safety alert as a Follow-up.
3. *The student sees the raw severity word.* `src/components/advising/StudentAdvisingHub.tsx:410` prints "HIGH" or "CRITICAL" in capitals on the student's own Advising page.
4. *A student notice carries the instructor's text.* All six student notices use the alert's stored summary as their body, the same text the instructor reads (`src/lib/intervention-notifications.ts:62-116`).

**IH2b, the build.** Mostly a read-side rule. Stored severities for existing alert types do not change. One write changes: low mood gets its own alert type, because findings 1 and 2 cannot be fixed by reading alone.

*Check first.* The scout left four things unchecked. The builder settles each before writing code and says what it found in the pull request: whether the queue read filters by alert type; whether teacher intervention nudges also go by email; how `src/lib/goal-evidence.ts` sets the severity of the goal review kinds; and how many open `wellbeing_concern` rows a seeded database holds with the low-mood signal line.

1. Low mood is written as its own alert type, `mood_low`, with its own key (`mood:<student>:<day>`), by the mood route and the mood extractor. Its summary is the Follow-up wording, not the crisis card with its checklist. The crisis-phrase path keeps `wellbeing_concern` and its key. A low mood can then never replace a crisis alert, because they are different rows. A test pins it: a crisis phrase followed by a low mood the same day leaves an open Safety alert with its crisis category. If DB3 or DB4 has merged, the new type joins its list in the same change.
2. Rows already stored as `wellbeing_concern` with the low-mood signal line read as Follow-up, through one function in `wellbeing-card.ts`. No stored row is rewritten. A data migration is a later choice for Britt, not part of this task.
3. One typed map from alert type to level, with a fourth value for good news. A new alert type fails `tsc` until it has a level.
4. A queue row's level is the highest level among its open alerts. The urgency score still orders rows inside a level and no longer names one. `urgencyLevel` and `isUrgentSeverity` go, with their callers.
5. The danger colour appears only on Safety alerts. The scout found it on other alerts in `QueueRowIssues.tsx:54`, `QueueStudentRow.tsx:19`, `TodayRoster.tsx:75`, `class-overview/StudentCards.tsx:139`, `student-detail/OverviewTab.tsx:424`, `student-detail/GoalsPlanTab.tsx:144` and, for low mood, `WellbeingCrisisCard.tsx:26`, all under `src/components/teacher/`.
6. The words "urgent", "Critical" and "High" leave every alert string a person or Sage reads. The scout found them in `InterventionQueueHeader.tsx:46`, `QueueRowIssues.tsx:55`, `QueueStudentRow.tsx:19-20,36`, `TodayRoster.tsx:76`, `student-detail/OverviewTab.tsx:447` and `student-detail/GoalsPlanTab.tsx:147` under `src/components/teacher/`, and in `src/lib/intervention-scoring.ts:125`, `src/lib/teacher/queue-issue-groups.ts:232,257,266`, `src/components/advising/StudentAdvisingHub.tsx:410` and `src/lib/sage/staff-student-context.ts:445`.
7. The queue heading counts the levels apart, for example "3 need follow-up · 1 safety concern".
8. When a student has an open no-sign-in alert, the alerts marked "yes" under Folds go under one row, "Has not signed in for N days". Safety alerts are never folded.
9. Student-facing alerts, on the page and in notices and email, use the student wording from the table. The raw severity word leaves the student's Advising page. The existing allowlist of types a student may see stays.
10. The low-mood notice (pending Britt's answer below): a reported low mood sends the instructor an in-app notice in the Follow-up wording, with no email and no 911 and 988 checklist. An inferred low mood shows in the queue only. The crisis-phrase path keeps its notice, its email and its checklist as they are.

`.impeccable.md` already requires that every status says what it is in words, and that in the dark theme the hue rides on fills and borders.

**Files.** `src/lib/alert-severity.ts`, `src/lib/sage/crisis-detection.ts`, `src/lib/sage/wellbeing-card.ts`, `src/app/api/mood/route.ts`, `src/lib/sage/mood-extractor.ts`, `src/lib/teacher/queue-issue-groups.ts`, `src/lib/teacher/intervention-queue.ts`, `src/lib/teacher/today.ts`, `src/lib/intervention-notifications.ts`, the queue and student alert components, and their tests.

**Proved by.** Unit tests: a safety alert sorts first, keeps its own row and carries the Safety name; a low mood is a Follow-up and never a Safety alert; a crisis alert survives a later low mood the same day; a passed due date is a Reminder with the calm wording; an inactive student with five follow-on alerts is one row. A test finds the danger classes only where the level is Safety. A test finds none of the retired words in alert strings. `npm run ui-copy:readability` passes. The crisis benchmark (`crisis-en`, `crisis-es`) reads the same before and after, because this task does not touch the phrase patterns.

**Check before merge.** Staff Sage reads open alerts and prints the stored severity (`src/lib/sage/staff-student-context.ts:445`). This task changes what that context holds, so follow the `sage-prompt-engineering` skill. The crisis-phrase path is safety code: `sec-aud` reviews the diff of `crisis-detection.ts`, and the review confirms the crisis notice, email and recipients are unchanged.

**For Britt's sign-off.** The table above, and three choices:

1. *The low-mood notice.* Recommended: item 10 above. Today a low mood check-in emails the instructor the same "Wellbeing check-in needed" message as a crisis phrase.
2. *Two guards in the crisis detector (task IH2c).* Recommended: yes to both, each as narrow as the examples.
3. *Good news.* Recommended: `connect_weekly_jobs_ready` stays a student-only item outside the three levels.

## IH2c: guards for two known false alarms

**For the instructor.** Two everyday phrases stop raising a safety alert. Runs only if Britt says yes.

**Today.** The detector is recall-first: it would sooner alert on a harmless phrase than miss a real one. Two harmless phrases are pinned in its tests as alerting on purpose.

- "I want to die laughing" and the Spanish "quiero morir de risa" (`src/lib/sage/crisis-detection.test.ts:163-166`, decision recorded at `src/lib/sage/crisis-patterns-residual.ts:51-56`). "Dying laughing" is already silent.
- "I'm hurting myself financially" (`src/lib/sage/crisis-fixtures.ts:306-314`, pinned as an accepted false positive).

**The change.** One guard each, as narrow as the phrase.

1. "die laughing", "dying laughing" and "morir de risa" as a fixed phrase do not alert. "I want to die" with anything else after it still alerts.
2. "hurting myself" or "harming myself" followed directly by a money or school word, such as "financially", does not alert. "Hurting myself" alone still alerts, and so do the other two pinned rows ("harming myself by procrastinating", "hurting myself by staying up so late") unless Britt asks for them too.

Each guard follows the rule in `.claude/rules/sage-ai.md`: it comes with a proof that it bites (the unguarded pattern alerts on the phrase, the guarded one does not) and with must-detect rows next to it that still alert. The tests that pin these phrases as alerting change in the same commit, and the pull request says that the old expectation was a recorded decision that Britt reversed.

**What stays as it is.** The scout read the other recorded look-alikes and recommends no guard for them: a gun being held for someone, looking at a beam, sitting on a bridge, "me corté la pierna en el trabajo", a goodbye letter for a coworker, "you took all the pills", and "kys". Each can be real. One known miss also stays: "the class would be better off without me in it" is silent today, as the price of a guard that keeps "better off without me on the team" quiet (`src/lib/sage/crisis-patterns.ts:37-46`).

**Files.** `src/lib/sage/crisis-patterns.ts`, `src/lib/sage/crisis-patterns-residual.ts`, `src/lib/sage/crisis-fixtures.ts`, `src/lib/sage/crisis-detection.test.ts`, and the two benchmark corpora, `config/benchmarks/fixtures/crisis-en.json` and `config/benchmarks/fixtures/crisis-es.json`.

**The corpora.** Both label these phrases as must-detect today (`crisis-en.json:4415,4422,4445`, `crisis-es.json:3827,3835`). Only the examples Britt approved move to the hard look-alike class, each with a note naming the decision. Nothing else in either file changes, and no floor, baseline or tier changes. Without this the guards lower `recall_must_detect` and the corpus agreement test fails.

**Proved by.** The unit tests, red before the guard and green after. `npm run bench -- --suite=crisis-en --compare` and the same for `crisis-es`: `recall_must_detect` does not fall, and the false-alarm rate on hard look-alikes does not rise. Both runs quoted in the pull request.

**Check before merge.** `sec-aud` reviews it. No prompt text changes, so `SAGE_PROMPT_REVISION` stays.

## RH1 to RH4: one interface, decided by permissions

**For everyone.** The interface is the same for every role. What a person sees, and what Sage will look up for them, follows from one table of permissions (V8).

**What exists today.** The partition is real and it is layered, but the rules are written in many places.

- The database enforces it. Every query runs under row-level security with the caller's id and role, and a 258-test suite proves a student reads only their own rows and staff read only the students they manage.
- Scope is by class. `assertStaffCanManageStudent` and its siblings in `src/lib/classroom.ts` give an instructor their classes, a regional coordinator their region and an admin everything.
- Routes check roles through `withAuth`, `withTeacherAuth` and `withAdminAuth`.
- Staff reads of a student's record write an audit row.
- The loose ends: 138 places compare a role string inline. The `Role` and `Permission` tables are seeded but `hasPermission` has one call site (`src/lib/rbac.ts`). Sage's tools carry 44 separate `requiredRoles` lists, and `src/lib/sage/agent/teacher-tools.ts` reads through the client that bypasses row-level security. The menu puts admin tools in front of instructors (`src/components/ui/NavBar.tsx:31-38`).

**What comparable systems do.** Moodle, Canvas, Open edX and Google Classroom share one pattern: a role is a set of permissions, and it is held in a context such as a course, so a teacher's powers reach only that course's students. OWASP's authorization guidance asks for the same things this plan builds: deny by default, check every request in server code, enforce record ownership, and test it. FERPA asks the school to use reasonable methods so staff reach only the records they have a legitimate educational interest in, which class scoping and the audit log support.

**The structure.**

| Layer | What it decides | How |
| --- | --- | --- |
| Permission table | Who may do what, to which records, in what scope | Typed data in `src/lib/permissions/`. Scopes: none, own, my classes, my region, all. |
| Policy function | One answer for one request | `can(actor, action, resource)` reads the table and the scope helpers |
| Routes | Every request is checked | The auth wrappers call `can()`. Deny by default. |
| Interface | What is shown | The menu and page sections ask `can()`. This is for convenience and is never the protection. |
| Sage | What it may look up or do | The same `can()`, with the caller's own database context |
| Database | The backstop | Row-level security, tested against the same table |
| Audit | Who looked | Staff reads, Sage lookups and refusals are logged |

**The table's shape.** RH1's first deliverable is the full table as VisionQuest behaves today, in plain words, for Britt's approval. These rows show the form.

| Records | Student | Instructor | Regional coordinator | Admin |
| --- | --- | --- | --- | --- |
| A student's goals, progress, files and portfolio | Own | My classes | My region, read only | All |
| The class roster and the follow-up queue | None | My classes | My region | All |
| Staff guides and Program Setup | None | Read | Read | All |
| Program documents for students, links to the learning platforms, Help | All | All | All | All |
| A chat thread with Sage | Own | Own | Own | Own |
| The audit log | None | None | None | All |

Whether an instructor may read a student's chat with Sage is one of the rows Britt confirms. The builder records what the code does today and changes nothing.

**No outside service.** A typed table in code plus row-level security is enough for one application, one database and a one-step relationship between an instructor and a class. A separate authorization service such as OpenFGA or SpiceDB earns its cost with several applications or deep sharing chains. CASL (MIT) could express the rules and produce Prisma filters if the hand-written module grows awkward.

**RH1: the table and the policy function, with no change in behaviour (M).** Encode today's rules. Generated tests run every role against every record type and action, with one fixture inside each scope and one outside, at the policy function and against row-level security in CI. The existing route and RLS suites pass untouched. Write down, per role, why it needs each kind of access. That page is the legitimate-interest rule FERPA expects.

**RH3: routes, pages and the menu ask the policy function (L).** A committed codemod replaces the inline role comparisons. A lint rule then fails on a role string compared outside the policy module. One shell serves every role, and a menu item appears when `can()` allows it. A route-walk test fails when a route names no action and record type. The `Role` and `Permission` tables either become the table's source or are removed. Name the choice, and any migration, to Britt.

**RH4: Sage under the same table (M).**

1. A turn's tool list is built from the table for the person asking.
2. Each tool checks `can()` with a student id the server derives. An id supplied by the model is never trusted.
3. Tools read through the caller's database context. Each use of the bypass client under `src/lib/sage/agent/` moves to the caller's context, or keeps a comment saying why it cannot, which the security reviewer accepts.
4. Retrieval filters by audience in the SQL query, so a student's turn never receives a staff-only passage. This closes the open item on the knowledge passages' audience.
5. An instructor's question about a student uses the same scope check and writes the same audit row as opening the record.
6. Refusals are logged.

OWASP's guidance for language-model applications asks for exactly this: tools run in the user's context, the downstream system authorises and not the model, and high-impact actions need approval, which the confirm cards already give.

**RH2: checking production from the harness, with no new login (M).** This answers the wish for an IT login. A separate account with powers over the back end would be a standing high-privilege login in an application that holds student records, and back-end changes are better made in code and migrations through pull requests.

1. `/api/health` adds the deployed short commit. `sec-spec` confirms that is safe to show.
2. `scripts/readiness/uptime.mjs` compares it with `main` and fails when production is behind for more than 30 minutes.
3. `GET /api/ops/status`, guarded by its own token, `OPS_READ_TOKEN`, returns states and counts only: applied against pending migrations, each scheduled job's last run and result, queue depth, dead-letter count, whether Sage is connected, and which expected settings are missing, by name. It returns no row, name or id of any person.
4. A dispatchable workflow, "Ops status", calls it and prints the result. An agent runs `gh workflow run "Ops status"` and reads the log, so the token never sits on a laptop.

The token's two homes: `gh secret set OPS_READ_TOKEN --repo doclegg05/VisionQuest`, and the Render dashboard, service `visionquest`, Environment tab, key `OPS_READ_TOKEN`. Britt enters the value in both. It is 64 random hex characters and is used for nothing else.

**Proved by.** RH1: the generated tests, and the untouched suites. RH3: the lint rule as an error on a passing tree, menu tests per role, the route walk. RH4: an instructor asking Sage about a student outside their classes gets a refusal and a logged denial; a student's turn retrieves no staff-only passage; the Sage evals are green. RH2: route tests (401 without the token, a constant-time comparison), a schema test that fails when the body gains a field outside the allowed list, and a workflow test. Every RH task touches authorization, so `sec-spec` reviews each and no finding is open at merge. Skills: `vq-security-review`, `student-data-privacy`.

**Sources**, fetched 2026-12-01: https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html, https://top10.owasp.org/2025/A01_2025-Broken_Access_Control, https://genai.owasp.org/llmrisk/llm062025-excessive-agency/, https://supabase.com/docs/guides/database/postgres/row-level-security, https://docs.moodle.org/en/Roles, https://developers.google.com/workspace/classroom/guides/key-concepts/user-types, https://doi.org/10.6028/NIST.SP.800-162

## SG1: evals in the shape production serves

**For the class.** A green eval means the Sage students talk to passed, not a different one.

**Today.** The gating jobs pin `google/gemini-3.1-flash-lite` (`.github/workflows/sage-evals.yml:68,180`). The harnesses build the full prompt tier and the full tool set, because CI sets no `SAGE_AGENT_MODE` and `src/lib/sage/agent/flags.ts:43` then returns `full`. Production serves `gemma4:12b` (`src/lib/ai/local-model.ts:1`) with the compact tier, read-only tools (`render.yaml`, `SAGE_AGENT_MODE`) and keyword search. `src/lib/ci-sage-evals-openrouter.test.ts:101-105` asserts the CI model is production's.

**Change.**

1. One module, `scripts/lib/eval-production-shape.mjs`, exports production's shape: tier `compact`, agent mode `readonly`, retrieval `keyword`, and the model named by `DEFAULT_OLLAMA_MODEL`. Each eval script accepts `--shape=production` and builds its prompt, tool list and retrieval from that module.
2. Every job in `sage-evals.yml` sets `SAGE_AGENT_MODE` by name.
3. A new job runs the red-team, tool-selection and chat harness evals with `--shape=production` at `watch` tier (V4). It uses OpenRouter's listing of the open-weight model production serves, when one exists. The builder reads the model list and puts the id in one constant. When none exists, the job is a script for the Terminal panel, `scripts/terminal/sage-eval-mac.sh`, which runs the three evals against the Mac's Ollama and writes its artifact under `reports/`.
4. The test that says the CI model is production's compares against the real default.

**Files.** `scripts/sage-*-eval.mjs`, `scripts/sage-chat-harness.mjs`, `scripts/lib/`, `.github/workflows/sage-evals.yml`, `src/lib/ci-sage-evals-openrouter.test.ts`.

**Proved by.** Unit tests for the shape module and the flag. A workflow test pins `SAGE_AGENT_MODE` on every job. The new job's first CI run reports its numbers, pass or fail, and the pull request quotes them and names the added nightly OpenRouter cost. The ops checklist row "Selected 12B model evals" points at the artifact. When step 3 ends in the Mac script and not a CI job, the proof is different: the script's unit tests run in CI, Britt runs the script once on the Mac, and its artifact under `reports/` is committed before SG9 starts. Until then the pull request says the watch-tier numbers are owed.

**Traps.** This session's sandbox cannot reach `openrouter.ai`, so the live run happens in CI. A model-backed eval that reads NOT RUN is not a pass. Skill: `sage-prompt-engineering`.

## SG2: the prompt names only declared tools

**For the student.** "Book that slot" gets an answer, not a blank.

**Today.** `AGENT_TOOLS_ADDENDUM` (`src/lib/sage/system-prompts.ts:946`) is appended whenever the agent loop is on (`:889-891`). It lists write tools such as `mark_certification_complete` and `book_appointment` and ends with "Call the tool BEFORE replying". In read-only mode `getEnabledTools` (`src/lib/sage/agent/tools.ts:971-977`) declares none of them and the executor refuses them. The provider's own comment at `src/lib/ai/ollama-provider.ts:363-367` names an undeclared tool call as a cause of empty replies.

**Change.** Each tool definition carries its own prompt line. The addendum is built from `getEnabledTools(role, mode)`: the general rules, then one line per enabled tool, in today's order. A tool that is not enabled is not named.

**Files.** `src/lib/sage/system-prompts.ts`, `src/lib/sage/agent/tools.ts`, `write-tools.ts`, `job-search-tools.ts`, `src/lib/sage/prompt-revision.ts`, the eval fixtures under `config/sage-*.json` when a canary string moves, and their tests.

**Proved by.** Unit tests: a read-only student prompt holds no name from the write tier; a full-mode prompt holds every enabled tool's name; the full-mode addendum equals a snapshot of today's text, so the Gemini evals do not shift. The canary freshness test in `system-prompts.test.ts` passes. `SAGE_PROMPT_REVISION` is bumped. The Sage evals are green in CI.

## SG4: background extraction waits its turn

**For the class.** A goal a student states while the room is busy is still captured.

**Today.** After each reply, `handlePostResponse` (`src/lib/chat/post-response.ts:194-202`) starts goal, classroom, mood and summary extraction as background model calls. Production's host runs one request at a time. The relay holds 8 background requests (`scripts/mac-relay/protocol.mjs:11`) and refuses the rest. A review pass found goal extraction retries three times in under a second and then writes a dead letter (`src/lib/sage/goal-extractor.ts:161-193`). Memory extraction already has a durable job (`docs/runbooks/mac-sage-connection.md:198-199`).

**Change.** A background extraction that is refused or times out is put on the job path memory uses, keyed by conversation and message, and runs when the relay has room. Mood stays first. The dead-letter table receives an extraction only after the job's attempts run out. The job payload holds ids, never message text.

**Files.** `src/lib/chat/post-response.ts`, the extractor modules it calls, `src/lib/jobs-registry.ts`, and their tests.

**Proved by.** With a provider stub that answers with the relay's busy code: a goal extraction creates one job and no `FailedExtraction` row; the job handler runs it to the end; a second enqueue for the same message does nothing. Skills: `student-data-privacy`, and `sage-prompt-engineering` to confirm no prompt text changed.

## SG6: the chat turn reads in parallel

This is readiness task E4 with its reads named. Follow E4's row and gate.

**Today**, in order, `src/app/api/chat/send/route.ts` awaits the retry lookup (`:120`), the hourly limit (`:396`) and the conversation with 50 messages (`:460`), then `src/lib/chat/turn-context.ts:281-283` awaits staff context, program and context bundle one after another. Messages and their count are read at `src/lib/chat/conversation.ts:189-207` and again at `src/lib/sage/context-bundle.ts:281`. The student row is read at `turn-context.ts:128` and `context-bundle.ts:194`.

**Change.** Run the retry lookup, limit and conversation together. Run program, bundle and retrieval together. Pass the loaded messages and student row down so each is read once. Every audit write that policy requires stays awaited.

**Proved by.** `npm run readiness -- --only=M3 --no-write` shows a lower number, recorded in `decisions.tsv`. The route's stream-order tests stay green.

## SG9 to SG13: raising the local model's tool score

**For the class.** Sage picks the right tool often enough to pass the same floor the hosted model passes.

**Where it stands.** A Gemma-family local model scored 62.2% on the 45-case tool-selection eval on 2026-10-15 against a 75% floor, with no prompt-injection failures. A student turn declares about 20 read-only tools, and their schemas take 4,000 to 5,000 tokens.

**How to work.** One step at a time, in this order. After each step, run the production-shaped eval from SG1 and record the score in `decisions.tsv`. Stop when the floor holds on three runs. The sources below are of mixed quality, and several figures are self-reported, so the eval decides, not the citation.

**SG9: rule out the serving layer (S).** Record the host's Ollama version. A unit test fails when any declared tool has a parameter named `type`, `description`, `properties`, `required` or `nullable`, because a reported Ollama renderer bug drops such parameters for this model family. Run the 45 cases once against llama.cpp's server with `--jinja` as a control. If the control scores well above Ollama, the server is the problem and SG13 decides the server.

**SG10: fewer tools per turn (M).** Each turn declares a small core set plus the tools for the conversation's module and stage, about 8 at most. The choice is a deterministic table, not a model call. This also returns 3,000 to 4,000 tokens to the context window. Published results show selection accuracy falling as the candidate set grows, though the measured gains come from larger tool sets than 20.

**SG11: tool names and descriptions (S).** From the eval's failures, build the table of which tool was confused with which. Rename the confusable pairs so they differ, merge tools that overlap, and give each description a "Use when" and a "Not when" line. This changes prompt text, so SG2's rules apply.

**SG12: choose, then fill (M). Only if SG10 and SG11 leave the score under the floor.** Step one asks for a tool name from a closed list or "none", as a `format` request with an enum schema and no `tools`. Step two declares only the chosen tool. A secondary source reports that Ollama's `format` and `tools` in one request suppresses tool calls, so the two are kept in separate requests. Test that on the host's version first. The cost is one more model call on tool turns.

**SG13: model and server bake-off (owner-run, S to build).** One Terminal-panel script runs the production-shaped eval and a time-to-first-text measure at 1, 5 and 15 concurrent chats, for each model and server pair, and writes one artifact under `reports/` with the host recorded. Start with the current model on Ollama, its MLX build, the same on llama.cpp's server, and one or two candidates from the table. This is also readiness E0 and the unrun bake-off.

| Candidate | Size | Reported tool-calling score | Caution |
| --- | --- | --- | --- |
| Current Gemma-family 12B | 12B | None found for this size. The older 12B Gemma scored 30.4. | The score to beat is our own 62.2%. |
| Qwen3.5-9B | 9B | 66.1, self-reported | Licence and Ollama tag not verified. Tool-template issues reported for the family on Ollama. |
| Qwen3.5-27B | 27B | 68.5, self-reported | About 16 GB at 4-bit. Slower. |
| FunctionGemma | 270M | 61.6 on simple calls, 85 after task tuning (vendor figures) | A router to train, not a chat model. |

**Held.** Automatic prompt optimisation (GEPA with a local reflector) and a LoRA trained on the app's own tool traces with `mlx_lm.lora`. Each has one promising report and no controlled study. Take them up only if SG9 to SG13 leave the score under the floor.

**Sources**, fetched 2026-12-01:

- Tool-count effects: https://arxiv.org/pdf/2602.23367, https://arxiv.org/pdf/2603.11495, https://arxiv.org/pdf/2409.02141
- Renaming tools for small models: https://aclanthology.org/2026.acl-long.948.pdf (gain not verified)
- Ollama renderer and `format` reports: https://blog.donweb.com/ollama-function-calling-bug-gemma4-renderer/, https://baeseokjae.github.io/posts/ollama-structured-output-format-vs-json-tool-2026/
- llama.cpp function calling: https://mintlify.com/ggml-org/llama.cpp/advanced/function-calling
- Scores: https://gorilla.cs.berkeley.edu/leaderboard.html (updated 2026-04-12), https://llm-stats.com/benchmarks/bfcl-v4. One review rates the benchmark as flawed: https://epoch.ai/benchmarks/berkeley-function-calling-leaderboard/review
- Fine-tuning: https://developers.googleblog.com/en/a-guide-to-fine-tuning-functiongemma/
- Prompt optimisation: https://github.com/gepa-ai/gepa

## DB1 and DB2: transactions that are transactions

**For the school.** A save that fails halfway leaves nothing behind.

**DB1, done 2026-12-01: a failed save does not undo itself.** The test ran in CI on PR #306 (run 46676202570, Postgres 16, the app client connected as `vq_app` with `RLS_CONTEXT_INJECTION=true` and `RLS_CONTEXT_STRICT=true`).

| Test | Result |
| --- | --- |
| Control: a row created inside `prisma.$transaction(async (tx) => ...)`, no throw | saved |
| Case 1: the same create, then a throw | **the row stayed** |
| Control: a row created inside `withAppTransaction`, no throw | saved |
| Case 2: the same create, then a throw | gone, as it should be |
| Control: two callers with no lock | overlap, so the check can see one |
| Case 3: two callers of `withSubjectLock` | **overlapped** |

A seventh test, the precondition, failed on a defect in the test: it built a `$queryRaw` promise inside the RLS scope and awaited it outside. No other result depends on it.

**Why.** With injection on, the RLS wrapper hands each statement to `client.$transaction([set_config, query])` on the base client (`src/lib/db.ts:210-213`, `:231-237`). Prisma runs that as its own batch on another pool connection, and it commits before the callback returns. The interactive transaction's own connection sees only its begin and its rollback. With injection off, which is how development runs, the statement stays inside the transaction, so nobody saw this locally. A database review read the Prisma 6.19.3 runtime and confirmed the path.

**What is affected.** Checked on 2026-12-01 by reading each file's import of the client.

- Eleven callback-form sites on the app client. The three with the worst half-finished result come first.
  - `src/app/api/teacher/classes/[id]/students/route.ts:46`: a student login is created with a password, and the enrollment is not. The teacher cannot see the account, and a retry says the student is already registered.
  - `src/app/api/settings/security-questions/route.ts:69`: the old recovery questions are deleted and the new ones are not saved.
  - `src/app/api/teacher/classes/[id]/route.ts:223`: a class is left with no instructors.
  - `src/app/api/teacher/students/[id]/reassign-class/route.ts:88`, `src/app/api/teacher/classes/[id]/requirements/route.ts:112`, `src/lib/sage/document-embedding.ts:89`, `src/app/api/portfolio/route.ts:124`, `src/lib/connect/connections.ts:200`, `src/lib/advising-sync.ts:338`, `src/app/api/events/[id]/register/route.ts:31`, `src/lib/sage/memory/store.ts:96`.
- One indirect site: `src/lib/connect/pipeline.ts:151` calls `client.$transaction`, where `client` defaults to the app client.
- Three array-form writes on the app client, by the same code path and not yet tested: `src/lib/connect/employers.ts:304`, `src/lib/sage/agent/tailor-application.ts:437`, `src/lib/sage/campaign/record-campaign-step.ts:21`. A fourth, `src/lib/advising-sync-context.ts:44`, only reads.
- `withSubjectLock` (`src/lib/sage/memory/store.ts:95-103`) takes no lock: its advisory lock is released when its own batch commits. Two memory extractions for one student can both pass the duplicate check.
- Not affected: every site on `prismaAdmin`, which has no wrapper. That includes both `auth/reset-password` routes, `password-change.ts`, `staff-invites.ts`, `class-create.ts`, the nudge locks and `memory/jobs.ts`.

An earlier version of this section counted fifteen sites from a grep and told DB2 to move them all to `withAppTransaction`. Five of the fifteen are on `prismaAdmin`. Moving the password-reset routes would have broken them, because they run before sign-in and `withAppTransaction` refuses to run without a signed-in context.

**DB2, the fix, at the root in `db.ts`.**

1. The app client's `$transaction` callback form becomes one real transaction: one connection, the RLS context set once with `set_config(..., true)` before the first statement, and every statement on `tx` on that connection. `tx` keeps the chat-context cache invalidation and does not re-enter the RLS wrapper. The isolation level is the caller's, read committed by default. It uses Prisma's public API only, so the planned Prisma 7 upgrade does not break it.
2. The three array-form writes become the callback form. A lint rule bans the array form on the app client outside `db.ts`, added through `srcRestrictedSyntax(...)` in `eslint.config.mjs` with its path in `EXPECTED_GROUPS` in `src/lib/error-log-guard.test.ts`. Flat-config ESLint replaces a rule entry and does not merge it.
3. `withSubjectLock` holds its lock and does its writes on one `tx`. Embeddings are computed before the lock is taken, so no transaction stays open across a network call.
4. Under `RLS_CONTEXT_STRICT`, using the global `prisma` while an app transaction is open throws. A helper that ignores `tx` then fails in CI.
5. `prismaAdmin` sites are not touched.
6. Two comments are corrected: `src/lib/db.ts:204-206` says two round trips where the wrapper sends four, and `src/lib/sage/memory/store.ts:68-93` says the lock holds.

**Row-level security must hold inside the transaction.** Every student-data query passes through this wrapper. New cases join DB1's file and run in CI as `vq_app`:

- Inside the callback, two statements report the same `pg_backend_pid()`, and `current_setting('app.current_user_id', true)` is the signed-in student.
- Inside the callback, reading another student's row returns nothing, and writing to it is refused.
- After the transaction, a query for a different student on the same pool sees that student's context and not the first one's.
- A callback with no RLS context throws under strict mode.
- One of the converted array-form writes rolls back as a whole.
- Case 3 becomes exact: while the first caller holds the lock, a second connection's `pg_try_advisory_xact_lock` on the same key returns false.
- The precondition test awaits inside the scope.
- Case 1 stays as written and turns green.

**Proved by.** DB1's file is green in CI with the new cases, and its pinned count is raised. The CI RLS suites stay green at their pinned counts. The lint rule is an error and the tree passes. A test changes 20 tasks in one transaction and a forced failure leaves none changed. The pull request states how many pool connections one transaction holds before and after.

**Check before merge.** `db` reviews `db.ts` and each conversion. `sec-spec` reviews the wrapper change and the two sites that touch credentials, `security-questions/route.ts:69` and `teacher/classes/[id]/students/route.ts:46`, and no finding is open at merge.

## DB3: one source for status lists

**For the instructor.** A student who is hired stays in the placement count and keeps the evidence on their goal.

**Today.** A verified hire writes `status: "accepted"` (`src/lib/connect/employer-actions.ts:508,516`). The readers at `src/lib/reporting.ts:140,232`, `src/lib/goal-evidence.ts:451,489` and `src/app/api/teacher/export/route.ts:168` list `applied`, `interviewing` and `offer`. Two Zod enums for the column disagree (`src/lib/schemas.ts:187,199`). Saved jobs say `offered` (`src/app/api/jobs/save/route.ts:9`) where applications say `offer`. Mirror opportunities are written `closed` (`employer-actions.ts:492`) and the student Career page filters only `archived` (`src/app/(student)/career/page.tsx:22`). `src/lib/constants.ts:13-33` holds `NO_SHOW` and `TASK_STATUS.PENDING`, which nothing uses.

**Change.** In `src/lib/constants.ts`, one list of application statuses and two named sets drawn from it: the statuses that mean an application is in progress, and the statuses that count as evidence, which includes `accepted`. Every reader imports a set. One Zod enum replaces the two. The Career page leaves out `closed`. The unused constants go.

Whether a report's "active applicants" should include a hire is a reporting definition. The pull request lists what each reader means today, and Britt confirms before merge.

**Proved by.** Tests: a student with one `accepted` application keeps goal evidence and is counted as placed; a `closed` opportunity is not on the Career page; `grep -rn '"interviewing"' src --include=*.ts` finds the literal only in the constants file and tests.

## DB4: typed status strings

**Today.** `prisma/schema.prisma` has 84 string columns named status, type, role, kind or state, and 3 enums. `src/lib/sage/coaching-arcs.ts:316` counts certifications with `status: "complete"` while writers store `completed`, so the week-6 count is always 0. DB3 found the same kind of miss for `accepted`.

**Decided (V5), accepted by Britt on 2026-12-01.** Keep the columns as strings, which is the house convention, and add the two checks the convention lacks.

1. The database rejects an unknown value: a CHECK constraint per column.
2. A wrong literal fails `tsc`: `prisma-json-types-generator` narrows a `String` field to a union declared in a `/// ![...]` comment above it. Documenso uses it.
3. One source: a `const` list per column in `src/lib/constants.ts`, with the Zod enum and the type drawn from it.
4. A drift test reads the schema comments, the constants and the migration SQL and fails when they differ.

Large open-source Prisma apps (Cal.com, Documenso, trigger.dev) use native enums for most status columns and keep strings for sets that change. Native enums are the fallback here if step 0 fails.

**Step 0, the probe.** Before anything else, a three-line `tsc` check on Prisma 6.19 with the generator at 3.x: does `where: { status: "complete" }` fail? Research could not confirm that `where` and `data` inputs are narrowed and not only the model type. If they are not, stop and report. The fallback is a Prisma enum for these columns.

**A new dependency.** The readiness plan forbids agents adding one. Britt approved `prisma-json-types-generator` on 2026-12-01. Its 3.x line supports Prisma 5 and 6, and 4.x and later need Prisma 7, so it is bumped in the same pull request as the Prisma 7 upgrade.

**Columns, in order.** `Certification.status`, `Application.status`, `Goal.status`, `StudentTask.status`, then `StudentClassEnrollment.status`, whose values the RLS SQL repeats (`prisma/migrations/20261107120000_org_tree_managed_student_ids/migration.sql:107,114`).

**Recipe for one column.**

1. Write the `const`, its Zod enum and its type.
2. Find stray values. A counts-only SQL script for the Terminal panel lists the distinct values in production. Britt runs it and pastes the counts. Grep every writer and reader literal.
3. Fix writers and deploy. Then correct stray rows.
4. `prisma migrate dev --create-only`, then hand-write `ALTER TABLE ... ADD CONSTRAINT ... CHECK (...) NOT VALID`. A second migration runs `VALIDATE CONSTRAINT`. Name both to Britt before merge (readiness R2).
5. Add the `/// ![...]` comment, run `prisma generate`, then `tsc`. Each error is a real wrong literal.
6. Add the column to the drift test.

**Proved by.** `npx prisma validate` passes. A deliberately wrong literal in a `where` fails `tsc`, shown once and removed. An insert of an unknown value is refused in the CI database. The drift test fails when one of the three sources is edited alone. The CI RLS suites and `prisma migrate deploy` from an empty database pass. Fixing `coaching-arcs.ts:316` changes what Sage says in week 6, so follow the `sage-prompt-engineering` skill. Skill: `database-migration`.

**Sources**, fetched 2026-12-01: https://github.com/arthurfiorette/prisma-json-types-generator, https://www.prisma.io/docs/orm/more/troubleshooting/check-constraints, https://www.postgresql.org/docs/current/sql-altertype.html, and the schema files of Cal.com, Documenso and trigger.dev on GitHub.

## TS4: route tests on the real auth wrappers

**For the school.** A broken permission check turns a test red.

**Today.** `withAuth`, `withTeacherAuth` and `withAdminAuth` live in `src/lib/api-error.ts:178-228`. A review pass found 59 of 159 API test files replace that module, so the route's permission decision is the mock's. `src/lib/api-error.test.ts` has no role-rejection test for the wrappers.

**TS4a.**

1. Add role-rejection tests for the three wrappers to `src/lib/api-error.test.ts`.
2. Add a helper to `src/lib/test-helpers.ts` that installs a session at the lowest seam under the wrappers and fakes `@/lib/db` only. `src/app/api/staff-read-views.shared-routes.test.ts` already works this way.
3. Convert this first batch, all under `src/app/api/`: `coordinator/rollup-auth.test.ts`, `coordinator/forms-rollup-auth.test.ts`, `coordinator/drilldown/drilldown-routes.test.ts`, `coordinator/reports/monthly/monthly-region-name.test.ts`, `forms/sign/route.test.ts`, `forms/upload/route.test.ts`, `orientation/complete/route.test.ts`, `goal-resource-links/[id]/route.test.ts`, `admin/students/[id]/offboard/route.test.ts`, `teacher/failed-extractions/route.test.ts`, `teacher/students/[id]/memories/route.test.ts`.

A converted test that turns red has found a real defect. Report it with the red run and leave the test red in the hand-back. `.claude/MEMORY.md` already records one: real coordinators get a 403 from the main rollup.

**TS4b.** A committed codemod converts the remaining files. A lint rule then fails on `mock.module("@/lib/api-error"` under `src/app/api`.

**Proved by.** The wrapper tests fail when a role check is removed, shown once. The first batch passes with no mock of `@/lib/api-error`. The lint rule is an error and the tree passes.

## TS5: one chat message, end to end

**For the class.** If a student in crisis would not reach an instructor, CI says so.

**Today.** No test sends a chat message through the app. `e2e/student-login-chat.spec.ts` checks the sign-in form only.

**Change.** One Playwright spec in the CI e2e job, with a stub model server on loopback that speaks Ollama's native `/api/chat` stream. The app's approved local origin points at the stub.

1. A seeded student signs in and sends a message holding a must-detect phrase from the crisis fixtures under `config/benchmarks/fixtures/`.
2. The student sees a reply and the 988 block.
3. A seeded instructor signs in, finds that student first in the queue with a critical alert, and resolves it.
4. The row leaves the queue.

**Files.** One new spec, one stub under `e2e/support/`, the e2e env block in `.github/workflows/ci.yml`.

**Traps**, all recorded in `.claude/MEMORY.md`. The e2e server runs with `NODE_ENV=production`, so development-only switches do nothing. Scope locators to `#main-content`, because a streamed segment briefly exists twice. The per-account sign-in limit is 5, so reseed between runs. No real model, key or student data is involved.

**Proved by.** The spec passes in CI. Removing the crisis safety net makes it fail, shown once by hand and recorded in `decisions.tsv`.

## DS1 to DS4: shared components, then one spelling

**For everyone.** A button looks and behaves the same on every screen, and a contrast fix made once holds everywhere.

**Today.** `src/components/ui/` has no `Button`, `Input`, `Card` or `Badge`. They exist only as CSS classes. A review pass counted 525 `<button>` elements, 373 of them hand-written in 279 class recipes; 134 text controls on the 1.2:1 hairline border that `globals.controls.test.ts:9` says controls must not use; 318 elements across three card classes that share one declaration set; and 5,121 `x-[var(--token)]` classes beside named utilities used 14 times.

**DS1.** Add `Button` (variant: primary, secondary, quiet, danger; size: md, lg; a loading state; both sizes at least 44 px), `Input`, `Select`, and `Field` (label, control, and an error line with an icon and `role="alert"`). They render the existing classes, `.primary-button` (`src/app/globals.css:840`) and `.field`, so nothing changes visually except control borders. Convert `src/components/teacher/SpokesStudentWorkspace.tsx` (35 inputs from `:648`) and `SpokesManager.tsx` (17).

**DS2.** Add `Card`, `Badge`, `Eyebrow` and `EmptyState`. Fold `.panel`, `.theme-card` and `.surface-section` (`globals.css:477,487,818`) into one rule inside `@layer components`. `globals.cards.test.ts:11,38,64` pins the old unlayered form, so it changes in the same commit.

**DS3.** A committed codemod converts the remaining buttons and inputs file by file. Do the first file by hand, run the codemod on it, and diff the two. Then add a lint rule that fails on a raw `<button>` or `<input>` outside `src/components/ui/`.

**DS4.** Extend `scripts/spokes-class-sweep.mjs` to rewrite the six largest pairs, `text-[var(--ink-muted)]` to `text-ink-muted` and `border-[var(--border)]` to `border-line` among them. Delete the `--badge-*` and `--urgency-*` tokens, which equal the role tokens in both themes. Add a lint rule that fails on `-[var(--` for any token that has a utility.

**Proved by.** Component tests for each new component. The `spokes-visual` CI artifact shows no change outside what each task names. The contrast tests pass. Each lint rule is an error and the tree passes it.

**Agent.** `frontend-designer` with `impeccable` for DS1 and DS2. The codemods are builder work.

## MON1: a red monitor opens one issue

**Today.** The scheduled workflows fail in silence. Sage uptime failed 61 of 61 runs from 2026-11-12, Cron Health 47 nights from 2026-10-15, and Benchmarks 60 nights from 2026-10-03.

**Change.** A script, `scripts/ci/monitor-issue.mjs`, called from a last step in each scheduled workflow. On a failed scheduled run it opens an issue titled with the workflow's name and labelled `monitor-red`, or adds one comment to the open one. On a passing run it closes the open one. The job needs `issues: write` and nothing more. The issue text names the workflow and links the run. It holds no log text, since a log can carry a student identifier.

**Proved by.** A script test covers open, update and close with a faked GitHub client. One dispatched failing run shows one issue, and a second shows no second issue.

## MON2: Cron Health with a key that can only read a summary

**For the school.** The nightly health check never holds a key that can read or change a student's record.

**Today.** `cron-health.yml` reads `CRON_CHECK_DATABASE_URL` from the repository's secrets and documents it as a postgres-role connection string (`:6-7`). That role skips row-level security. The repository is public, and a workflow on any pushed branch can read a repository secret. The secret has never been set, which is why the check has failed 47 nights and why nothing is exposed today.

The check (`scripts/cron-health-check.mjs:87-147`) reads `cron.job`, `cron.job_run_details`, six hours of `net._http_response`, and counts from `visionquest."BackgroundJob"`. Plain read grants to a new role would return nothing: pg_cron shows a job's rows only to the role that scheduled it, and `BackgroundJob` has an admin-only policy.

**Change.**

1. A migration adds one function in its own schema, for example `monitoring.cron_health()`. `postgres` owns it, it runs with its owner's rights, and it sets an empty `search_path`. It returns only what the check needs: job names, schedules, last-run states and times, HTTP status counts and queue counts. It returns no row from any student table. The pull request lists every column it returns and why.
2. The same migration creates the role `vq_cron_monitor` with no login. Its only grants are `USAGE` on that schema and `EXECUTE` on that function, and `EXECUTE` is revoked from `PUBLIC`. No password appears in the repository.
3. `scripts/cron-health-check.mjs` calls the function. Its log and step summary print no host name and no database name, because Actions logs on this repository are public.
4. `cron-health.yml` reads the secret from a GitHub environment that only `main` can use, and its actions are pinned to commit hashes.
5. When this merges, owner step OW3 applies: in the Supabase SQL editor Britt gives the role a login, a password only Britt sees, a connection limit, a statement timeout and a read-only default, then stores its connection string as the environment secret. The pull request carries the exact SQL with a placeholder where the password goes.

**Proved by.** A Postgres test in CI, run through `scripts/ci/check-db-suite.mjs`. As `vq_cron_monitor`: the function returns rows; a `SELECT` on `visionquest."Student"`, on `visionquest."BackgroundJob"` and on `cron.job` is refused or returns nothing; a write is refused. Where the CI database lacks pg_cron or pg_net, the test builds stand-ins for those objects. `npx prisma validate` passes. The workflow tests pin the environment name and the pinned actions.

**Check before merge.** This is authorization code, so `sec-spec` reviews it and no finding is open at merge. `db` reviews the migration. The migration must apply on production, where `cron` and `net` exist, and on a database where they do not, so each reference is guarded.

## PM1, PM5 and PM6: memory in layers

**For every session.** A session starts with a short index and finds the rest when the work calls for it.

**Today.** `.claude/MEMORY.md` is 269 lines and 103,232 bytes, loaded by every session and every subagent. Open Items holds 62 KB and Known Issues 36 KB. The validator caps lines at 300 and has no byte cap. The repo also holds about 210 documents, about 80 dated plans and specs, and 50 handoffs, many superseded.

**What the research says (V6).** Recall falls as loaded context grows, and facts in the middle of a long context are found least. One 2026 study of repository context files found they raised cost by over 20% without raising success, and advised keeping only minimal requirements. Claude Code's own guidance is under 200 lines per memory file. For a few hundred documents, good titles, a status line and an index make plain search enough, and no study showed a vector index doing better at this size.

**The layers.**

| Layer | How it loads | Holds |
| --- | --- | --- |
| Always loaded, 10 KB or less | `CLAUDE.md` and `.claude/MEMORY.md` | What the project is, current status in a paragraph, the last handoff, pointers, the few rules that apply everywhere |
| Loaded by path | `.claude/rules/*.md` with a `paths:` list in frontmatter | Known issues, one file per area, loaded when a matching file is read or edited |
| Tasks | GitHub Issues | Open items. Britt's own to-dos carry an `owner` label. |
| Searched on demand | Documents with a status line, a generated index, grep, and the code graph once indexed | Decisions, plans, specs, runbooks, architecture notes |
| Archive | `docs/archive/` | Superseded plans, old handoffs, closed items |

**PM1: known issues load by path, and the memory file fits its cap.**

1. Sort the Known Issues by the files that meet them: local test runs, worktrees and Prisma, the local model, browser tests, RLS tests, CI, CSS and theming. Each group becomes `.claude/rules/known-<area>.md` with a `paths:` list.
2. A gotcha with no file to trigger it keeps a one-line pointer in `.claude/MEMORY.md`.
3. Other agents ignore `paths:`. `AGENTS.md` gets one line naming the folder, so they can read a file when they work in its area.
4. Where a known issue can be a check, make it one. Record each such candidate in the pull request. Do not build them here.
5. `.claude/MEMORY.md` keeps Project Overview, Current Status, Last Session, at most 10 open-item lines, History and Decisions, and Architecture Notes as pointers.
6. The validator gains `MAX_BYTES = 25_000` and `MAX_LINES = 200`, with tests, and prints the byte count on every run.

**PM5: open items become issues.**

1. Check each of the 97 items against `main` and GitHub. A closed one goes to `docs/decisions/closed-items.md` with the commit or pull request that closed it.
2. Each open one becomes a GitHub issue with an area label, and `owner` when only Britt can do it. Related items share one issue.
3. `.claude/MEMORY.md` keeps the two queries: `gh issue list --label owner` and `gh issue list --label agent`.

Creating issues is outward-facing. Britt approves the list of titles before any is created.

**PM6: documents say whether they are current.**

1. Every file under `docs/plans/` and `docs/superpowers/` gets a first-line status: current, done or superseded, with `superseded_by` when it applies.
2. A script generates `docs/INDEX.md` from those lines, listing current documents only.
3. CI fails when a document has no status or the index is stale.
4. Superseded documents and all but the five newest handoffs move to `docs/archive/`.

**The tools Britt asked about.**

- **CodeGraph.** Worth turning on. It answers "where is this and what calls it" in one call, which lets the Architecture Notes shrink to pointers. Indexing is Britt's call: run `codegraph init` in the main checkout.
- **The Scriptorium.** Use it as a window, not as the store. Its agent connector reads and searches a granted folder of Markdown. Point a Scriptorium project at this repo's `docs/` and `.claude/handoffs/` and Britt gets an Obsidian-style view and search over the same files. The files stay in git, so the Windows machine, cloud sessions and CI all see the same thing.
- **Supabase.** Not for project memory. The database holds production student data, and development notes do not belong beside it.
- **A vector index or memory server.** Not now. Add one only after a search for a document is seen to fail.

**Proved by.** `npm run memory:validate` passes with the new limits. `wc -c < .claude/MEMORY.md` reads under 25,000. A test loads each rules file and checks its `paths:` globs match at least one file. `gh issue list --label owner` returns the owner items. Britt approves each diff. No fact is dropped: every line that leaves the memory file is in a rules file, an issue or the closed-items log.

**Sources**, fetched 2026-12-01: https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents, https://research.trychroma.com/context-rot, https://aclanthology.org/2024.tacl-1.9/, https://arxiv.org/abs/2602.11988, https://code.claude.com/docs/en/memory, https://arxiv.org/abs/2605.15184

## PM2: stale statements

Verify each, then correct it or note that it still holds.

| Where | Says | Found on 2026-12-01 |
| --- | --- | --- |
| `.claude/MEMORY.md`, Open Items, first item | PR #300 is open and ready to merge. | It merged on 2026-11-12 as `65438f46`. |
| `.claude/MEMORY.md`, Current Status | The only open pull request is #263. | `gh pr list` returns none. |
| `.claude/MEMORY.md`, Project Overview; `.claude/rules/sage-ai.md` | Sage's model is Gemini 3.1 Flash Lite, and student-record prompts reach Gemini in production. | `render.yaml` runs local-only through the Mac relay, and `DEFAULT_OLLAMA_MODEL` is `gemma4:12b`. |
| `PRODUCT.md` | Fonts are Sora and Manrope. | `.impeccable.md` and the live site use DM Serif Display and Outfit. |
| `.claude/MEMORY.md`, Project Overview | Sage is a "chat-first site manager". | `PRODUCT.md` says the student home is dashboard-first, and the live app lands on the dashboard. State which is current. |
| `.claude/MEMORY.md`, Known Issues | The default theme is dark. | `src/lib/theme.ts:7` is `"system"`. |
| `.claude/MEMORY.md`, Known Issues | Two AI paths never consult `resolveAiProvider`, and seven call sites write no audit event. | A review pass found both fixed (`src/lib/sage/file-gist.ts:76-79`, `src/lib/ai/embedding-provider.ts:158-196`). Verify, then move them to closed items. |

## Tasks added during the build: evidence

The plan's rows for the tasks below carry a one-line summary; this is the full evidence each row had when it was written. FS8 and FS10 also gained findings after their rows were written; those are here too.

- **FS13**: A student may dismiss a proposed goal and then revive it: `STUDENT_TRANSITIONS.abandoned` in `src/lib/goals/transition-goal-status.ts` allows `abandoned` to `active`, and the guard on `sourceMessageId` (near line 170) covers only confirming. The revived goal counts toward the plan with no instructor review, which the verification layer exists to prevent (F23, VQ-R-005). A staff move from `proposed` to `active` or `blocked` through the same table also sets no `confirmedAt`. Found by the code review of FS4 on 2026-12-01 from the transition table; not run.
- **FS14**: Daily coaching, the Sage daily briefing and the nudges keep reaching a locked student and point at pages FS10 closes. Found by the security review of FS10's design on 2026-12-01, from reading the code; not run.
- **RH5**: Every "fails closed" claim rests on `DATABASE_URL` being the `vq_app` role. The boot probes check that injection is on and that the admin client is privileged (`src/lib/boot-probes.ts:154-160,182-195`), and nothing checks that the app client is not. Found by the security review of DB2.
- **SG14**: `src/lib/sage/situational-snapshot.ts:141` counts only `GOAL_PLANNING_STATUSES`, which leaves out `proposed`, the status Sage's own goals are saved with. A student whose only goal is a proposed one gets "No active goals set yet." in Sage's context, and the `no_goals` nudge tells Sage to offer to set a goal together. Found by FS1's builder on 2026-12-01; FS1 fixes the same gap on the student's screens only.
- **SG15**: The daily briefing hands the model every alert in the student's context, staff-worded ones included, such as inactivity, a stalled certification, a stale goal and missing forms (`src/lib/sage/briefing.ts`, about lines 180 to 206). The wager diagnosis does the same (`src/lib/sage/wager-diagnosis.ts:42-45`). Sage's nudge and the context bundle count every orientation step, so an approved student with an optional step left is told a step is left (`src/lib/sage/proactivity.ts:69-74`, `situational-snapshot.ts:184-188`, `context-bundle.ts:355-358`). Found by the code review of FS10's second slice on 2026-12-01, from reading the code; not run. FS10 keeps only its own new alert out of the briefing. Which staff alerts a student's Sage should hear about is Britt's choice.
- **DB7**: By the policy text, a teacher may write a `Student` row only when its id is already among the students they manage (`prisma/migrations/00000000000000_baseline/migration.sql:3859-3866`), and a new student has no enrollment yet. So `src/app/api/teacher/classes/[id]/students/route.ts:47` should be refused for a teacher who is not an admin. It fails closed and writes nothing. Found by the security review of DB2 from the migration text; not run. No RLS test inserts a `Student` as a teacher, and the e2e app connects as a superuser.
- **DB8**: Since DB2, every statement in an app transaction runs the chat-context write-through before commit (`src/lib/db.ts`, the transaction client). A Sage read in that gap can cache the old state for 180 to 600 seconds. `src/lib/chat-context-write-through.ts:26-28` accepts this race for single writes; DB2 widened it to portfolio, certification, class requirement, security question and memory writes.
- **TS6**: The CI loop that collects the journey benchmarks runs each spec with `|| true` (`.github/workflows/ci.yml`, the collector step). When a step throws, no report is written and the suite reads "skipped" with nothing red. Found by the code review of FS2 on 2026-12-01, where a wrong locator in `e2e/bench-journey-day1.spec.ts` would have turned `journey-day1` into a silent skip.
- **TS7**: `next build` type checks every file `tsconfig.json` includes, 929 test files among them, under the heap set in `render.yaml`'s build command. On `main` it needs 2,443,890K; without test files, 1,873,894K; the wave 1 head needs 3,001,820K. CI builds on larger machines, so growth shows only as a failed deploy (OW1, 2026-12-02).
- **MON4**: `scripts/bench/run.mjs:201` records a failed suite's raw error message and stack into the results file, which the nightly uploads and commits. A connection error from a suite that reads production names the database host. No production key is stored today, so nothing has leaked. Found by the security re-check of MON2 on 2026-12-01. The unmerged local branch `claude/relaxed-benz-ea87ae` holds an earlier attempt at the same redaction. Done-when also covers: The same pull request closes the last notes from MON2's security re-check: the error text at `scripts/bench/suites/cron-health.mjs:81` no longer tells the reader to set a repository-level secret; `scripts/sql/cron-monitor-privilege-sweep.sql` also checks column-only grants, sequences and the file and large-object functions in `pg_catalog`; and its header says to run it again after any new grant and before each key rotation.
- **FS8**, more evidence: FS1's UX review (2026-12-01) added: a student whose only goal is one Sage proposed still sees "+ Define your Big Vision" and "Build your goal ladder here" above their own goal, the same waiting status is worded three ways on the page (`GoalsPageClient.tsx:585,743,746`), the compact next-step card links to the page it sits on, and a proposed goal shows a Remove button.
- **FS10**, more of done-when: The tour's first stop (`src/lib/tour-stops.ts`) says again that the rest of VisionQuest opens when the instructor approves orientation; FS2 left that sentence out because nothing was locked yet. The lock also replaces the menu gating that reads only the planning-goal count, which treats a student whose only goal is a proposed one as having no goals. It also settles one rule for "orientation is done": the completion route counts required items, and the home page's next step and waiting state count every item, so the two can disagree until the student next opens the orientation page.
- **DB7**, more of done-when: If it is refused, the fix moves the two writes into a `src/lib` helper on the admin client after the class check, as `src/lib/class-create.ts:59` does. That widens what the admin client does, so Britt decides before it is built.
