# 01. Student experience inventory

Research only, static analysis of the worktree at `94e2bb75` (branch `t3/visionquest-product-redesign-planning`), 2026-12-18. Nothing was built, run or tested. Line counts come from `wc -l`; "importers" come from a node script over `git ls-files` that matches `import … from "…/<Name>"` and excludes `*.test.*`.

## Summary

1. Students have 22 routes in the `(student)` group, plus 4 redirects. Nine of those 22 compete for the same few jobs. The phone bar shows Home, Goals, Sage, Learning and More. Portfolio, Career and Advising sit inside More, and Career and Advising stay hidden until phase 3 (F1, F2).
2. Home is a dashboard, not the Sage chat that `.claude/rules/ui-patterns.md:14` and the 2026-06-10 product decision describe. It shows 8 regions and about 30 data items at first paint. Two engines answer "what do I do next": the rule-based 8-step path and Sage's model-written panel cards (F3, F4).
3. Every page draws its own picture of progress, and there are five of them: the 8-step path, a readiness % with 6 dimensions, 4 outcome tiles, XP and levels, and task charts (F6).
4. Course access (P3) is 11 hard-coded vendor links. Two have no link. There is no single sign-on, no deep link and no progress coming back. The only signal recorded is "visited" (5 XP). Links that teachers curate in `LmsLink` reach no student screen (F9, F10).
5. Nothing in the app teaches (P1). Sage's prompt forbids homework help (`src/lib/sage/personality.ts:58`), and none of Sage's 39 tools teaches. "Learning" means tracking certifications and platform visits (F11).
6. Goals have 5 levels and 7 statuses. A goal Sage proposes locks its child steps until an instructor confirms it. The first goal form sits near the bottom of a 1,345-line client component (F12, F13).
7. No student can message an instructor. Booking an appointment takes 3 or more taps and is hidden before phase 3 (F8).
8. The plain-language gate skips about 11,600 lines of student UI, including the outcome tiles. Scored with the repo's own grader, those tiles read at grade 9.4 to 13.3 against a ceiling of 8 (F15, F16).
9. Recommendation: 5 destinations (Home, Sage, Goals, Learn, Career) plus one "My stuff" area. Delete 8 unused components (688 lines) and fold `/forms`, `/resources` and `/files` into one Documents list (section 9).

## 1. Surface table

Phase means the nav phase from `src/lib/nav-progression.ts` (1 = new, 2 = orientation started, 3 = has goals and orientation complete). "Data items" is my count of distinct facts a student can read without scrolling past the page's first section. It is an estimate from the JSX, not a render.

