# 05. Data model, API and dark-feature audit

Research date: 2026-12-18. Static analysis of the worktree at branch `t3/visionquest-product-redesign-planning` (head `94e2bb75`). Nothing was built, run or queried; no database was touched.

## Summary

- 97 Prisma models (2,624 schema lines). By the counting method below: 6 are dead (no writer, no reader, or a writer nothing calls), 7 are dark behind Match and Connect or SMS switches that are off by default, 2 overlap other job tables, and about 30 are core.
- The 240 API routes total 24,856 lines. 24 routes (1,667 lines) have no caller in any page or component; 133 of 240 route files query Prisma directly, against `.claude/rules/code-style.md`.
- 12 pg_cron jobs call 11 internal routes; 8 background-job handlers run through the `BackgroundJob` queue. One handler (`snapshot_grant_kpis`) has no enqueuer.
- 21 SystemConfig keys and about 15 env switches gate behaviour. The largest dark feature is Match and Connect with SMS nudges: about 17,800 app lines and 16,500 test lines, 9 models, 27 routes, 1 cron.
- Sage (chat, agent tools, memory, RAG, AI providers) is the heaviest feature at about 42,000 app lines and 47,000 test lines. RAG alone is about 4,400 lines.
- Three pieces of code document the system rather than run it: `src/lib/permissions/` (4,002 lines, imported by no runtime file), the route registry `src/lib/registry/tools.ts` (2,219 lines that restate 240 routes), and the OpenRouter providers in `src/lib/ai/` (967 lines that only evals use).
- Hand-built infrastructure that open source could replace totals about 19,000 lines. The biggest pieces are auth with MFA and invites (4,969), permissions with the registry (7,869), and notifications (1,535).
- The safe-now cut list removes about 9,700 lines from `src/` without touching a product promise. The owner-decision list covers about 30,000 more.

## Method and limits

- **Model references.** `node` script over `git ls-files src scripts` with test files excluded (`.test.`, `__tests__`, `test-support`, `fixtures`). A reference is `.<camelModel>.<op>`. Writes are `create*|update*|upsert|delete*`, reads are `find*|count|aggregate|groupBy`, and the counts cover `src/` only. Raw-SQL references count `"ModelName"` string literals. The method misses nested relation writes and `include` reads, so a low count is a lead, not proof. Each "dead" verdict below was confirmed by hand with `git grep`.
- **Route callers.** For each `route.ts`, its URL was turned into a regex (a dynamic segment matches `${...}` or a literal), then searched in `src/components`, in non-API files under `src/app`, in `src/lib` and `src/hooks`, and in `prisma/migrations`, `scripts`, `e2e` and `.github`. Routes built from several template variables were checked by hand: Connect employer actions, connection send and close, region coordinators and reassign-class all have callers.
- **Feature weights** come from path-regex attribution (script kept in `$TMPDIR`, not committed). Some files match two features, so treat each figure as ±15%.
- Unknowns: row counts in the hosted database, which env vars Render sets today, and whether `scripts/seed-rbac.ts` ever ran in production.

## 1. Model inventory

Columns: schema start line, model lines, accessor references in non-test `src`, writes, reads, raw-SQL string references, verdict.

**Identity and auth**

| Model | Schema line | Lines | Refs | Writes | Reads | Raw-SQL refs | Verdict |
|---|---|---|---|---|---|---|---|
| Student | 12 | 100 | 244 | 35 | 95 | 37 | core |
| PasswordResetToken | 1429 | 13 | 9 | 8 | 1 | 2 | supporting |
| SecurityQuestionAnswer | 1443 | 14 | 6 | 3 | 3 | 4 | supporting |
| StaffInvite | 2550 | 24 | 14 | 6 | 8 | 5 | supporting |
| SageConfirmationUse | 1491 | 9 | 3 | 2 | 1 | 0 | supporting (also session revocation) |
| RateLimitEntry | 1474 | 10 | 0 | 0 | 0 | 10 | core (raw SQL upsert, `src/lib/rate-limit.ts:117`) |
| ConsentRecord | 1786 | 16 | 16 | 9 | 7 | 6 | supporting |
| NotificationPreference | 124 | 29 | 18 | 6 | 12 | 2 | supporting |

**Classes and organization**

| Model | Schema line | Lines | Refs | Writes | Reads | Raw-SQL refs | Verdict |
|---|---|---|---|---|---|---|---|
| SpokesClass | 724 | 29 | 26 | 6 | 20 | 14 | core |
| SpokesClassInstructor | 754 | 12 | 7 | 5 | 2 | 5 | supporting |
| StudentClassEnrollment | 767 | 19 | 51 | 10 | 41 | 7 | core |
| Region | 2503 | 17 | 23 | 6 | 14 | 0 | supporting |
| RegionCoordinator | 2521 | 12 | 11 | 4 | 7 | 3 | supporting |
| RegionInstructor | 2534 | 13 | 8 | 4 | 4 | 6 | supporting |
| Role | 2452 | 13 | 1 | 0 | 0 | 0 | supporting; written only by `scripts/seed-rbac.ts:276` |
| Permission | 2466 | 13 | 2 | 0 | 1 | 0 | supporting (`src/lib/rbac.ts:91`) |
| RolePermission | 2480 | 12 | 2 | 0 | 2 | 0 | supporting (`src/lib/rbac.ts:76,122`) |
| SystemConfig | 2435 | 9 | 6 | 3 | 3 | 4 | core |

**Goals**

| Model | Schema line | Lines | Refs | Writes | Reads | Raw-SQL refs | Verdict |
|---|---|---|---|---|---|---|---|
| Goal | 250 | 27 | 67 | 11 | 45 | 8 | core |
| GoalResourceLink | 1977 | 26 | 6 | 2 | 4 | 3 | supporting |
| VisionBoardItem | 1954 | 22 | 7 | 3 | 4 | 4 | supporting |
| MoodEntry | 2076 | 14 | 13 | 7 | 6 | 4 | supporting |

