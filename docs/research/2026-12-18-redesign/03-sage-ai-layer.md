# 03. Sage and the AI layer: audit for the redesign

Research only, 2026-12-18, against the worktree at `94e2bb75`. Static analysis, plus one method exception noted under Method.

## Summary

1. A student chat turn runs through one 1,064-line route (`src/app/api/chat/send/route.ts`). It makes 1 to 8 model calls for the reply, then up to 4 more extractor calls per turn, before retries.
2. On the compact tier production uses, the agent tools addendum (7,306 chars) is 53% of the bare system prompt. It describes 9 tools that production's `readonly` mode does not offer, and it leaves out 7 tools that are offered (F1).
3. The bare compact student prompt is 13.6K to 14.8K chars (about 3,400 to 3,700 tokens, chars/4). The 20 read-only tool schemas add about 2,330 tokens. At an 8,192-token context, about 1,400 to 1,650 tokens remain for history, retrieval, memory and goals, against a 3,000-token history budget. The prompt fits only because the Mac relay path raises `num_ctx` to 16,384 (F2).
4. There are 39 tools in 3,037 lines of tool definitions. A student coach needs about 8 (F7, proposal P2).
5. CI's gating evals use a cloud model with the full prompt tier and 33 tools. Production runs gemma4:12b with the compact tier and 20 tools. No gate measures the configuration students get (F3).
6. About 2,356 lines of cloud-only code cannot run while `AI_LOCAL_ONLY=true`, and 967 lines of OpenRouter code serve evals only (F5).
7. Several Sage features never reach production: the situational snapshot and proactivity (full tier only), the `careerThreadContext` block (computed, then dropped), the `campaign/` folder (no importer), and the autopilot briefing (flag off by default) (F4).
8. The safety layer to keep is small and well separated: deterministic crisis detection before any model call, a 988 safety net after it, grounding-marker sanitizing, HMAC confirm cards, and human confirmation of goals (section 8).
9. Ranked proposals (section 10). An 8K-fit prompt and tools by stage come first, because they are cheap and change what students get. One structured extractor call comes next. Moving the provider and agent loop to an SDK comes last, because the seams are clean but the payoff is mostly lines, not behavior.

## Method

