# Review findings build plan

Status: **Approved by Britt 2026-12-01.** Every decision below is answered except the student-home half of V2, which Britt reviews when wave 2 reaches it. No task has started.
Status: **Approved by Britt 2026-12-01.** Every decision below is answered except the student-home half of V2, which Britt reviews when wave 2 reaches it. Wave 0 started on 2026-12-01. The Progress table at the end shows where each task stands.

This plan turns the 2026-12-01 project review into build tasks. The review read `main` at `65438f46`, walked the live demo as a student and as an instructor on a phone and a desktop, read the GitHub Actions history, and ran five code review passes. Every finding has a task, an owner step, or a line under "Held or left out" with its reason.

A task sized M or L has a section under the same ID in the [specs file](2026-12-01-review-findings-specs.md), and so does any smaller task whose row points there. Every other task is fully specified by its row.

## What this plan runs under

This plan runs under the [deployment readiness plan](2026-11-10-deployment-readiness.md). Its loop, agent roles and limits, model choices, brief fields, shared-file rule and environment recipe apply here unchanged. Read "How the hill climb runs", "Agents, their limits and their skills", "Environment recipe" and decision R2 there before selecting a task.

Five things differ:

1. Sage prompt text and assembly change in SG2, SG11 and FS11 only, each under the `sage-prompt-engineering` skill, with a `SAGE_PROMPT_REVISION` bump and green evals.
2. The orchestrator, never a builder, edits `.claude/`, `CLAUDE.md`, `PRODUCT.md` and `.impeccable.md` for the PM tasks. Britt reviews each diff.
3. Four readiness tasks are respecified here. IH1 replaces C4, SH1 replaces D4, DB2 carries F4's transaction work, and SG6 is E4. When the new task merges, point the old gate file in `config/readiness/gates/` at the new tests.
4. Progress is the table at the end of this file. The orchestrator adds one row per merged task, and one `decisions.tsv` row as before.
5. Builders run on Opus 5.5, and the orchestrator briefs, checks and ships but does not build (Britt, 2026-12-01). Reviews run on Opus 5.5 or above.

Line numbers were read at `65438f46`. When a line has moved, find the symbol.

## Steps

1. **Check the state.** Run `git fetch origin` and `git log -1 --format=%h origin/main`. Read the Progress table. Ask Britt whether OW1 is done. Until it is, merges land on `main` and may not reach the live site, so say that in every hand-back.
2. **Select.** Take the earliest wave that has a task whose "After" tasks are merged, whose decision is answered, and whose shared files are free. At most six builders run at once.
3. **Brief.** Give each builder its task row, its spec section when it has one, and the brief fields the readiness plan lists. One task per builder, in its own worktree.
4. **Reproduce, then fix.** The builder writes the failing test and quotes the red run, fixes the code, and quotes the green run. A claim marked `pass` that cannot be reproduced closes as "not reproduced" with the evidence, and no code changes.
5. **Gate, review, ship.** Follow steps 5 to 8 of the readiness loop. A check that needs a database or a browser counts only on green CI.
6. **Record.** Add the Progress row with the pull request and the CI run. Add the `decisions.tsv` row.
7. **Close the session.** Write a handoff under `.claude/handoffs/` and repoint the Last Session lines in `.claude/MEMORY.md`.

The plan is complete when every task row has a Progress row that reads `merged` or `not reproduced`, and every remaining item is listed under "Held or left out".

## Decisions for Britt

Each default applies if Britt approves the plan without changing it.

| ID | Decision | Default |
| --- | --- | --- |
| V1 | What a new student does first. | **Decided by Britt, 2026-12-01: orientation first, with a tour of VisionQuest.** The first sign-in is for orientation and a tour of what VisionQuest can do and how to use it. Career discovery comes next and is tied to the Education and Career Plan (ECP) form. Then the student works with Sage, is routed to the learning platforms for certifications, claims badges and uploads certificates, builds the portfolio (shown and printable), and does interview prep, resume writing and the Ready-to-Work certification. The eight-step path already has this order and keeps it. |
| V2 | R8 approval for the two screen changes the readiness plan held back: the student home (SH1, was D4) and the instructor home (IH1, was C4). | **Britt, 2026-12-01.** Instructor home: decided. A class dashboard in three layers, numbers first, that fits one screen (IH1). Britt approved the structure from a clickable sketch the same day, with the numbers as IH1's spec lists them. The designed mock still comes to him before the build. Student home: Britt looks at it when wave 2 reaches it, and SH1 begins with a mock for his yes. |
| V3 | Alert policy. Today 38 of 39 demo students read "urgent" with 5 to 9 alerts each. | **Decided by Britt, 2026-12-01: safety is its own level.** A safety concern such as self-harm gets the strongest wording and the only red treatment. A passed due date or an unfinished assignment gets calm wording and no red. Each level has its own name, wording and colour, for students and for instructors. IH2a brings the type-by-type table back for Britt's sign-off before IH2b builds it. |
| V4 | How the production-shaped Sage eval starts, and how the local model reaches the floor. It scored 62.2% on tool selection on 2026-10-15 against a 75% floor, so a gating job would be red on day one. | **Britt, 2026-12-01: research it and bring a plan.** The eval starts at `watch` tier and reports without blocking. The ladder SG9 to SG13 then runs in order, each step measured on that eval, until the floor is met. After that the job gates. Research and sources are in the specs file. **Accepted by Britt, 2026-12-01.** |
| V5 | Typed statuses. The project rule prefers strings, and four status columns have caused wrong-literal bugs. | **Britt, 2026-12-01: research it and bring a better answer.** Recommendation: keep the columns as strings and add what strings lack. A CHECK constraint makes the database refuse an unknown value, and `prisma-json-types-generator` makes a wrong literal fail `tsc`. A probe confirms the second claim before any column changes. It needs Britt's approval of one new dependency. Prisma enums are the fallback. Detail and sources are in the specs file under DB4. **Accepted by Britt, 2026-12-01, the new dependency included.** |
| V6 | The always-loaded memory file is 103 KB against a 25 KB cap. | **Britt, 2026-12-01: research the best setup, and consider the Scriptorium, CodeGraph and Supabase.** Recommendation: memory in layers. A short always-loaded index, known issues that load by file path, open items as GitHub issues, documents that state whether they are current, and CodeGraph for code questions. The Scriptorium is a window onto the same files, not the store. Supabase is not used for this. Detail and sources are in the specs file under PM1. **Accepted by Britt, 2026-12-01, with CodeGraph and the Scriptorium.** |
| V7 | What a student may do before orientation is finished. | **Decided by Britt, 2026-12-01: nothing else.** A student completes the orientation checklist, an instructor approves it, and that approval unlocks the rest of VisionQuest. Orientation must be done and recorded. FS10 builds the gate. |
| V7a | Where the Education and Career Plan sits. The official checklist holds "Complete Education and Career Plan" and "Complete career interest assessment" as required orientation items 16 and 17 (`scripts/seed-data.mjs`), while V1 puts career discovery after orientation. | **Decided by Britt, 2026-12-01: both stay in orientation, and the assessment comes first.** The career interest assessment informs the student, and its results load into the Education and Career Plan. The two forms do different jobs. Both keep a paper version under the hybrid rule (FS12). FS11 builds it. |
| V7b | Whether orientation paperwork is paper, digital or both. | **Decided by Britt, 2026-12-01: hybrid.** Paper originals stay, and a scanned copy is filed on each checklist item (FS12). The eight questions still go to the state office (OW8). |
| V8 | How instructors, students and administrators are kept apart, and whether an IT login is needed. | **Britt, 2026-12-01: one interface for everyone, with what each person sees and what Sage looks up decided by permissions. Research the most structured setup.** Recommendation: one permission table kept as data (who may do what, to which records, in what scope: own, my classes, my region, all), one policy function that the menu, the pages, the API and Sage all ask, and the database's row-level security as the backstop it already is. No outside authorization service. Britt approves the table in plain words before any behaviour changes. For the IT login: no new account. A read-only check of production that Britt or an agent runs from the harness (RH2). Detail and sources are in the specs file under RH1. **Accepted by Britt, 2026-12-01.** |