**Orientation and forms**

| Model | Schema line | Lines | Refs | Writes | Reads | Raw-SQL refs | Verdict |
|---|---|---|---|---|---|---|---|
| OrientationItem | 325 | 13 | 38 | 5 | 33 | 3 | core |
| OrientationProgress | 339 | 19 | 48 | 9 | 15 | 5 | core |
| FormTemplate | 1545 | 19 | 14 | 4 | 10 | 3 | core |
| FormAssignment | 1565 | 17 | 6 | 2 | 4 | 9 | supporting |
| FormResponse | 1583 | 22 | 15 | 4 | 11 | 3 | supporting |
| FormSubmission | 1517 | 19 | 15 | 4 | 11 | 8 | core |
| FileUpload | 688 | 35 | 34 | 13 | 21 | 10 | core |

**Learning and certifications**

| Model | Schema line | Lines | Refs | Writes | Reads | Raw-SQL refs | Verdict |
|---|---|---|---|---|---|---|---|
| Certification | 512 | 20 | 48 | 5 | 31 | 11 | core |
| CertRequirement | 533 | 17 | 14 | 7 | 7 | 6 | supporting |
| CertTemplate | 551 | 15 | 15 | 3 | 12 | 2 | supporting |
| LmsLink | 359 | 14 | 8 | 3 | 5 | 3 | supporting |
| Progression | 278 | 10 | 13 | 2 | 8 | 3 | supporting (XP and level state) |
| ProgressionEvent | 289 | 18 | 9 | 2 | 7 | 2 | supporting (carries `xp`, line 295) |
| ProgressionEdge | 1768 | 13 | 3 | 2 | 1 | 1 | supporting |
| Pathway | 2396 | 19 | 14 | 4 | 8 | 3 | supporting |
| ClassRequirement | 2416 | 18 | 12 | 4 | 8 | 4 | supporting |
| PublicCredentialPage | 1414 | 14 | 9 | 1 | 8 | 4 | supporting |
| SpokesChecklistTemplate | 425 | 16 | 10 | 4 | 6 | 1 | supporting |
| SpokesChecklistProgress | 442 | 17 | 3 | 2 | 1 | 3 | supporting |
| SpokesModuleTemplate | 460 | 17 | 9 | 3 | 6 | 1 | supporting |
| SpokesModuleProgress | 478 | 16 | 3 | 2 | 1 | 2 | supporting |

**Career, portfolio and jobs**

| Model | Schema line | Lines | Refs | Writes | Reads | Raw-SQL refs | Verdict |
|---|---|---|---|---|---|---|---|
| CareerDiscovery | 2004 | 35 | 49 | 3 | 18 | 3 | core |
| CareerAssessmentSnapshot | 2059 | 16 | 0 | 0 | 0 | 2 | **dead**: named only in `src/lib/demo/closeout.ts:130` and permission lists |
| CareerEvent | 1375 | 21 | 12 | 5 | 7 | 3 | supporting |
| EventRegistration | 1397 | 16 | 5 | 3 | 2 | 2 | supporting |
| PortfolioItem | 567 | 18 | 18 | 6 | 12 | 4 | supporting |
| ResumeData | 586 | 9 | 19 | 2 | 15 | 3 | supporting |
| ResumeVersion | 605 | 21 | 4 | 1 | 3 | 4 | supporting (written by `tailor-application.ts`) |
| CoverLetter | 628 | 21 | 3 | 1 | 2 | 4 | supporting (same writer) |
| Opportunity | 916 | 35 | 27 | 4 | 7 | 3 | **duplicate**: `employer-actions.ts:484` upserts it from a JobLead (`sourceJobLeadId`, schema line 941) |
| JobClassConfig | 2149 | 20 | 14 | 4 | 10 | 7 | supporting |
| JobScrapeRun | 2170 | 27 | 10 | 7 | 3 | 5 | supporting |
| JobScrapeSourceResult | 2198 | 19 | 4 | 4 | 0 | 2 | supporting (read through `include`, `api/teacher/jobs/refresh/route.ts:72`) |
| JobListing | 2218 | 47 | 25 | 4 | 14 | 3 | core |
| JobBrowseListing | 2268 | 29 | 4 | 2 | 2 | 2 | **duplicate-ish**: a second listing table for the browse feed |
| StudentSavedJob | 2298 | 38 | 14 | 5 | 9 | 3 | supporting |
| StudentHiddenJob | 2341 | 22 | 5 | 2 | 3 | 4 | supporting |

**Employers and Connect**

| Model | Schema line | Lines | Refs | Writes | Reads | Raw-SQL refs | Verdict |
|---|---|---|---|---|---|---|---|
| Employer | 961 | 47 | 38 | 4 | 6 | 3 | dark (Connect) |
| EmployerContact | 1011 | 25 | 3 | 1 | 2 | 1 | dark (Connect) |
| JobLead | 1041 | 93 | 36 | 6 | 13 | 5 | dark (Connect) |
| Connection | 1183 | 112 | 41 | 8 | 25 | 7 | dark (`connect_enabled_classes`) |
| ConnectionEvent | 1299 | 21 | 8 | 5 | 3 | 5 | dark (Connect) |
| StudentWorkProfile | 667 | 20 | 3 | 1 | 2 | 2 | dark (Connect); the settings form writes it regardless |
| Application | 1135 | 38 | 18 | 3 | 14 | 5 | supporting |
| OutboundMessage | 1323 | 51 | 11 | 4 | 7 | 7 | dark (`sms_nudges_enabled_classes`) |
| SpokesRecord | 374 | 50 | 20 | 8 | 12 | 2 | core |
| SpokesEmploymentFollowUp | 495 | 16 | 3 | 2 | 1 | 2 | supporting |