| Route | Purpose | Main components (lines) | API calls | Data items | Actions | P | Nav place |
|---|---|---|---|---|---|---|---|
| `/dashboard` | Home | DashboardClient 151, PathToEmployment (full), TaskTable 65, TaskCharts, MoodCheckInCard, SagePanels, SmsReconsentNotice | `/api/dashboard/overview`, `/activity`, `/support`, `/api/tasks`, panel spec | ~30 | Refresh, add task, filter/sort/select tasks, complete/reopen, mood (5), Talk to Sage, dismiss/refresh panels | P2 P4 | Phone bar 1, sidebar 1 |
| `/chat` | Sage | ChatWindow 697, ChatInput 488, ConversationList, StarterChips, CommandPalette, GoalReceipt 280, ConfirmToolCard, ActionCard | `/api/chat/send`, `/history`, `/conversations`, `/warmup`, `/upload`, `/slash-commands`, `/tool-confirm` | low | Send, attach, slash commands, confirm tool | P4 (P1 P2 P5 by tool) | Phone bar center |
| `/goals` | Goal plan | PathToEmployment (compact), MountainProgressLazy (MountainProgress 563), GoalsPageClient 1,345, StudentPathwayPlan 140 | goals routes | ~15 | Define Big Vision, add goals by level, check off, edit | P2 | Phone bar 2 |
| `/learning` | Courses and certs | LearningPathway 224, StudentPathwayPlan 140, GoalPlanFocus 199, CoursesHub 198, PlatformCard 158, CredlyConnect 248, CredlyBadges 255, CertTracker 298 | `/api/lms/platforms`, `/visit`, `/api/credly/badges`, cert routes | ~25 | Open platform, connect Credly, upload cert proof, tick requirement | P1 P3 | Phone bar 4 |
| `/career` | Jobs, applications, events | PendingConnectionsPanel, CareerDnaCallout 91, SkillGapBridge 230, CareerHub 339, JobRecommendations, JobFilters, BandedJobList, HiddenJobsPanel, OpportunitiesHub 360, EventsHub 176 | `/api/jobs`, `/api/applications`, events | ~20 | Filter (7), save/hide job, apply tracking, register for event | P5 | More (phase 3) |
| `/career/profile` | Career DNA | CareerDnaHighlights, CareerProfile 419 | profile | ~12 | Read | P5 | Linked from Career |
| `/portfolio` | Proof and resume | PortfolioPage 83, PortfolioGrid 587, ResumeBuilder 910, CredentialSharePanel 184, CredlyBadges 255 | `/api/files`, `/api/resume`, `/assist`, `/upload` | ~10 | Add item, build resume, share credential | P2 P5 | More (phase 2) |
| `/appointments` | Advising | StudentAdvisingHub 575 | `/api/appointments/book`, `/api/tasks/:id` | ~15 | Book slot, complete follow-up task | P4 | More (phase 3) |
| `/orientation` | Onboarding | OrientationWelcomeVideo 144, OrientationWizard 775 | `/api/orientation` | 25 items (23 required) | Watch, sign forms, tick items | P2 | Main nav until done, then secondary |
| `/resources` | "Forms & Documents" | GoalPlanFocus 199, ResourceLibrary 216, DocumentBrowser 311 | `/api/forms/upload`, `/api/documents` | 28 forms + docs | Download, upload form | P3 | Not in nav; card on Learning |
| `/forms`, `/forms/[templateId]` | Staff-assigned forms | page 83, FormFillClient 469 | form routes | varies | Fill and submit | P2 | Not in nav, no entry point |
| `/files` | "My Files" | FileManager 251 | `/api/files` | list | Upload, delete | P6 | Secondary ("Documents") |
| `/vision-board` | Vision board | VisionBoard 206, Pin 397, Toolbar 262, Corkboard 151 | vision board routes | pins | Add, move pins | P2 | Secondary |
| `/memory` | What Sage remembers | SageMemoryPanel, SharedWithEmployersPanel | `/api/student/memories`, `/api/connect/shared` | list | Read only | P6 | Secondary |
| `/help` | Help | page 137 | none | ~6 | Reload, retake tour, book, ask Sage, reset password | P4 | Secondary |
| `/settings` | Account | SettingsView 749, WorkAvailability 350 | settings routes | ~20 | Edit profile, password, recovery, consents, SMS | P6 | Sidebar bottom, More |
| `/welcome` | Tour | WelcomeFlow 499 | none | 6 stops | Next ×5, Start | P4 | Gate only |
| `/jobs`, `/profile`, `/dashboard/classic` | Redirects | none | none | none | none | none | Redirect to `/career#jobs`, `/career#career-dna`, `/dashboard` |

Public or entry routes that students touch: `/` (AuthPageClient 447), `/intake` (IntakeClient 978), `/about-sage` 55, `/sage-notice` 270, `/recovery-setup` 51, `/forgot-password` 273, `/credentials/[slug]` 118. `/connect/[token]` and `/verify/document` face employers and third parties. `/cdc` is a "Coming Soon" stub for staff.

**F1.** The student surface is 22 routes plus 4 redirects. Six of them are not in the nav at all: `/resources`, `/forms`, `/forms/[templateId]`, `/career/profile`, `/welcome` and `/chat`. `/chat` is the phone bar's center button, not a nav item.

**F2.** `/forms` has no student entry point. `AssignedFormsCard` was the only link to it, and it now has 0 importers. I found no notification that fires when a form is assigned (`src/lib/forms`). A student finds an assigned form only by URL or because Sage mentions `/forms`.

## 2. Navigation and tap counts

Navigation is built from `src/lib/nav-items.ts`, `src/lib/nav-progression.ts`, `src/lib/nav-layout.ts:22-33` and `src/components/ui/NavBar.tsx` (513 lines).

- **Phone:**
  - Bottom bar: Home, Goals, a center Sage button (to `/chat`), Learning, More.
  - The More sheet is a Radix dialog. At phase 3 it holds Portfolio, Career, Advising, Vision Board, Documents, Sage Memory, Help and Orientation, then Settings and Log out. That is 10 entries.