## Owner steps

Only Britt can do these. Agents prepare scripts and record nothing as verified on Britt's behalf.

| ID | Action | How | Verified when |
| --- | --- | --- | --- |
| OW1 | Find out why production is on the Nov 10 build and release `main`. Evidence, 2026-12-01: the live `/api/health` has no `sage` field, the process started minutes after #299 merged, and the student home still shows the banner #300 removed. | Render dashboard, service `visionquest`, Events. Open the deploy for commit `65438f46`. A failed deploy's log names the cause. A line starting "Boot probe failure" names a variable to set in the Environment tab (`src/lib/boot-probes.ts:266`). Then Manual Deploy, latest commit. | `node scripts/readiness/uptime.mjs` prints "VisionQuest and Sage connection checks passed." Write the date in the ops checklist row "Deployed SHA matches the release". |
| OW2 | Let the nightly benchmark results land. The benchmark job passes and the results step has failed 60 nights. | GitHub, repository Settings, Actions, General, Workflow permissions. Tick "Allow GitHub Actions to create and approve pull requests". | `gh workflow run Benchmarks`, then `gh run list --workflow Benchmarks --limit 1 --json conclusion --jq '.[0].conclusion'` prints `success`. |
| OW3 | Give Cron Health its secret. It has failed 47 nights. This is readiness O-5. | `gh secret set CRON_CHECK_DATABASE_URL --repo doclegg05/VisionQuest`. Paste the read-only connection string at the prompt. It is not echoed. | `gh workflow run "Cron Health"`, then the same `gh run list` line for that workflow prints `success`. |
| OW4 | Watch three students do the first session on their own phones, after wave 1 is live. | Use the day-one observation sheet. Write down each place a student stops or asks for help. | Three filled sheets. Their findings become tasks in this plan. |
| OW5 | Clear the dashboard-lookup owner rows in one sitting: O-1, O-3, O-6 and the three steps above. | Run the script PM3 builds, in the Terminal panel. | The ops evidence checklist rows read `verified` with a date. |
| OW6 | Decide FERPA question D-A: whether a contracted cloud model may see student-record prompts that carry no direct identifier. | `docs/audits/2026-09-06-ferpa-pii-review.md`, Part 8. | The decision is written in the ops checklist. SG7 starts or closes on it. |
| OW7 | Turn on CodeGraph for this repository (V6). An agent session cannot write to the main checkout, so this is Britt's command. | In the main checkout, `/Users/brittlegg/MacDev/companies/education/VisionQuest`, run `codegraph init`. | A `.codegraph/` folder exists there. |
| OW10 | Give the Scriptorium a window onto this repository's documents (V6). | In the Scriptorium, add the main checkout's `docs/` and `.claude/handoffs/` folders as a Markdown folder, and use Agent access to grant its connector read access to them. | A search in the Scriptorium finds this plan. |
| OW8 | Ask the state office the eight questions about student files (V7b). No public rule was found on what a SPOKES file must hold, wet signatures or electronic files. | The questions are in the specs file under FS12. | The answers are written beside the questions. FS12's recommendation is confirmed or changed. |
| OW9 | Run the model and server bake-off on the Mac that serves Sage (V4). | The Terminal-panel script SG13 builds. | One artifact under `reports/` with the host recorded. |

The largest speed gain is still readiness O-8, putting the app and the database in one region. `/api/health` took 672 ms for four trivial queries on 2026-12-01 against a target of 60. This plan adds nothing to that step.

## Waves

Wave 1 changes what the live demo shows on merge. Britt names the day it merges.