**Advising and alerts**

| Model | Schema line | Lines | Refs | Writes | Reads | Raw-SQL refs | Verdict |
|---|---|---|---|---|---|---|---|
| Appointment | 787 | 42 | 29 | 12 | 14 | 5 | core |
| AdvisorAvailability | 830 | 19 | 14 | 8 | 6 | 3 | supporting |
| StudentTask | 850 | 22 | 16 | 4 | 12 | 5 | supporting |
| CaseNote | 873 | 16 | 12 | 8 | 4 | 4 | supporting |
| StudentAlert | 890 | 25 | 34 | 16 | 18 | 5 | core |
| Notification | 1458 | 15 | 10 | 3 | 7 | 6 | supporting |

**Sage: conversations, memory, operations, wagers, campaigns**

| Model | Schema line | Lines | Refs | Writes | Reads | Raw-SQL refs | Verdict |
|---|---|---|---|---|---|---|---|
| Conversation | 154 | 19 | 21 | 10 | 10 | 4 | core |
| Message | 174 | 17 | 22 | 1 | 18 | 6 | core |
| SageInsight | 196 | 24 | 6 | 3 | 3 | 7 | supporting |
| SagePanel | 224 | 25 | 7 | 4 | 3 | 4 | supporting |
| SageMemory | 1715 | 28 | 10 | 4 | 6 | 17 | core |
| SageMemoryEdge | 1745 | 17 | 0 | 0 | 0 | 7 | **dead**: no INSERT anywhere; `memoryEdgeSchema` (`src/lib/sage/memory/schema.ts:134`) has no importer |
| SageOperation | 1806 | 22 | 4 | 2 | 2 | 11 | supporting |
| SageSnippet | 2118 | 13 | 7 | 3 | 4 | 3 | supporting (its only route has no UI caller) |
| CoachingArc | 2132 | 16 | 6 | 3 | 3 | 2 | supporting |
| Wager | 1834 | 24 | 8 | 3 | 5 | 4 | supporting |
| WagerVerdict | 1861 | 17 | 2 | 2 | 0 | 4 | supporting |
| CareerCampaign | 1887 | 16 | 1 | 1 | 0 | 2 | **dead**: the writer `recordCampaignStep` has no caller |
| CampaignStep | 1904 | 12 | 1 | 1 | 0 | 2 | **dead**, same writer |
| FailedExtraction | 2605 | 20 | 8 | 3 | 5 | 7 | supporting |
| LlmCallLog | 2368 | 23 | 2 | 1 | 1 | 3 | supporting |

**Documents, retrieval, reporting, audit, queue**

| Model | Schema line | Lines | Refs | Writes | Reads | Raw-SQL refs | Verdict |
|---|---|---|---|---|---|---|---|
| ProgramDocument | 1612 | 59 | 16 | 5 | 11 | 8 | core |
| DocumentChunk | 1680 | 25 | 1 | 1 | 0 | 5 | core (raw SQL, `src/lib/sage/document-embedding.ts:109`) |
| GrantKpiSnapshot | 2091 | 13 | 4 | 2 | 2 | 5 | **dead writer**: the `snapshot_grant_kpis` handler (`src/lib/jobs-registry.ts:75`) has no `enqueueJob` caller |
| GrantGoal | 2575 | 18 | 10 | 6 | 4 | 2 | supporting |
| AuditLog | 1501 | 15 | 5 | 1 | 4 | 20 | core |
| BackgroundJob | 308 | 16 | 15 | 9 | 6 | 19 | core |
| WebhookSubscription | 2105 | 12 | 7 | 3 | 4 | 0 | **dead in effect**: admin CRUD exists, but `dispatchWebhookEvent` (`src/lib/webhooks.ts:39`) has no caller |

**F1.** Six models are dead: SageMemoryEdge, CareerAssessmentSnapshot, CareerCampaign, CampaignStep, GrantKpiSnapshot and WebhookSubscription, 86 schema lines in all. Commands: `git grep -n "recordCampaignStep\|advanceCampaign" -- src` returns only definitions inside `src/lib/sage/campaign/`; `git grep -n dispatchWebhookEvent -- src` returns only the definition.

**F2.** Four tables hold job postings: Opportunity, JobLead, JobListing and JobBrowseListing, 204 schema lines. Saved and hidden jobs carry two nullable foreign keys, one per listing table (`src/lib/job-board/job-preferences.ts:106-111`). Inference: one `Posting` table with a `source` column would cover all four.

**F3.** The migrations create one database view the schema does not show: `visionquest.ai_knowledge_passages` (`prisma/migrations/20260910124749_optimize_sage_ai_retrieval/migration.sql:87`). No file under `src/` reads it; only `scripts/verify-ai-retrieval.mjs` does. The migrations also hold 363 `CREATE POLICY` statements and a 4,791-line baseline.

## 2. API inventory

`find src/app/api -name route.ts`: 240 routes, 24,856 lines. "UI-called" counts routes with at least one caller in `src/components` or in a page under `src/app`.

| Group | Routes | Lines | Called from a component | Called from a page | No caller anywhere |
|---|---|---|---|---|---|
| teacher | 86 | 9,972 | 70 | 2 | 7 |
| auth | 14 | 2,269 | 9 | 5 | 0 (OAuth callback is external) |
| chat | 8 | 1,561 | 8 | 0 | 0 |
| admin | 15 | 1,350 | 9 | 0 | 3 |
| internal | 14 | 781 | 0 | 0 | 0 (pg_cron or scripts) |
| settings | 6 | 615 | 6 | 0 | 0 |
| forms | 5 | 606 | 5 | 0 | 0 |
| coordinator | 8 | 572 | 6 | 0 | 1 |
| connect | 8 | 536 | 4 (+3 dynamic) | 1 | 0 after manual check |
| resume | 4 | 471 | 4 | 0 | 0 |
| notifications | 5 | 439 | 5 | 0 | 0 |
| jobs | 3 | 421 | 3 | 0 | 0 |
| sage | 5 | 365 | 4 | 0 | 0 |
| orientation | 3 | 356 | 3 | 0 | 0 |
| student | 4 | 334 | 2 | 3 | 0 |
| intake | 2 | 322 | 0 | 1 | 0 (webhook is external) |
| 30 smaller groups | 50 | 2,887 | | | 3 |