- **Desktop:**
  - The sidebar shows main items, lower items, Settings, Log out, a notification bell and a profile menu with the theme toggle.
  - A floating Sage button opens `SageMiniChat` (383 lines). It shows only at `md:` and up, and it hides on `/chat` and `/dashboard` (NavBar.tsx:491-510).
- **Phase gating:**
  - Portfolio unlocks at phase 2. Career and Advising unlock at phase 3.
  - Orientation sits at index 2 of the main menu until it is complete, then moves to the secondary list.

**F2a.** Home is a dashboard. `src/app/(student)/dashboard/page.tsx` comments "Dashboard-first home; exactly one next-action engine". `src/lib/role-home.ts:8` sends students to `/dashboard`. `AmbientPanels` (the chat-first rail) has 0 importers. The rule file (`.claude/rules/ui-patterns.md:14`) and the 2026-06-10 entry in `docs/PRODUCT_DECISIONS.md` are stale on this point. Inference from `git log`: the change came with commit `0fcdb505` (2026-10-26).

### Tap counts

Assumptions: phone, phase 3, orientation complete, all sign-in gates already passed, start on `/dashboard`. A tap is a deliberate press. Scrolls are counted separately. These counts are reasoned from the code, not measured.

| Job | Taps | Path | Notes |
|---|---|---|---|
| J1 See what to do next | 0 | Next-step card is the first region | A second list (Sage panels) sits lower on the same page |
| J2 Save a goal | 3 | Goals tab, then "Add Monthly Goal Card" (GoalsPageClient.tsx:1333, near the bottom), then Add | Long scroll past the path, mountain and intro. Big Vision is Goals, "Define your Big Vision" (:681), Add. A goal made through Sage is "proposed" and waits for an instructor |
| J3 Open an outside course | 2, then vendor sign-in | Learning tab, then a platform card | Scroll past about 6 regions. There is no SSO. Aztec and Bring Your A Game have no link |
| J4 Find a relevant job | 2 plus scroll | More, then Career | Scroll past the compact path, intro, DNA callout and 3 stat tiles. Hidden before phase 3. Matches need a finished career discovery |
| J5 Attach proof of finished work | 4 or more | More, Portfolio, Add Portfolio Item, pick file, Add to Portfolio | Seven other upload points exist (section 3) |
| J6 Reach an instructor | 3 or more | More, Advising, pick slot, Book | No messaging. Before phase 3, Help links to Advising but Advising is not in nav |

Day-one cost, from `e2e/first-day-journey.spec.ts`: sign-in (1), forced password change (Save 1, Continue 1, 2 fields), Sage notice (1), recovery questions (3 answers, Save 1), tour (Next ×5, Start 1). That is about 11 taps plus 5 text fields before the first orientation screen. `e2e/bench-journey-day1.spec.ts` counts to 14 by my arithmetic over its steps. MEMORY.md records 12 against a design of 8. I did not run the spec, so the gap between 12 and 14 is unresolved (R5).

## 3. Duplication

| Job or data | Surfaces | Evidence |
|---|---|---|
| What to do next | PathToEmployment on 4 pages (full on Home, compact on Goals, Learning, Portfolio); Sage panel cards on Home; welcome tour | `src/lib/progression/student-next-step.ts` (578 lines); `src/lib/sage/panel-spec.ts:42-79` |
| Progress | 8-step path; readiness % with 6 dimensions; 4 outcome tiles; XP, level and achievements; task charts | MountainProgress 563; `src/lib/dashboard/readers.ts`; ProgressionProvider |
| Tasks | Home TaskTable; Advising "Follow-Up Tasks"; goal level "task" | StudentAdvisingHub 575; `src/lib/goals.ts` |
| Credentials | Learning (CredlyConnect, CredlyBadges, CertTracker, LearningPathway); Portfolio (CredlyBadges again, CredentialSharePanel); Home (Learning and RTW tiles) | component imports |
| Pathway plan | StudentPathwayPlan on Goals and Learning | page files |
| Goal focus | GoalPlanFocus on Learning and Resources | page files |
| Upload | `/files`, PortfolioGrid, CertTracker, VisionBoardToolbar, ResumeBuilder, chat attach (`file_document`), FormUploadButton, orientation signing, OpportunitiesHub | 9 entry points |
| Documents | `/files` ("My Files", nav label "Documents"), `/resources` ("Forms & Documents"), `/forms` | three names for overlapping things |
| Sage chat | `/chat` and desktop SageMiniChat (send, history and conversations duplicated) | NavBar.tsx:491-510 |
| Job matches | JobRecommendations (up to 6 jobs scoring 50 or more) and the same jobs again in BandedJobList | CareerHub 339 |
| Booking | Advising, the Help link, the Sage tool | `/help` page, `src/lib/sage/` tools |
| Alerts | Home support card (count) and Advising "Attention Queue" | DashboardClient, StudentAdvisingHub |