| Wave | Tasks | Purpose | Needs |
| --- | --- | --- | --- |
| 0 | DB1, TS1, TS2, TS3, SG8, MON1, PM2, PM3, IH2a, RH2 | Trust the checks, find out whether transactions hold, fix stale facts, see what production is running. No screen changes. | RH2 needs V8. The rest start on approval. |
| 0b | DB2 | Only if DB1's first test is red. It then runs before every other wave. | DB1 |
| 1 | FS2, FS7, FS10, FS1, FS4, FS5, FS6, SH2, SH3 | The first session: safety steps, the tour, then orientation, which unlocks the rest when an instructor approves it. Before the three-student observation. | V1 and V7, decided |
| 2 | SH1, IH1, IH2b, RH1, FS11, FS12, FS8, FS9, SH4 | Student home, instructor home, alert levels, permissions, the ECP draft, signed paperwork on file, copy. | V2, V7a, V7b, V8, and Britt's sign-off on IH2a's table |
| 2 | SH1, IH1, IH2b, IH2c, RH1, FS11, FS12, FS8, FS9, SH4 | Student home, instructor home, alert levels, permissions, the ECP draft, signed paperwork on file, copy. | V2, V7a, V7b, V8, and Britt's sign-off on IH2a's table |
| 3 | SG2, SG1, SG9, SG10, SG11, SG13, SG3, SG5, SG4, SG6, then SG12 if needed | Sage is tested as it is served, reaches the tool-selection floor, and holds up on one host. | V4, decided |
| 4 | DB3, DB4, DB5, DB6, TS4a, TS5, TS4b, RH3, RH4 | Status values, fresh-deploy safety, tests on the real auth path, then every route, page and Sage tool on the permission table. | RH1 merged and Britt's approval of its table |
| 5 | DS1, DS2, DS6, DS7, DS5, DS4, DS3 | Shared components and one spelling per token. | Nothing |
| Any time | PM1, PM5, PM6 | Memory in layers. Orchestrator work, with Britt reviewing each diff. | V6 |
| Closeout | PM4 | After the demo ends and readiness O-7 is done. | Nothing |

## Tasks

Columns follow the readiness plan. **Src** is `seen` when the reviewer re-read the code or saw the live site on 2026-12-01, and `pass` when the claim comes from a review pass and was not re-read. **Size** is S for under half a day, M for one to two days, L for more. Every task gets a gate runner and a code reviewer. **Extra review** adds `sec-spec`, `sec-aud`, `db` or `ux`.

### Stream FS: the first session

| ID | Task | Evidence | Src | Done when | Size | After | Extra review |
| --- | --- | --- | --- | --- | --- | --- | --- |
| FS1 | A goal Sage wrote down counts as written and waiting for the instructor. | `src/lib/progression/student-next-step.ts:334-343` counts only `GOAL_PLANNING_STATUSES` (`src/lib/goals.ts:23`), which leaves out `proposed`, the status Sage's goals are saved with. | seen | Unit tests: with discovery complete and one `proposed` goal, the Goal step reads "Your instructor will check your goal" and no longer asks for a goal. The steps before Goal are unchanged, and the confirmation intercept still holds. | S | none | ux |
| FS2 | Welcome becomes a tour of VisionQuest that ends at orientation (V1). | `src/app/(student)/welcome/WelcomeFlow.tsx:526-662` has four steps. Step 4 marks chat "Recommended" (`:143`), against V1. Step 3 records "I've read this" for a form the screen never shows (`:261-300`). | seen | Component tests cover the tour's stops, Back, Skip and its one closing button, "Start orientation". A test finds a live route behind every stop. Help offers "Take the tour again". `e2e/first-day-journey.spec.ts` walks sign-in, the tour and the first orientation screen in CI. `npm run ui-copy:readability` passes. Britt approves the tour's words. | M | none | ux |
| FS4 | A goal captured in chat leaves a lasting receipt in plain words. | `src/components/chat/ChatWindow.tsx:361-367` shows "Big Hairy Audacious Goal captured!" in a toast that clears itself. | seen | A component test finds a card reading "Sage wrote down your goal. Your instructor will check it." after the goal event, still present after the toast timer. The words "Big Hairy Audacious Goal" appear in no student chat string. | S | FS1 | ux |
| FS5 | A starter chip fills the message box and waits for the student. | `src/lib/chat/commands.ts:167` holds the prefill "Help me set a new goal for ". The review pass found it sent as a message at `ChatWindow.tsx:602`. | pass | A component test clicks the chip, finds the text in the box, and finds no send. | S | FS4 | none |
| FS6 | The sign-in password field has Show and does not capitalize. | `src/components/auth/AuthPageClient.tsx:333-356`. Staff hand out a dashed temporary password with a five-try lock. | pass | A component test finds the Show button and `autoCapitalize="none"`, reusing `StudentPasswordField`. | S | none | sec-spec |
| FS7 | Orientation is easy to find and has an end. It is the first-session job, so it is in the menu while it is unfinished, and its last screen says what happens next. | `src/lib/nav-items.ts:16-65` adds Orientation to the menu only after it is complete. `src/components/orientation/OrientationWizard.tsx:573-607` ends on "Almost there!" with no button. `WizardCompletion.tsx:44` says the page leaves the menu as it is added. | seen | A nav test finds Orientation in the menu while it is incomplete. A component test finds one primary link to home on the last screen. A next-step unit test returns "Waiting on your instructor" when only instructor items remain. | S | FS1 | ux |
| FS8 | The empty Goals page shows one field and "Save my goal". The mountain and the roadmap appear once a goal exists. | `src/app/(student)/goals/page.tsx:26-52`, `src/components/goals/GoalsPageClient.tsx:673`. Live, a new student sees six point tiers and five nouns before one text link. | seen | A render test with zero goals finds one text field and one primary button, and no "Mountain Climb Progress". | S | none | ux |
| FS10 | Orientation unlocks everything else. The student completes the checklist, an instructor approves it, and only then does the rest of VisionQuest open (V7). | The lock is soft today: on 2026-12-01 a new demo student opened Goals and Chat. `src/lib/progression/engine.ts:410-416` sets `orientationComplete` through `src/app/api/orientation/complete/route.ts`. | seen | Route tests: a locked student is refused by chat, goals, portfolio, career and jobs routes and served by orientation, forms and settings routes. A layout test covers the redirect. A route-walk test fails when a student route is in neither list. The first-day spec ends with an instructor's approval and the student reaching home. | L | FS7 | sec-spec, ux, db |
| FS11 | Inside orientation, the career interest assessment comes first and its results load into the Education and Career Plan (V1, V7a). | The checklist lists the ECP as item 16 and the assessment as item 17 (`scripts/seed-data.mjs`). The assessment has no form and nowhere to record a result (`src/lib/orientation-step-resources.ts:187-195`). The ECP is a PDF filled by hand (`src/lib/spokes/forms.ts:293-304`). | seen | The assessment item comes before the ECP item. A student records assessment results, and an ECP opened afterwards shows them in its mapped fields with their source. Print fills the official PDF. Both items accept a signed paper copy (FS12). After the unlock, Sage's discovery starts from the recorded results and does not overwrite them. | L | FS10 | ux, sec-aud |
| FS12 | Signed orientation paperwork is scanned and filed against its checklist item, so an instructor can retrieve it at any time (V7b, the hybrid option). | Signing in the app, uploads and instructor review exist (`src/lib/spokes/forms.ts`, `/api/forms/sign`, `/api/forms/upload`). No instructor screen files a scan of a paper-signed page against an item, and nothing records how an item was signed. | pass | Route tests: an upload stores its hash, who filed it and when, and only staff who manage the student may file or open it. Component tests cover "Add signed copy" with a file and with phone photos. Approval in FS10 requires a copy on file for each item that needs one. | M | FS10 | sec-aud, ux |
| FS9 | Copy pass: the ten rewrites in the specs file, and one name, "Home", for the page now called Home, Your Dashboard and Employment Journey Map. | Strings listed in the specs file. | pass | `npm run ui-copy:readability` passes. A test pins the one name across the nav label, the page heading and links to it. | S | SH1, FS8 | ux |