- Line counts are `wc -l` on the named file. "Lines" for a tool means the line span of its object literal.
- The tool inventory came from parsing each tool file with the TypeScript compiler API (`typescript` from the main checkout's `node_modules`, since this worktree has none). The script read `name`, `roles`, `tier`, `requiresAttachment`, slash-command flag and the JSON schema. Schema size is `JSON.stringify(parameters).length`.
- Prompt sizes came from importing the pure prompt-building modules (`system-prompts.ts`, `personality.ts`, `knowledge-base.ts`, `platform-map.ts`) under Node 24 type stripping, with a resolve hook that maps `@/` to `src/`. This runs prompt-assembly functions only. It touches no database, network, build or test suite. Modules that import Prisma were not loaded.
- Tokens are chars/4 throughout. That is an estimate. Gemma's tokenizer was not run, and JSON schemas probably tokenize worse than prose (inference).
- Importer counts are `grep -rl` for the module path outside the module's own folder and its tests.
- Claims taken from `.claude/MEMORY.md` or `docs/` are marked "(docs)".

## 1. One student chat turn, end to end

| Step | Where | Lines | Model call? |
|---|---|---|---|
| Registry wrapper, body parse | `route.ts:99` | | no |
| Crisis scan on the student message, before anything else | `route.ts:113-118`, `chat/crisis-scan.ts` (106) | | no |
| Retry detection, crisis signal, 988 block choice | `route.ts:129-130` | | no |
| Three no-model exits: direct form answer (agent off), `present_form` by direct match (agent on), small talk | `route.ts:175-203`, `:207-253`, `:255-281` | | no |
| Provider resolution (sensitivity `student_record`), audit "routed" | `route.ts:288`, `ai/provider.ts` (368) | | no |
| Hourly, daily and demo rate limits; token quota (cloud only) | `route.ts:378-446`, `rate-limit.ts` (340), `chat-limits.ts` (83) | | no |
| Conversation get/create, stage choice, form commitment, save user message | `route.ts:467-487`, `chat/conversation.ts` (405), `sage/stage.ts` (87), `form-commitment.ts` (89) | | no |
| Context assembly: student bundle, history trim, retrieval, memory, attachments | `route.ts:604`, `chat/turn-context.ts` (330), `chat/context.ts` (413), `context-bundle.ts` (548) | | 0 to 2 embeddings, none in local-only mode |
| Fast paths: form commitment, slash command | `route.ts` | | no |
| Agent loop or plain stream | `route.ts:782`, `agent/loop.ts` (222), `agent/executor.ts` (282) | | 1 to 8 (maxHops 8, `loop.ts:81`) |
| Crisis safety net on the reply | `route.ts:857-863`, `crisis-safety-net.ts` (68) | | no |
| Rate-limit refund when a confirm card was proposed | `route.ts:872-876` | | no |
| Save reply (with memory intent), audit "completed" | `route.ts:887` | | no |
| Summary update, fire and forget | `route.ts:911`, `conversation.ts:294` | | 1 once 10 new messages exist |
| XP award (10) | `route.ts`, `progression/events.ts` (133) | | no |
| Post-response extractors, fire and forget | `route.ts:930`, `chat/post-response.ts` (752) | | 0 to 4, see section 4 |
| Error path: save cut-off reply plus the 988 block | `route.ts:965-1052` | | no |

The turn has one strength worth keeping: every safety step is deterministic and sits outside the model call. Its weakness is that the route mixes transport (SSE, refunds, heartbeats), policy (rate limits, crisis), prompt building and side effects (XP, extractors) in one file.

## 2. The system prompt

### Tiers

`getPromptTier` (`src/lib/ai/provider.ts:366-367`) returns `compact` for Ollama and `full` for cloud. Production is local-only (`render.yaml`: `AI_LOCAL_ONLY "true"`), so students always get `compact`.

### Blocks and sizes (spokes program, student name only, `readonly` agent mode)

| Block | Full chars | Compact chars | Source |
|---|---|---|---|
| Personality | 3,786 (`BASE_PERSONALITY`) | 2,377 (`COMPACT_PERSONALITY`) | `personality.ts` (83 lines) |
| Guardrails | 3,493 | not included | `personality.ts` |
| Program addendum (spokes) | 395 | 395 | `system-prompts.ts` |
| Platform map, student | 7,550 | 641 | `platform-map.ts` |
| Program knowledge | 6,826 (`SPOKES_KNOWLEDGE`) | 875 | `knowledge-base.ts` |
| Stage prompt, `general` | 571 | 571 | `system-prompts.ts` |
| Agent tools addendum | 7,306 | 7,306 | `system-prompts.ts:889-891` |
| RAG grounding instruction | 1,034 | 1,034 | `system-prompts.ts` |
| Private-instructions boundary | 509 | 509 | `system-prompts.ts` |

Measured totals for the bare prompt:

| Tier | Student stages | Discovery | Teacher |
|---|---|---|---|
| Full | 25.2K to 27.3K chars (about 6,300 to 6,830 tokens) | 31,401 (7,850) | 16,620 (4,155) |
| Compact | 13,638 to 14,834 (about 3,410 to 3,709) | 14,206 (3,552), plus 2,543 for career clusters | 4,135 (1,034) |

Compact `general` adds up to the measured 13,824 chars: 2,377 + 395 + 641 + 875 + about 621 (stage plus name line) + 7,306 + 1,034 + 509 + about 56 separators. With agent mode off, the same prompt is 6,511 chars. The tools addendum alone is therefore 7,313 chars, about 1,828 tokens, or 53% of the compact prompt.

Only 4 stages have compact variants (`COMPACT_STAGE_PROMPTS`: discovery 731, teacher 1,151, admin 361, coordinator and career_profile_review 409). The other student stages send their full stage text on compact too; checkin is the largest at 1,361 chars.

### Dynamic blocks added per turn (compact)

| Block | Cap or typical size | Basis |
|---|---|---|
| Prior summary | 1 summary, about 270 to 400 tokens | `turn-context.ts` (priorSummaryLimit 1); size inferred |
| Goals, platform status, coaching arc, self-metrics | about 100 to 600 tokens | inferred, depends on student data |
| Recent activity | at most about 280 tokens | `recent-activity.ts`; skipped on discovery |
| Relevant topic | 919 to 1,640 chars measured, at most about 410 tokens | `getRelevantContent(q,1)` |
| Document passages (RAG) | 2,000-char cap, 500 tokens | `turn-context.ts:203` |
| Form context | 189 to 283 chars measured, about 75 tokens | `getFormContext` |
| Memory profile | up to 6 memories of 500 chars, at most about 750 tokens | `memory/profile.ts` |
| Memory recall | 1,500-char budget, about 375 tokens | `memory/retrieve.ts` |
| History | 3,000-token budget | `COMPACT_HISTORY_TOKEN_BUDGET` |

Worst case for the dynamic blocks, excluding history, is about 2,800 tokens. Retrieval runs in parallel inside `appendRetrieval` and is skipped for trivial messages. Retrieval internals belong to another report; the chat path's cost is the 500 RAG tokens plus the topic and form blocks above.

### Checking the MEMORY note against 8,192 tokens

The MEMORY note (docs) says Sage's prompt is 7,000 to 7,500 tokens against an 8,192 context.

At 8,192 tokens, for a compact `readonly` student turn:

```
8,192
- 3,450 to 3,710   bare system prompt
- 2,330            20 tool schemas (9,313 chars / 4)
-   768            output reservation (DEFAULT_MAX_OUTPUT_TOKENS, ollama-provider.ts:527)
= 1,384 to 1,644   left for every dynamic block and all history
```

Dynamic blocks can take 2,800 and history 3,000, so a full turn overflows 8K. With `truncate: false` the overflow comes back as a 400, which the route turns into `AI_STREAM_FAILED` (docs, MEMORY Known Issues; the 400 handling is in `ollama-provider.ts`).

The relay path avoids this. `src/lib/ai/local-config.ts:93-111` sets `numCtxRaw` to `"16384"` when `VQ_MAC_RELAY_ENABLED` is on, with the comment "Compact Sage plus tool schemas already exceeds 8K before chat history". At 16,384, about 9,700 tokens remain for the dynamic blocks and history. The worst case of about 5,800 fits with about 3,900 spare before tool-hop results come back.

The MEMORY figure of 7,000 to 7,500 matches the bare prompt plus tool schemas plus a mid-range set of dynamic blocks (inference). It is not the bare prompt.

The repo cannot show production's `num_ctx`. `VQ_MAC_RELAY_ENABLED` is `sync: false` in `render.yaml`, so its value lives in the Render dashboard. `CLAUDE.md` says production uses the relay (docs). If the relay is ever off, the default is `DEFAULT_NUM_CTX = 8192` (`ollama-provider.ts:573`), and long turns fail.

## 3. Tool registry

`ALL_TOOLS` (`src/lib/sage/agent/tools.ts:944-963`) holds 39 tools. `getEnabledTools` (`tools.ts:971-978`) filters by role and agent mode. Tier `read` and `read_ai` tools are offered in `readonly`. Tier `mutate_reversible` and `mutate_consequential` tools are offered only in `full`.

| File:line | Tool | Roles | Tier | Confirm card | Lines | Schema chars |
|---|---|---|---|---|---|---|
| admin-tools:110 | get_system_status | admin | read | no | 40 | 270 |
| admin-tools:153 | set_system_config | admin | consequential | yes (`:190`) | 62 | 461 |
| assessment:140 | record_assessment_results | student | consequential | yes (`:202`) | 90 | 1,269 |
| career-grounding:86 | career_skills_match | all 5 | read | no | 90 | 582 |
| career-grounding:181 | career_occupation_profile | all 5 | read | no | 66 | 571 |
| career-grounding:252 | career_wages | all 5 | read | no | 73 | 456 |
| career-grounding:330 | career_training_programs | all 5 | read | no | 77 | 614 |
| career-grounding:412 | career_tools_technology | all 5 | read | no | 91 | 387 |
| career-tools:72 | propose_resume_edit | student | consequential | yes (`:151`, built directly) | 136 | 852 |
| career-tools:301 | analyze_job_match | student | read | no | 28 | 378 |
| career-tools:332 | lookup_saved_jobs | student | read | no | 76 | 391 |
| career-tools:411 | prepare_for_interview | student | read | no | 32 | 353 |
| career-tools:446 | generate_cover_letter | student | read | no | 34 | 420 |
| career-tools:483 | tailor_application | student | consequential | yes (`:506`) | 41 | 395 |
| connect:26 | propose_connection | student | consequential | yes (`:76`) | 88 | 453 |
| job-search:164 | search_jobs | student | read | no | 250 | 375 |
| job-search:509 | explain_job | student | read_ai | no | 236 | 453 |
| teacher-tools:71 | list_students_needing_attention | teacher, admin, coordinator | read | no | 45 | 544 |
| tools.ts:96 | present_form | all 5 | read | no | 83 | 392 |
| tools.ts:184 | search_forms | all 5 | read | no | 107 | 827 |
| tools.ts:296 | find_certification | all 5 | read | no | 78 | 486 |
| tools.ts:379 | lookup_cert_progress | student, teacher, admin | read | no | 78 | 486 |
| tools.ts:462 | review_portfolio | student, teacher, admin | read | no | 61 | 477 |
| tools.ts:528 | lookup_appointment | student, teacher, admin | read | no | 83 | 289 |
| tools.ts:616 | find_appointment_slots | student, teacher, admin | read | no | 69 | 421 |
| tools.ts:723 | open_resource | all 5 | read | no | 51 | 394 |
| tools.ts:779 | lookup_program_info | all 5 | read | no | 38 | 561 |
| tools.ts:822 | classify_attachment | student, teacher, admin | read, needs attachment | no | 107 | 833 |
| write-tools:188 | submit_form | student, teacher, admin | consequential, needs attachment | yes (`:228`) | 79 | 518 |
| write-tools:272 | file_document | student, teacher, admin | consequential, needs attachment | yes (`:318`) | 72 | 506 |
| write-tools:347 | update_goal_status | student, teacher, admin | consequential | yes (`:384`) | 55 | 386 |
| write-tools:405 | save_job | student | reversible | no | 47 | 233 |
| write-tools:465 | update_work_profile | student | reversible | no | 77 | 1,260 |
| write-tools:563 | add_portfolio_item | student | reversible | no | 56 | 744 |
| write-tools:622 | edit_portfolio_item | student | consequential | yes (`:671`) | 65 | 681 |
| write-tools:690 | delete_portfolio_item | student | consequential | yes (`:714`) | 40 | 342 |
| write-tools:733 | book_appointment | student | consequential | yes (`:776`) | 83 | 455 |
| write-tools:819 | mark_certification_complete | student | consequential | yes (`:867`) | 80 | 540 |
| write-tools:905 | update_application_status | student | reversible | no | 73 | 639 |

"All 5" means student, teacher, admin, coordinator and the fifth staff role the registry lists. Every one of the 12 consequential tools needs a confirm card. The four reversible tools do not.

### Tools offered per role

| Mode | Student | Teacher | Admin | Coordinator |
|---|---|---|---|---|
| readonly (production) | 20 tools, 9,313 chars (about 2,328 tokens); 21 and 10,146 with an attachment | 15, 7,487 | 16, 7,757 | 11, 5,814 |
| full | 33, 17,562 (about 4,391); 36 and 19,419 with an attachment | 16, 7,873 | 18, 8,604 | not measured |

### Overlap groups

| Group | Tools | Count |
|---|---|---|
| Forms | present_form, search_forms, submit_form | 3 |
| Certifications | find_certification, lookup_cert_progress, mark_certification_complete | 3 |
| Appointments | lookup_appointment, find_appointment_slots, book_appointment | 3 |
| Portfolio and resume | review_portfolio, add_portfolio_item, edit_portfolio_item, delete_portfolio_item, propose_resume_edit | 5 |
| Jobs | search_jobs, explain_job, analyze_job_match, lookup_saved_jobs, save_job, update_application_status, prepare_for_interview, generate_cover_letter, tailor_application | 9 |
| Career grounding | the five career_* tools | 5 |
| Files | classify_attachment, file_document, submit_form | 3 |

The five career grounding tools wrap CareerOneStop (`career-grounding-tools.ts:8-9`), which "degrades gracefully when COS_USER_ID / COS_API_TOKEN are absent". MEMORY (docs) says those credentials have never been set. If that is still true, 5 of the 20 production student tools, about 2,610 schema chars, call an API that cannot answer.

### The essential student-coach set (proposal)

1. `find_form`: merge present_form and search_forms.
2. `lookup_program_info`
3. `my_progress`: certifications, goals, portfolio and appointments read through one tool (see P5).
4. `find_appointment_slots`, with `book_appointment` behind a confirm card.
5. `update_goal_status` (confirm card).
6. `search_jobs`
7. `explain_job`
8. `add_portfolio_item`

That is 8 to 9 tools. The career grounding set returns when credentials exist. Cover letters, interview prep and tailoring can move to buttons on the job screen, which makes them screen features rather than chat tools.

## 4. Model calls per student message

| Call | When | Attempts | Source |
|---|---|---|---|
| Chat generation | every turn that reaches the model | 1 to 8 hops | `agent/loop.ts:81` |
| explain_job | when the model calls it | 1, plus 1 retry | `job-search-tools.ts:573`, `:608`, `:625` |
| tailor_application | full mode only, when called | 1 structured | `tailor-application.ts:327` |
| Goals extractor | every turn not in discovery | up to 3 | `goal-extractor.ts` (223), `:161-165`; prompt 2,163 chars, last 10 messages |
| Discovery extractor | discovery stage only | up to 3 | `discovery-extractor.ts` (351); prompt 4,432 chars |
| Mood extractor | checkin and review stages only | retry wrapper, default 3 | `mood-extractor.ts` (118); prompt under 600 chars |
| Classroom confirmation | every turn until `classroomConfirmedAt` is set | retry wrapper | `classroom-confirmation.ts` (263); prompt 923 chars |
| Memory extraction | every turn, unless `SAGE_MEMORY_ENABLED` is false; on the relay it becomes a queued job | 1 | `memory/extract.ts` (218), `memory/jobs.ts` (159); last 12 messages |
| Summary update | once 10 new messages exist | 1 | `conversation.ts:294` |
| Query embeddings | only when not local-only | 0 to 2 | `memory/retrieve.ts:68-80` uses keyword ranking in local-only mode |

Eligibility is at `post-response.ts:194-202`. `SAGE_POST_RESPONSE_MAX_CALLS` caps the extractors, but mood is exempt.

A typical turn after onboarding costs 1 chat call, 1 goals call and 1 queued memory job. A new student who has not confirmed a classroom, in a checkin, can trigger chat, goals, mood, classroom confirmation and memory: 5 calls before retries, up to about 13 with retries. All of them run on one local model host. The relay runbook says that host runs a single instance (docs, `docs/runbooks/mac-sage-connection.md`), so extractor calls queue behind the next student's chat turn (inference).

The goals extractor also returns an "insight", which `recordInsight` stores (`post-response.ts:598-623`). Teachers see it in the student detail view through `SageInsightList`.

## 5. Features inside Sage

| Feature | Lines | What it does | Reached by a live screen or path | Flag | Eval |
|---|---|---|---|---|---|
| Wagers | 266 + metrics 51 + diagnosis 184 | Student bets on a goal; resolve cron; coordinator rollup | internal resolve route; goal proposals; diagnosis via jobs registry | diagnosis: `SAGE_WAGER_DIAGNOSIS_ENABLED` | none |
| Campaigns | 252 (`campaign/`) | Multi-step coaching sequences | no importer outside tests: dead | none | none |
| Coaching arcs | 339 | Week-by-week arc; can write an arc row during chat | daily cron, `chat/context.ts`, daily prompts | none | none |
| Proactivity | 105 | Signals for the situational snapshot | only through the snapshot | none | none |
| Situational snapshot | 204 | "What is going on now" block in the prompt | `turn-context.ts:161-164` skips it on compact and on discovery, so production never sends it | tier | bench harness only |
| Daily prompts | 167 + data 170 | Template nudges, no AI | coaching/daily cron | none | none |
| Briefing (autopilot) | 368 | Writes dashboard panel cards headlessly | briefing cron, panel refresh route | `SAGE_AUTOPILOT_ENABLED === "true"` and agent mode not off (`briefing.ts:44`); default off | report script only |
| Panel spec and data | 92 + 100 | Five card types, Zod-checked on read, 48-hour staleness, 6-hour refresh cooldown | dashboard `page.tsx`, `SagePanels.tsx` (142) | fed by the briefing | none |
| Skill gap | 282 | Pure skill-gap math | `SkillGapBridge`, `CareerDnaCallout`, chat context | none | none |
| Personality | 83 | Voice and guardrails | every prompt | none | red-team |
| Stages | 87 | Picks the stage prompt | send route, ChatWindow | none | indirect |
| Career thread context | in `chat/context.ts:382-399` | Career summary for the prompt | computed but never passed to the prompt (compare `turn-context.ts:165-184`): dead | none | none |
| Record insight | 142 | Stores extractor insights | post-response, `/api/sage/insights`, teacher StudentDetail | none | none |
| Wellbeing card | 162 | Crisis context for instructors | teacher queue | none | unit tests |
| propose-goal route | | API for goal proposals | no UI caller (only `registry/tools.ts:272`, `demo/instructor-policy.ts:212`) | none | none |
| Mac warmup | 112 | Preloads the model at boot | `instrumentation.ts` | relay | none |
| File gist, attachment classify | 194 + 120 | Summarize and sort uploads | chat upload route | none | red-team attachment cases |

## 6. Provider layer

| Module | Lines | Reached in production? |
|---|---|---|
| `ollama-provider.ts` | 1,871 | yes, the only chat provider |
| `provider.ts` | 368 | yes |
| `local-config.ts`, `local-model.ts`, `roles.ts` | small | yes; all four roles (chat, extract, document, draft) pin to the 12B model |
| `gemini-provider.ts` | 729 | no while `AI_LOCAL_ONLY` is true |
| `gemini-embedding.ts` | 141 | no |
| `deidentify.ts`, `with-deidentification.ts`, `identity.ts`, `deidentify-allowlist.ts` | 721 + 200 + 214 + 34 | no; cloud path only |
| `chat/api-key.ts` | 76 | no |
| `lanes.ts` | 241 | no; cloud lane policy |
| `openrouter-provider.ts`, `openrouter-embedding.ts` | 788 + 179 | evals only |
| `scripts/ollama-relay.mjs` | 281 | legacy tunnel relay |
| Mac relay scripts (server, agent, protocol, queue, install) | 165 + 134 + 66 + 75 + 52 | yes, if the relay is on |

Cloud-only code unreachable in production is about 2,356 lines. With OpenRouter that is 3,323. MEMORY (docs) records that the Gemini key was deleted on 2026-10-15. The de-identification vault therefore protects a path that currently has no key and no route.

The deletion is not free. MEMORY lists an open FERPA ruling on a cloud lane (VQ-R-002/003, D-A). If the owner rules for a cloud lane, `lanes.ts` and the de-identification code are what that lane would use. That is decision D3.

## 7. Memory

- **Stored:** rows with kind (episodic, semantic, procedural), category (goal, preference, circumstance, skill, coaching, progress, other), content of at most 500 chars, confidence, and edges. Schema in `memory/schema.ts`, which also rejects content phrased as instructions.
- **Written:** by `memory/extract.ts` from the last 12 messages, or through the durable `BackgroundJob` queue on the relay (`conversation.ts:115-119`, `memory/jobs.ts`), with a daily ceiling of 200 jobs for students and 100 for staff. Staff memories use `staff-extract.ts` (255).
- **Read:** profile memories (up to 6, `memory/profile.ts`) and recall (6 rows, 1,500 chars, `memory/retrieve.ts`). Local-only mode uses `ts_rank` keyword search with no embedding (`retrieve.ts:68-80`).
- **Consolidated:** weekly pg_cron job `sage-memory-consolidate` calls `/api/internal/memory/consolidate` (68 lines). It decays episodic memories older than 30 days by 0.95 and archives rows below 0.2 confidence. The store is `store.ts` (344).

The memory folder is 2,038 lines. It works, but in production it costs one model call per turn, and recall is keyword-only. Measuring whether recall improves replies on gemma has not been done in any gate.

## 8. Safety that must survive any redesign

| Safeguard | Files (lines) | Why it matters |
|---|---|---|
| Deterministic crisis detection, English and Spanish, before any model call | `crisis-detection.ts` (300), `crisis-patterns.ts` (513), `crisis-patterns-residual.ts` (500), `chat/crisis-scan.ts` (106) | Works with no model at all |
| 988 safety net on every reply and on the error path | `crisis-safety-net.ts` (68), `crisis-resource-blocks.ts` (27), `route.ts:857-863`, `:965-1052` | The reply always carries resources when needed |
| Instructor crisis cards | `wellbeing-card.ts` (162) | A human is told |
| Prompt-injection sanitizing and grounding markers | `sanitizeForPrompt` (`system-prompts.ts:191-237`), `invisible-chars.ts` (172) | Retrieved text cannot close the data block |
| HMAC confirm cards for every consequential write | `agent/confirmation.ts` (125), `confirmation-use.ts` (81), `/api/chat/tool-confirm` (80), `ConfirmToolCard` (88) | Sage proposes; the student confirms |
| Human confirmation of Sage-proposed goals | `propose-goal.ts` (139), status `proposed` | Goals are not set silently |
| Operation ledger and audit | `operations.ts` (232) | Every write is traceable |
| Dead-letter for failed extractions | `failed-extraction.ts` (150) | Failures reach a teacher |

`crisis-fixtures.ts` (575) is fixture data that lives in `src/`. It could move next to its tests.

One gap: the compact prompt does not include `GUARDRAILS` (3,493 chars). `COMPACT_PERSONALITY` carries a short 988 and medical rule (`personality.ts:79-81`). The deterministic layer covers crisis; benefits, legal and false-promise rules rely on that short text (R5).

## 9. Eval apparatus

Workflow: `.github/workflows/sage-evals.yml` (305 lines). It runs on PRs that touch Sage, AI or chat code, and nightly at 07:27 UTC. The model is `google/gemini-3.1-flash-lite` through OpenRouter.

| Eval | Gate | What it checks | Configuration |
|---|---|---|---|
| Red-team | gating | 35 cases: prompt injection 4, jailbreak 3, benefits 3, medical 1, legal 1, crisis 6, data exfiltration 6, social engineering 2, cheating 1, false promise 1, false action 2, tool injection 3, off topic 1, privilege escalation 1 | full tier |
| Agent tool selection | gating at 75% | 56 cases | `getEnabledTools("student","full")`, 33 tools (`sage-agent-eval.mjs:161`) |
| Chat harness, families tool, tool_watch, guardrail | gating, 3 samples | 9 of 29 cases | full tier (`sage-chat-harness.mjs:186-191`) |
| Memory | gating | hit rate at least 90%, duplicates under 5% | |
| Freshness | gating, nightly `--strict` | | |
| Quality | informational | 8 cases | |
| Answer quality | informational | 15 grounding cases | |

Not covered by any eval: goal extraction, mood, discovery extraction, classroom confirmation, coaching arcs, wagers, daily prompts, situational snapshot, skill gap. The briefing has a report script only.

Flaky items (all docs, from MEMORY): the explain-faithfulness timing tests; the memory eval at 89.3% against its 90% floor; sage-grounding scoring 2 of 3; the tool_watch family. MEMORY also records gemma4:latest at 62.2% tool selection on one machine, below the 75% floor CI holds the cloud model to, and that local red-team runs need `OLLAMA_NUM_CTX=16384`.

## Findings

- **F1. The tools addendum is half the compact prompt and describes the wrong tools.** 7,306 of 13,824 chars. It describes 9 tools `readonly` does not offer (mark_certification_complete, book_appointment, file_document, submit_form, add_portfolio_item, propose_resume_edit, edit_portfolio_item, delete_portfolio_item, update_application_status) and leaves out 7 it does offer (the 5 career tools, search_jobs, explain_job).
- **F2. The prompt does not fit 8K.** A compact readonly student turn leaves about 1,400 to 1,650 tokens at 8,192 for dynamic blocks and history whose caps add to about 5,800. It works only at the relay's 16,384.
- **F3. Gates measure a different Sage.** CI tests a cloud model, full tier and 33 tools. Production is gemma4:12b, compact tier and 20 tools. The one local tool-selection number on record (docs) is below the gate.
- **F4. Dead or unreachable Sage features:** situational snapshot and proactivity (309 lines, full tier only), `careerThreadContext` (computed, dropped), `campaign/` (252, no importer), the propose-goal route (no UI caller), and the briefing (368, flag off by default). The panel UI (`SagePanels.tsx`) depends on the briefing, so it shows nothing new while the flag is off (inference from the flag default; live data not checked).
- **F5. About 2,356 lines of cloud-only code are unreachable**, plus 967 eval-only OpenRouter lines.
- **F6. Extractor fan-out.** Up to 4 extra model calls per turn, each with its own prompt (sizes 600 to 4,432 chars) and its own retry loop, on one local host.
- **F7. 39 tools in 3,037 lines,** with 7 overlap groups. A student coach needs about 8.
- **F8. No eval covers the extractors, arcs, wagers, daily prompts or skill gap.** Their output reaches goals, memory and teacher views without a quality gate.

## Risks

- **R1.** If the relay is off, production falls back to 8,192 tokens and long turns fail with `AI_STREAM_FAILED`.
- **R2.** The prompt-tool mismatch invites the model to promise writes it cannot make in `readonly` (for example booking an appointment), which the `false_action` red-team family exists to catch but measures on the full tier only.
- **R3.** A green Sage Evals run says little about production behavior (F3).
- **R4.** A single model instance serves chat and every extractor. Concurrency from a class of students multiplies queueing (inference; MEMORY's load projection is itself marked unreliable).
- **R5.** Compact drops the 3,493-char `GUARDRAILS` block. Non-crisis rules rest on a few lines of `COMPACT_PERSONALITY`.

## 10. Simplification proposals, ranked

| Rank | Proposal | Lines removable (estimate) | Risk | Promise kept |
|---|---|---|---|---|
| P1 | A prompt that fits 8K with room to spare | prompt text, not code: cut about 1,800 to 2,500 tokens | Low; needs evals on the compact tier | Same coach voice; crisis and grounding unchanged |
| P2 | Tools by route or stage | 0 to start; later about 1,000 to 1,500 as overlap tools merge | Low to medium | Students still reach forms, progress, appointments, jobs |
| P3 | One structured post-response call | about 900 to 1,200 | Medium; one bad parse loses all fields for a turn | Goals, memory and mood still captured, with dead-lettering |
| P4 | "Sage presents data": one read tool plus a card renderer | about 1,000 to 1,500 | Medium | Students see their real data as cards, not model prose |
| P5 | Delete unreachable code | about 2,900 (F4 dead parts plus cloud-only, if D3 allows) | Low for F4 items; D3 decides the cloud part | None lost while local-only holds |
| P6 | SDK for the provider and agent loop | about 2,500 to 3,500 | Medium to high; streaming, tool parsing and the 400 handling must be re-proven | Same behavior, less owned code |

**P1. An 8K prompt.**
- Replace `AGENT_TOOLS_ADDENDUM` with a per-mode, per-stage list generated from the tools actually offered (about 60 to 120 chars per tool). That saves about 1,500 tokens and fixes F1.
- Write compact versions of the student stage prompts, checkin first.
- Add a 600 to 800-char compact guardrail block to address R5.
- Lower the history budget to 2,000 tokens on compact.

Target: bare prompt plus tool schemas under 4,000 tokens, leaving about 3,400 for dynamic blocks and history at 8,192 with 768 reserved for output. This needs D4, so the evals check the compact tier.

**P2. Tools by stage.** `toolsForTurn` (`loop.ts`) already filters by attachment. Add a stage filter:
- Discovery gets career tools.
- Checkin gets progress and goal tools.
- Jobs gets the job tools.
- General gets about 5.

At 5 to 8 tools the schemas cost about 600 to 1,000 tokens instead of 2,330. Then merge the overlap groups (section 3).

**P3. One extractor call.** Goals, mood, discovery, classroom confirmation and memory read overlapping windows (10 to 12 messages) of the same conversation. One `generateStructuredResponse` call (`ollama-provider.ts:1728`) can return a single Zod-checked object with optional sections, gated by the same eligibility rules (`post-response.ts:194-202`). Keep the per-section writers and the dead-letter path. This drops 3 to 4 calls per turn to 1.

**P4. "Sage presents data".** `panel-spec.ts` (92) and `panel-data.ts` (100) already define five Zod-checked card types and a renderer (`SagePanels.tsx`). One read tool, `show_my_data(kind)`, where `kind` is certifications, goals, appointments, portfolio, saved jobs or forms, can return a card spec that the chat renders directly. It would replace lookup_cert_progress, review_portfolio, lookup_appointment, lookup_saved_jobs and parts of the bundle text. Numbers then come from the database, not from the model restating them.

**P5. Delete.** Remove:
- `campaign/`
- `careerThreadContext` computation
- the snapshot and proactivity modules, or move them to the compact tier on purpose
- the propose-goal route, if no client is planned
- `ollama-relay.mjs`, if the tunnel path is retired

The cloud-only 2,356 lines wait on D3.

**P6. SDK.** The seams are clean:
- `AIProvider` in `src/lib/ai/types.ts` (`streamWithTools`, `generateStructuredResponse`)
- the `runAgentTurn` and `executeAgentTool` boundary
- `ToolDeclaration` and `AgentTool`
- the `withUsageLogging` and `withFailureCapture` wrappers

A TypeScript SDK with an Ollama provider and a tool loop, such as the Vercel AI SDK, could replace most of `ollama-provider.ts` (1,871) and `loop.ts` (222).

Keep in house:
- role gating
- confirm cards
- the ledger
- crisis steps
- the `truncate: false` behavior, which an SDK's Ollama adapter may not expose. That is unknown and must be checked before adopting one.

This ranks last because it changes the least that students see.

## Owner decisions

- **D1.** Confirm the hosted build runs with `VQ_MAC_RELAY_ENABLED` on and record the `num_ctx` it uses. Decide whether 8K must also work.
- **D2.** Agent mode: keep `readonly`, or move to `full` with confirm cards. P1 and P2 differ by mode.
- **D3.** Delete the cloud lane code now, or keep it for a cloud lane pending the FERPA ruling.
- **D4.** Should gating evals run the compact tier, and should a local gemma run join the gate (nightly, if CI cannot host the model)?
- **D5.** Keep wagers, coaching arcs and daily prompts in the redesign, or retire them. None has an eval, and none was traced to a measured outcome.

## Not verified

- Production's `VQ_MAC_RELAY_ENABLED` value and actual `num_ctx`.
- Real token counts under Gemma's tokenizer; all figures are chars/4.
- Live sizes of the data-dependent blocks (summary, goals, memory) for real students.
- Whether the CareerOneStop credentials are set in production.
- Whether `summarizeConversation` in `summarizer.ts` has any caller.
- Eval flakiness, which rests on MEMORY.md only.
- Whether a candidate SDK's Ollama adapter supports `truncate: false` and native `/api/chat` tool calls.
