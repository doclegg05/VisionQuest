# 20. Review of the redesign plan: the smallest path

Where the 2026-12-18 plan does more than it needs to.

## Verdict

The diagnosis is sound and most citations hold, but the plan is too big for one owner with two other primary projects and no users. It replaces working parts: authorization, auth, the job queue, the job tables and the RAG index. It builds two things that exist (the queue, an export path). It leaves three small privacy fixes unscheduled. It holds Stages 1 and 2 behind user tests only Stage 3 needs. Four finish lines can be passed without fixing the problem. Every promise can be kept with roughly half the work. Before launch, only measure, delete and fix contradictions, and replace a part only when a measured need asks.

## Findings

**F1. Must fix. Stage 0.** The Stage 0 finish line needs the Round 1 result. Round 1 needs D2 consent, recruiting, a DoHS check on TANF payment (18) and prototypes. Stages 1 and 2 do not depend on the home design. *Change:* split Stage 0. Stage 0a (evals, latency, row counts, records) gates Stages 1 and 2. Stage 0b (user tests) gates Stage 3 only.

**F2. Must fix. Stage 0, Round 1.** The plan already says the research does not support chat-first, yet Round 1 builds a chat-first prototype. *Change:* test a Today mock-up against the existing dashboard and `/chat` on demo data. Or run 07's smaller test (F13): three students on their own phones.

**F3. Must fix. Stage 1.** "6 dead tables, 24 uncalled routes" are called safe now. Report 05's safe-now list (C1 to C9) has 5 models and 17 routes. GrantKpiSnapshot is owner decision D7. The 24 routes include `/api/admin/students/[id]/offboard`, which 02 calls "missing UI, not dead". It is the only export-before-deactivate path, which the data-rights promise (D15) needs. *Change:* Stage 1 is exactly C1 to C9. Keep the offboard route and reuse it as the student self-export.

**F4. Must fix. Stage 1 finish line.** "App line count drops by at least 6,000" can be met by moving files. The safe-now list deletes about 1,900 non-test app lines (C1 252, C2 10, C3 210, C4 about 950, C5 17, C9 about 450). Most of the rest is 4,969 lines moved out of `src/`. "Same or higher test counts" can be met by splitting tests. *Change:* the finish line names the files removed from `src/` and requires at least 1,800 non-test lines deleted, not moved. Each moved floor must appear by name in a plain test: the crisis cases, the PII log grep, the RLS table list and the offboarding sections.

**F5. Must fix. Stage 2 finish line, knowledge.** "At or above current scores" means the hybrid scores (40/40 top-3). Report 04 says no score measures production, which reads only titles and the first 500 characters of notes (F2). That baseline could block the vector removal for no reason. *Change:* measure the production keyword path in Stage 0a. Pass when the new index beats it and abstention does not get worse.

**F6. Should fix. Stage 2 finish lines, model.** "Below the Stage 0 baseline" passes at 1 ms faster. The real failure is cold replies of 70.6 s and 79.7 s against a 45 s cutoff (08). Five tools instead of twenty shrink the choice set, so a rewritten eval reaches 75% more easily. *Change:* freeze the eval cases in Stage 0a. Targets: cold first token under 45 s, and warm median near report 15's 4 to 5 s.

**F7. Should fix. Stages, privacy.** Report 09 lists three behaviours that contradict owner decisions: transcript reads, coordinator intake packets, and the "emotional state" instruction. No stage removes them. Staff MFA waits on Better Auth, although TOTP MFA already exists. *Change:* Stage 1 removes all three (per D4) and requires TOTP for staff.

**F8. Should fix. Stage 5.** The policy table with `can()`, pg-boss and Better Auth replace working parts and add no promise. RLS already enforces access with 308+ database tests (09). One authorization layer is mostly deletion: the registry (2,509 lines), `rbac.ts` and three RBAC models (05 D2; 02 keeps the wrappers and RLS). Failed jobs can report to Sentry as `alert-sync` already does (MEMORY). *Change:* before launch, Stage 5 is those deletions, Sentry on every cron route, export through the offboard route, and the purge job. Defer the rest. Anything kept must run before Stage 4, or the new staff screens get rebuilt.