### Stream SH: student home and chat on a phone

| ID | Task | Evidence | Src | Done when | Size | After | Extra review |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SH1 | The student home answers "what do I do next" and stops. Replaces readiness D4. | Live at 375 px the home is 4,191 px tall. An empty task list shows search, three filters, a column picker, bulk actions and paging (`src/components/dashboard/TaskTable.tsx`). `src/lib/dashboard/readers.ts:87-90` and `query.ts:29` hold the record-keeping copy. | seen | Component tests at 375 px find no search box, select or paging on the student home. A browser harness spec measures the page under 1,400 px for a new student. `ui-copy:readability` passes. M1 does not rise. | M | FS1 | ux |
| SH2 | The shell fits. At 375 px the wordmark clears the bell. At 1280 by 800 the last sidebar item is reachable. | Live: the wordmark overlaps the bell (`src/components/ui/NavBar.tsx:261-285`), and the staff sidebar clips "Sage" (`:438-520`). | seen | An `e2e/harness` spec in the CI e2e job measures both: the two boxes do not intersect, and the last nav item's bottom is inside the sidebar's scroll area. | S | none | ux |
| SH3 | Chat on a phone opens on the message box. | Live at 375 px about 630 px of headings sit above the conversation, with a "Commands" button and an "Enter to send" hint (`src/app/(student)/chat/page.tsx:24`, `ChatWindow.tsx:535`, `src/components/chat/ChatInput.tsx:413-431`). | seen | A harness spec at 375 by 667 finds the message box above the tab bar without scrolling, and no "Commands" text. | S | FS5 | ux |
| SH4 | Measure what one page view costs in background requests, then cut it. | Live: each page view requested 7 to 8 nav routes with `?_rsc=`, several twice, plus `POST /api/progression/checkin`. | seen | A query-counter test records the app queries one nav prefetch and one check-in cost. If either is above 0, nav links set `prefetch={false}` or the check-in runs once a day, and the test pins the new number. The numbers are in `decisions.tsv`. | S | SH1 | db |

### Stream IH: instructor home

| ID | Task | Evidence | Src | Done when | Size | After | Extra review |
| --- | --- | --- | --- | --- | --- | --- | --- |
| IH1 | The instructor home is a class dashboard in three layers: the class in numbers, the list behind each number, then the student. It fits one screen. Replaces readiness C4 and carries F5. | Live, the page is 18,531 px tall with 513 controls, and its class numbers sit under the roster and the queue (`src/app/(teacher)/teacher/page.tsx:122-124`). Britt's direction, 2026-12-01: numbers first, then drill down, with far less scrolling. | seen | Britt approves the mock and the list of numbers first. Unit tests: every number equals the length of the list it opens. Component tests: a number opens its tab with the filter in the address, and a row opens the student. A harness spec at 1280 by 800 finds every group of numbers without scrolling and the page under 1,600 px. M6 does not rise. The CI touch-target and a11y suites stay green. | L | SH2 | ux |
| IH2a | Scout every alert type and propose its level and its words. Read-only. | Live: "39 students need follow-up, 38 urgent". `src/lib/alert-severity.ts`, `src/lib/teacher/queue-issue-groups.ts:128,249`, `src/lib/inactivity.ts`. | seen | A table of every alert type: where it is raised, who sees it, its proposed level (Safety, Follow-up or Reminder), its instructor wording, its student wording, and whether it follows from inactivity. Britt signs off (V3). | S | none | none |
| IH2b | Three alert levels with their own names, words and colour. Safety is the only red and takes crisis-phrase matches only, so it does not cry wolf. One reason per root cause in the queue. | As IH2a. Today a self-harm alert and a passed due date can both read "urgent" and "Critical". | seen | Unit tests: a safety alert sorts first, is never folded, and carries the Safety label; a passed due date reads as a Reminder with calm words; an inactive student with five follow-on alerts is one row. A test finds the danger colour only on Safety alerts in the alert components. The word "urgent" appears in no alert string. `npm run ui-copy:readability` passes. A test pins that a low-mood alert is a Follow-up and only a crisis-phrase alert reaches Safety. An instructor can close a safety alert as "Checked, not a concern", and the close is recorded. | M | IH2a, IH1 | ux, sec-aud |
| IH2b | Three alert levels with their own names, words and colour. Safety is the only red and takes crisis-phrase matches only, so it does not cry wolf. One reason per root cause in the queue. | As IH2a. Today a self-harm alert and a passed due date can both read "urgent" and "Critical". | seen | Unit tests: a safety alert sorts first, is never folded, and carries the Safety label; a passed due date reads as a Reminder with calm words; an inactive student with five follow-on alerts is one row. A test finds the danger colour only on Safety alerts in the alert components. The word "urgent" appears in no alert string. `npm run ui-copy:readability` passes. A test pins that a low-mood alert is a Follow-up and only a crisis-phrase alert reaches Safety. A test pins that a crisis alert stays a Safety alert when a low mood is recorded later the same day. An instructor can close a safety alert as "Checked, not a concern", and the close is recorded. See the spec: IH2a found that low mood needs its own alert type. | M | IH2a, IH1, Britt's sign-off on the table | ux, sec-aud |
| IH2c | Two narrow guards in the crisis detector, so "die laughing" and "hurting myself financially" stop raising a safety alert. Only if Britt says yes. | Both are pinned as alerting on purpose: `src/lib/sage/crisis-detection.test.ts:163-166`, `src/lib/sage/crisis-fixtures.ts:306-314`. | seen | Unit tests red before each guard and green after, with must-detect rows beside each guard still alerting. `npm run bench -- --suite=crisis-en --compare` and the same for `crisis-es`: `recall_must_detect` does not fall and the false-alarm rate on hard look-alikes does not rise. | S | Britt's yes | sec-aud |

