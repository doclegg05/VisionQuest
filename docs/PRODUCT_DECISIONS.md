# VisionQuest Product Decisions

Status: **Authoritative** — This document governs all product scope decisions.  
Updated: April 1, 2026  
Baseline: Current codebase state as of today's audit.

This document applies the 5-step product engineering framework to VisionQuest and records all resulting decisions. Where prior documents conflict with this one, this document wins.

For product context, mission, and charter, see [PRODUCT_GUIDE.md](./PRODUCT_GUIDE.md).  
For repo-specific operating rules, see [CLAUDE.md](../CLAUDE.md).

---

## The Framework

A 5-step process for building products that work. Each step must be completed in order.

1. **Question** — Is each requirement real, owned, and measurable?
2. **Delete** — Remove everything that doesn't directly serve the core loop. Add back ~10%.
3. **Simplify** — Merge duplicates, shorten navigation, one surface per job.
4. **Accelerate** — Speed up what survived. One trigger, one owner, one action.
5. **Automate** — Only stable, repeated, low-judgment processes. Manual first.

The most common mistake is jumping to Step 5. The most valuable step is usually Step 2.

### Requirement Test

Every requirement must have one named owner who can defend it with a user problem and a measurable outcome. Requirements without an owner are rejected. Planning artifacts are not approved scope until referenced by the product charter and assigned to an owner.

### Cut Rule

Cut by default if any item: duplicates another workflow, is motivational but not tied to a real user action, exists mainly because it sounded useful, creates setup burden without clear payoff, adds reporting without changing a decision, or needs a long explanation to justify its existence.

### Kill Rules

- If an acceleration effort makes the workflow faster but less trustworthy, the effort failed.
- If automation increases hidden errors, correction time, or staff distrust, turn it off.

---

## Step 1: Question Every Requirement

### Requirements That Pass

| Requirement | User Problem | Measurable Outcome |
|---|---|---|
| Career discovery via Sage | Students don't know what career to pursue | Student has confirmed career direction + cluster match |
| Goal hierarchy (BHAG -> tasks) | Students need structure to turn dreams into action | Goals set at all 5 levels |
| Orientation checklist | Program compliance requires forms completed | % orientation complete |
| Certification tracking | Students need industry credentials for employment | Certs started/earned count |
| Resume & portfolio | Students need proof of readiness for employers | Resume created, portfolio shared |
| Teacher intervention queue | Teachers need to find stalled students fast | Time to identify + act on stalled student |
| Student enrollment by instructor | Instructor controls who's in the program | Account created, student enrolled |
| Readiness score | Students and teachers need to know how close to "done" | 0-100 score with clear dimensions |

### Requirements That Fail

| Requirement | Problem |
|---|---|
| **Vision Board** | No measurable connection to goal follow-through. Inspirational but not actionable. No owner defending it. |
| **Generic file storage** | Not a student goal. Contextual uploads already exist in orientation, portfolio, and forms. |
| **Resources library** | Duplicates what orientation, learning, and goals already surface contextually. |
| **9-tab Manage dashboard** | No single owner. Mixes setup, operations, reports, and audit. Teachers can't find what they need. |
| **XP/Level gamification** | Decorates the process but doesn't change student behavior. Already removed from readiness scoring. |
| **7 module cards on dashboard** | Duplicates the navigation sidebar. Students need "what's next," not a catalog. |
| **Credly integration in Settings** | Belongs in Learning or Portfolio where the student understands why. |
| **Vision Board API route** | Supports a dead feature. |

---

## Step 2: Delete

### Delete These Redirect Pages

| Page | Redirects To | Action |
|---|---|---|
| `src/app/(student)/spokes/` | /dashboard | Delete after confirming no inbound links |
| `src/app/(student)/events/` | /career | Keep 6 months for bookmarks, then delete |
| `src/app/(student)/opportunities/` | /career | Keep 6 months, then delete |
| `src/app/(student)/courses/` | /learning | Keep 6 months, then delete |
| `src/app/(student)/certifications/` | /learning | Keep 6 months, then delete |

### Delete From Dashboard

| Item | Reason |
|---|---|
| 7 module cards section | Duplicates sidebar navigation. The dashboard should answer "what's next," not "here's everything." |