Routes with no caller in UI code (after the manual check; 24 routes, 1,667 lines):

| Route | Lines | Other caller | Note |
|---|---|---|---|
| /api/admin/students/[id]/offboard | 193 | none | Admin offboarding has no button |
| /api/teacher/sage-snippets | 155 | `e2e/cohort-demo.spec.ts` | CRUD for SageSnippet; no UI |
| /api/admin/webhooks | 118 | none | Feeds the dead webhook table |
| /api/teacher/students/[id]/usage | 115 | registry entry only | |
| /api/coordinator/grant-goals/[id] | 97 | none | The panel only POSTs to the collection route |
| /api/teacher/connect/employers | 95 | none | Pages read `src/lib/connect` directly |
| /api/teacher/documents/sage-context | 92 | `scripts/sage-rag-triage.mjs` | |
| /api/sage/tools/propose-goal | 91 | registry entry only | |
| /api/teacher/classes/[id]/readiness-check | 87 | none | |
| /api/admin/registry | 84 | none | |
| /api/teacher/classes/[id]/unmatched-goals | 84 | none | Also listed in `.claude/MEMORY.md` as uncalled |
| /api/admin/placement-bridge | 78 | none | The flag is set by hand |
| /api/teacher/forms/templates/[id]/assign | 74 | none | |
| /api/teacher/connect/employers/[id]/contacts | 58 | none | |
| /api/teacher/documents/sage-context/sync | 44 | none | |
| /api/class/requirements | 34 | none | |
| /api/teacher/forms/assignments/[id] | 34 | none | |
| /api/opportunities | 31 | dev-preview script | |
| /api/teacher/reports/pathway-outcomes | 30 | none | The report page calls `buildPathwayPlacementReport` directly |
| /api/progression/activity | 26 | registry entry only | |
| /api/appointments/availability | 17 | registry entry only | |
| /api/class/progress | 12 | registry entry only | |
| /api/coordinator/regions | 10 | none | |
| /api/dev-login | 8 | dev-preview scripts | Returns 404 by design (`route.ts:4-7`) |

**F4.** 133 of 240 route files call Prisma directly (`find src/app/api -name route.ts | xargs grep -lE "\b(prisma|prismaAdmin|tx|db)\.[a-z][A-Za-z]+\.(find|create|update|upsert|delete|count|aggregate|groupBy)" | wc -l`). `.claude/rules/code-style.md` says queries belong in `src/lib/`. A redesign that replaces the data layer has to touch more than half the routes.

### Scheduled and internal routes

pg_cron jobs, taken from `PERFORM cron.schedule(` in `prisma/migrations`. The latest registration wins.

| Job | Schedule (UTC) | Target | Registered in |
|---|---|---|---|
| appointment-reminders | `0 * * * *` | POST /api/internal/appointments/reminders | baseline, 20260902120000 |
| job-processor | `*/10 * * * *` | POST /api/internal/jobs/process | baseline, 20260902120000 |
| daily-coaching | `0 13 * * *` | GET /api/internal/coaching/daily | baseline, 20260902120000 |
| cron-health-monitor | `15 * * * *` | SQL aggregate, then POST /api/internal/cron-health | baseline, 20260902120000 |
| sage-daily-briefing | `0 11 * * *` | POST /api/internal/sage/briefing (off unless `SAGE_AUTOPILOT_ENABLED=true`) | 20260708121000 |
| sage-memory-consolidate | `10 6 * * 0` | POST /api/internal/memory/consolidate | 20260610201000, 20260701140000 |
| sage-wager-resolve | `20 6 * * *` | POST /api/internal/wagers/resolve | 20260625001000 |
| connect-nudges | `30 * * * *` | POST /api/internal/nudges/run (no-op unless an SMS scope is set) | 20260905140000 |
| evidence-gap-detection | `35 10 * * *` | POST /api/internal/evidence-gap-detection | 20261015120000 |
| goal-stale-detection | `45 10 * * *` | POST /api/internal/goal-stale-detection | 20261015120000 |
| alert-sync | `25 10 * * *` | POST /api/internal/alerts/sync | 20261016100000 |
| job-board-scrape | `5 10 * * 1` | POST /api/internal/jobs/scrape | 20261016100000 |

Manual-only internal routes: `/api/internal/jobs/browse-refresh` (the migration comment says manual "until VQ-R-015 is decided", `20261016100000/migration.sql:5`) and `/api/internal/rag/backfill`.

Background-job handlers (`registerJobHandler`): `chat_post_response`, `notification_channel_delivery`, `sage_briefing`, `scrape_jobs`, `send_email`, `snapshot_grant_kpis` (never enqueued), `sync_student_alerts`, `wager_diagnosis`. They run through the hand-built queue in `src/lib/jobs.ts`, which pg_cron drains every 10 minutes.

## 3. Flags and dark features

SystemConfig keys (`src/lib/system-config.ts:5-79`, 29 keys). The 21 that are switches or provider settings:

