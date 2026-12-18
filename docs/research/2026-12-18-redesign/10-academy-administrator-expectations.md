# 10. What adult-education administrators look for: evidence from the AI Leadership Academy cohort

Research for the VisionQuest redesign, 2026-12-18. Read only. Nothing was built.

## Summary

1. Peers built staff tools on data they already keep. Of 102 peer gallery pages, 81 are staff-facing and 21 are used by learners directly. The most common jobs are attendance and outreach (19), communication and translation (19), intake and enrollment (17) and progress tracking (17). An AI assistant is the product on 8 pages (F1).
2. The cohort works in Google Workspace (22 pages name a Google product, against 13 for Microsoft 365). Four of the five Dec 10 showcase demos were Google Sheets plus Apps Script. The state systems they import from or export to are LACES, TOPSpro Enterprise and CASAS. VisionQuest has no code that reads or writes any of them (F2).
3. The measures administrators put on screen are attendance hours and hour thresholds (12+, 40, 50+), level gains, post-tests that are due, waitlists and open seats. VisionQuest records none of these as data. Its roster says "no formal attendance" (F3).
4. The cohort's privacy practice matches VisionQuest's: role-scoped access, matching by student ID, synthetic demos and AI kept away from PII. The constraint is institutional approval. About 60 of roughly 120 members reported IT limits on AI, and one showcase tool is held back until its program moves to a higher-privacy AI license (F5).
5. Adoption came from narrowing scope (32 of 102 pages record an earlier, different idea), from placing the tool inside software staff already use, and from showing one next action. A tool used by more people than its builder needs an owner (F4).
6. VisionQuest already meets 4 of the top 15 expectations, meets part of 8 and lacks 3: attendance hours, state-system exchange and a multilingual UI (F7).
7. Of the 31 Academy ideas, 14 fall within the owner's purposes, 12 are adjacent and 5 are out of scope. All 8 reviewer opportunities are in scope or adjacent (F8).
8. The facilitator's three stretch goals support keeping program knowledge as plain files under version control. Retrieval still has to be done somehow, and no student data may go into the files (F9).

## Sources and method

Read, read only: the Academy folder's README, cohort.md, course-review.md, goal-statement.md, the session notes for Nov 13, Nov 19 and Dec 10, the Nov 19 notes evaluation, and `cohort-catalog/catalog.json`, `chat-catalog.json` and `opportunities.json`. In the repo: `docs/vision-quest-2/reporting-requirements.md`, `docs/PRODUCT_GUIDE.md`, `.claude/MEMORY.md`, `prisma/schema.prisma`, the page list and selected `src/lib` files. Also the plan on branch `docs/academy-implementation-plan`.

Under the privacy rule, this report names no person, organization or project title, and quotes nothing from the chat threads. Gallery IDs are public. A project page is at `/projects/<id>` on the Academy site.

Base: the catalog holds 103 pages. VisionQuest's own page (`xkgzzh`) is excluded from every count below, which leaves **102 peer pages: 52 course projects and 50 goal statements**. The course roster listed 120 participants.

All catalog content is self-reported by page owners and summarized by a reviewer. No peer's tool, data or result was verified (R3).

## Q1. What administrators chose to build, counted by job

Method. A keyword pre-pass over each page's title, summary, reported progress and focus tags overcounted. One example: "laces" matched inside "places". So I then coded all 102 pages by hand against their **current** title and summary, using the keyword hits as a starting point. A page can have more than one job. I added two jobs the brief's list lacked: program reporting dashboards (R) and policies and operations (L). One page (`59tf4z`) is still exploring and has no job. The coding map is in the appendix. The count command:

```
$ node $TMPDIR/academy-scripts/coded.js .../catalog.json
peer pages 102 coded 102 missing []
uncoded: 1   mean jobs/page 1.67
learner-facing 21 of 102 ; course projects among them 11
```