**F9. Should fix. Stage 4.** The one queue already exists, one row per student with a recommended action (02 §2). Report 02 proposes keeping it and deleting the Outcomes and SPOKES lists. The Stage 4 handbook is the Stage 2 card folder. *Change:* make the queue item deletion only, and make the cards the handbook. Defer "Staff Sage runs reports", because the exports keep that promise.

**F10. Should fix. Stage 6.** Report 17 says posting density is unknown and staff leads may be the whole supply (R2). It also says software alone moves employment little. Even so, Stage 6 builds a four-table merge (a data migration, 05 D6), O\*NET matching, the Interest Profiler and drive time. *Change:* switch on the Match & Connect core for one class, turn on USAJOBS, and delete Talroo and the ATS list. Defer the merge and local matching until postings outgrow a person's scan, with the count set in D11.

**F11. Should fix. Stage 4, attendance.** Five tables come before anyone has seen the LACES or DFA-TS-12 columns, which are not public (19, F6). *Change:* if D5 says yes, add one `AttendanceEntry` table (student, date, minutes, activity, confirmed by) and generate the timesheet as an export. Add more tables when the templates arrive.

**F12. Consider. Stage 2.** The combined extractor (03 P3: 900 to 1,200 lines, medium risk) answers "up to 13 calls". That is a new student's check-in with retries; a typical turn makes 3 (03). *Change:* defer it until the Stage 0a load test shows extractors slowing replies. Keep the prompt-budget and parity test in PR CI; drop the replay.

**F13. Consider. Stages 2 and 3.** The `show_my_data` cards and the Today chips read as two builds. *Change:* name one card catalog for both.

**F14. Consider. Reuse table.** "Adopt" Open Badges 3.0 is in no stage, and report 12 found no TypeScript issuer, so adopting it means building one. The Trial rows serve no promise due before launch. *Change:* make Open Badges a Trial, and schedule it and the other Trials after launch.

**F15. Consider. Size.** Code is counted twice. Report 03's 3,323 lines include 05 C7's 967 moved OpenRouter lines. Reports 04 and 05 D8 measure the same retrieval code, and the registry appears in 02 and in 05 D2. No stage has a time estimate, though R7 says Britt's time is the limit. *Change:* keep one ledger by file path, and estimate weeks per stage.

**F16. Should fix. Citations.** I checked 16 claims.
- **Supported** (report and figures):
  - 07: 15 rows, R10 alone measured
  - 03: 53%, 9 unoffered tools
  - 04: 67 documents and 254 passages
  - 16: 9 ms and 61 ms
  - 01: 22 routes, 8 regions, two null login URLs
  - 02: 29 surfaces, 6 files, four placement definitions
  - 05: 4,002 lines
  - 06: 964, 357, 51, 4 of 15
  - 08: 70.6 s and 79.7 s
  - 17: NLx pause, hedged as likely
  - 18: $30 a quarter
- **Overstated:** the 62.2% "was run on a smaller Gemma 4". Report 15 says "probably".
- **Context omitted:** the typical 3 calls, and 15's R2 warning that cache eviction with 5 students can erase the prefill gain.
- **Misapplied:** Stage 1's routes and tables (F3).
- **Not in the evidence:** R7's "two primary milestones".
- **Decided silently:** Stage 3 sets a grade-8 ceiling, while `CLAUDE.md` says 6th grade and MEMORY lists 6 against 8 as an open owner call.

*Change:* reword these, and list the reading-level ceiling as a decision.

## The single change that saves the most

Draw a launch line. Before launch: measure (Stage 0a), delete (Stage 1 and the deletion halves of Stages 4 and 5), fix contradictions (privacy, records, prompt order), and build only the Today screen, the course launcher and memory controls. Replacements of working parts wait on an after-launch list until a measured need pulls one forward:

- Better Auth
- pg-boss
- the policy table
- the `Posting` merge
- O\*NET matching
- the combined extractor
- the extra attendance tables
- the appliance
- every Trial row

Every promise still has a path:

- **Learning:** the launcher, plus the D8 decision.
- **Goals:** the existing pages, simplified.
- **Courses:** the launcher, with the two missing URLs filled in.
- **Sage:** the reordered prompt and the five-tool cut.
- **Jobs:** staff leads plus USAJOBS.
- **Privacy:** the Stage 1 fixes, TOTP for staff, and export through the offboard route.
- **Instructors:** the existing queue.
- **Policies:** the cards.
- **Results:** one state outcome file and the fixed exports.