| Key | Default when unset | Gates | Code behind it |
|---|---|---|---|
| `connect_enabled_classes` | off | Connect actions, Sage connect tool, employer page; also widens the placement bridge | `src/lib/connect` 8,839 + Connect UI and routes, about 13,800 app lines |
| `sms_nudges_enabled_classes` | off | Nudge runner texting | `src/lib/nudges` 3,609 + `sms.ts` 110 |
| `connect_subsidy_lines_enabled` | off | Subsidy lines on employer pages | `subsidies*.ts`, about 400 |
| `placement_bridge_classes` | off | "Record employment outcome" queue item | `placement-bridge.ts` 297 + admin route 78 |
| `job_hide_enabled` | on | Job "Not interested" | part of `job-preferences.ts` 263 |
| `ai_deidentify_cloud` | on | Cloud de-identification decorator | `deidentify.ts` 721 + `with-deidentification.ts` 200 |
| `ai_provider`, `ai_cloud_policy`, `ai_provider_url`, `_model`, `_model_{chat,extract,document,draft}`, `_max_output_tokens*` (5), `_embedding_model`, `_auth_mode`, `_api_style`, `_num_ctx`, `_reasoning` | local defaults | Provider routing and tuning | `src/lib/ai` 8,485 |
| `gemini_api_key`, `ai_provider_api_key`, Cloudflare Access id and secret | unset | Credentials (encrypted) | |

Env switches (`git grep -hoE "process\.env\.[A-Z_0-9]+" -- src` plus helper-read names):

| Switch | Default | Gates | Lines behind it |
|---|---|---|---|
| `COHORT_DEMO_MODE` | off (`src/lib/demo/config.ts:44`) | Public demo accounts, demo AI lock | `src/lib/demo` 3,266 app + 5,744 test |
| `REAL_STUDENT_DATA` | off | Boot refuses demo mode with real data (`boot-probes.ts:75`) | |
| `VQ_MAC_RELAY_ENABLED` | off | Mac relay model, keep-alive, memory write path | 10 call sites; `mac-warmup.ts` 112 |
| `COHORT_DEMO_LOCAL_ONLY`, `AI_LOCAL_ONLY` | off | Forbid cloud inference | `demo-local-only.ts` 66 |
| `SAGE_AGENT_ENABLED` / `SAGE_AGENT_MODE` | on, `full` (`sage/agent/flags.ts:38-43`) | Agent tool tiers | `src/lib/sage/agent` 6,841 |
| `SAGE_AUTOPILOT_ENABLED` | off (`briefing.ts:44`) | Daily briefing cron output | `briefing.ts` 368 + panel |
| `SAGE_WAGER_DIAGNOSIS_ENABLED` | off | Wager failure diagnosis | `wager-diagnosis.ts` 184 |
| `SAGE_MEMORY_ENABLED` | on | Memory extraction and recall | `src/lib/sage/memory` 2,038 |
| `SAGE_RAG_ENABLED`, `SAGE_RAG_MODE` | on, `hybrid` | Retrieval | about 4,400 (see 4) |
| `AUTOMATIONS_ENABLED` | off (`automation/dispatch.ts:103`) | Outbound signed webhook for `student.concern.recorded` | 170 |
| `USE_PRESIGNED_URLS` | off | Storage presigned URLs | part of `storage.ts` |
| `GOOGLE_CLIENT_ID` (presence) | unset | Google sign-in | 382 route lines |
| `COS_*`, `TALROO_API_KEY`, `USAJOBS_*`, `JSEARCH_API_KEY`, `ADZUNA_*` (presence) | unset | Job-source adapters | adapters about 1,300 |
| `TWILIO_*` (presence) | unset | SMS | |
| `VISIONQUEST_DISABLE_RATE_LIMITS` | off | Test bypass | `rate-limit-switch.ts` 35 |

**F5.** Two webhook systems exist. One is env-configured, behind `AUTOMATIONS_ENABLED` and called once (`src/lib/sage/record-insight.ts:133`). The other is table-configured through `/api/admin/webhooks` and never fires. Only the first does anything.

**F6.** There is no Microsoft sign-in: `git grep -nE "microsoftonline|MICROSOFT_CLIENT|msal" -- src` finds nothing. Google sign-in exists (382 route lines and a 491-line test) and is dark until `GOOGLE_CLIENT_ID` is set.

## 4. Weight per feature

App lines are non-test `.ts/.tsx` under `src/lib`, `src/components` and `src/app` pages that match the feature's paths, plus its route files. Test lines are the matching test files. Migrations are counted by folder-name keyword. Sorted by app lines.