### Stream RH: permissions and operator access

| ID | Task | Evidence | Src | Done when | Size | After | Extra review |
| --- | --- | --- | --- | --- | --- | --- | --- |
| RH1 | One permission table and one policy function that encode today's rules exactly (V8). | 138 places compare a role string inline. `hasPermission` has one call site, though the `Role` and `Permission` tables are seeded (`src/lib/rbac.ts`). Scope rules live in `src/lib/classroom.ts`. | seen | The table is typed data under `src/lib/permissions/` and a plain-words table Britt has approved. Generated tests run every role against every record type and action, inside and outside each scope, at the policy function and against RLS in CI. The existing route and RLS suites pass untouched. | M | none | sec-spec, db |
| RH2 | Production can be checked from the harness, with no new login (V8). | Production ran a stale build for 19 days and nothing reported it. `src/app/api/health/route.ts` returns no commit. Nothing in the app reports migrations or scheduled jobs. | seen | `/api/health` returns the deployed short commit. The uptime workflow fails when that commit is behind `main` for over 30 minutes. A token-guarded status route answers 401 without the token, and a schema test proves its body holds states and counts only. A dispatchable workflow prints it. | M | none | sec-spec |
| RH3 | Routes, pages and the menu ask the policy function. One shell serves every role. | `src/components/ui/NavBar.tsx:31-38` shows "Program Setup" and "AI Review" in the instructor menu. Four layouts repeat one shell. | seen | A codemod is committed. A lint rule fails on a role string compared outside the policy module, and the tree passes. Menu tests per role find only permitted items. A route-walk test fails when a route names no action and record type. The fate of the `Role` and `Permission` tables is named to Britt. | L | RH1, TS4a | sec-spec, ux |
| RH4 | Sage works under the same table. It looks up only what the person asking may see. | Sage's tools carry 44 separate `requiredRoles` lists. `src/lib/sage/agent/teacher-tools.ts` reads through the client that bypasses RLS. Retrieval has an `audience` on documents and an open item on passages. | seen | A turn's tool list is built from the table. Tests: an instructor asking about a student outside their classes gets a refusal and a logged denial, and a student's turn retrieves no staff-only passage. Each use of the bypass client under `src/lib/sage/agent/` is moved or justified. The Sage evals are green. | M | RH1 | sec-spec, sec-aud |

### Stream SG: Sage

| ID | Task | Evidence | Src | Done when | Size | After | Extra review |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SG1 | The evals can run in the shape production serves, and one job does. | CI pins `google/gemini-3.1-flash-lite` (`.github/workflows/sage-evals.yml:68,180`) with the full prompt, all tools and vector search. Production serves `gemma4:12b` (`src/lib/ai/local-model.ts:1`) with the compact prompt, read-only tools and keyword search. | seen | Unit tests for the production-shape module. A workflow test pins `SAGE_AGENT_MODE` on every eval job. The new job's first CI run reports numbers and the pull request quotes them. | M | SG2 | none |
| SG2 | The prompt names only the tools the turn declares. | `src/lib/sage/system-prompts.ts:889-891` appends `AGENT_TOOLS_ADDENDUM` (`:946`) in every mode. It names `book_appointment` and `mark_certification_complete` under "Call the tool BEFORE replying". Read-only mode declares neither (`src/lib/sage/agent/tools.ts:971-977`). | seen | Unit tests: a read-only student prompt holds no write-tool name, and a full-mode prompt holds every enabled tool. The canary freshness test passes. `SAGE_PROMPT_REVISION` is bumped. The Sage evals are green in CI. | M | none | none |
| SG3 | A test keeps the prompt inside the model's window, and tool results have a size cap. | `src/lib/ai/local-config.ts:101-102` sets 16,384 because the compact prompt and tool schemas pass 8K. Requests send `truncate:false`, so overflow is a 400 mid-reply. | pass | The budget test fails when prompt, declarations, a full history window and the reply cap pass the window less 15%. A test shows an over-long tool result is cut at the cap with a visible marker. | S | SG2 | none |
| SG4 | Background extraction waits its turn on a busy host. | `src/lib/chat/post-response.ts:194-202` starts several model calls per turn. The relay holds 8 (`scripts/mac-relay/protocol.mjs:11`). The review pass found goal extraction gives up after three quick retries and dead-letters (`src/lib/sage/goal-extractor.ts:161-193`). | pass | With a provider stub that answers busy, a goal extraction makes one job and no `FailedExtraction` row. The job runs it to the end. A second enqueue for the same message does nothing. | M | none | db, sec-aud |
| SG5 | Local-only deployments ask for keyword search by name. | The relay allows only chat, generate and show paths (`scripts/mac-relay/protocol.mjs:31-32`), so embedding calls are refused. The review pass found retrieval still attempts one each turn (`src/lib/sage/hybrid-retrieval.ts:169-229`). | pass | A test shows zero embedding attempts while the local-only switch is on. `render.yaml` sets `SAGE_RAG_MODE` to `keyword`. | S | none | none |
| SG6 | The chat turn reads in parallel and reads nothing twice. This is readiness E4. | `src/app/api/chat/send/route.ts:120,396,460` run in series. `src/lib/chat/turn-context.ts:281-283` loads staff context, program and bundle in series. Messages and the student row are each read twice. | pass | M3 on the query counter falls and the new number is recorded. Every audit write that policy requires is still awaited. | M | SG4 | db, sec-aud |
| SG8 | Memory retrieval logs a keyed id. | The review pass found a raw subject id logged at `src/lib/sage/memory/retrieve.ts:113-116`. | pass | The log line uses `studentLogKey`. The PII lint passes. | S | none | sec-aud |
| SG9 | Rule out the serving layer before changing Sage (V4). | Research found reports of Ollama dropping tool parameters with reserved names for this model family, and of its template parser failing. | pass | The host's Ollama version is recorded. A unit test fails on a tool parameter named `type`, `description`, `properties`, `required` or `nullable`. One control run of the 45 cases against llama.cpp's server is in `decisions.tsv`. | S | SG1 | none |
| SG10 | Each turn declares about 8 tools, chosen by a table from the conversation's module and stage. | A student turn declares about 20 tools, and their schemas take 4,000 to 5,000 tokens. Published results show selection accuracy falling as the candidate set grows. | pass | A unit test pins the tool list for each module and stage. The production-shaped eval score before and after is in `decisions.tsv`. | M | SG9, SG2 | none |
| SG11 | Tool names and descriptions that a small model can tell apart. | The eval's failures show which tools are confused with which. | pass | The confusion table is in the pull request. Each description has a "Use when" and a "Not when" line. `SAGE_PROMPT_REVISION` is bumped and the evals are green. The score before and after is recorded. | S | SG10 | none |
| SG12 | Choose the tool, then fill it, in two requests. Only if SG10 and SG11 leave the score under the floor. | Research: a closed-list choice under a schema removes malformed calls, and Ollama's `format` should not share a request with `tools`. | pass | Unit tests cover "none", a valid choice and a refused choice. The eval score and the added latency are recorded. | M | SG11 | none |
| SG13 | One owner-run script compares models and servers on our own cases. This is also readiness E0 and the bake-off that was never run. | No local-model run has a recorded host. The candidates' published scores are self-reported. | seen | The script writes one artifact under `reports/` with the host recorded, the eval score, and time to first text at 1, 5 and 15 chats, for each model and server pair. Britt runs it. | S | SG1 | none |