### Delete From Settings

| Item | Reason | Move To |
|---|---|---|
| Credly badge integration | Not a setting — it's a learning/portfolio action | Learning or Portfolio page |

### Delete From Active Scope

| Item | Reason |
|---|---|
| Student-facing SPOKES as a workflow | Duplicates other tabs. Keep as staff record and reporting only. |
| Full setup wizard scope | Solves a future platform problem, not the current outcome problem. Frozen as planning artifact. |
| Gamification missions, rewards, kudos | Support mechanics, not the main loop. Frozen until core loop is stable. |

### Delete Process, Not Just Features

- No planning artifact is active scope until it is referenced by the product charter and assigned to a named owner.
- Any requirement without one accountable owner is rejected.
- If a metric does not change a teacher action, product action, or reporting obligation, it should not be collected.
- One job gets one primary owner tab. Dashboards may summarize but do not become second editors.

### Deliberate Add-Back (April 1, 2026)

These items were initially cut but are retained for specific reasons:

- **Vision Board** — students' favorite feature per student feedback. Restore to nav.
- **Files** — instructors need it for program operations. Restore to nav.
- **Resources** — instructors value it. Restore to nav.
- **XP and achievements** — keep as background data, but do not use as readiness indicators.

---

## Step 3: Simplify

### Student Product: 5 Questions

The student product should answer exactly these:

1. **What direction am I pursuing?** -> Home (mountain + readiness)
2. **What should I do next?** -> Home (suggested actions) + Sage
3. **What learning path supports that?** -> Learning
4. **What proof of progress do I have?** -> Portfolio
5. **Where do I need instructor help?** -> Advising

### Simplify Student Navigation

**Current: 9 items** (Sage, Dashboard, Goals, Orientation, Learning, Career, Advising, Portfolio, Settings)

**Target: 6 main nav items** (Home, Goals, Learning, Career, Advising, Portfolio) + Sage as floating action + Settings in profile menu.

| Item | Decision |
|---|---|
| Home | Keep (rename from Dashboard) |
| Sage | Keep as persistent floating CTA, not a nav item |
| Goals | Keep |
| Learning | Keep (merges Courses + Certifications) |
| Career | Keep (merges Opportunities + Events) |
| Advising | Keep (merges Appointments + Tasks + Alerts) |
| Portfolio | Keep |
| Orientation | Merge INTO Home suggested actions + Learning. Not a permanent destination. |
| Settings | Move to profile/avatar menu, not main nav |

### Simplify Dashboard (Home)

**Current: 8 sections + 7 module cards**

**Target: 4 sections**

1. **Mountain Progress** — readiness visualization
2. **What's Next** — merge suggested actions + incomplete orientation into one prioritized list
3. **Your Progress** — XP bar + streak + recent wins (one card)
4. **Advising** — next appointment + open tasks

Remove: module cards, cohort card, separate achievements section.

### Simplify Student Surfaces

| Surface | Decision |
|---|---|
| Goals | Only full planning surface. Other pages show light contextual alignment only. |
| Learning | Merge Courses + Certifications into one destination with sections for pathway, platforms, certs, Ready to Work. |
| Career | Merge Opportunities + Events into one destination with filters for jobs, events, applications. |
| Portfolio | Owns resume, work samples, and shareable proof. Move public credential sharing here from Certifications. |
| Settings | Account and recovery only. Move Credly to Learning or Portfolio. |

### Simplify Teacher Navigation

**Current: 3 items** (Class Dashboard, Classes, Manage Content with 9 tabs)

**Target: 3 items** (clearer)

| Current | Becomes |
|---|---|
| Class Dashboard | **Students** (intervention queue focus) |
| Classes | **Classes** (keep) |
| Manage Content (9 tabs) | **Program Setup** (reduce to 4 tabs: Orientation, Learning, Career, Reports) |

### Simplify StudentDetail.tsx

**Current: 1900 lines, 15+ sections all on one page**

**Target: Tabbed layout with 4 tabs**