**F5.** The product's own acceptance rule is "One job gets one primary owner tab. Dashboards may summarize but do not become second editors" (`docs/PRODUCT_DECISIONS.md`, Step 3). Home edits tasks through TaskTable, and Advising edits the same tasks. Uploads have 9 owners.

**F6.** The five progress pictures use different units: a step out of 8, a percent, four status tiles, XP and level, and task counts. None of them is computed from another. A student can be "62% ready" on Goals, on step 4 of 8 on Home, and level 3, all at once.

## 4. Density at first paint

Criteria:
- **Needed now** means the student acts on it today, or it is time-bound: a due task, the next appointment, an urgent alert, or the next step.
- **Ask Sage** means it explains, summarizes or reports. A student would want it only when they ask.

| Home region (order in DashboardClient) | Items | Verdict |
|---|---|---|
| PathToEmployment (full) | step, title, why, 1 action, 8 dots | Needed now |
| RegionStatus lines ×4 ("Updated h:mm UTC · polling") | 4 | Delete. These are system status, and the times show in UTC |
| Intro ("Your Dashboard", Talk to Sage) | 2 | Keep the Sage button, drop the heading copy |
| Recorded Progress + Refresh | 1 | Ask Sage |
| Outcome tiles ×4 (Learning, RTW, Employment, Education) | ~12 | Ask Sage. The copy is legal-sounding (section 8) |
| My Tasks table (search, 2 filters, sort, columns, bulk actions, pagination by 10) | ~10 controls + rows | Needed now, but only "due soon" rows and a checkbox |
| Advising and Support (alert count, next appointment, up to 3 orientation items, mood) | ~7 | The next appointment and urgent alerts are needed now. The rest is Ask Sage |
| Task Activity charts (30-day line, status bar) | 2 charts | Ask Sage |
| MoodCheckInCard | 5 buttons | Keep one tap, but only once a day |
| SagePanels (up to 4 cards) | up to 4 | Merge into the next-step card, or drop |

**F4.** By my count Home shows about 30 data items and 8 regions, plus up to 4 Sage cards. About 8 of those items pass the "needed now" test. `.impeccable.md` asks that every screen answer "what do I do next" within 3 seconds and says to avoid dense enterprise dashboards. A table with search, 2 filters, a sort, column toggles and bulk actions (TaskTable.tsx) is an enterprise pattern.

**F7.** Home polls 4 endpoints: overview and activity every 600 s, tasks and support every 120 s (`src/lib/dashboard/query.ts:23-24`). The 4 RegionStatus lines report this to the student in UTC. Those lines help the developer, not the student.

Career shows a similar stack before the job list: the compact path, the intro, the DNA callout, 3 stat tiles and the recommendations. `/api/jobs` caps the list at 100 with no paging (`src/app/api/jobs/route.ts:219`, `take: 500` at :137).

## 5. Reaching courses (P3)

What is real:

| Capability | Status | Evidence |
|---|---|---|
| Course list | 11 static platforms. `career-readiness` has 0 | `src/lib/spokes/platforms.ts` (408 lines) |
| Links | 9 have a login URL. Aztec and Bring Your A Game have `loginUrl: null` | platforms.ts:250-261 (Aztec) |
| Deep links to a course or lesson | None. Every URL is a vendor home or login page | the 30 `url` entries in platforms.ts |
| Single sign-on (SAML, LTI, OneRoster, Clever, ClassLink) | None | `git grep -i` for each name returned nothing in `src/` |
| Credential help | None stored. The student signs in at the vendor | PlatformCard opens `loginUrl` in a new tab |
| Progress back | Credly badges only, read from the public `credly.com/users/{username}/badges.json` | `src/app/api/credly/badges/route.ts:74` |
| Visit signal | POST `/api/lms/platforms/visit`: 5 XP and `recordPlatformVisit` | visit/route.ts |
| Goal matching | Substring keyword match from goals to platforms | `src/lib/spokes/goal-matcher.ts:98-118` |
| Teacher-curated links | `LmsLink` model (`prisma/schema.prisma:359`), managed in LmsManager and `/api/teacher/lms`. GET `/api/lms` has no student caller | only reference is the RBAC seed list `src/lib/registry/tools.ts:1323` |

**F9.** P3 ("one place to reach courses") is a link list. A student taps a card, leaves VisionQuest, signs in at the vendor with credentials stored somewhere else, and nothing comes back except a visit count. Credly is the exception, and I did not check it live.

**F10.** Links that teachers add through LmsManager never appear to a student. The model, the teacher UI and the read route all exist, but no student component calls the read route. This is the cheapest P3 gain in the codebase: it is an unconnected link, not a missing feature.

**F10a.** The two sources disagree on Aztec. `catalog/platforms/aztec.md` calls it the program's self-paced LMS, while `platforms.ts` lists it as GED/HSE prep with no link. If the catalog is right, the program's main course platform cannot be reached from the app.

## 6. Learning (P1): helping a student learn

- Sage's personality says "Never help with homework, test answers, or academic cheating" (`src/lib/sage/personality.ts:58`, and again at :79).
- Sage's 39 tools cover career, jobs, portfolio, forms, appointments, certifications and interview prep. None of them explains a concept, quizzes or reviews practice work.
- The student code has no quiz, lesson, flashcard or practice component.
- LearningPathway (224 lines) turns the top career cluster into a certification roadmap (`src/lib/learning-pathway.ts:57-87`). That is a plan, not instruction.
- The learning signals the app records are platform visits, certification requirement ticks, uploaded proof and Credly badges.

**F11.** Every learning feature in the app tracks learning. None of them helps a student learn. The one part that could teach, Sage, is told not to help with schoolwork. Inference: the rule was written to prevent cheating, but it also blocks help like "explain fractions again" or "quiz me on OSHA terms". Whether to change it is D1.

## 7. Goal model and friction

`src/lib/goals.ts` and `prisma/schema.prisma:250-276`:

- **Levels:**
  - bhag (Big Vision)
  - monthly
  - weekly
  - daily
  - task (Action Task)
- **Statuses:**
  - proposed
  - active
  - in_progress
  - confirmed
  - blocked
  - completed
  - abandoned
- **Fields:** the goal row carries `confirmedAt`, `confirmedBy` and `lastReviewedAt`.

Rules:
- `goal-locks.ts`: a proposed ancestor blocks check-off with "Your instructor needs to confirm this goal before you can check off its steps."
- 2026-07-20 decision: a goal unconfirmed for more than 7 days raises a `goal_unconfirmed` alert.
- `stale-goal-rules.ts`: daily goals go stale at 3 days, weekly at 7.
- Goal evidence (`src/lib/goal-evidence.ts`) is staff-only. Students see read-only GoalResourceLinks inside GoalPlanFocus.

**F12.** The model asks a new adult learner to think in 5 nested time horizons before doing anything. Two different things share the name "task": a `StudentTask` row on Home and Advising, and the goal level "task".

**F13.** A goal Sage helps write starts as "proposed". Its steps stay locked until an instructor confirms it, which can take up to 7 days before an alert fires. A student who sets a goal in conversation therefore cannot tick off its first step that day. That works against the "Momentum" goal in `.impeccable.md`. Whether to keep this gate is D4.

**F14.** GoalsPageClient is 1,345 lines, over the repo's 800-line rule. The first-goal form ("Add Monthly Goal Card") is at line 1333, below the mountain, the pathway plan and the existing goal tree. Inference: on a phone, a student with no goals scrolls past empty regions to reach the one form that matters.

## 8. Plain language and phone gates