| Job | Pages | Course projects | Goal statements | Example IDs |
|---|---:|---:|---:|---|
| Attendance, persistence, outreach | 19 | 8 | 11 | mmm4br, kvm27e, rep7k3, yu4k2u, daxc5v |
| Communication and translation | 19 | 12 | 7 | mmm4br, sf4nub, xrjyyj, ynqpps, bv7mvn |
| Intake and enrollment | 17 | 10 | 7 | 6e9c2v, qegnbw, b3aa8d, sc26t8, megcah |
| Progress tracking | 17 | 8 | 9 | fw89vu, fw8pnq, af8yxh, 3cp27c, ea3b4k |
| Careers, jobs, employment follow-up | 16 | 6 | 10 | jameg8, 67sytn, w72jvj, z7cctt, mcg3qt |
| Program reporting dashboards | 14 | 5 | 9 | cknps4, e6dhzf, t56p39, rptfzu, 52y7mf |
| Testing and post-test scheduling | 11 | 9 | 2 | fw89vu, daxc5v, 27f4ax, qx7ec2, 9qtv7w |
| Staff onboarding and PD | 11 | 6 | 5 | hecx7d, 2c9g2t, 2a53ys, wyb86y, d2vsu7 |
| Instruction and content | 11 | 8 | 3 | h5ckvj, k59nmg, cyckva, 4hj8ys, 5hdzha |
| Policies, procedures, operations | 9 | 4 | 5 | xwffvu, 7uw6ca, jkxvns, feux4t |
| Orientation | 8 | 4 | 4 | mmm4br, 4vt9bz, dvrhm4, 9ksur7, sf4nub |
| AI assistant is the product | 8 | 7 | 1 | u9d7w5, jkxvns, dvrhm4, 4hj8ys, vrszqt, sf4nub, g9ejgw, fx6uv4 |
| Grants and budgets | 6 | 3 | 3 | rgmuc9, 3akg3j, 4fc7nn, bjrq7r |
| State data systems (import or export as the main job) | 4 | 3 | 1 | fw89vu, 6e9c2v, z7cctt, y2kbja |

**F1.** Peer tools are mostly staff-facing tools for moving learners through a lifecycle: intake, attendance, testing and follow-up. Only 21 of the 102 are used by learners directly (inference from each summary), and 8 make an AI assistant the product. The Academy's own labels, as reported in cohort.md, say the same thing: 34 dashboards and 31 trackers out of 103. VisionQuest is a learner-first AI coach, so it sits in the minority on both counts. Staff-facing administrators will judge it mostly on its staff side (S1 to S5).

The cohort's programs differ from SPOKES. The program tags are ESL 24, ABE 21, Career Pathways 18, IET 15, HSE 15, ASE 15 and Citizenship 4 (`jq '.items[].programs[]' | uniq -c`). Translation and placement testing matter more to them than they may to SPOKES.

## Q2. Where their data lives

```
$ node $TMPDIR/academy-scripts/systems.js .../catalog.json   (regex over title, summary, progress, earlier ideas, tools, link domains, feedback)
 22 Google Workspace (Sheets, Forms, Apps Script, Sites, Drive, Docs, Classroom, AppSheet)
  9 Generic spreadsheet (product not named)
 13 Gemini or Gemini Notebook
 13 Microsoft 365 (Copilot, Excel, SharePoint, Power Apps, Power BI, Sway, Outlook)
 13 ChatGPT or Codex      13 Claude      5 Lovable      2 Jotform
  2 LACES   1 TOPSpro Enterprise   1 WIOA or CAEP   3 CASAS   2 NEDP   3 HiSET or GED Ready
  2 Canvas  2 Schoology  1 Salesforce or Jenzabar
pages naming any AI tool or builder: 37
google only 15   ms only 6   both 7
```

Corrections after checking context: "Program Outlook" was not Outlook, and "places" was not LACES. Linked artifacts point the same way: 19 links are Google-hosted (docs, sites, script, drive, gemini), 4 are on Lovable, 4 on ChatGPT-hosted sites, 4 on claude.ai, 2 on GitHub Pages and 2 on Microsoft.

The live sessions add to this. All five Dec 10 showcase demos ran on Google Sheets with Apps Script or Google Sites, except one built in Lovable. They named CASAS exports, LACES import readiness, Jotform data and a state's move to TOPSpro. The Nov 13 intake demo was also Google Sheets with Apps Script, and it had a field-picking export builder for state and WIOA reports.

**F2.** The catalog undercounts state systems, because it summarizes goals. Where a tool reaches the data, the source is a state MIS export (LACES, TOPSpro Enterprise) or a test vendor file (CASAS, NEDP). These programs live in Google Workspace or Microsoft 365, and their state reporting runs through LACES or TOPSpro. `.claude/MEMORY.md` records that West Virginia's live adult-education system is LACES. What that means for VisionQuest:

| Area | What the evidence implies | VisionQuest today |
|---|---|---|
| Import | Staff expect to bring in one export, match it by student ID, see conflicts and avoid duplicates (fw8pnq, 6e9c2v, qegnbw, plus the Dec 10 intake queue's "Ready for LACES" card) | Intake by form and webhook (`src/app/api/intake/submit`, `src/app/api/intake/webhook`; the webhook header names Power Automate). No file import and no LACES or CASAS mapping (grep `LACES`, `CASAS`: 0 files in `src`, `prisma`) |
| Export | Exports in the state's shape, built from chosen fields (Nov 13 export builder, z7cctt) | Several CSV routes: `src/app/api/teacher/export`, `reports/grant-kpi`, `coordinator/reports/monthly/[regionId]`, `teacher/connect/batch-workforce-wv` (the last one dark behind the Connect flag). None in LACES or TOPSpro shape |
| Sign-in | Staff sign in with Google or Microsoft work accounts. Peers put connector access behind enterprise licenses | Password, MFA and Google OAuth (`src/app/api/auth/google`). No Microsoft Entra sign-in (grep `entra`/`azure` finds only palette and copy hits) |
| Where staff work | Follow-up sits inside the sheet staff already use (Dec 10 sidebar demo, mmm4br) | A separate web app. No Sheets or Outlook surface |

## Q3. What they measure and report

Counts are regex hits over peer page text (`measures.js`, tightened by hand). After that come the Dec 10 showcase cards, which carry the clearest signal.

| Measure | Catalog pages | Live-session evidence | VisionQuest equivalent | Where checked |
|---|---:|---|---|---|
| Attendance or instructional hours | 21 | Dec 10: average daily attendance, hour badges at 10, 20, 30, 56 and 72 | **No.** The roster's code comment says presence comes from recent chat activity and that there is no formal attendance. `SpokesRecord.requiredParticipationHours` holds a target only. `reporting-requirements.md` proposes daily attendance | `src/components/teacher/TodayRoster.tsx:42`, `prisma/schema.prisma:382` |
| 12-hour threshold | 1 (sc26t8) | Dec 10: "Students 12+ Hrs" KPI card | **No** | grep `12 hour`: 0 |
| 40 or 50+ hour post-test milestones | 1 (52y7mf) | Dec 10: "Due for Test 50+ Hrs", a 40-hour post-test milestone | **No** | grep `posttest`: only a knowledge-base line |
| Level or measurable skill gains | 5 | Dec 10: "Made a Gain", "Tested – No Gain" | **Part.** `SpokesRecord.tabeDate` and `educationalLevel` exist. No score history and no gain calculation | `prisma/schema.prisma:394-395` |
| Post-test due dates | 4 | As above | **No** | as above |
| Employment follow-up in Q2 and Q4 | 2 (67sytn, w72jvj) | none | **Part.** Follow-up checks fall at 1, 3 and 6 months after employment, not the WIOA quarters after exit. The placement bridge is behind `placement_bridge_classes` | `src/lib/spokes.ts:103`, `src/lib/placement-bridge.ts:16` |
| Job placements or placement rate | 2 | Dec 10: a progress button for applied, interviewed or hired | **Part.** `Application`, `StudentSavedJob`, `SpokesRecord.unsubsidizedEmploymentAt`. No rate report checked | schema |
| Waitlist | 2 | Dec 10: "Total Waitlisted" | **No** | grep `waitlist`: 0 |
| Open seats or capacity | 2 | Dec 10: "ESL Open Seats" | **No** for classes. Capacity exists only for career events | `src/app/api/events/[id]/register/route.ts` |
| Enrollment status or lifecycle stage | 22 | Nov 13: coaches tracking stages; Dec 10: "New learners", "Needs follow-up" | **Yes.** `SpokesRecord.status` (referred onward), `StudentClassEnrollment.status` | `prisma/schema.prisma:384, 771` |
| Unduplicated count | 0 | Dec 10 KPI card | not checked | |
| Credentials or diplomas | 13 | Dec 10: achievement cards | **Yes.** `Certification`, Credly, public credential page, `highSchoolEquivalencyAt` | schema |
| Retention, stop-out, return after outreach | 8 | none | **Part.** One intervention queue. No record of contact, response and resumed participation (the Academy plan's phase 1B) | `src/lib/teacher/intervention-queue.ts` |
| Contact or response rates | 1 | Nov 13: conversation log | **Part, dark.** `OutboundMessage` and SMS nudges behind `sms_nudges_enabled_classes` | `src/lib/system-config.ts:73` |
| Staff PD hours | 4 | none | **No**, and outside the owner's purposes | |
| Grant deliverables and spending | 6 | none | **Part.** `GrantGoal` and the grant KPI report. `GrantKpiSnapshot` has never been written, so its trend lines are empty (MEMORY) | `src/app/api/teacher/reports/grant-kpi/route.ts` |

**F3.** Hours are the measure administrators rely on most, and VisionQuest has no record of them. Attendance thresholds and post-test timing are derived from hours. Five of the Dec 10 KPI cards depend on attendance or testing data that VisionQuest does not store. For SPOKES, `docs/vision-quest-2/reporting-requirements.md` already asks for daily attendance, credited hours and monthly timesheets.

## Q4. Adoption lessons

| # | Pattern | Evidence (count, IDs) |
|---|---|---|
| A1 | Narrow to one decision-changing job. Drop milestones that do not change a next action | 32 of 102 pages record an earlier, different idea (`jq` on `otherIdeas`). 12 pages state an explicit pivot or narrowing (xvwa6z, rgmuc9, 7769d9, qx7ec2, g9ejgw, 424zeb, rep7k3, nzc9f3, q2yfbj, 8vw9bx, 2a53ys, cpatrg). After teacher feedback, fw89vu dropped participation markers |
| A2 | Put the tool where staff already work | A Dec 10 sidebar inside a five-year-old sheet; mmm4br. The Nov 13 dashboard sat on the existing sheet |
| A3 | Show the next action, not only status | fw8pnq (the next three to five tasks), 3smvxg (a weekly plan), and Dec 10 "View list" buttons on every KPI card |
| A4 | Check access before judging a pilot | 5 pages hit login, link or permission failures (27jmr4, qx7ec2, xrjyyj, q2yfbj, d2vsu7) |
| A5 | Test with real users early. Few did | 7 pages report testing with staff or learners (fw89vu, h5ckvj, fw8pnq, zt8tzj, dhanjn, jr742w, 4vt9bz). Two Dec 10 demos were piloted with learners. 30 pages link no artifact |
| A6 | One place, fewer logins | Dec 10: the facilitator praised two learner tools for being a one-stop shop. d2vsu7 puts login help beside each link |
| A7 | Plain-language, phone-first learner steps | Dec 10 career tool: a five-step guide, a language selector and a PII reminder before résumé upload. A chat thread asks for task names learners recognize |
| A8 | Measure the outcome, not the message sent | kvm27e separates an intention to return from actual return. rep7k3 makes check-ins two-way |
| A9 | Build slowly and refine with staff | Nov 13: a one-week pilot refined over two years. It freed a data-entry position |
| A10 | Name an owner for upkeep | A chat thread on maintaining a large learner portal. Nov 13 asked what happens when the builder leaves |

**F4.** Peers who succeeded put a small tool inside software staff already use and then iterated with real users. VisionQuest is a large standalone app, and no outcome has been observed from a learner test: cohort.md says the three-learner result is unverified. Administrators will ask who maintains it and how it fits the systems they already run, before they ask about features.

## Q5. Privacy and AI-governance concerns voiced

| Concern | Evidence | VisionQuest position |
|---|---|---|
| IT limits on AI | Nov 19: about 60 of roughly 120 members messaged the facilitator about this. Several are limited to basic Copilot. One district blocks AI access to email. IT security review takes 4 to 6 weeks | Sage needs a local model host and a Mac relay (MEMORY). An IT department would review that as a new service |
| Enterprise license moves liability | Nov 13: enterprise Copilot or Workspace puts breach liability on the vendor, and personal accounts do not. Dec 10: one intake system is held back until a higher-privacy AI plan. 4hj8ys moved to an approved Copilot Studio license | Cloud inference is blocked for student records. The FERPA ruling on cloud fail-open is still open (MEMORY, VQ-R-002/003) |
| Redaction even under a license | Nov 19: two sources say members redact anyway | Memory pseudonymizes names (`[STUDENT_NAME]`), and `src/lib/log-redaction.ts` strips PII from logs |
| Match by student ID, keep PII out of the AI layer | Nov 13: replace names with codes. Dec 10: strip names from CASAS exports and match on ID | Matches the RLS and pseudonymization design. Note that `Student.studentId` is the login and appears in staff prompts (MEMORY Known Issues, F12) |
| Synthetic data for demos | 6 catalog pages; 2 Dec 10 demos | `cbench*` fictional students and demo modes |
| AI must not act without approval | Nov 19: a never-send-without-approval rule, followed by three people | HMAC confirm cards. Goals, orientation and certifications need human confirmation |
| Upkeep when the builder leaves | Nov 13, plus a chat thread | Single builder. A large custom codebase (R2) |
| Vendor lock-in | Dec 10: a search API's retirement broke one job feed | Sage abstracts providers. The job adapters depend on vendors (CareerOneStop, Talroo) |
| Portable plain files | Dec 10 stretch goal 1 | The `catalog/` OKF layer is 43 Markdown files. Program documents live in Postgres |
| Open models; running locally | Dec 10 stretch goals 2 and 3 | Already done: `gemma4:12b` runs locally |
| Proposed versus completed AI actions | A chat thread on an AI that promised an artifact and never produced it | The `SageOperation` ledger, and confirm cards that show a summary of the result |

**F5.** VisionQuest already answers the privacy questions this cohort asked. The barrier to adopting it is institutional approval: IT review, licensing, and a local AI host an IT team must approve. A program that has only basic Copilot cannot run Sage unless it is given a hosted local model.

## Q6. Ranked expectations before adopting a product like VisionQuest

Rank order weighs the page count, appearance in the live sessions, and whether a director would refuse without it. That weighting is inference. TS means table stakes; D means differentiator.

| Rank | Expectation | Type | Evidence count | Gallery IDs |
|---:|---|---|---|---|
| 1 | Protects student data in a way IT will approve: role-scoped access, ID matching, no PII sent to AI, fictional demos | TS | 6 pages, 3 sessions | daxc5v, mmm4br, fw8pnq, 4vt9bz, 4hj8ys |
| 2 | Records attendance hours and shows thresholds (12+, 40, 50+) | TS | 19 job, 21 text, Dec 10 | daxc5v, 27f4ax, sc26t8, 52y7mf, apdyyy |
| 3 | Exchanges data with the state MIS and test vendors (LACES, TOPSpro, CASAS) without double entry | TS | 4 job, 7 import/export, 2 sessions | fw89vu, 6e9c2v, z7cctt, fw8pnq, qegnbw |
| 4 | Tracks intake and enrollment status and prevents duplicates | TS | 17 job, 5 duplicate | 6e9c2v, qegnbw, b3aa8d, aa79fc, megcah |
| 5 | Shows testing status: level gains and post-tests due | TS | 11 job, Dec 10 | fw89vu, daxc5v, 27f4ax, 5ssrw3 |
| 6 | Gives staff one action list with a reason on each item ("view list", follow-up) | TS | 19 attendance/outreach | mmm4br, y2kbja, kvm27e, yu4k2u |
| 7 | Requires a person to approve before AI sends or changes anything | TS | Nov 19, 5 pages | jkxvns, 7769d9, h5ckvj, 5hdzha |
| 8 | Fits Google or Microsoft sign-in and tools | TS | 22 Google, 13 MS | mmm4br, wyb86y, jqezrv |
| 9 | Reports program and funder results in required formats | TS | 14 reporting, 6 grants | t56p39, cknps4, rgmuc9, w72jvj |
| 10 | Employment outcomes and Q2/Q4 follow-up | TS for WIOA programs | 16 job | 67sytn, w72jvj, z7cctt, dffv5m |
| 11 | Multilingual learner and outreach messages | TS for ESL programs, D for SPOKES | 19 comm, 24 ESL tags | sf4nub, xrjyyj, mmm4br, bv7mvn |
| 12 | Outreach measured by whether the learner returns | D | 3 pages | kvm27e, rep7k3, 9rdhz9 |
| 13 | A phone-first learner hub with fewer logins and visible progress | D | 21 learner-facing, Dec 10 | ea3b4k, zt8tzj, 3cp27c, megcah, bv7mvn |
| 14 | Survives the builder leaving: documented, portable exports, no lock-in | D | sessions, 1 thread | 48tj7a, d2vsu7 |
| 15 | Career matching tied to learner progress capture | D | 16 job | jameg8, mcg3qt, dhanjn, 387vsb |
| 16 | Local or open models with no per-seat AI fee | D | Dec 10 only | none in catalog |
| 17 | Staff PD and onboarding | outside VisionQuest scope | 11 job | hecx7d, 2a53ys, 2c9g2t |

## Q7. Gap map for the top 15

| Rank | Expectation | VisionQuest today | Status | Confidence |
|---:|---|---|---|---|
| 1 | Data protection IT approves | RLS, staff-read audit, log redaction, pseudonymized memory, local AI, small-group suppression in the forms rollup (`src/lib/forms/region-rollup.ts`) | Has | High for the controls. Medium for approval, because the FERPA ruling and IT packet are missing |
| 2 | Attendance hours and thresholds | No attendance model (`TodayRoster.tsx:42`) | Lacks | High |
| 3 | State MIS exchange | Generic CSV exports only. No LACES, TOPSpro or CASAS | Lacks | High (grep) |
| 4 | Intake and enrollment status, no duplicates | `/intake`, the intake webhook, statuses. No import review, waitlist or capacity | Part | Medium |
| 5 | Level gains and post-tests due | `tabeDate` and `educationalLevel` only | Part (thin) | High |
| 6 | One staff action list | Intervention queue since 2026-10-15. Never timed with an instructor | Has | Medium |
| 7 | Human approval of AI actions | Confirm cards, goal confirmation | Has | High |
| 8 | Google or Microsoft fit | Google OAuth. No Microsoft sign-in. Power Automate webhook | Part | Medium |
| 9 | Program and funder reports | Grant KPI, outcomes, academic KPI and readiness-monthly reports (`src/app/api/teacher/reports/`). Trend snapshot never written. Coordinator rollups break under RLS (MEMORY) | Part | Medium |
| 10 | Employment follow-up | 1, 3 and 6 month checks. Placement bridge behind a flag. Not Q2/Q4 | Part, partly dark | High |
| 11 | Multilingual | UI is English (`<html lang="en">` in `src/app/layout.tsx`). Spanish crisis detection only | Lacks | Medium (no full string audit) |
| 12 | Outreach with return outcome | Queue and alerts. SMS nudges dark. No outcome episode | Part, partly dark | Medium |
| 13 | Phone-first learner hub | Chat-first student app, platform links, goals. Day-1 flow is 12 taps against a target of 8 | Has | Medium (no observed learner result) |
| 14 | Survives builder leaving | `student-archive.ts` export, extensive docs. Single builder, large codebase | Part | Medium |
| 15 | Career matching with progress capture | Job board, saved jobs, applications. Match & Connect dark behind `connect_enabled_classes`. CareerOneStop credentials missing | Part, dark | High |

**F7.** Tally: has 4, part 8 (3 of them partly dark), lacks 3. The three gaps (ranks 2, 3 and 11) are the expectations every peer dashboard assumes.

## Q8. Sorting the cohort ideas against the owner's purposes

Purposes: P1 learn, P2 track goals, P3 one place for courses, P4 Sage guides, P5 relevant jobs, P6 privacy. S1 progress to instructors, S2 unify policies, S3 unify reports, S4 report results, S5 meet administrator expectations.

### 31 Academy ideas

| # | Idea | Sort | Purpose |
|---:|---|---|---|
| 1 | Simpler intake form | In scope | S5, S3 |
| 2 | Multilingual phone orientation | In scope | P3, S5 |
| 3 | New-learner contact guide | Adjacent | S2 |
| 4 | Waitlist calling priorities | Adjacent | S5 (SPOKES intake is referral-based) |
| 5 | Recruitment-to-intake workflow | Adjacent | S5 |
| 6 | Weekly attendance follow-up | In scope | S1, S4 |
| 7 | Barrier-specific message templates | In scope | S1, P4 |
| 8 | Short exit survey | In scope | S4 |
| 9 | Attendance and survey questions | Adjacent | S4 |
| 10 | Multilingual schedule alerts | In scope | P2, P3 |
| 11 | Family newsletter template | Out | |
| 12 | Clearer confusing letters | Adjacent | P4 (P6 risk: letters carry case details) |
| 13 | Consistent front-desk answers | In scope | S2 |
| 14 | Accessible scanned-handout lesson | Adjacent | P1 |
| 15 | Three-level reading practice | Adjacent | P1 (VisionQuest is not an LMS) |
| 16 | Essential enrollment digital skills | Adjacent | P1, P3 |
| 17 | Class page without login | Out | conflicts with P6 |
| 18 | Practice using employer documents | In scope | P1, P5 |
| 19 | Phone-readable director dashboard | In scope | S3, S5 |
| 20 | State-export cleaning routine | In scope | S3, S4 |
| 21 | Term program summary | In scope | S4 |
| 22 | Existing-data grant narrative | Adjacent | S4 |
| 23 | Owned compliance deadlines | Adjacent | S2 |
| 24 | Practical AI-use policy | In scope | P6, S5 (a document, not code) |
| 25 | Local career-pathway guide | In scope | P5 |
| 26 | Partner contact directory | Adjacent | P5 |
| 27 | Employer introduction materials | In scope | P5 (Match & Connect, dark) |
| 28 | Real-work staff onboarding | Adjacent | S2 |
| 29 | Class substitute packet | Out | |
| 30 | Meeting-action follow-up routine | Out | |
| 31 | Volunteer and tutor coordination | Out | |

Tally: 14 in scope, 12 adjacent, 5 out.

### 8 reviewer opportunities

| Opportunity | Sort | Purpose |
|---|---|---|
| Make the first saved goal easy to find again | In scope | P2 |
| Support queue with a return-to-learning outcome | In scope | S1, P4 |
| Evidence-backed weekly next steps | In scope | P2, P4 |
| Reliable report imports with review and history | In scope | S3, S4, S5 |
| A complete job-search and follow-up journey | In scope | P5, S4 |
| Professional identity and pathway choices | In scope | P4, P5 |
| Short workplace and interview simulations | In scope, later | P1, P5 |
| Learner-approved progress stories | Adjacent | P2. P6 risk if it is reused publicly |

**F8.** The ideas that fall outside VisionQuest are staff operations and publicity: newsletters, substitutes, volunteers and meeting follow-up. The in-scope ideas cluster on attendance, exports and multilingual learner messages, the same places as the gaps in Q7.

## Q9. The stretch goals and the owner's idea of replacing RAG with local folders

The three stretch goals named on Dec 10 were: a portable project brain in plain local files, backed up nightly to GitHub; free open models such as Gemma, Qwen, Llama and DeepSeek; and running both model and brain on a laptop.

| Stretch goal | VisionQuest today | Relation to the folder or vault idea |
|---|---|---|
| Plain-file brain backed up to git | `catalog/` holds 43 Markdown routing notes that sync into retrieval (`catalog/index.md`). Program documents live in `ProgramDocument` rows. Only 54 of 523 active documents were embedded at the 2026-09-04 audit (MEMORY) | A folder of Markdown policies, forms and handbooks as the source of truth extends the `catalog/` pattern. It serves S2 (one maintained policy source with revision dates, as xwffvu asks) and answers administrators' portability and upkeep concerns |
| Open models | `gemma4:12b` in production, served locally | Already met |
| Fully local | Sage runs locally through the Mac relay. The database is hosted on Supabase | Files on the AI host fit this. Student records stay in Postgres under RLS |

**F9.** The stretch goals favour plain files for program knowledge. They do not remove the need for retrieval. Inference:

- Folders replace the corpus store, not the search step. A local model running in an 8,192-token context with the compact prompt tier (MEMORY Known Issues) cannot read a policy folder whole. Something still has to choose passages, whether full-text search over the files or an index rebuilt from them. The folder is the source; the index is derived from it and can be thrown away.
- An Obsidian vault is an editing surface. Staff at several sites would need sync and a review step before a change reaches Sage. Git provides the history.
- Only program knowledge belongs in the folder. Student data must stay out of it (P6). The VisionQuest repo is public, so a nightly backup to GitHub must go to a private repository, and only non-confidential program documents belong there (R5).
- This design also fits peers' needs: a director can read, correct and own the policy files without a database.

## Risks

- **R1.** "The best product any education site could download" conflicts with `docs/PRODUCT_GUIDE.md`, which says generic schools are "not the main audience" and that VisionQuest is "not a commercial multi-tenant SaaS product". The cohort's programs differ from SPOKES: they are ESL-heavy, use CASAS and TOPSpro, and report WIOA quarters. Building for them changes scope.
- **R2.** Upkeep. The cohort's concern about a tool outliving its builder applies more strongly to a large custom app with one developer than to a single Apps Script sheet.
- **R3.** Self-reported evidence. Catalog entries are owners' descriptions summarized by a reviewer. Thirty of 102 link no artifact, and no peer result was verified.
- **R4.** Coding is subjective. The jobs, learner-facing flags and expectation ranks are my judgment. The regex counts in Q3 are approximate. The appendix allows recounting.
- **R5.** A plain-file brain backed up to GitHub could leak program-internal or student content if it shares a repo or habits with the public VisionQuest repo.
- **R6.** IT approval. With about half the cohort reporting AI restrictions, the requirement for a local model host may block adoption more than any missing feature.

## Decisions for the owner

- **D1.** Should VisionQuest exchange data with LACES (West Virginia's system), and in which direction: import, export or both? Should CASAS or TABE scores come in too?
- **D2.** Should daily attendance and credited hours, as in `reporting-requirements.md`, become core? They underlie every administrator dashboard in this evidence.
- **D3.** Should the product stay SPOKES-specific (PRODUCT_GUIDE) or aim at other adult-education programs (R1)? D4 to D6 depend on this answer.
- **D4.** Should the learner UI be multilingual, and in which languages?
- **D5.** Should Microsoft Entra sign-in be added alongside Google?
- **D6.** Should employment follow-up keep the 1, 3 and 6 month checks, add WIOA Q2/Q4 after exit, or let each program configure it?
- **D7.** Should program knowledge be held as plain Markdown files under version control with a derived index, and who reviews changes (S2)?
- **D8.** Should VisionQuest publish an IT approval packet (data flows, AI hosting, FERPA position) as a deliverable? The FERPA ruling on cloud fail-open is a prerequisite.

## What could not be verified

- No peer tool, result or count was checked against its artifact. Course URLs were not opened.
- The Nov 19 "about 60 of 120" figure comes from an AI summary of the session, not a transcript check. Its evaluation file flags unverified names, not this number.
- Whether any VisionQuest report computes placement rates or unduplicated counts was not checked.
- The multilingual finding rests on the root `lang` attribute and grep hits, not a full string audit.
- Whether the Academy's survey or final submissions after Dec 15 change any count is unknown.

## Appendix: job coding map

Codes: I intake, A attendance/outreach, P progress, T testing, X state systems, G grants, S staff PD, C careers, N instruction, M communication, O orientation, AI assistant, R reporting, L operations.

```
mcg3qt:C+M      hecx7d:S        xvwa6z:L        fw89vu:P+T+X    27jmr4:M        qegnbw:I+P+A
daxc5v:I+A+T+P  rgmuc9:G        u9d7w5:T+P+AI   y2kbja:A+M+X    3akg3j:G        cpatrg:R
jqezrv:I+M      mmm4br:I+A+O+M  3smvxg:P        7769d9:G        qx7ec2:T        h5ckvj:N
g9ejgw:N+AI     fw8pnq:P+T+M    ndkajt:R        wyb86y:S        jameg8:C+M      g6atcs:S
xrjyyj:C+M      7uw6ca:M+L      424zeb:I+T+M    67sytn:C        apdyyy:A        un99qz:C+A
fx6uv4:S+AI     zt8tzj:N+P+A+C  rep7k3:A+M      ed47fc:S        dhanjn:C        27f4ax:T+A+P
e6dhzf:R        kvm27e:A        vguck6:R        jkxvns:AI+L     nzc9f3:P+R      387vsb:C
3mqbgh:O+N      cknps4:R        rptfzu:R+C      q2yfbj:L        jr742w:I+M+G    cyckva:N+T
dhwrwq:R+A      k59nmg:N        dffv5m:C        af8yxh:P        4vt9bz:O+M+I    8vw9bx:N
esyfke:P        sc26t8:I+M+A    ynqpps:M        xwffvu:L        9rdhz9:P+A      feux4t:L
4fc7nn:G        wwm9f8:I+M      59tf4z:-        3cp27c:P+A      dvrhm4:O+AI     gjjbpk:A+M+I
4hj8ys:N+AI     6e9c2v:I+X      72q3fv:L        tgq392:C        48tj7a:N        uq3gp6:S
9ksur7:O        d2vsu7:S        ea3b4k:A+P      bjrq7r:G        ds4eyz:R        aa79fc:I+O
deb7zg:P        w72jvj:C+R      z7cctt:C+X+P    juchwe:R+L      uny24q:R        vrszqt:I+AI
fuxgv7:T+N      t56p39:R        c3eagr:C        pa8zp5:I+A+S    9qtv7w:T        6ga6q4:C
yu4k2u:A        2a53ys:S        sf4nub:O+M+AI   b3aa8d:I+O      52y7mf:I+A+R    5ssrw3:P+T
hksjjg:C+L      2c9g2t:S        5hdzha:N        megcah:I        bv7mvn:M        at3rdh:S
```

Learner-facing (inference, 21): mcg3qt 3smvxg xrjyyj jameg8 6ga6q4 zt8tzj dhanjn dvrhm4 3mqbgh sf4nub megcah bv7mvn ea3b4k 9qtv7w qx7ec2 vrszqt un99qz 48tj7a 9ksur7 gjjbpk cyckva.

The counting scripts (`coded.js`, `systems.js`, `measures.js`, `gov.js`) were run from `$TMPDIR/academy-scripts/` against the read-only catalog and were not kept.
