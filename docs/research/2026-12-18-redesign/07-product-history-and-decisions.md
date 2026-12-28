# 07. Product history and standing decisions

Research for the 2026-12-18 redesign. Read only; nothing was built or changed. Written 2026-12-18 from `main` at `94e2bb75` plus the branch `docs/academy-implementation-plan`.

## Summary

- VisionQuest has had at least nine product-level redesigns in nine months (March to December 2026). Two of them reversed an earlier one, and neither reversal has a dated decision record (F1, F3).
- The student home went from dashboard (March), to chat-first (2026-06-10), back to dashboard-first (`PRODUCT.md`, 2026-10-26). The newest plan, which exists only on a branch (2026-12-15), says "Keep Sage as the primary entry point." The owner's new direction, "Sage presents the less important data on request", is a fourth position (F3, D1).
- The repo holds 110 dated plans and specs. `.claude/MEMORY.md` has 96 open checkboxes and 34 "USER" mentions in 100,891 bytes, against its own 25 KB cap. Five overlapping roadmaps were written between 2026-11-09 and 2026-12-15 (F10).
- Real-user evidence is thin. Two qualitative claims from April (the Vision Board is "students' favorite feature", signing is "clunky") have no recorded source. One classroom PC test ran on 2026-10-15. Six real student accounts were deleted the same day. None of the five 90-day outcome measures was ever fully measured (F7).
- Features get built and then stay off: Match & Connect, the Sage autopilot, the CareerOneStop client, the grant KPI trend writer and the placement bridge (F8).
- The new direction contradicts 14 written statements. The sharpest is "not a generic SaaS platform" (`docs/PRODUCT_GUIDE.md:68`, `:80-87`) against "the best product any education site could download" (section 6).
- The status records have drifted. MEMORY calls RH1 "draft pull request #322", but it merged to `main` as `ead6f36c` on 2026-12-02 (F11).

---

## 1. Timeline of earlier redesigns

Dates are commit or document dates. "Shipped" means merged to `main`. The hosted build has served `9e9d6f2d`, from 2026-11-11, since then (`docs/plans/2026-12-01-review-findings-build-plan.md`, owner step OW1). So nothing merged after that date is live.