1. **Overview** — identity, readiness, top alerts, career discovery summary
2. **Goals & Plan** — goal tree, support planner, evidence, review queue
3. **Progress** — orientation, certifications, portfolio, conversations
4. **Operations** — forms, notes, appointments, tasks, SPOKES record

### Acceptance Standard

Simplification succeeds only if: navigation becomes shorter, page purpose becomes more obvious, the same task appears in fewer places, and users need fewer clicks to accomplish their core job.

---

## Step 4: Accelerate

Accelerate only workflows that still deserve to exist. Do not accelerate deleted scope, duplicate surfaces, or processes whose exception path is unclear.

### Compression Rules

Every accelerated workflow must follow:

1. One trigger
2. One owner
3. One primary place to act
4. One visible next state
5. One exception path

### Core Loops

#### 1. Goal Review Loop

- **Trigger:** Goal becomes stale or unreviewed
- **Owner:** Advising Owner
- **Target:** Review in one sitting, under 5 minutes
- **Speed up:** Reduce screens for review; make review state visible from Home; let instructors restate goals without hunting
- **Do not speed up:** Generating more AI drafts; collecting extra reflection prompts

#### 2. Goal-To-Pathway Assignment Loop

- **Trigger:** Student has a confirmed goal
- **Owner:** Curriculum Owner
- **Target:** Common goals matched same day; unmatched goals visible to staff within 1 business day
- **Speed up:** Show recommended pathway from confirmed goal; one-click instructor override; expose unmatched goals immediately
- **Do not speed up:** Automatic final pathway assignment without a human owner

#### 3. Orientation Completion Loop

- **Trigger:** Student starts or returns to incomplete packet
- **Owner:** Operations Owner
- **Target:** Completable in one session
- **Speed up:** One ordered checklist; each step opens the right document; completion action next to the record
- **Do not speed up:** Parallel generic file workflows

#### 4. Evidence Capture Loop

- **Trigger:** Student completes learning or certification work
- **Owner:** Operations Owner
- **Target:** Proof attached in under 2 minutes; teacher verification from one queue
- **Speed up:** Keep uploads contextual; reduce duplicate file entry; show proof status from owning workflow
- **Do not speed up:** A generic student file bucket

#### 5. Intervention Loop

- **Trigger:** System detects stalled student, overdue requirement, or missing evidence
- **Owner:** Advising Owner
- **Target:** Teacher identifies top students needing help in under 5 minutes
- **Speed up:** Prioritize queue by actionability; make alert reason obvious; keep intervention action close to alert
- **Do not speed up:** More metrics in dashboards; sending teachers into full student records for every small action

### Compression Check

| Loop | One trigger? | One owner? | One place to act? | One next state? |
|---|---|---|---|---|
| Goal review | Yes (stale) | Yes (Goals) | Needs work — split across pages | Yes (reviewed) |
| Orientation | Yes (incomplete) | Yes (Orientation) | Yes | Yes (complete) |
| Evidence | Yes (work done) | No — split across Learning/Portfolio | Needs consolidation | Yes (proof attached) |
| Intervention | Yes (stall detected) | No — spread across dashboard/alerts/notes | Needs one queue | Yes (action assigned) |

### Cycle-Time Metrics

Only these matter for now:

1. Median time from confirmed goal to approved pathway
2. Median time from completed work to proof attached
3. Median time from detected stall to teacher-assigned next action
4. Percent of orientation packets completed in one session
5. Teacher time to identify top students needing attention

### What Not To Accelerate

- Gamification experiments
- Setup wizard or platform configuration
- Student-facing SPOKES rebuild
- Broad KPI reporting before the intervention queue exists

---

## Step 5: Automate

Automate only processes that are stable, repeated, and low-judgment. This step comes last because automating a broken process produces broken results faster.

### Automation Readiness Test

A workflow is ready only if ALL are true:

1. It has one accountable owner
2. It has one source of truth
3. The manual version already works
4. The exception path is known
5. Failure is reversible
6. Automation reduces correction time, not just clicks

### Automation Sequence

**Stage 1 — Mechanical automation:**
- Reminders (goal review, appointment, orientation follow-up, overdue requirements)
- Document routing and record attachment
- Generated resume files from saved data
- Monthly rollups from trusted data