| Feature | App lines | Routes | Test lines | Models | Migrations | Cron jobs | Purposes |
|---|---|---|---|---|---|---|---|
| Sage chat: prompts, agent tools, memory, RAG, providers | 42,237 | 24 | 47,418 | 14 | 29 | memory-consolidate | P1, P2, P4, P6 |
| Match and Connect | 13,832 | 25 | 12,781 | 7 | 5 | (nudges below) | P5, S4 |
| Intervention queue and teacher dashboard | 11,148 | 15 | 8,362 | 0 own | 0 | | S1 |
| SPOKES records, classes, roster | 10,234 | 19 | 4,829 | 9 | 3 | | S1, S3, S4 |
| Orientation, forms, signatures, packets | 9,782 | 19 | 5,930 | 6 | 2 | | P3, S2 |
| Learning, LMS links, certifications, progression, Credly, credential page | 9,390 | 15 | 5,602 | 10 | 4 | | P1, P3 |
| Job board (scrape, browse, saved, hidden) | 8,677 | 10 | 7,263 | 8 | 4 | job-board-scrape | P5 |
| Permissions matrix, registry, RBAC | 6,825 | 1 | 2,029 | 3 | 0 | | S2 (docs only) |
| Goals, goal plan, evidence | 5,730 | 7 | 4,037 | 2 | 1 | stale + evidence-gap | P2 |
| Career discovery, CareerOneStop | 5,681 | 2 | 2,640 | 4 | 3 | | P4, P5 |
| Advising, appointments, alerts, tasks, notes, mood | 5,170 | 14 | 6,075 | 6 | 2 | reminders, alert-sync | S1, P4 |
| Grant and outcome reports | 4,657 | 13 | 1,965 | 2 | 1 | | S3, S4, S5 |
| Coordinator organization tree, regions | 4,525 | 13 | 4,199 | 3 | 4 | | S3, S5 |
| Intake (public application, provisioning, stamped PDF) | 3,936 | 2 | 2,013 | 0 | 0 | | S2 |
| SMS nudges | 3,934 | 2 | 3,749 | 2 | 2 | connect-nudges | P2, P5 |
| Portfolio, resume, cover letters | 3,471 | 5 | 684 | 4 | 1 | | P5 |
| Demo mode | 3,434 | 3 | 6,331 | 0 | 1 | | none (sales and demos) |
| Notifications (in-app, email) | 2,162 | 5 | 2,163 | 1 | 0 | | S1 |
| Files and documents | 1,945 | 4 | 1,360 | 1 | 2 | | P3 |
| Wagers, campaigns, briefing autopilot, coaching arcs | 1,744 | 3 | 1,506 | 5 | 4 | wager-resolve, briefing, daily-coaching | P4 |
| Benchmarks screen, readiness, ops status | 1,581 | 1 | 3,707 | 0 | 0 | | none (engineering) |
| MFA | 1,378 | 6 | 2,018 | 0 | 0 | | P6 |
| Staff invites | 1,215 | 4 | 1,482 | 1 | 1 | | S2 |
| Vision board | 1,194 | 1 | 350 | 1 | 1 | | P2 |
| Gamification remnants (XP, levels, streaks) | about 600 (112 lines in 20 files, `LevelUpCelebration.tsx` 52, `XP_NEXT_LEVEL` in `progression/engine.ts:3`) | 0 | n/a | 2 shared | 0 | | none |
| Google sign-in | 397 | 2 | 492 | 0 | 1 | | P6 |
| Automation and webhooks | 382 | 1 | 141 | 1 | 0 | | none |
| Credly | inside Learning (`/api/credly` 173) | 1 | | 0 | 1 | | P1 |
| Microsoft sign-in | 0 (does not exist) | | | | | | |

Sage breakdown: `src/lib/sage` 22,678 app lines (agent 6,841; memory 2,038; the rest 13,547), `src/lib/ai` 8,485, `src/lib/chat` 3,685, `src/components/chat` 3,793, `src/app/api/chat/send/route.ts` 1,064. RAG is about 4,362 lines: `knowledge-base`, `knowledge-base-server`, `hybrid-retrieval`, `ingest`, `backfill-embeddings`, `document-embedding`, `chunking`, `passage-text`, `retrieval-tokens`, `file-gist`, five embedding providers, `src/lib/catalog`, and three routes (`wc -l` total). The `catalog/` folder at the repo root already holds 43 Markdown files: a folder-of-files knowledge layer next to pgvector.

**F7.** Match and Connect, SMS nudges and the job board together hold about 26,400 app lines and 23,800 test lines. All three serve P5. The Connect half is dark: every class scope is unset by default (`system-config.ts:53-73`).

## 5. Hand-built infrastructure

| Area | Lines | Files |
|---|---|---|
| Auth: JWT sessions, scrypt hashing, password change and reset, security questions, MFA (TOTP and backup codes), staff invites, Google OAuth, teacher registration | 4,969 | `src/lib/{auth,session-token,session-revocation,password-change,password-change-gate,password-policy,password-reset,security-questions,security-question-auth,mfa,crypto,staff-invites,staff-invite-email,staff-invite-http,staff-invite-list,staff-invite-messages,promote-staff-account,sign-in-budget,hash-queue,role-home,coordinator-auth}.ts`, the 14 `api/auth/**` routes, the 3 `api/staff-invites/**` routes |
| RLS context injection | 1,371 | `src/lib/{rls-headers,rls-context,db,app-transaction-scope,boot-probes}.ts`, `src/proxy.ts`; plus 363 SQL policies |
| CSRF | 94 | `src/lib/csrf.ts`, `zod-csp.ts` |
| Rate limiting | 711 | `src/lib/{rate-limit,rate-limit-key,rate-limit-switch,client-ip}.ts` (Postgres-backed) |
| Job queue and deferral | 983 | `src/lib/{jobs,jobs-registry,keyed-serial-runner,after-response,after-write,undo-queue,alert-sync-lock}.ts` |
| Scheduling | 12 pg_cron jobs in 10 migrations; 781 route lines | `prisma/migrations/*cron*`, `src/app/api/internal/**` |
| Notifications (in-app, email, SMS) | 1,535 | `src/lib/{notifications,notification-channel-delivery,email,email-templates,sms,intervention-notifications,staff-recipients}.ts`; SMS policy in `src/lib/nudges` |
| File storage | 585 | `src/lib/{storage,upload-name,file-security}.ts` (S3 client) |
| PDF generation | 1,738 | `certificate-generator.ts` (jspdf), `resume-pdf.ts`, `resume-print.ts`, `resume-layout.ts`, `intake/pdf-stamped-packet.ts` 1,157 (pdf-lib), `api/forms/orientation-packet` 182 |
| E-signature | 1,491 | `components/ui/SignaturePad.tsx` 403, `components/intake/SignaturePadModal.tsx` 447, `signature-png.ts`, `intake/document-token.ts`, `api/verify/document` 196, `verify/document/page.tsx` 205 |
| CSV and ZIP export | about 1,900 | `csv.ts` (one shared escaper, 22 importers), `forms/export.ts`, `connect/dohs-export*.ts` 593, `connect/workforce-batch.ts`, `student-archive.ts` 1,169 (archiver), `api/teacher/classes/export-packets` |
| Caching | 317 | `src/lib/cache.ts` (node-cache) |
| Audit log | 359 | `src/lib/{audit,staff-read-walk}.ts` |
| Error logging | 1,355 | `src/lib/{logger,log-error,log-redaction,log-keys,sentry-scrub,sentry-wire,api-error}.ts`, `api/csp-report` |
| Permissions matrix, RBAC, registry | 7,869 | `src/lib/{rbac,classroom,region,org-roles,org-placement}.ts`, `src/lib/permissions/*` (31 files including `rls-disagreements.json` 463), `src/lib/registry/*` |