| # | Date | Redesign | Proposed | Shipped | Dropped or reversed | Evidence that drove it |
|---|---|---|---|---|---|---|
| R0 | 2026-03-11 to 03-13 | First build | Portal phases 1 to 8 | Commit "complete VisionQuest portal (phases 1-8)", 2026-03-13 | None | None recorded |
| R1 | 2026-03-24 | Academic effectiveness roadmap | A closed loop: goal, pathway, evidence, review. "Do not start with more AI sophistication first." | Partly, through later charter work | The roadmap's verdict, "Not fully yet", was never re-scored | Internal review (`docs/ACADEMIC_EFFECTIVENESS_ROADMAP.md`) |
| R2 | 2026-03-30 | Frontend redesign | Dark-first theme, Sora and Manrope fonts, Journey Flow dashboard with an XP, level and streak hero, mobile tab bar with a Sage button | Yes | Dark-first was replaced by "system" (2026-10-09). The fonts were replaced by the SPOKES fonts (2026-10-15) | Design taste. No user test recorded (`docs/superpowers/specs/2026-03-30-frontend-redesign-design.md`) |
| R3 | 2026-04-01 | Five-step framework: delete, then add back | Delete the Vision Board, generic Files, Resources, the 9-tab Manage dashboard, XP and levels, 7 module cards | Same day, the Vision Board, Files and Resources were added back. XP was kept "as background data" | Most of the deletions were undone on day one | "Students' favorite feature per student feedback", "instructors need" Files, "instructors value" Resources. No count or source given (`docs/PRODUCT_DECISIONS.md`, 2026-04-01) |
| R4 | 2026-04-17 | Sage chat redesign | Command palette, starter chips, full-page staff chat | Yes | None | Design review (`docs/superpowers/specs/2026-04-17-sage-chat-redesign-design.md`) |
| R5 | 2026-06-09 to 06-10 | Chat-first rebuild | "Sage conversation is the student home screen", Sage as "total site manager", semantic RAG, memory, write tools | Yes: #73 (`b06d2919`, 2026-06-10) and phases 0 to 6 | The home was reversed by about 2026-10-26 (R11). The teacher queue's "reasons" tool was never built | Owner approval. No user evidence recorded (`docs/superpowers/plans/2026-06-09-chat-first-rebuild-master-plan.md`) |
| R6 | 2026-07-20 | Maturity repair | Verification layer, queue-routed confirmation, classic dashboard deleted | 20 findings repaired | Retention purge, DSAR, break-glass viewer and document-surface consolidation were deferred | Internal review (`docs/MATURITY_REVIEW.md`) |
| R7 | 2026-08-19 to 08-20 | "What better means" charter | 8 pillars, 61 gaps: "built the right machines and then left most of them unplugged, unmeasured, or both" | Phases 1 to 5 shipped as #158 | Retired as a queue 2026-11-09. Owner-gated items still open | Internal audit (`docs/plans/2026-08-19-what-better-means-charter.md`) |
| R8 | 2026-09-05 | Match & Connect | Instructor-brokered student and employer matching | #204, dark behind `connect_enabled_classes` | Never switched on | Published research: "Self-directed search tooling does not move placement for TANF participants; a person or program brokering the job does" (`docs/superpowers/specs/2026-09-05-match-and-connect-design.md`) |
| R9 | 2026-09-10 | Redesign prototype and dashboard data plan | A "redesigned journey" prototype plus a record contract with server-sent updates | The prototype was never tracked in git. It was moved to a backup folder on 2026-12-08 | The data plan was retired into W3 and W5 on 2026-11-09 | Unknown. The prototype is not in the repo (`docs/plans/2026-09-10-dashboard-data-and-live-updates.md`; `.claude/handoffs/2026-12-08-branch-and-worktree-cleanup.md`) |
| R10 | 2026-10-15 | SPOKES design system, one intervention queue, shelving | Strict brand match, one teacher queue (#249). Desktop app and per-classroom models shelved | SPOKES PR1 to PR3 (#239, #295, #296). Queue #249 | SPOKES PR4 "polish" (`ba5b0f02`) never merged and exists only in the 2026-12-08 bundle | Brand source. Issue #39 and a UX review. The classroom PC got 0 of 8 first replies under 10 s, median 57 s (`docs/decisions/engineering-log.md`, 2026-10-15) |
| R11 | ~2026-10-26 | Dashboard-first student home | "Make the existing student home dashboard-first" | `PRODUCT.md` (`0fcdb505`, 2026-10-26, edited 2026-12-01) | Reverses R5. No decision row records the reversal | The 2026-09-01 review F42: "chat-first home puts chat a full screen below the fold on a phone" (`docs/audits/2026-09-01-full-review.md:94`) |
| R12 | 2026-11-06 | Microsoft 365 and organization tree | VisionQuest as "the operating system for the whole program". Coordinators get read-only results | Phase 1, the tree, #290 | Phases 2 to 4 undelivered | Owner direction (`docs/superpowers/specs/2026-11-06-microsoft-365-and-org-tree-design.md`, PROPOSED) |
| R13 | 2026-12-01 | Review-findings plan, 73 tasks | Orientation as a hard gate, a 3-layer instructor home, a student home mock, one permission table | Wave 0 and wave 1 (#325). RH1 (#322) | FS8, FS10, FS13 and FS14 sit on branches. The SH1 and IH1 mocks are undecided | An agent walk of the demo: instructor home 18,531 px tall with 513 controls, student home 4,191 px at 375 px, 38 of 39 demo students reading "urgent" (`docs/plans/2026-12-01-review-findings-build-plan.md`) |
| R14 | 2026-12-12 | "Vision Quest 2" reporting requirements | One reporting scope, daily attendance check-in and check-out, credited hours, signed monthly timesheets | No | None yet | Proposed requirements, no stated source (`docs/vision-quest-2/reporting-requirements.md`) |
| R15 | 2026-12-15 | Academy implementation plan (branch only) | Phases 0 to 3B: first-day baseline, weekly plan, intervention outcomes, employment journey, simulations, intake reconciliation, student stories | No | None yet | The academy cohort closeout, which the plan says lives in a separate local repository (`git show docs/academy-implementation-plan:docs/plans/2026-12-15-ai-leadership-academy.md`) |

**F1.** Across 15 rows, the stated evidence for a change was an internal review, an agent walk or owner taste in 12. Row R10's classroom test is the only one that cites a measured user-side number. R3 and R8 cite outside or unquantified evidence.

**F2.** Three redesigns left work in a place nobody can review. The R9 prototype was never in git. SPOKES PR4 lives only in the 2026-12-08 bundle. R15 exists only on a branch, and it cites source documents in a separate repository.

---

## 2. Standing decisions

These still govern unless the owner supersedes them. Each row cites the newest record found.

| Decision | Date | Source |
|---|---|---|
| VisionQuest is a SPOKES-specific operational portal, "not a generic SaaS platform", not "a commercial multi-tenant SaaS product" | 2026-04-01, edited 2026-11-09 | `docs/PRODUCT_GUIDE.md:68`, `:80-87`, `:283` |
| AI may not finalize a goal, a pathway, an archive decision or a reported outcome | 2026-04-01 | `docs/PRODUCT_DECISIONS.md:326-330` |
| Vision Board, Files (renamed Documents) and Resources (moved into Learning) are retained | 2026-04-01, superseded in part 2026-06-10 | `docs/PRODUCT_DECISIONS.md` |
| Crisis: a card goes to the assigned instructor; "no teacher transcript access" | 2026-07-20 | `docs/PRODUCT_DECISIONS.md`, maturity decisions |
| Sage goals are saved as `proposed`. A student cannot self-confirm. `goal_unconfirmed` fires at 7 days | 2026-07-20 | same |
| Classic dashboard deleted | 2026-07-20 | same. R11 then reinstated a dashboard home |
| Emotional-state content never goes to a cloud model | 2026-09-06 | `docs/decisions/engineering-log.md` |
| Gemma 4 12B is the only local chat model, with EmbeddingGemma | 2026-10-08 | `docs/PRODUCT_DECISIONS.md` |
| OpenRouter is a test bench only | 2026-10-13 | `docs/decisions/engineering-log.md` |
| Desktop app and per-classroom models shelved | 2026-10-15 | same |
| XP stays, with no evidence of lift. Issue #40 closed as not planned | 2026-10-15 | same |
| One intervention queue | 2026-10-15 | same; #249 |
| Teachers see only their own classes. Coordinators read results, cannot read transcripts (R5), have no writes (R8), and cannot read alert text (R10) | 2026-11-06 | `docs/PRODUCT_DECISIONS.md`; `docs/decisions/engineering-log.md` |
| One stack: demo first, then real | 2026-11-10 | `docs/decisions/engineering-log.md` |
| V1 to V8: orientation first; instructor home as a 3-layer class dashboard; safety is the only red; orientation is a hard gate that an instructor unlocks; one permission table with RLS as the backstop | 2026-12-01 | `docs/plans/2026-12-01-review-findings-build-plan.md` |
| Rejected: OpenFGA, SpiceDB, CASL. Rejected: "a vector index or a memory server for project documents" (agent tooling, not Sage). Not now: attendance and hours. Withdrawn: separate homes per role | 2026-12-01 | same, "held or left out" |
| Leave alone: the role colour utilities, FormDialog/useConfirm/useUndo/PageIntro, the 258-test RLS suite, the crisis benchmarks, the HIG guards, the 8-step path order, the safety step order | 2026-12-01 | same |
| Pre-launch: no student or instructor users. Every deploy is a test deploy | 2026-12-02 | `CLAUDE.md`, Project Stage |

---

## 3. Open owner decisions, by theme

Key: **settles** means a redesign choice answers it. **moot** means the redesign removes the thing the decision is about. **sharpens** means the redesign makes the decision more urgent or changes its terms.

| Theme | Open decision (source, date) | Effect of redesign |
|---|---|---|
| Home and navigation | D1. Student home: chat-first (2026-06-10), dashboard-first (`PRODUCT.md`, 2026-10-26), Sage as primary entry (academy plan, 2026-12-15), or Sage-on-request summary (new direction) | settles |
| | SH1 student home mock: 9 choices; IH1 instructor home mock: 6 choices (branches `sh1/student-home-mock`, `ih1/instructor-home-mock`, 2026-12-02) | settles, or moot if the homes are rebuilt |
| | FS8: rename "Big Vision" (`.claude/handoffs/2026-12-01-wave-0-and-wave-1-build.md`) | settles |
| | HIG Phase 3: sign-in above the fold on phones, phone tab bar per role, vision board by touch and keyboard (`.claude/MEMORY.md`, Open Items) | settles |
| | Day-1 journey costs 12 taps against a design of 8, and 14 or 15 after wave 1 (MEMORY; 2026-12-01 handoff) | sharpens: the new home sets the baseline |
| Orientation | FS10: 16 questions on the hard gate. 8 checklist items need an instructor (`docs/plans/2026-12-01-review-findings-specs.md`, FS10 scout report) | sharpens: a gate decides what the first screen is |
| Sage scope | Autopilot flip `SAGE_AUTOPILOT_ENABLED` (charter, 2026-08-20) | moot if Sage is cut back; sharpens if Sage takes the dashboard's work |
| | `explain_job` refusals; compact red-team tier; SG15, which staff alerts reach a student's Sage (MEMORY; 2026-12-01 handoff) | sharpens |
| | Memory off switch and "Sage is an AI and can be wrong" (HIG B-19, C-24) | settles |
| Knowledge and RAG | Corpus triage of 523 active documents, 54 embedded (PR #203 audit, 2026-09-04) | moot if RAG is replaced by curated folders; a smaller curated set still needs the same triage |
| | `ai_knowledge_passages` audience filter (MEMORY, 2026-10-26; RH4) | moot or sharpens, depending on the replacement |
| Privacy and AI routing | FERPA D-A to D-K, including cloud fail-open (VQ-R-002/003) and the identity vault D-K (`docs/audits/2026-09-06-ferpa-pii-review.md` Part 8) | sharpens: P6 privacy is a first-priority purpose |
| | Instructor access to student chats. The code allows it; the 2026-07-20 decision forbids it (`docs/permissions/who-can-do-what.md:37`, `:60`) | settles: must be decided before any staff Sage view |
| | Retention durations, proposed 2026-09-07 (`docs/DATA_RETENTION_POLICY.md`) | sharpens for a downloadable product |
| | SG7: remove about 3,200 lines of cloud provider code, pending OW6 (2026-12-01 plan) | settles if local-only is the rule |
| Staff reporting | Attendance and hours: "not now" (2026-12-01) against the VQ2 requirements (2026-12-12) | settles: S3 and S4 need an answer |
| | Grant KPI trend writer: compute from `SpokesRecord` dates, or add a writer (`docs/plans/2026-10-16-grant-kpi-trend-writer.md`) | moot if reporting is rebuilt |
| | IH2a alert table sign-off (2026-12-01 plan) | settles |
| | DoHS export columns, P0.4(1); `Student.studentId` as the export identifier (F12) | sharpens for S4 |
| Coordinators and Microsoft | M365 spec open questions 1 to 4, Phases 2 to 4 (2026-11-06) against "Keep Microsoft reporting and cloud AI disabled" (VQ2, 2026-12-12) | sharpens |
| | Coordinator grant targets still broken under RLS (MEMORY, corrected 2026-12-01) | moot if the coordinator surface is rebuilt on the permission table |
| Jobs and careers | Match & Connect spec section 12 (5 decisions), 6 day-one activation steps (2026-09-05) | sharpens P5. Moot if it is cut |
| | CareerOneStop credentials, "the single blocker" for assessment to occupation (MEMORY, 2026-07-31) | sharpens P5 |
| | Resume drives the Career tab, D1 to D4 (`docs/plans/2026-09-07-resume-drives-career-tab.md`; W6/D2) | settles |
| | Instructor audit of the rule behind 2,000 matching labels (MEMORY) | sharpens |
| Hosting and models | Per-classroom local Sage: shelved in the repo (2026-10-15); the owner's private notes, outside this repo, record a 2026-12-09 plan for one install per classroom | settles; needed for "download" distribution |
| | First per-role bake-off never run; tool selection 62.2% against a 75% floor (2026-10-15) | sharpens |
| Operations | OW1 (Render build command), OW2 (Actions permission), OW3 (cron key, on hold), OW8 (8 questions to the state office) (2026-12-01 plan) | unaffected; every redesign deploy waits on OW1 |
| Gamification | XP kept with no lift evidence. IH1 moves the average XP to the Outcomes tab (2026-10-15; specs IH1) | settles |

**D1.** The student home is decided in four documents and in none of them for good. The redesign should record one answer in `docs/PRODUCT_DECISIONS.md` and mark the other three superseded.

**D2.** Instructor access to student chats is the oldest open contradiction between a written decision (2026-07-20) and the code (RH1, 2026-12-02). A Sage-centred staff experience cannot be designed until it is settled.

**D3.** Whether VisionQuest stays a SPOKES-specific portal or becomes a product other sites download. This governs multi-tenancy, a setup wizard, branding and hosting.

**D4.** Attendance and credited hours: in or out of the first redesign.

**D5.** Whether Match & Connect and the autopilot survive the Sage cut, given the brokering evidence in R8.

---

## 4. Work in flight a redesign would strand or absorb

| Item | State (date) | Strand or absorb |
|---|---|---|
| FS10 orientation lock and FS14 skip-locked messages | Built and reviewed on `fs14/scheduled-messages-skip-locked`, no PR (2026-12-08) | Absorb FS14 (back-end). FS10's gate depends on the new first screen |
| FS8 (one-field empty goals) and FS13 (Sage goal needs confirmation) | Branches, no PR; FS13 needs the Sage evals | FS13 absorbs: it enforces a standing decision. FS8 may be stranded by a new Goals screen |
| SH1 and IH1 mocks | On branches stacked on wave 1, 171 files changed against `main` | Inputs to the redesign, not code to merge |
| RH1 permission table | Merged as `ead6f36c` (2026-12-02); 35 findings in `docs/permissions/who-can-do-what.md` | Absorb. RH3 and RH4 are the base for any role-aware shell and for scoping Sage |
| Wave 2 and later in the 73-task plan (DS, SG9 to SG15, DB, TS, MON, PM) | Not started, or waiting on the owner | DS (design system) tasks are stranded if the UI is redone. SG, DB, TS and MON are mostly engine work and absorb |
| `perf/dashboard-read-diet`, `perf/session-cache-async-hash`, `fix/demo-closeout-review` | GitHub branches (2026-12-08) | The dashboard diet is stranded by a new home; the session cache absorbs |
| `fix/intake-banner-truth`, `chore/handbook-2026-2027`, `fix/task-conflict-retry` | GitHub branches | Small, independent; absorb |
| `feature/apify-job-sources`, `remediation/critical-high` | Keep-or-delete call pending | Likely stranded |
| `t3/research-local-model-benchmarks`, `docs/t9-copy-record`, `docs/academy-implementation-plan` | GitHub branches | The academy plan's phases 0 to 1B overlap the redesign directly (section 5) |
| Consolidated plan W0 to W9 (2026-11-09) | W8 (Microsoft Phases 2 to 4) and W9 (demo closeout, fence order) open | W9's fence procedure must survive any redesign: set `COHORT_DEMO_LOCAL_ONLY=true` before removing `COHORT_DEMO_MODE` |
| Match & Connect (#204) and its 6 activation steps | Merged, dark | Stranded unless the redesign keeps brokering |
| SPOKES PR4 polish | Bundle only | Stranded |
| 2026-09-10 redesign prototype | Backup folder only, 44 MB | Not reviewable in the repo; unknown content |

**F4.** The academy plan (2026-12-15) is the newest roadmap. Its phase 0 is a test-first check of today's first day, and it says "Escalate any Home redesign to SH1". A redesign that replaces the home makes its phase 0 test the baseline, not the goal.

---

## 5. Evidence from real users

### Known

| Evidence | Date | Source | Strength |
|---|---|---|---|
| The Vision Board is "students' favorite feature per student feedback" | 2026-04-01 | `docs/PRODUCT_DECISIONS.md` | No count, no source, no method |
| Instructors "need" Files and "value" Resources | 2026-04-01 | same | No source |
| The signing flow is "clunky" | 2026-04-02 | `docs/document-signing-ux-research.md` | Unattributed |
| The owner signed an orientation form on a phone and saw only "Submitting..." | 2026-09-07 | `docs/decisions/closed-items.md` | One user, the owner |
| A real "Signature submission failed." on the hosted build | 2026-08-21 | same | Screenshot, no count |
| Six real student accounts existed. They were deleted, by the owner's choice, on 2026-10-15 | 2026-10-15 | same; `docs/PRODUCT_DECISIONS.md` 2026-10-19 | Shows students used the hosted app at some point. Nothing about their use was recorded |
| Classroom PC: 0 of 8 first replies under 10 s, median 57 s | 2026-10-15 | `docs/decisions/engineering-log.md` | Measured hardware, not learning |
| Academy cohort, adult-education administrators, tested the demo Nov 9 to 13 | 2026-10-19 | `docs/superpowers/specs/2026-10-19-cohort-demo-access-design.md` | No feedback is recorded in this repo. The academy plan says its closeout is in a separate repository |
| The academy closeout found "a teacher who removed unnecessary milestones and a planner that worked backward from a chosen date" | 2026-12-15 | academy plan (branch) | Second-hand, from other cohort projects |

### Assumed, never measured

| Planned measurement | Planned in | Status |
|---|---|---|
| 90% of students with a confirmed long-term goal; 80% with a pathway linked to it | `docs/PRODUCT_GUIDE.md`, 90-day outcomes | Not measured (status added 2026-09-07) |
| Instructor finds stalled students in under 5 minutes (issue #39) | same | Never timed |
| Gamification 10% lift (#40) | same | Not applicable; closed 2026-10-15 |
| OW4: watch three students on their own phones | 2026-12-01 plan | Not done |
| Academy phase 0: 3 of 3 independent goal saves | academy plan | Not authorized |
| Per-role local-model bake-off | MEMORY, 2026-08-21 | Never run |
| Autopilot soak, backup restore drill, a11y burn-down, `OLLAMA_NUM_PARALLEL` load | charter, 2026-08-20 | Owner-gated |
| Journey day-1 tap baseline | MEMORY | Unset |
| Instructor audit of the matching-label rule | MEMORY | Not done |
| Active coordinator account count | MEMORY, 2026-10-26 | Unverified |

**F7.** Every product redesign so far was decided without a recorded observation of a SPOKES student or instructor using the screen in question. The new direction rests on the same base unless OW4 or academy phase 0 runs first.

---

## 6. Statements the new direction contradicts

Each needs an explicit supersede line if the owner adopts the new direction.

| # | Statement | Source and date | New direction it conflicts with |
|---|---|---|---|
| C1 | "Agents should treat VisionQuest as a program-specific operational product, not a generic SaaS platform" | `docs/PRODUCT_GUIDE.md:68` (2026-04-01) | "best product any education site could download" |
| C2 | Not "a commercial multi-tenant SaaS product"; "Building commercial multi-tenancy or a full setup wizard platform layer" is a non-goal | `docs/PRODUCT_GUIDE.md:80-87`, `:190-197` | Same; a download needs setup |
| C3 | Priority Later: "Platform-like setup abstractions or multi-tenant thinking" | `docs/PRODUCT_GUIDE.md:235-239` | Same |
| C4 | "preserve VisionQuest as a SPOKES-specific operational portal rather than drifting into a generic platform" | `docs/PRODUCT_GUIDE.md:283` | Same |
| C5 | "Make the existing student home dashboard-first" | `PRODUCT.md:11` (2026-10-26) | Simplified dashboard; Sage presents less important data on request |
| C6 | "Sage conversation is the student home screen"; Sage as "total site manager" | 2026-06-09 master plan (locked) | "Cut bloat, including in Sage"; a smaller Sage |
| C7 | "Keep Sage as the primary entry point" | academy plan (2026-12-15, branch) | Dashboard stays the frame, with Sage on request |
| C8 | Instructor home as a three-layer class dashboard (V2) | 2026-12-01 plan | Simplified staff UI |
| C9 | "Students interact primarily through an AI coach named Sage"; the mountain metaphor "throughout" | `.impeccable.md` (2026-04-06, edited 2026-10-15) | Simplified dashboard; less ornament |
| C10 | Hybrid pgvector and full-text retrieval as the RAG architecture; semantic RAG locked | `.claude/MEMORY.md`, Architecture Notes; 2026-06-09 master plan | Replace RAG with local folders or an Obsidian vault |
| C11 | Desktop app and per-classroom models shelved | `docs/decisions/engineering-log.md` (2026-10-15) | Downloadable, locally hosted product |
| C12 | OpenFGA, SpiceDB and CASL rejected; hand-written permission table | 2026-12-01 plan | "Reuse open source instead of hand-building" (needs a case-by-case answer; the rejection reasons are recorded) |
| C13 | "Attendance and hours: not now" | 2026-12-01 plan | S2 to S4 unified policies and reports; the VQ2 requirements (2026-12-12) |
| C14 | VisionQuest as "the operating system for the whole program", with Microsoft sign-in and apps | M365 spec (2026-11-06) | VQ2: "Keep Microsoft reporting and cloud AI disabled" (newer); P6 privacy |

The new direction is consistent with these standing rules, which should carry forward unchanged: "AI May Not Finalize" (`docs/PRODUCT_DECISIONS.md:326-330`), "Treat Sage as support for the workflow, not the workflow itself" (`docs/PRODUCT_GUIDE.md:250`), the caution "deepen AI behavior without improving the surrounding workflow" (`:264-273`), and the 2026-03-24 roadmap's "Do not start with more AI sophistication first".

Four contradictions already exist inside the record and will carry into any redesign:

- **"No teacher transcript access"** (2026-07-20) against the code. An instructor can download a student's full chat archive, and AI Review shows up to 8,000 characters (`docs/permissions/who-can-do-what.md:37`, `:41`, `:60`). The cohort demo spec (2026-10-19) also lets the demo instructor see "chat previews".
- **The owner's 2026-11-06 ruling that "FERPA does not apply to coordinators and admins"**, in `docs/PRODUCT_DECISIONS.md`. The same entry enforces R5 and R10 in the database, which keep transcripts and alert text from coordinators.
- **"Attendance not now"** (2026-12-01) against the VQ2 attendance requirements (2026-12-12). The VQ2 document is newer.
- **`.impeccable.md` lists Framer Motion** while task DS6 plans to remove it (2026-12-01).

---

## 7. Recurring patterns

| # | Pattern | Count | Source |
|---|---|---|---|
| F8 | Built, then left off or unwired | At least 6: Match & Connect, autopilot, CareerOneStop client and 5 Sage tools, grant KPI snapshot writer (no writer since 2026-03-30), placement bridge off by default, `unmatched-goals` and `class/requirements` with no UI caller | MEMORY; charter F1, F3 |
| F9 | Reversal without a decision row | 5: chat-first to dashboard-first; Vision Board deleted then restored the same day; classic dashboard kept (06-10) then deleted (07-20) then a dashboard home again (10-26); coordinator frozen (10-26) then reopened (11-06); attendance "not now" (12-01) then required (12-12) | sections 1 and 6 |
| F10 | Plans outrun decisions | 110 dated plans and specs (31 in `docs/plans`, 49 in `docs/superpowers/plans`, 30 in `docs/superpowers/specs`). About 11 marked proposed and 14 draft (case-insensitive grep). Five roadmaps between 2026-11-09 and 2026-12-15. 96 open MEMORY checkboxes, 34 "USER" mentions. 53 handoff files | file counts on `main` |
| F11 | Status records drift from the code | MEMORY says RH1 is a draft PR (merged `ead6f36c`); MEMORY says SPOKES "PR 2 starts on a new branch" (merged #295); the charter is labelled DRAFT though approved 2026-08-20; `PRODUCT_GUIDE.md`'s window lapsed 2026-06-21. MEMORY is 100,891 bytes against a 25 KB cap | `.claude/MEMORY.md`; git log |
| F12 | Owner steps pile up and block release | OW1 to OW10; the hosted build has been at 2026-11-11 since every later deploy failed | 2026-12-01 plan |
| F13 | Measures promised, not taken | 0 of 5 ninety-day outcomes fully measured; no bake-off; no observation | section 5 |
| F14 | Agents walk the demo in place of users | R13's numbers, the HIG phases and the 2026-09-01 review were all agent walks or code reads | section 1 |

What a new plan must do differently, by pattern:

1. **F9.** Record each product reversal as a dated row in `docs/PRODUCT_DECISIONS.md` that names what it supersedes, in the same pull request as the change.
2. **F10.** Name one authoritative roadmap and retire the others in writing. The 2026-11-09 consolidation did this once, and four more roadmaps followed within five weeks.
3. **F8.** Do not merge a feature dark unless its plan names the owner step that turns it on and the date for deciding to remove it.
4. **F13 and F7.** Put one user observation before the redesign's first build: OW4 or academy phase 0, three students on their own phones. Record the result even when it is "unknown".
5. **F11.** Generate status from git and CI, not from hand-kept prose. RH1's generated page with a drift test is the working model in this repo.
6. **F12.** Order the redesign so nothing waits on owner steps it does not need. OW1 blocks every deploy, so it comes first.

---

## Not verified

- The academy closeout, the cohort catalog and the observation materials. The academy plan says they are in a separate repository, which was not read.
- The contents of the 2026-09-10 prototype, SPOKES PR4 and the 33 GitHub branches held only in the 2026-12-08 bundle.
- The live hosted build and the Render state. No network calls were made.
- Whether any real instructor gave feedback outside the repo. No such record was found. `docs/decisions/closed-items.md` has none.
- Whether the six deleted student accounts produced any usage data before deletion.
- The counts of proposed and draft documents come from a text grep and may include documents that only mention those words.