**Stage 2 — Detection automation:**
- Queue generation and prioritization (stale goals, missing evidence, overdue requirements, class inactivity)
- System surfaces the student and reason; teacher decides the intervention

**Stage 3 — Assistive AI:**
- Draft suggestions, status summaries, recommended next actions
- Ships only after Stages 1 and 2 are trustworthy

### AI May Assist With

- Drafting resume language from confirmed student facts
- Suggesting pathway matches from a human-owned catalog
- Summarizing student status for staff review
- Proposing next-step language for tasks or interventions

### AI May Not Finalize

- A student goal or commitment
- A final pathway assignment
- An archive or removal decision
- An outcome claim used for reporting

Human confirmation remains mandatory for those.

### Not Ready For Automation

| Process | Reason | Owner |
|---|---|---|
| Final goal creation/confirmation | Judgment-heavy counseling step | Advising Owner |
| Final pathway assignment | Suggestion useful, auto-assignment not | Curriculum Owner |
| Student archiving | Inactivity doesn't always mean disengagement | Operations Owner |
| Gamification expansion | Core-loop data not yet trustworthy | Product Sponsor |
| Full instructor setup automation | Future platform scope | Product Sponsor |

### Approval Standard

No automation ships without: baseline manual workflow documented, owner named, trigger and finish state defined, failure mode documented, rollback path documented, measurement plan defined.

---

## Immediate Action Plan

### Do Now (Restore + Clean)

1. Restore Vision Board, Files, and Resources to student navigation
2. Remove 7 module cards from dashboard
3. Delete redirect-only pages (spokes, events, opportunities, courses, certifications) if no inbound links

### Do Next (Simplify)