### Stream DB: data layer

| ID | Task | Evidence | Src | Done when | Size | After | Extra review |
| --- | --- | --- | --- | --- | --- | --- | --- |
| DB1 | Prove whether a transaction on the app client rolls back. | `src/lib/db.ts:210-213` wraps every query in its own batch. Fifteen `prisma.$transaction(async (tx) => ...)` sites use the app client. The repo's counter calls the behaviour unverified (`src/lib/query-counter.test-support.ts:619-622`). | seen | A Postgres test runs in CI as `vq_app` with injection on: create a row, throw, look for the row. The result for each of the three cases in the spec is in `decisions.tsv`. | S | TS1 | db |
| DB2 | If DB1 is red, every interactive transaction really is one. Carries readiness F4's transaction work. | The fifteen sites, among them `auth/reset-password/route.ts:59`, `portfolio/route.ts:124`, `teacher/students/[id]/reassign-class/route.ts:88`, `src/lib/advising-sync.ts:338`. | seen | DB1's tests are green. A lint rule fails on `prisma.$transaction(` outside `src/lib/db.ts`, and the tree passes it. The CI RLS suites stay green. | L | DB1 | db, sec-spec |
| DB3 | A hired student still counts. Status lists have one source. | `src/lib/connect/employer-actions.ts:508,516` writes `accepted`. Readers at `src/lib/reporting.ts:140`, `src/lib/goal-evidence.ts:451,489` list `applied`, `interviewing`, `offer`. Two Zod enums disagree (`src/lib/schemas.ts:187,199`). | seen | Tests: a student with one `accepted` application keeps goal evidence and is counted as placed; a `closed` mirror opportunity is not listed on the Career page. | M | none | db |
| DB4 | Five status columns stay strings and gain a database CHECK and a compile-time type (V5). | `prisma/schema.prisma` has 84 string status columns and 3 enums. `src/lib/sage/coaching-arcs.ts:316` reads `complete` where writers store `completed`. | seen | The probe result is in `decisions.tsv`. A wrong literal in a `where` fails `tsc`. The CI database refuses an unknown value. A drift test fails when the constant, the schema comment or the constraint is edited alone. The CI RLS suites stay green. | M | DB3 | db |
| DB5 | A fresh database cannot come up half-configured without saying so. | The review pass found the cron migrations return early when `pg_cron` or `pg_net` is missing and still record as applied, no documented `ALTER ROLE vq_app LOGIN` step, and no RLS statement for `JobBrowseListing` in any migration. | pass | Each of the three is reproduced or closed "not reproduced". For those reproduced: a boot check reports missing cron extensions, `DEPLOY.md` carries the role step, and a named migration adds the table's policy. | S | none | db, sec-aud |
| DB6 | Three hot-path trims. | `src/lib/dashboard/signals.ts:111` counts every assistant message on each render. `src/lib/chat/conversation.ts:189-207` makes three reads in series, and `:64-72` can leave two active conversations on a double tap. | pass | Query-counter tests show the dashboard count is skipped once discovery is complete and the history load is one read. A test double-taps "new chat" and finds one active conversation. | S | SH4 | db |

### Stream TS: tests and CI