**F8.** `src/lib/permissions/` (4,002 non-test lines) is not imported by any runtime file. Its only importers are `scripts/permissions/*.ts` and tests (`git grep -nE "lib/permissions" -- src scripts ':!*.test.ts' | grep -v "^src/lib/permissions/"`). It generates documentation pages and compares RLS. It ships in `src/` and is type-checked by the Render build, which has hit its heap limit before (`.claude/MEMORY.md`, Known Issues).

**F9.** Authorization has three sources. (1) Inline role checks in routes. (2) `requiredRoles` in the 2,219-line registry, applied by `withRegistry` in 13 route files. (3) The `RolePermission` table, consulted only when it holds grants (`src/lib/registry/middleware.ts:65-70`). `hasPermission` has one call site (`src/lib/coordinator-auth.ts:26`). `src/lib/permissions/findings.ts:162` records the same conclusion.

**F10.** Hand-built twice: two canvas signature pads (850 lines), three `escapeHtml` copies (`AiSafetyReportPanel.tsx:35`, `email-templates.ts:153`, `resume.ts:258`), two webhook systems, and three chat providers. `openrouter-provider.ts` (788) and `openrouter-embedding-provider.ts` (179) are imported only by `scripts/` (evals). CSV escaping is already unified in `src/lib/csv.ts`; the `.claude/MEMORY.md` item that says otherwise is stale.

## 6. Dependencies

All 53 packages sit under `dependencies`; the file has no `devDependencies`.

| Package | Imported by | Verdict |
|---|---|---|
| `cookie`, `@types/cookie` | nothing (`git grep -nE "from ['\"]cookie['\"]"` is empty) | unused; remove |
| `@types/jspdf` 1.3.3 | type stub for a library that ships its own types since v2 (inference) | remove |
| `ws` | `scripts/mac-relay/*` only | script tool; dev |
| `@tailwindcss/node` | two test files | dev |
| `@axe-core/playwright`, `@playwright/test`, `eslint`, `eslint-config-next`, `typescript`, `tsx`, `@types/*` | tests, e2e, build | dev |
| `react-hook-form`, `@hookform/resolvers` | `components/dashboard/TaskDialog.tsx` only | single use |
| `@tanstack/react-table` | `TaskTable.tsx` only | single use |
| `recharts` | `TaskCharts.tsx` (19 lines) only | single use |
| `@tanstack/react-query`, `@radix-ui/react-toast` | `DashboardClient.tsx` only (react-query also `lib/dashboard/query.ts`) | single feature |
| `clsx`, `tailwind-merge` | `src/lib/utils.ts` (6 lines) | fine |

**F11.** Five UI libraries, about 15 MB installed by inference, serve one student-dashboard task area of 330 lines (`DashboardClient.tsx`, `Task*.tsx`, `lib/dashboard/query.ts`). If the redesign moves that data behind Sage, all five can go.

## 7. Structure

The 30 largest non-test files (`git ls-files src | ... | xargs wc -l | sort -rn`):

| Lines | File |
|---|---|
| 2,219 | src/lib/registry/tools.ts |
| 1,871 | src/lib/ai/ollama-provider.ts |
| 1,345 | src/components/goals/GoalsPageClient.tsx |
| 1,183 | src/app/globals.css |
| 1,169 | src/lib/student-archive.ts |
| 1,157 | src/lib/intake/pdf-stamped-packet.ts |
| 1,148 | src/lib/connect/connections.ts |
| 1,126 | src/components/teacher/SpokesStudentWorkspace.tsx |
| 1,064 | src/app/api/chat/send/route.ts |
| 1,036 | src/lib/nudges/schedule.ts |
| 1,012 | src/lib/sage/agent/tools.ts |
| 1,000 | src/lib/sage/system-prompts.ts |
| 991 | src/lib/sage/agent/write-tools.ts |
| 978 | src/app/intake/IntakeClient.tsx |
| 943 | src/components/teacher/SpokesManager.tsx |
| 910 | src/components/portfolio/ResumeBuilder.tsx |
| 831 | src/lib/career/careeronestop-counseling.ts |
| 819 | src/components/teacher/AiProviderPanel.tsx |
| 810 | src/components/teacher/ClassRosterManager.tsx |
| 788 | src/lib/ai/openrouter-provider.ts |
| 787 | src/lib/goal-evidence.ts |
| 775 | src/components/orientation/OrientationWizard.tsx |
| 763 | src/lib/sage/knowledge-base.ts |
| 752 | src/lib/chat/post-response.ts |
| 752 | src/components/teacher/StudentDetail.tsx |
| 749 | src/lib/demo/closeout.ts |
| 749 | src/components/settings/SettingsView.tsx |
| 746 | src/lib/sage/agent/job-search-tools.ts |
| 729 | src/lib/ai/gemini-provider.ts |
| 725 | src/components/teacher/student-detail/OperationsTab.tsx |

14 of the 30 exceed the 800-line limit the project sets for itself (`.claude/MEMORY.md` cites it for `IntakeClient.tsx`). Test code is 179,343 lines against 191,378 app lines in `src` (`.ts/.tsx`, same test-file rule).