4. Remove Orientation from main nav (surface in Home's "What's Next" instead)
5. Move Settings to profile menu
6. Make Sage a floating action button, not a nav item
7. Compress dashboard to 4 sections (Mountain, What's Next, Progress, Advising)
8. Move Credly from Settings to Portfolio

### Do After (Accelerate)

9. Build tabbed StudentDetail (Overview, Goals, Progress, Operations)
10. Build teacher intervention queue as primary dashboard
11. Surface incomplete orientation in Home's suggested actions

### Do Last (Automate)

12. Goal stale detection alerts
13. Orientation follow-up reminders
14. Monthly readiness reports

## 2026-06-10 — Chat-first home supersedes the 2026-04-01 navigation retention decision

User-approved (2026-06-09) as part of the chat-first rebuild: the student home is now a
persistent Sage conversation with an ambient vital-signs rail. Consequences for navigation:

- **Vision Board**: retained in secondary nav (unchanged).
- **Files**: retained, presented as **"Documents"** — Sage files chat uploads there.
- **Resources**: route retained, removed from nav; reachable via the Resource Center card on Learning.
- **Orientation**: returns to secondary nav AFTER completion as a read-only archive of signed documents.
- The previous dashboard remains available at `/dashboard/classic` for one release.

This supersedes the 2026-04-01 decision that Vision Board, Files, and Resources are permanently
retained as top-level nav items; all three FEATURES remain — their placement changed.

## 2026-07-20 — Maturity repair decisions (owner-approved)

Recorded from the maturity review and overnight repair session (full findings and shipped
changes in [MATURITY_REVIEW.md](./MATURITY_REVIEW.md)):

- **Crisis alert access:** structured context card only (trigger category, time, recent mood,
  988 response checklist) — **no teacher transcript access**. A break-glass audited viewer may
  be revisited only if the card proves insufficient in practice; teacher-read auditing is now
  in place as its prerequisite.
- **Goal confirmation:** badge + queue alert, not hard gating. Unconfirmed goals still count
  toward momentum; students cannot self-confirm Sage-proposed goals; >7 days unconfirmed
  raises a `goal_unconfirmed` advising alert; "confirm with your coach" surfaces as next step.
- **Classic dashboard:** deleted (its "one release" grace period lapsed). `/dashboard/classic`
  redirects to the chat-first home.
- **Verification layer (Accelerate-stage, queue-routed):** instructor-led orientation steps,
  Sage-marked certifications, and Sage-proposed goals now require human confirmation, all
  routed through the existing intervention queue — no new staff surfaces.
- **Automation discipline upheld:** data-retention purge, dead-letter replay beyond goals, and
  DSAR self-serve export deliberately deferred until their manual loops are proven
  (Step 5 Automation Readiness Test). Retention durations await OWNER-CONFIRM in
  [DATA_RETENTION_POLICY.md](./DATA_RETENTION_POLICY.md).


## 2026-10-08 — Local model simplification (implementation prepared locally)

Owner requested EmbeddingGemma 2 inside VisionQuest and Gemma 4 12B as the only
local conversational model choice, limited to VisionQuest. All local generative
roles are pinned to `gemma4:12b`; existing downloaded host models remain intact.
EmbeddingGemma 2 serves the separate search/embedding role through a local bridge.
Cloud policy and selection remain unchanged. Local synthetic integration is verified;
production deployment, secured connectivity, and index migration are separate steps.
See [installation and activation runbook](./runbooks/embeddinggemma-2-local.md).

## 2026-10-19: Cohort demo mode suspends "accounts are created by staff"

Owner-approved (Britt, 2026-10-19). From the day the switch is set until Dec 18, 2026,
the end of the AI Leadership Academy course, `COHORT_DEMO_MODE=true` lets anyone with the
link into VisionQuest without an account made by staff. This suspends the rule that staff
create every account (see the Google callback in `src/app/api/auth/google/callback/route.ts`).
It does not repeal it.

- **Mock data only.** Every record on the live site is mock. The six real student accounts
  were deleted on 2026-10-15. If real student records are ever added while the switch is
  on, turn it off first.
- **Two entries.** A visitor can start a new mock student (a made-up name, in the "Cohort Demo
  Class", on day one) or sign in to one shared demo instructor. Demo accounts have no password,
  email or phone, and cannot set any.
- **Demo instructor.** It sees only the demo class and its students, can read program-wide
  content, and cannot change it. It can add notes and do the other routine work on demo
  students.
- **Nothing leaves the app.** No email or text message is sent by, for or about a demo account.
- **Limits.** New demo students are capped per network, per hour and per day, and Sage use is
  capped across all demo accounts. The numbers are in [DEPLOY.md](../DEPLOY.md#cohort-demo-mode).
- **Ending it.** Delete `COHORT_DEMO_MODE` in Render after Dec 18, 2026. The sign-in page goes
  back to the normal form, and the rule that staff create accounts applies again with no
  code change. Demo rows stay in the database until a separate cleanup.

Design: [2026-10-19-cohort-demo-access-design.md](./superpowers/specs/2026-10-19-cohort-demo-access-design.md).

## 2026-10-26 — Pre-demo coordinator decision D2: frozen at `/coordinator` only

Owner-approved: the coordinator role is **frozen at `/coordinator` only**. Reopen
its scope when an actual coordinator needs something. This decision authorizes
no additional coordinator links, regional workflows, or data-access changes.

The retained route is not ready for real coordinator use: the known RLS context
mapping and region-query limitations can deny rollups or show empty results.
Freezing scope does not resolve that defect or establish that no coordinator
accounts exist. The production active-account count remains unverified.

Before treating the demo/pilot as ready for coordinator use, an authorized
operator must check active coordinator accounts. If any exist, resolve the
affected user's access before relying on the page; the approved fallback is an
explicit unavailable screen with the coordinator navigation entry hidden.
Hiding a link alone does not address direct visits. The account check does not
block recording this approved scope decision or the independent decisions below.

## 2026-11-06: Coordinator freeze D2 reopened; organization tree adopted

This supersedes the 2026-10-26 D2 entry above. The coordinator role is no longer
frozen at `/coordinator`. VisionQuest adopts an organization tree: instructors
belong to regional coordinators, and regional coordinators sit under program
coordinators. Design: [2026-11-06-microsoft-365-and-org-tree-design.md](./superpowers/specs/2026-11-06-microsoft-365-and-org-tree-design.md).

Britt's decisions:

- Staff sign in with their Microsoft work account. Students keep their current sign-in.
- Staff can register themselves with Microsoft, under a sharing-style setting.
- Each classroom is its own class. Instructors see only their own classes. Regional coordinators see their region. Program coordinators see the whole state.
- Instructors invite each new student straight into a classroom. The student signs in and starts orientation.
- Coordinators mainly need a dashboard of measurable student results, starting with new students enrolled, goals made and goals achieved, with charts. Drilling down to individual students is optional. Regional coordinators see their region. Program coordinators see the state.
- Instructors build their own classrooms, Schoology style.
- Instructors belong to regional coordinators, in an organization tree.
- Regional coordinators invite instructors to their region.
- Testing starts on a personal Microsoft account.
- The 2026-10-26 D2 coordinator freeze is reopened.

Decided during the build:

- R3: Program coordinators get every coordinator permission except editing grant goals, which stays with regional coordinators.
- R5: Coordinators cannot read chat transcripts or anything derived from them. The database refuses it, not just the app.
- R8: Coordinators cannot write student data. The database refuses writes on every table where teachers can write.
- R10: Coordinators cannot read alert text or upload summaries either, because they can carry crisis or document content.
- R11: Coordinators can view classes but cannot move students between classes.
- R16: Only admins create unlinked referrals. Program coordinators read them.
- R17: Admins get a "Place in a classroom" control on the applicants-waiting list.
- R18: Staff invite links are single-use links, valid for 14 days. The accept page does not fill in the email; the person types it. A link alone is not enough when the invite was emailed (R21): the person also needs a 6-digit code that VisionQuest emails to the invited address when they press "Send my code". The code works for 10 minutes, only its hash is stored, and 5 wrong codes lock the invite (R23). Only an admin can send a link-only invite, used when email is not set up or the send fails, and that link still works on its own. Phase 2 Microsoft sign-in will tie each invite to a work account.
- R21: An emailed invite needs a 6-digit code, sent to the invite's email, before anyone can accept it. 5 wrong codes lock the invite, and asking for a new code does not reset the count. Only an admin can make a link-only invite.
- R23: Each wrong code uses one of the invite's 5 tries, even when several guesses arrive at once, and the tries are counted before the code is checked.
- Britt opened Sage chat to regional and program coordinators on 2026-11-06 and ruled that FERPA does not apply to coordinators and admins. AI routing by data sensitivity is unchanged.

Before deploying, run `node scripts/org-tree-preflight.mjs` from the Terminal panel.
It prints counts only: teachers, coordinators and classes that would land unplaced.

## 2026-12-18: Redesign scope answers; VisionQuest parked

Britt's answers to the "decide before Stage 0" list in
[the redesign plan](./plans/2026-12-18-visionquest-redesign-plan.md) (evidence in
`docs/research/2026-12-18-redesign/`):

- **Scope:** SPOKES first, because it is Britt's class. Other classrooms, such as West
  Virginia adult education or an adjacent program, should be able to adopt VisionQuest later.
  Program name, branding, forms, policies, checklists and report definitions move into a
  per-program profile, with SPOKES the only profile built for the pilot. This supersedes the "SPOKES-specific, not a generic SaaS platform" and
  "multi-tenancy is a non-goal" statements in `PRODUCT_GUIDE.md`, which was updated
  the same day to say SPOKES first.
- **User testing:** tests with real SPOKES students are approved, under the ethics
  conditions in the plan's Stage 0b (demo data only, a non-instructor recruits and
  facilitates, no recording, no payment until DoHS confirms the amount and card type).
- **Home screen:** real-world tests decide it, using the decision rule written in the plan.
- **Instructor access to student chats:** open. Britt is weighing a summary view instead of
  verbatim transcripts. The 2026-07-20 "no teacher transcript access" rule stands until decided.
- **Sage's model:** open. A measured comparison of candidate models decides it.
- **Status:** VisionQuest is parked as of 2026-12-18. Nothing in the redesign plan is
  scheduled or built until Britt unparks it.

## 2026-12-28 — Existing work and the redesign

The request to review, develop and merge open work covers maintenance of the
current product. The December 18 research records proposed changes. The redesign
stages remain unscheduled, with [six decisions still open before Stage 0](./plans/2026-12-18-visionquest-redesign-plan.md#decide-before-stage-0-when-unparked).