| ID | Task | Evidence | Src | Done when | Size | After | Extra review |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TS1 | A database suite fails in CI when its flag is missing, and the unit run proves every file reported. | `src/lib/rls.test.ts:93-101` registers one passing test when `RLS_TEST_ENABLED` is unset. Three more suites do the same. Local full runs can drop files silently (`.claude/MEMORY.md`, Open Items). | seen | With `CI=true` and no flag, each suite exits non-zero, shown red once. A script compares the files that reported against `git ls-files` and CI runs it after `npm test`. | S | none | none |
| TS2 | CI runs the unit suite once per pull request. | `scripts/bench/suites/pii-log-grep.mjs:99-104` spawns `npm test` again because `ci.yml` never sets `BENCH_TEST_LOG`. | seen | `ci.yml` saves the first run's log and passes it. One CI run shows a single `npm test`. The saved minutes are in `decisions.tsv`. | S | none | none |
| TS3 | Tests that run nowhere join CI or are deleted. | `tasks.db.test.ts`, `region-rollup.db.test.ts` and `staff-recipients.db.test.ts` appear in no workflow. The review pass lists twelve script tests and seven e2e specs the same way. `test:api` has an unquoted glob (`package.json:27`). | seen | Each named file is in a workflow or removed with a reason in the pull request. `npm run test:api` matches every file under `src/app/api`. | S | TS1 | none |
| TS4a | Route tests run through the real auth wrappers. First batch of eleven files. | The review pass found 59 of 159 API test files replace `@/lib/api-error`, where `withAuth`, `withTeacherAuth` and `withAdminAuth` live (`src/lib/api-error.ts:178-228`). | pass | `src/lib/api-error.test.ts` has a role-rejection test per wrapper. The first batch in the spec fakes only `@/lib/db` and the session. Any test that turns red is reported as a defect. | M | none | sec-aud |
| TS4b | The remaining files, by codemod, then a lint rule. | As TS4a. | pass | The codemod is committed. The lint rule fails on `mock.module("@/lib/api-error"` under `src/app/api`, and the tree passes it. | L | TS4a | sec-aud |
| TS5 | One browser test sends a chat message end to end. | No test does today. `e2e/student-login-chat.spec.ts` never signs in or chats. | seen | In the CI e2e job, against a stub model server: a student sends a crisis phrase and sees the 988 block, an instructor sees the alert first in the queue and resolves it. | M | IH1 | sec-aud |

### Stream DS: design system

| ID | Task | Evidence | Src | Done when | Size | After | Extra review |
| --- | --- | --- | --- | --- | --- | --- | --- |
| DS1 | `Button`, `Input`, `Select` and `Field` components. Convert the two largest staff files. `Field`'s error line is readiness D6's shared error component. | `src/components/ui/` has 29 components and none of these. The review pass counted 373 hand-written buttons in 279 recipes, and 134 text controls on a 1.2:1 border. | seen | Component tests. `SpokesStudentWorkspace.tsx` and `SpokesManager.tsx` hold no raw `<button>` or `<input>`. The `spokes-visual` CI artifact shows changes only in those files' control borders. | M | none | ux |
| DS2 | `Card`, `Badge`, `Eyebrow` and `EmptyState`. The three card classes become one rule in `@layer components`. | `.panel`, `.theme-card` and `.surface-section` share one declaration set (`src/app/globals.css:477,487,818`) and sit unlayered, so they beat utilities. | pass | A utility on a card wins in a rendered test. `globals.cards.test.ts` changes in the same commit. No visual change in `spokes-visual`. | M | DS1 | ux |
| DS3 | Convert the remaining buttons and inputs by codemod, then lint raw ones outside `ui/`. | As DS1. | pass | The codemod is committed. The lint rule is an error and the tree passes it. | L | DS1, DS2 | ux |
| DS4 | One spelling per token. | The review pass counted 5,121 `x-[var(--token)]` classes beside named utilities used 14 times, and `--badge-*` and `--urgency-*` tokens that equal the role tokens. | pass | `scripts/spokes-class-sweep.mjs` rewrites the six largest pairs. The alias tokens are gone. A lint rule fails on `-[var(--` for a token that has a utility. | M | DS3 | none |
| DS5 | Semantic tokens point at palette tokens, the dark block holds only what differs, and unused CSS goes. | `#004071` is typed under 16 names. The review pass lists tokens, six classes and three keyframes nothing reads. Nine components have no importer. | pass | The contrast tests pass. `grep` finds no use of each deleted name. No visual change in `spokes-visual`. | S | DS2 | none |
| DS6 | CSS replaces framer-motion. Carries the framer part of readiness G5. | Five imports, among them `MotionProvider` in the root layout and `AnimatedSection`, which has no call site. | pass | `framer-motion` is out of `package.json`. The reduced-motion test passes. The page weight script shows a smaller signed-in payload. | S | none | none |
| DS7 | The type scale has distinct steps and one `Heading` component. | `text-base` is 17 px and `text-lg` 17.6 px (`globals.css:408-409`). `.page-title` is off the scale (`:950`). Thirteen h1 recipes. | pass | A token test pins distinct steps. Headings on the student pages use `Heading`. | S | DS1 | ux |

### Stream MON and PM: monitors, memory and docs

| ID | Task | Evidence | Src | Done when | Size | After | Extra review |
| --- | --- | --- | --- | --- | --- | --- | --- |
| MON1 | A scheduled workflow that fails opens one issue, and closes it when it passes. | Sage uptime failed 61 of 61 runs, Cron Health 47 nights and Benchmarks 60 nights, and nobody was told. | seen | A script test covers open, update and close. One dispatched failing run shows one issue, and a second run adds no second issue. | S | none | none |
| PM1 | Known issues load by file path, and `.claude/MEMORY.md` fits its cap (V6). Orchestrator task. | 269 lines and 103,232 bytes, loaded by every session and subagent. Known Issues is 36 KB of it. The validator caps lines at 300 and has no byte cap (`scripts/memory/validate-memory-file.mjs:6`). | seen | `npm run memory:validate` enforces 200 lines and 25,000 bytes and passes. A test checks every rules file's `paths:` globs match a file. Britt approves the diff. | M | PM2 | none |
| PM5 | Open items become GitHub issues, with an `owner` label on Britt's (V6). Orchestrator task. | 97 open checkboxes take 62 KB of the memory file, 35 of them marked USER, and some are closed. | seen | Britt approves the list of titles before any issue is created. `gh issue list --label owner` returns the owner items. Each closed item is in `docs/decisions/closed-items.md` with what closed it. | M | PM1 | none |
| PM6 | Every plan and spec says whether it is current, and an index lists the current ones (V6). | About 80 dated plans and specs, many superseded, with no status line. | seen | A CI check fails on a document with no status or a stale `docs/INDEX.md`. Superseded documents are under `docs/archive/`. | M | PM5 | none |
| PM2 | Stale statements are corrected. Orchestrator task. | The list is in the specs file: #300's state, production's model, fonts, the home screen, the default theme, two closed FERPA items. | seen | Each line in the spec's list is corrected or shown still true. Britt approves the diff. | S | none | none |
| PM3 | An owner-sitting script walks OW1, OW2, OW3 and readiness O-1, O-3 and O-6. | All 45 owner rows in `docs/audits/2026-11-09-ops-evidence-checklist.md` read "not run". Most are dashboard lookups. | seen | `bash -n` passes. A dry run prints every step and writes nothing. It never asks for or prints a secret. Built with the `wizard` skill. | S | none | sec-aud |
| PM4 | Loose files get a home. Orchestrator task. | Root holds `handoff.md` (last changed 2026-10-26) and `JOURNAL.md`. 41 scripts are referenced by no package script, workflow, runbook or other script. `CLAUDE.md` does not list this plan. | seen | Britt gets the list and a keep or delete call for each. `CLAUDE.md`'s Level 3 table has a row for this plan. | S | PM1 | none |