- **Readability gate:** `scripts/ui-copy-readability.mjs --gate` runs in CI. The ceiling is `PLAIN_LANGUAGE_MAX_GRADE = 8` and the target is grade 6 (`src/lib/sage/readability.ts:13,16`). The roots it scans are listed at `scripts/ui-copy-readability.mjs:94-140`.
- **Roots the gate does not scan:**
  - component folders: `lms`, `certifications`, `portfolio`, `jobs`, `vision-board`, `files`, `documents`, `resources`, `ui`, `sage`
  - app folders: `src/app/intake`, `about-sage`, `sage-notice`, `credentials`
  - files: `src/lib/tour-stops.ts`, `src/lib/spokes/platforms.ts`, `src/lib/dashboard/readers.ts`

Count: `find` over the component folders plus `intake`, `about-sage` and `sage-notice`, non-test `.ts`/`.tsx`, piped through `wc -l`, gives **11,616 lines** of student-facing UI outside the gate.

To score the copy I copied `readability.ts` (it has no imports) to `$TMPDIR` and ran `assessReadability` with Node 24 type stripping, substituting sample values into the templates:

| String | Source | Grade |
|---|---|---|
| Employment tile detail | `src/lib/dashboard/readers.ts` | 12.3 |
| Education tile, empty | same | 13.3 |
| RTW tile detail | same | 10.0 |
| Education tile detail | same | 9.4 |
| Learning tile detail | same | 7.9 |
| Dashboard intro | DashboardClient | 4.8 |
| Vision board intro | VisionBoard | 4.9 |
| Task charts caveat | TaskCharts | 3.7 |

**F15.** Four of the five outcome-tile strings fail the repo's own ceiling of 8. They pass CI only because `readers.ts` sits outside the scanned roots.

**F16.** Phone gates:
- The touch-target benchmark covers 7 student routes (`e2e/bench-touch-targets.spec.ts:37-44`): `/dashboard`, `/career`, `/goals`, `/orientation`, `/settings`, `/appointments`, `/memory`.
- It does not cover `/learning`, `/portfolio`, `/chat`, `/vision-board`, `/files`, `/resources`, `/forms` or `/help`.
- CertTracker's requirement checkbox is 16 px (`h-4 w-4`, CertTracker.tsx:207-213), below the 44 px rule.
- 12 of the 35 files in `e2e/` mention 375.

Known gaps, from MEMORY.md as of 2026-10 and not re-checked unless noted:
- Silent failures:
  - FileManager delete (confirmed: FileManager.tsx:108, `if (res.ok) fetchFiles();` with no else)
  - VisionBoard save (confirmed: VisionBoard.tsx:95, `.catch(() => {})`)
  - FormUploadButton
  - VisionBoardToolbar loadGoals
- GoalRowActions overlap (`-my-1.5`).
- Phase 3 HIG items:
  - sign-in above the fold on phones
  - a phone tab bar for each role
  - a memory off switch
  - vision board by touch and keyboard

`AiCanBeWrongLine` now exists (ChatInput.tsx:479). The memory page is still read-only and tells students to "tell your teacher". There is no delete and no off switch (P6, D3).

## 9. Recommendations

### Per surface

