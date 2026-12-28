# VisionQuest redesign plan

- **Date**: 2026-12-18
- **Status** — Revision 2 remains a proposal. Britt parked VisionQuest on December 18. [Maintenance resumed separately](../PRODUCT_DECISIONS.md#2026-12-28--existing-work-and-the-redesign) and the redesign remains on hold.
- **Reading the evidence** — The reports describe the December 18 checkout. Reports 20–22 critique the first draft. Check the current code before acting on a finding. For example, [#348](https://github.com/doclegg05/VisionQuest/pull/348) already brought the memory file below its size limit.
- **Evidence**: 19 research reports and 3 adversarial reviews in `docs/research/2026-12-18-redesign/` (01 to 10 read the repo, 11 to 19 read outside sources, 20 to 22 review the first draft). Each claim names its report. "Estimate" marks numbers nobody measured.
- **Finish line for this document**: Britt's answers below are recorded in `docs/PRODUCT_DECISIONS.md` (and `docs/PRODUCT_GUIDE.md` updated for D1), and the remaining "decide before Stage 0" items are answered when VisionQuest is unparked.

## The plan in one paragraph

Keep every promise VisionQuest makes. Build it for SPOKES first, Britt's own class, in a way that lets West Virginia adult education and similar programs adopt it later. Rebuild around fewer, sturdier parts, in an order that spends effort only where measurement says it is needed. First measure the model students actually get and the production search path. Then delete what is dead and fix the behaviours that contradict Britt's decisions. Then shrink Sage so its prompt fits its model and each turn offers at most five tools, and move its knowledge to reviewed Markdown cards with a small keyword index. Real SPOKES students then choose between two versions of a short "Today" home screen in field tests. On that screen the next step is a button computed by rules, and Sage presents the secondary data on request. Staff keep the one queue that already exists, lose the duplicates, and get one record page and a reports page of checked exports. Larger replacements (auth, job queue, policy table, job matching, appliances) wait on a list after the pilot until a measured need pulls one forward (20).

## Britt's answers, 2026-12-18

1. **D1, scope: answered.** SPOKES first, because it is Britt's class. Other classrooms, such as West Virginia adult education or an adjacent program, should be able to adopt VisionQuest later. Consequence: program name, branding, forms, policies, checklists and report definitions move into a per-program profile instead of code, but only SPOKES is built and tested for the pilot. `PRODUCT_GUIDE.md` was updated on 2026-12-18 to say SPOKES first, adoptable by others. Adult education adoption raises the value of hours tracking and LACES-compatible exports (D5, D13; reports 10, 11).
2. **D2, user testing: answered.** Tests with real SPOKES students are approved, under the ethics conditions in Stage 0b (21).
3. **D3, home screen: answered.** Real-world tests decide the home screen.
4. **D4, instructor access to student chats: open.** Britt is weighing a summary view like school.ai's instead of verbatim transcripts. Options are below.
5. **D16, Sage's model: open.** Britt is unsure which model fits. Stage 0a measures candidates and the numbers decide.
6. **D21, priorities: answered.** Nothing pauses; VisionQuest itself is parked.

## What the research found

1. **Little real-user evidence.** At least nine product-level redesigns in 2026 (report 07 lists 15 rows), and only one cites a measured user-side number. None of the five 90-day outcome measures was fully measured (07).
2. **Nobody has measured the production model.** The 62.2% tool-selection score was probably run on a smaller Gemma 4, not `gemma4:12b` (15). The gating CI evals run Gemini Flash Lite with the full prompt and 33 tools; production runs gemma4:12b with the compact prompt and 20 tools (03, 06).
3. **Sage's prompt does not fit its model.** 53% of the compact prompt describes tools, 9 not offered in production; at 8,192 tokens about 1,500 are left for history, knowledge and memory. It works only because the relay raises the context to 16,384 (03).
4. **Students wait too long.** Cold first replies measured 70.6 s and 79.7 s against a 45 s chat timeout; warm replies started in 4.2 s. One Mac serves everyone, one reply at a time, and nobody has tested five students at once (08).
5. **Each turn likely re-reads the conversation.** Per-turn blocks sit before the history and Ollama reuses only a common prefix. Moving them after the history is estimated to cut prefill to 4 to 5 s, though cache eviction with five students can erase the gain (15, 16; estimate).
6. **A typical turn makes about 3 model calls; a new student's check-in with retries can reach 13.** No eval covers the background extractors (03, 20).
7. **Production most likely runs keyword search only**, because the relay does not pass embedding calls. That path reads titles and the first 500 characters of each note, and no score measures it. The vector stack (about 3,650 app lines, 3,650 test lines, 4,100 script lines, 10 migrations, a Python bridge) probably adds nothing today. The corpus is 67 documents and 254 passages (04).
8. **A card folder with an in-process index answers the knowledge need.** Node 24's built-in SQLite FTS5 indexed 300 passages in 9 ms and MiniSearch in 61 ms. The gap is vocabulary, fixed by listing the ways students ask on each card (16).
9. **The student home is crowded and nothing teaches.** About 30 data items in 8 regions, two "what next" engines, 22 routes, 9 upload points, no messaging to an instructor, a course list where two vendors have no link, and a Sage prompt that forbids homework help (01).
10. **Sage should carry secondary data, not navigation.** Usability studies find people prefer buttons and search for finding things and often never notice chat. Low-literacy results are mixed: one study had 5 of 14 succeed with a chat agent against 0 of 8 with search, while others favour pictures plus buttons. Numbers and the next step must come from the database (18, 22).
11. **Staff reporting is wide and unreliable.** 29 report surfaces, 6 real files, four definitions of placement, three retention cadences, a grant trend chart that never drew and a GED count that is always 0. One queue already exists, with four duplicate attention lists beside it (02, 20).
12. **Administrators run on hours, and VisionQuest records none.** TANF counts only documented hours an instructor confirms; LACES takes CSV imports whose templates exist only inside LACES (10, 11, 19).
13. **Dead and dark code is large, but "safe now" is narrower than the totals.** Report 05's safe-now list (C1 to C9) covers 5 models and 17 routes, deleting about 1,900 app lines and moving about 5,000. The 24 uncalled routes include the only offboarding export route, which data rights need (05, 20, 21).
14. **The quality system is as big as the app**, and its safety gates (crisis, RLS, log PII, accessibility, reading level, secret scan) are strong (06).
15. **Privacy rests on configuration.** Local-only is set in `render.yaml` while code defaults allow cloud. Three behaviours contradict owner decisions: instructors can read whole chats, coordinators can download full intake packets, and the summariser records "emotional state". Students cannot export data, delete an account, or control memory. Staff MFA is optional and a shared admin key can promote staff (09).
16. **Most suitable jobs are in no usable API.** CareerOneStop/NLx has paused data requests until 2027 (likely). Software-only search shows no effect for TANF adults; staff-placed and sector-linked jobs have better evidence (17).
17. **Records disagree.** The funder cost analysis claims "on-premises" data and "cloud AI is not an option", both false; the home screen has four recorded positions; MEMORY.md is four times its size cap (07, 08).

## Principles

1. Measure, then build. Each stage ends at a finish line that cannot be met by moving code or rewriting the test.
2. Numbers, deadlines and the next step come from the database and rules. Sage explains, drafts, quizzes and answers; it never retypes a number.
3. One of everything: one next-step engine, one progress picture, one attention queue, one card catalog, one handbook, one authorization layer.
4. Replace a working part only when a measurement or a promise requires it. Everything else waits on the after-pilot list.
5. Student data stays in Postgres under row-level security. Nothing from a real student is committed to the repo, which is public.
6. Safety gates never weaken. A floor moves into a plain test, by name, before any benchmark that held it is deleted.
7. SPOKES first; nothing SPOKES-specific is written into code, so another program can adopt VisionQuest by adding a profile.

## Gates that hold across all stages

- **Real-student-data gate.** No real student data enters VisionQuest until: staff MFA is required and the shared admin key is retired; the model host's security is written down (disk encryption, Ollama log retention, who can log in, physical access); D4 and the two other contradictions are resolved; retention periods are set; the AI notice and a crisis protocol are published; and counsel has answered the FERPA, W. Va. Code 9-9-20 and TANF/SNAP confidentiality questions (21). User tests use fake data and do not need this gate.
- **No real student words in git.** Knowledge cards, eval fixtures, recorded replies, labelled extraction sets and test results use synthetic text only, enforced by a lint (21).
- **Sage changes need a model result before merge.** Any PR that changes Sage carries an eval result from `gemma4:12b` (or the chosen model) run on the Mac. The current cloud gate stays until the Mac gate has run green for several nights. The Mac is never a CI runner for the public repo (15, 21).
- **Crisis path tests.** Crisis fixtures at 100%; the 988 block on timeout, cold start and error; guardrails present in the compact prompt; only the student's own text is scanned and saved (21).
- **Staff reads are audited.** Every rebuilt staff surface that shows a student writes a staff-read audit row (security rules; 21).

## Target shape at the pilot

### Program profile (new, from D1)
One record per program: name, logo and colours, course vendor list, forms and checklists, the handbook folder, report definitions, and which features are on. SPOKES is the only profile built for the pilot. Code stops naming SPOKES outside that profile, so a West Virginia adult education class or a similar program can be added later as a second profile. No multi-program administration screens are built before that second program exists.

### Students
- **Today screen**, fitting a 375 x 667 phone without scrolling for the top part: one next step from `student-next-step.ts` (no model call), up to three time-bound items (forms due and unread instructor messages count here), one progress picture, and a Sage box with 3 fixed chips. At most 12 tap targets above the fold (22; estimate from the plan's parts, not rendered).
- **What moves behind Sage**: secondary data reached by chips and "show me my..." questions, each answered with a card from one card catalog: hours and attendance, goal history, certifications progress, past appointments, documents on file, saved jobs. Every moved item also keeps a plain link in its destination (22).
- **Five destinations plus "My stuff"** (labelled with text, not only an icon). Resources, forms and files merge into Documents (01, 22).
- **Learn**: one list of courses, still one sign-in per vendor. Fix the two missing links, show links teachers add, give a per-course login reminder (never a password), and send proof-of-progress uploads to the staff queue for confirmation. Sage offers "explain this" and "quiz me on this" for program cards by default; broader tutoring waits on D8 (12, 22).
- **Goals**: three levels (Big Vision, month, week), four statuses, the Add field at the top, a "when and where will I do it" field on weekly goals, and a Sage-proposed goal usable at once while marked "waiting for your instructor" if D10 allows (22).
- **Reach a person (required)**: a one-tap message to an instructor or a booking (D9 picks which). Each message becomes a queue row, crisis detection scans it, it works when Sage is down, and the student chooses whether to attach the Sage exchange (22).
- **Waiting on Sage**: a status line, a Stop button, and "I'll put the answer here" after 10 s (22).
- **Control**: delete or turn off memory; deleting a chat deletes the memories and mood entries drawn from it; export my data through the existing offboarding export (09, 20, 21).
- **Read-aloud** with on-device voices only. Browser dictation stays off, because Chrome's default sends audio off the device (15, 22).

### Sage
- Prompt order: static part first, then history, then per-turn blocks in the last user message. Guardrails restored in the compact tier. `SAGE_PROMPT_REVISION` bump and full evals (03, 15).
- At most 5 tools per turn, chosen by stage with rules. Knowledge is not a tool: the app picks the card and places it in the prompt (15, 16).
- `show_my_data(kind)` returns cards from the one catalog the Today chips also use. It takes no student-id argument; the session decides whose data it reads (20, 21).
- Crisis detection before the model stays the only blocking step. A guard model may only flag for staff, as a trial after the pilot (15).
- Local-only becomes the code default before any cloud code is removed (09, 21).
- The model is chosen by the Stage 0a comparison (D16).

### Knowledge and handbook
- `catalog/` becomes the card folder: reviewed Markdown with frontmatter (`audience`, `reviewed`, `questions`, `aliases`), with synthetic student phrasings. Index with Node's built-in SQLite FTS5 or MiniSearch; abstain below a threshold (16).
- The same folder is the program handbook that staff screens read, delivered once (20).
- Britt and developers edit in Obsidian or GitHub's web editor; CI validates each card. Where staff-only cards live (public repo or a private home) is D23 (16, 21).
- Memory stays in Postgres under RLS with full-text recall. pgvector, embeddings and the Python bridge go once the memory eval passes (16).

### Staff
- Keep the existing one queue; delete the four duplicate attention lists. New confirmations (proof uploads, goals, messages, attendance if in scope) arrive as queue rows with batch confirm (02, 20, 22).
- One student record page. Any AI summary is collapsed, labelled, dated, linked to sources and never the case record, subject to D4 (18).
- Reports page with fixed exports and one definition per measure (D12, D13). Exports suppress small cells in the report library, including a second cell, neutralise spreadsheet formulas and log each disclosure (19, 21).
- Peer administrators' needs, as the program profile allows: post-tests due, whether a student returned after outreach, and an IT approval packet (privacy notice, accessibility report, AI disclosure, data flow) (10, 11, 22).

### Jobs at the pilot
Switch on the Match & Connect brokering core for the pilot class, with staff-entered leads as the main source and USAJOBS as a thin second layer. Replace the tech-company employer list with West Virginia employers whose terms were checked. Drop Talroo and the guessed DoHS export columns. Outbound requests carry only class-level place, radius and keywords, never anything about a student (17, 20, 21).

### Hosting at the pilot
Hosted app plus the relay Mac, unless Stage 0a's five-student test shows the Mac cannot meet the latency target; then D6 decides between a stronger shared host and one box per classroom (08, 13).

## Stages

Sizes: S is days, M is one to three weeks, L is longer, all estimates for agent-built work with Britt reviewing. No calendar applies while VisionQuest is parked.

### Stage 0a: Measure (no app changes), size S
- Freeze the current eval cases, then run the gating, red-team and agent evals on `gemma4:12b` with the compact prompt and production tools, and on two candidates: a Qwen3 model of similar size and one larger model for stronger hardware. Score tool selection, red-team behaviour, reading level and latency (D16). These need a Terminal-panel run on the Mac.
- Time first-token latency cold and warm, with one and with five simultaneous simulated students.
- Score the production keyword search path on the knowledge harness; that is the baseline, not the hybrid scores (04, 20).
- Read-only checks on the hosted build: relay context, whether embeddings are on, row counts for every table proposed for deletion.
- **Finish line**: one results note with these numbers, written to the repo with no student data.

### Stage 0b: Field tests for the home screen, size M, gates Stage 3 only
- **Round 0** (one day): hallway test of the existing dashboard and `/chat` on demo data with adults from outside the program, to set a baseline and debug tasks (18, 21).
- **Round 1**: two versions of Today, one where secondary data is reached through Sage chips and one with visible links, using demo data. Five SPOKES students (including weaker readers and low-end Android users) and three to four instructors. Tasks J1 to J8, including two Sage tasks, secondary data, a form and a learning task. Sage delays use the Stage 0a measurements (22).
- **Decision rule, written before testing**: most unaided task successes wins; ties go to teach-back accuracy, then stated preference (22).
- **Round 2**: retest the winner.
- **Ethics**: the program sponsor's permission; recruiting and facilitation by someone other than the students' instructors; verbal consent read aloud, also offered in Spanish; no screen, face or voice recording; demo data only; a debrief after the planted wrong answer; a 988 card and a written step if a student discloses something real. No payment until DoHS confirms the amount and card type; the SNAP exclusion is narrow and TANF treatment in West Virginia is unknown (18, 21).
- **Finish line**: the Round 1 result recorded as a decision row, and Round 2 passed.

### Stage 1: Delete and fix contradictions, size M
- Exactly report 05's safe-now list C1 to C9; GrantKpiSnapshot waits on its owner decision. Keep `/api/admin/students/[id]/offboard` as the student export (05, 20).
- Make local-only the code default first; then remove cloud-only paths that cannot run (09, 21).
- Fix the three contradictions as D4 and D22 decide: transcript surfaces, coordinator intake-packet download, and the "emotional state" instruction (09, 21).
- Require staff TOTP MFA (it already exists) and retire admin-key promotion (09, 20).
- Move named safety floors into plain tests, then archive benchmark suites for switched-off features (06).
- CI: reject skip phrases in commit messages; check migration order (06).
- Correct the funder cost analysis (Britt's wording), the chat-first rule, the per-classroom status and `DEPLOY.md`. Continue to check the memory limit with `npm run memory:validate`.
- **Finish line**: CI green; at least 1,800 app lines deleted, not moved; each moved safety floor present by name in a plain test; RLS tests at 308 or more and permission-agreement tests at 295 or more; offboarding export test passes.

### Stage 2: Sage core and knowledge, size M to L
- Prompt reorder, guardrails, stage tool sets, `show_my_data` and the card catalog, local-only default confirmed.
- Card folder with synthetic phrasings and the in-process index; memory recall on full-text search; then remove pgvector and the embedding stack.
- The Mac eval gate and the PR config-parity test.
- **Finish line**, measured on the frozen eval cases: tool selection at 75% or more on the chosen model; red-team with no hard failures; crisis fixtures at 100%; no cold first token over 45 s; five simulated students each get a first word within 10 s at the 90th percentile after warm-up; the knowledge harness at or above the Stage 0a production baseline with the vector stack removed.

### Stage 3: Student experience, size L, after Stage 0b
- Today screen as Round 1 chose, five destinations, Documents, Learn launcher with proof uploads and explain/quiz, goals, required instructor contact, waiting states, memory controls, read-aloud.
- Program profile for branding, vendors and forms.
- Component base: React Aria Components with shadcn/ui copy-in code; next-intl only if D17 brings Spanish in.
- Reading-level and touch-target gates extended to every student route (ceiling per D24).
- **Finish line**: Round 2 passed; every student route passes the reading-level and 44 px gates.

### Stage 4: Staff and reporting, size M
- Delete the duplicate attention lists; add queue rows for new confirmations with batch confirm; one student record page; reports page.
- One definition each for placement, retention and suppression, written as tests (D12).
- If D5 brings attendance in: one append-only `AttendanceEntry` table from its first migration, no location check-in, instructor confirmation required; the timesheet is an export, not a table. Wait for the state's templates before LACES exports (19, 20, 21).
- Grant-target ownership fixed in RLS (D14).
- **Finish line**: each export reproduces a hand-computed answer on the seeded cohort; one attention list remains; a timed instructor session clears a class of 15's weekly confirmations in the time the product guide targets; no screen shows an edit control its user cannot save.

### Stage 5: Platform, deletions only, size S to M
- Delete the route registry and the unused RBAC code, leaving RLS plus inline checks.
- Every cron route reports failures to Sentry.
- Purge job once D15 sets durations; timesheets are spared until the state sets their retention.
- **Finish line**: every access rule on the permissions page has a test; a forced cron failure produces an alert; a test proves the purge deletes only what the policy names.

### After the pilot, only when a measurement pulls one forward
Better Auth (with hard criteria: MFA on every staff path including OAuth, domain allowlists, no account from SSO without an invite, working revocation); pg-boss; a typed policy table; the `Posting` merge; O*NET matching, the Interest Profiler and drive time; the combined extractor; full attendance tables; Microsoft sign-in; Spanish Sage (after `crisis-es` reaches gate and a native-speaker review); guard-model flagging; whisper.cpp voice input on the box; Open Badges 3.0; Kolibri; Decap CMS for staff editing; the per-site appliance (with disk encryption and an escrowed key, install-time secrets, encrypted backups, a stolen-box procedure, LAN TLS, RLS roles in the bundled Postgres and a named person who patches) (13, 15, 17, 19, 20, 21).

## Reuse instead of building

| Verdict | Item | Use | Report |
|---|---|---|---|
| Adopt at pilot | React Aria Components (Apache-2.0), shadcn/ui (MIT) | Component base | 18 |
| Adopt at pilot | Node SQLite FTS5 or MiniSearch (MIT) | Knowledge index | 16 |
| Adopt at pilot | csv-stringify | Exports | 19 |
| Adopt (dev only) | next-devtools-mcp, playwright-mcp, chrome-devtools-mcp, Context7, supabase/agent-skills | Agent tooling | 14 |
| If Spanish | next-intl (MIT) | Translation | 18 |
| After pilot | Better Auth, pg-boss, O*NET 31.1, Interest Profiler, BLS OEWS, Valhalla or OSRM, Open Badges 3.0, Kolibri, Decap CMS, whisper.cpp, Qwen3Guard or Llama Guard (flag only), promptfoo | As needed | 12, 15, 16, 17, 19 |
| Avoid | Mastra, LangGraph.js, OpenAI Agents SDK; json-render and A2UI for students | Agent frameworks, model-built layouts | 15 |
| Avoid | PageIndex, agentic grep retrieval, EmbeddingGemma for now | Retrieval | 16 |
| Avoid | Talroo; Adzuna without a licence; CareerOneStop Skills Matcher (sends answers out) | Jobs | 17, 21 |
| Avoid | Documenso, DocuSeal, Formbricks, OpenResume (AGPL, pending D18); SheetJS from npm; ExcelJS | Forms, signing, spreadsheets | 17, 19 |
| Avoid | Oso, Cerbos, OpenFGA; PocketBase, Directus, NocoDB; a full LMS | Platform | 12, 14, 19 |
| Avoid | Guard models as blockers; Piper (GPL) inside an appliance; browser dictation | Safety, voice | 15, 21 |

## Size

App code is about 195,000 lines. Before the pilot, the identified deletions are: about 1,900 lines from the safe-now list plus about 5,000 moved out of `src/` (05); the vector retrieval code, about 3,650 (04); dead Sage code (03); the duplicate attention lists and the registry (02, 05); and benchmark and script archives of 34,000 to 44,000 lines outside the app (06). Several reports count the same files, so the sum is not reliable. Keep one ledger by file path and measure after each stage (20).

## Risks

1. **R1, another redesign without evidence.** Mitigation: Stage 0b's written decision rule.
2. **R2, the model is weaker than assumed.** Mitigation: Stage 0a compares models; rules and cards carry more of the load if scores are low.
3. **R3, a safety gate lost in deletion.** Mitigation: named floors and test-count minimums in Stage 1's finish line.
4. **R4, the prompt reorder changes behaviour or cache gains vanish under five students.** Mitigation: frozen evals and the five-student latency target.
5. **R5, real student data or words leak.** Mitigation: the real-student-data gate and the no-real-words lint.
6. **R6, one personal Mac is the single point of failure** with no documented security (09). Mitigation: written setup before the gate opens; D6 after Stage 0a.
7. **R7, the instructor queue overloads.** Mitigation: batch confirm and the timed session in Stage 4.
8. **R8, outside answers arrive late** (state templates, NLx, DoHS); they gate parts of Stage 4 and the after-pilot list only.

## Decisions still open

### Decide before Stage 0 (when unparked)
1. **D4, instructor access to chats.** Covers every surface built from transcripts: archive download, AI Review, insights, summaries, failed-extraction text and any staff AI summary. Options: (a) summaries only, which matches the 2026-07-20 rule most closely, with the "emotional state" instruction removed; (b) summaries plus quoted excerpts only when crisis detection fires; (c) full transcripts, which reverses the 2026-07-20 rule and needs a student notice.
2. **D22, two more contradictions.** Remove the coordinator intake-packet download (R10) and the summariser's "emotional state" instruction (D-J)?
3. **D16, models to compare.** Approve `gemma4:12b`, a similar-size Qwen3 and one larger model for the Stage 0a comparison.
4. **D8, tutoring.** Approve "explain this card" and "quiz me on this card" as the default, and say whether Sage helps with vendor course work.
5. **D17, Spanish.** In the pilot or after? If in, Spanish consent and cards are needed, and Spanish Sage waits for `crisis-es` to reach gate.
6. **D25, counsel.** Who answers the FERPA, W. Va. Code 9-9-20 and TANF/SNAP confidentiality questions before real data.

### Decide before the stage that needs it
7. **D5, attendance and hours** in the pilot (reverses "not now" of 2026-12-01).
8. **D6, hosting** after the Stage 0a load test.
9. **D7, knowledge**: Markdown cards and an in-process index replace RAG; drop pgvector; answer only from reviewed cards.
10. **D9, instructor contact**: messaging or booking (contact itself is required).
11. **D10, goal lock**: let a Sage-proposed goal be used before an instructor confirms it.
12. **D11, jobs**: who enters leads; ask CareerOneStop whether the pause covers the Jobs API; which West Virginia employers to read; ask DoHS which wage subsidies are open.
13. **D12, definitions**: placement, retention schedule, small-cell threshold (5 or 10).
14. **D13, exports**: which ones at the pilot, and the request to the state for LACES templates and the timesheet.
15. **D14, grant targets**: coordinators (R3) or admins (today's RLS).
16. **D15, data rights**: retention durations, memory off switch, AI consent, a way to use VisionQuest without Sage, and how often to disclose that Sage is an AI.
17. **D18, license**: Apache-2.0 core, ruling out AGPL components.
18. **D19, sign-in**: staff single sign-on and Microsoft sign-in after the pilot; how students sign in on shared phones.
19. **D20, tooling**: an approved publisher list for skills and plugins.
20. **D23, staff-only cards**: public repo or a private home.
21. **D24, reading level**: target grade 6 and gate at 8, or gate at 6.
22. **D26, host security owner**: who keeps the model Mac's setup and, later, patches any appliances.

## Not verified

The hosted build's live settings, row counts and relay state; Sage latency on the production Mac today; the production keyword path's scores; LACES column names and the current state timesheet; whether the NLx pause covers the Jobs API; TANF treatment of test compensation in West Virginia; the 375 px layout budget (estimated, not rendered); every number marked as an estimate. Stage 0a and the outside requests settle these.