## Held or left out

| Item | Why |
| --- | --- |
| SG7: remove the cloud provider code, the OpenAI dialect inside `OllamaProvider`, `useNonStreaming`, the `SAGE_AGENT_ENABLED` fallback and the per-role model keys. About 3,200 lines. | Waits on OW6. If the answer keeps cloud inference off, it becomes a task. |
| Put the app and the database in one region. | Readiness O-8 and R1 own it. |
| Merge `JobListing` with `JobBrowseListing`, replace the `Role` and `Permission` tables with a constant, split staff out of `Student`. | Schema reshaping with no user effect before a pilot. Revisit after the first class. |
| Typed readers for six Json columns. | No defect seen. Take one when its column next changes. |
| Rewrite the 21 CSS guard tests as lint rules and one contrast table. | Wait until DS2 and DS5 settle the CSS they read. |
| A fast test tier and one local command that matches CI. | Useful, and nothing depends on it. After TS4b. |
| Redesign the sign-in page's left panel. | A taste call. Bring it to Britt with a mock after wave 2. |
| The seven API routes with no caller. | `/api/class/requirements` is the student requirement view still to build. The other six are small. List them in PM4. |
| A density tier and a `DataTable` for staff screens. | After IH1 shows what the instructor home needs. |
| Attendance and hours on the instructor dashboard. | Britt, 2026-12-01: not now. A possible later feature. VisionQuest does not record them today. |
| FS3, a Sage introduction on the notice page. | Withdrawn 2026-12-01. FS2's tour introduces Sage. |
| A System page for admins that shows RH2's status. | Build it when Britt wants a screen. RH2's command gives the same facts. |
| A separate IT account with back-end powers. | Not built. A standing high-privilege login in an app that holds student records is the account an attacker wants. Back-end changes go through code and migrations in pull requests, where CI and review see them. |
| Separate homes and menus per role. | Withdrawn 2026-12-01 in favour of one shell driven by permissions (V8, RH3). |
| An outside authorization service such as OpenFGA or SpiceDB, or the CASL library. | One application, one database and a one-step link between an instructor and a class do not need one. Revisit with a second application or deeper sharing. |
| A live walk of path steps 2 to 8. | The review walked a new student only. Do it by hand after OW4, with seeded students at each step. |
| Automatic prompt optimisation, and a LoRA trained on Sage's own tool traces. | Each has one promising report and no controlled study. Take them up only if SG9 to SG13 leave the score under the floor. |
| A vector index or a memory server for project documents. | No study showed one beating plain search on a few hundred documents. Add one only after a search is seen to fail. |
| Whole-packet scanning with pages assigned to items, and automatic edge detection for phone photos. | FS12 files one item at a time with the phone's own camera. Add these if instructors ask. |

## Leave alone

The review found these sound. A task that wants to change one stops and reports first.

- The per-property role colour utilities and white role text in the dark theme (`src/app/globals.css:360-403`).
- `FormDialog`, `useConfirm`, `useUndo` and `PageIntro`.
- The 258-test RLS suite and the crisis detection benchmarks.
- The AST-based HIG guards and the token contrast math.
- The eight-step path's order.
- The order of the safety steps: new password, Sage notice, recovery questions.
- The password-saved confirmation screen (`src/components/settings/ChangePasswordScreen.tsx:84`). It costs one tap and shows the shared-computer tip at the moment the browser offers to save the password.

## Definition of done

- Production runs a build that holds this work.
  - Check: Britt reads the Render Events page for the latest `main` commit.
    Expected: "Live", and the same commit as `git log -1 --format=%h origin/main`.
- Every merged task passed its own check in CI.
  - Check: read the Progress table.
    Expected: each `merged` row cites a pull request and a green CI run.
- A new student's first sign-in runs the safety steps, then the tour, and ends on orientation.
  - Check: `e2e/first-day-journey.spec.ts` in the CI e2e job.
    Expected: pass, and the spec asserts this order: sign in, new password, password saved, Sage notice, recovery questions, tour, orientation.
- The memory file is inside its cap.
  - Check: `wc -lc < .claude/MEMORY.md`
    Expected: at most 200 lines and under 25,000 bytes.
- No scheduled workflow has been red for more than a day without an open issue.
  - Check: Britt reads the repository's Actions page and the `monitor-red` issue list.
    Expected: every red workflow has one open issue.

## Progress

| ID | Result | Pull request | CI run | Date |
| --- | --- | --- | --- | --- |
| PM2 | Done. Stale statements corrected in `.claude/MEMORY.md`, `.claude/rules/sage-ai.md`, `PRODUCT.md` and `docs/decisions/closed-items.md` (`951583f0`). | #301 | 46670303066 | 2026-12-01 |
| IH2a | Done. The alert table is in the specs file under IH2 and waits for Britt's sign-off. It added task IH2c. | #301 | read-only, no code | 2026-12-01 |
| TS1 | Started. Builder running on Opus 5.5. | | | 2026-12-01 |
| SG8 | Started. Builder running on Opus 5.5. | | | 2026-12-01 |