**F12.** Every new model has to be registered in three hand-kept lists, or a test fails: `src/lib/demo/closeout.ts` (the per-table delete plan), `src/lib/permissions/rls-tables.ts` and `src/lib/permissions/records.ts`. `src/lib/student-archive.ts` is a fourth, enforced by the offboarding benchmark. Dead models are named in all of them, so each cut below edits these files too.

## 8. Ranked cut list

Lines are non-test unless stated. "Depends on" names cuts that must land first.

### Safe now

These cuts touch no product promise. Each still needs a row count of zero on the hosted database before its DROP migration (R1).

| # | Cut | Lines saved (app / test / schema) | Risk | Depends on |
|---|---|---|---|---|
| C1 | Delete the career-campaign code and models (`src/lib/sage/campaign/`, CareerCampaign, CampaignStep) | 252 / 276 / 28 | Data: tables presumably empty (unverified). Security: removes RLS policies. Promise: none, nothing calls it. | none |
| C2 | Drop SageMemoryEdge and CareerAssessmentSnapshot; remove `memoryEdgeSchema` | 10 / 0 / 33 | As C1 | none |
| C3 | Delete WebhookSubscription, `/api/admin/webhooks`, `src/lib/webhooks.ts`; keep `automation/dispatch.ts` | 210 / 141 / 12 | Security gain: one less admin endpoint that stores outbound URLs and secrets | none |
| C4 | Delete the 15 uncalled routes that have no script or e2e user: admin/registry, class/progress, class/requirements, progression/activity, appointments/availability, coordinator/regions, readiness-check, unmatched-goals, teacher/reports/pathway-outcomes, teacher/connect/employers and its contacts route, forms assign and assignment delete, students/[id]/usage, coordinator/grant-goals/[id] | about 950 plus their tests | Promise: none visible. Registry entries go too. | C6 for the registry entries |
| C5 | Delete `/api/dev-login` (404 stub) and `/dashboard/classic` (a redirect kept for bookmarks a pre-launch product does not have); update the dev-preview scripts | 17 | none | none |
| C6 | Move `src/lib/permissions/` and its generator to `scripts/permissions/` | 4,002 / 1,455 leave `src` | No runtime change; a smaller type check for the Render build | none |
| C7 | Move the OpenRouter providers to `scripts/lib/` | 967 leave `src` | None in production; evals must import the new path | none |
| C8 | Remove `cookie`, `@types/cookie`, `@types/jspdf`; move test and build tools to `devDependencies` | 3 packages | Render's `npm ci` installs dev dependencies by default, so the build is unaffected (inference; verify on one deploy) | none |
| C9 | Merge the two signature pads and the three `escapeHtml` copies | about 450 | Low; the signature UI has browser tests | none |

Safe-now total: about 6,950 lines deleted and about 5,000 moved out of `src/`.

### Needs the owner's decision

| # | Decision | Lines (app / test) | Risk | Depends on |
|---|---|---|---|---|
| D1 | Match and Connect plus SMS nudges: keep dark, extract to a separate package or branch, or delete. Serves P5 and S4 (the DoHS export). | about 17,800 / 16,500; 9 models; 27 routes; 1 cron | Product: the only brokered-placement path, which the 2026-09-04 research memo ranks above self-directed job search (doc claim, not checked). Data: none live. | Decide with D6 |
| D2 | Authorization: pick one source (inline checks, the registry or `RolePermission`) and delete the other two | registry 2,509 + rbac 199 + 3 models | Security: highest. Requires a route-by-route permission table first. | C6 |
| D3 | Demo mode: keep for the course demo or delete before launch | 3,266 / 5,744; 1 migration; boot probes | Security gain if deleted: removes public account creation | none |
| D4 | Wagers, briefing autopilot, daily coaching, coaching arcs: keep, or fold into Sage on request | 1,744 / 1,506; 5 models; 3 crons | Product: P4 nudges. Autopilot and diagnosis are already off by default. | none |
| D5 | Gamification remnants (XP, levels, level-up celebration) | about 600, spread over 20 files | Low; issue #40 already ruled the pilot out (`.claude/MEMORY.md`) | none |
| D6 | Merge the four job-posting tables into one | about 200 schema lines plus readers in job-board and Connect | Data migration across saved and hidden jobs | D1 |
| D7 | GrantKpiSnapshot: compute the trend from SpokesRecord dates (the open plan `docs/plans/2026-10-16-grant-kpi-trend-writer.md`) or wire the writer | 111 + history route + handler + model | Population definition is the owner's call | none |
| D8 | RAG replacement with a folder of Markdown files | about 4,362 / matching tests; 2 models; the `ai_knowledge_passages` view; 2 manual routes | Product: grounding quality (Sage evals are gates). Privacy: retrieval runs under RLS today (`hybrid-retrieval.ts:372`). | Other agents' RAG reports |
| D9 | Offboarding route (193 lines, no UI): build its screen, or delete it and rely on the retention scripts | 193 | Compliance: data-subject export | none |
| D10 | Sage snippets and sage-context routes (no UI; e2e and script users) | 291 | Low | none |

### Risks

- **R1.** The only database is the hosted one (`.claude/MEMORY.md`, Known Issues). Every DROP needs a row count first, through a Terminal-panel script; this audit could not take one.
- **R2.** Each model sits in four hand-kept registries (F12) and in RLS policies. A cut that edits only `schema.prisma` fails tests or leaves orphan policies.
- **R3.** 133 routes query Prisma directly (F4), so any data-layer replacement touches more than half the API.
- **R4.** The reference counts miss nested relation writes. A model marked supporting with few references may carry more traffic through `include`.

### Could not verify

Row counts, the env vars set on Render today, whether `seed-rbac.ts` ever ran in production, the installed size of the UI libraries, and whether any external client calls the uncalled routes.