| Surface | Verdict | Reason | Risk |
|---|---|---|---|
| `/dashboard` | Keep, cut to 4 regions | One next step, due tasks, next appointment and urgent alert, Sage entry. Move tiles, charts and status lines out (F4) | Staff may use the tiles in demos. They stay reachable through Sage |
| Sage panels on Home | Merge into the next-step card | Two "next" engines (F3) | Model-written cards are the only personalized nudge. Keep them as Sage's opening message |
| `/chat` | Keep | Core of P4 | None |
| SageMiniChat (desktop) | Delete, or make it the only desktop chat | Duplicate send and history | Desktop users lose the side panel |
| `/goals` | Keep, put the first-goal form at the top, mountain behind Sage | F14 | MountainProgress (563 lines) is the brand's mountain metaphor. D5 |
| `/learning` | Keep as "Learn": courses first, then certs and proof upload | P1, P3 | Long page. Needs teacher LmsLinks shown (F10) |
| `/career` + `/career/profile` | Keep, merge profile into an on-demand card, drop the duplicate JobRecommendations | F4 | Matching depends on discovery, so the empty state needs a Sage prompt |
| `/portfolio` | Merge into "My stuff" (resume, proof, share) | Proof upload moves to Learn | Resume builder (910 lines) needs its own page inside the area |
| `/appointments` | Keep under "My stuff", remove its task list, unlock at phase 1 | F5, J6 | Teachers may want booking gated. D6 |
| `/orientation` | Keep as is | Gate and archive work | None |
| `/resources`, `/forms`, `/files` | Merge into one Documents list with "To do" (assigned forms) and "Mine" | F2, three names | `/forms` URLs in Sage's platform map need updating |
| `/vision-board` | Keep under "My stuff" | Optional, P2 | Silent save failure (VisionBoard.tsx:95) |
| `/memory` | Keep under "My stuff", add delete and off switch | P6 | Needs a product and privacy decision. D3 |
| `/help`, `/settings` | Keep under "My stuff" | Low traffic | None |
| `/welcome` | Cut from 6 stops to 3 | Day-one cost | Tour stops are not readability-gated (`tour-stops.ts`) |
| Redirects `/jobs`, `/profile`, `/dashboard/classic` | Delete after checking links | Dead routes | Old bookmarks 404. Pre-launch, so low risk |
| AmbientPanels, AssignedFormsCard, CohortCard, RecentActivity, SuggestedActions, XpBar, CoachingArcBar, AnimatedSection | Delete (688 lines, 0 importers) | Unused | AssignedFormsCard may be wanted back for Documents "To do". Reuse it, don't keep both |

### Smallest set of destinations

| Destination | Shows without being asked | Serves |
|---|---|---|
| Home | One next step with one button; tasks due in 7 days with a checkbox; next appointment; urgent alert if any; Sage button | P2 P4 |
| Sage | Conversation, opening with the day's suggestion; attach; confirm cards | P1 P4 P5 |
| Goals | Big Vision and this month's goal at top with an Add field; this week's steps | P2 |
| Learn | My courses (vendor + teacher links, one tap each); certifications in progress; "add proof" button | P1 P3 |
| Career | Jobs matched to me (paged); my applications; upcoming events | P5 |
| My stuff | Documents (to do, mine), Portfolio and resume, Advising and booking, Vision board, What Sage remembers (with delete), Settings, Help | P6 and the rest |

On a phone, the bar becomes Home, Goals, Sage, Learn, Career. "My stuff" moves to the profile icon, so More disappears.

Inference: this cuts J4 from 2 taps to 1 and J5 from 4 to 3 (Learn, then add proof, pick file, done). J6 stays at 3, but booking is no longer hidden before phase 3.

## Risks

- **R1.** The rule and decision docs describe a chat-first home that the code no longer has (`ui-patterns.md:14`, PRODUCT_DECISIONS 2026-06-10). A builder who follows them would rebuild what was retired.
- **R2.** The readability gate excludes the files that hold the hardest copy (F15). A redesign that moves copy into `components/ui` would leave the gate as well.
- **R3.** Teacher-curated LmsLinks exist but no student sees them (F10). Teachers who add links will assume students have them.
- **R4.** Assigned forms have no student entry and no notification (F2). A required form can sit unseen.
- **R5.** Day-one tap counts disagree (12 recorded, 14 by arithmetic). Any "we cut taps" claim needs the spec run on `main` first.
- **R6.** The proposed-goal lock (F13) may make Sage look broken: it helps set a goal, and then the student cannot act on it.

## Owner decisions

- **D1.** May Sage tutor (explain, quiz, check practice work) within limits, or does the homework rule stand? This decides whether P1 can be served at all.
- **D2.** For P3: is single sign-on or LTI in scope for any vendor, and what is Aztec's real login link?
- **D3.** Should students be able to delete Sage memories and turn memory off?
- **D4.** Keep instructor confirmation as a gate on Sage-proposed goals, or confirm afterwards without locking?
- **D5.** One progress model: which one (8-step path, readiness %, or outcome tiles)? The others move behind Sage.
- **D6.** Should Advising and booking be open from day one?
- **D7.** Show times in the student's local zone, and drop the UTC "polling" lines?

## Not verified

- No build, test, e2e or dev server was run. Density and tap counts are read from code, not measured on a 375 px render.
- Credly and the vendor URLs were not fetched.
- The HIG Phase 3 items come from MEMORY.md (2026-10) and were not re-checked, apart from the two silent failures cited above.
- The day-one count (12 against 14) was not run.
