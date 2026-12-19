# 08. Hosting, deployment and cost history

Research digest for the 2026-12-18 redesign. Static reading of the repository at `t3/visionquest-product-redesign-planning` (head `94e2bb75`). Nothing was run against a database, a host or the network. Docs are dated where cited. Where a doc and the code disagree, the code is reported as the current state.

## Summary

- Production today is one Render Starter web service, one Supabase project (Postgres, pgvector, Storage, pg_cron) and one Mac. The Mac runs `gemma4:12b` and dials out to the Render service over an authenticated WebSocket. `render.yaml:98-99` sets `AI_LOCAL_ONLY "true"`, so no student prompt can reach a cloud model.
- That relay accepts one Mac per Render instance and runs one inference at a time, with at most 12 requests waiting (`scripts/mac-relay/protocol.mjs:10-12`). Nothing in the code routes by class.
- The owner's 2026-12-09 plan (one Sage install per classroom, 1 to 5 students at once) reverses the 2026-10-15 decision to shelve per-classroom models (`docs/decisions/engineering-log.md:42`). The reasons for that decision were hardware (0 of 8 first replies under 10 s on a CPU-only 7.7 GB classroom PC) and secrets in a desktop app. Neither has been addressed in code.
- The only measured numbers on the current path are from 2026-10-22 on the owner's Mac. The first two students waited 70.6 s and 79.7 s for first text, and a warm turn took 4.2 s. Chat gives up at 45 s (`src/lib/ai/ollama-provider.ts:514`). No measurement with several students at once exists.
- The two cost documents disagree on cloud AI by a factor of about 7 ($50-275/yr against $1,020-1,920/yr), written 5 days apart. Two claims the funder-facing analysis makes are called false by the repo's own notes.
- 20+ owner-only steps are pending. About half exist only because of the shared hosted app plus the Mac relay plus the Cloudflare-era leftovers.

## 1. The deployment as built

### F1. Inventory

| Part | What runs | Where it is defined | Local or not |
|---|---|---|---|
| Hosted app | Next.js 16 (`package.json`), Render Starter plan, one instance, start `npm run prisma:migrate:deploy && npm start`, health check `/api/health` | `render.yaml` (235 lines) | Cloud (Render). Region unverified; recalled as Ohio in `docs/plans/2026-11-10-deployment-readiness.md` (M7). |
| Build | `NODE_OPTIONS=--max-old-space-size=4096` in the blueprint build command. The dashboard build command does not follow `render.yaml`, and deploys failed from 2026-11-12 to 2026-12-02 on heap (`engineering-log.md:215`). | `render.yaml`, Render dashboard | Cloud |
| Container image | Two-stage `node:24-alpine` standalone build, port 3000 | `Dockerfile` | Exists but is not the Render path |
| Database | Supabase Postgres with pgvector, schema `visionquest`, RLS through the `vq_app` role, `ADMIN_DATABASE_URL` for `prismaAdmin` | `prisma/`, `.claude/rules/security.md` | Cloud. AWS us-west-2, verified 2026-11-10 (readiness doc M7). This is the only database, and it is production (`.claude/MEMORY.md`, Known Issues). |
| File storage | Supabase Storage through the S3 API; R2 is a second backend in `storage.ts` | `docs/runbooks/backup-restore.md` | Cloud. Which backend is live needs owner check (same runbook). |
| Scheduled jobs | 12 pg_cron jobs calling the app over pg_net (table in F3) | `prisma/migrations/*cron*`, re-registered by `20260902120000` | Cloud (Supabase) |
| Model relay, app side | `scripts/start-production.mjs` starts the relay on `PORT` and Next on 127.0.0.1:3001. The adapter listens on 127.0.0.1:11437; the agent connects to `/__visionquest/local-ai/agent`. | `scripts/mac-relay/server.mjs` (165 lines) | Inside the Render service |
| Model relay, Mac side | `agent.mjs` dials out over WSS and forwards to Ollama on 127.0.0.1:11434. A LaunchAgent keeps it alive under `caffeinate -i`. | `scripts/mac-relay/agent.mjs`, `install.mjs`, `docs/runbooks/mac-sage-connection.md` | Local (the owner's Mac) |
| Model | `gemma4:12b` or `gemma4:12b-mlx`. Any other `VQ_MAC_RELAY_MODEL` throws. | `src/lib/ai/local-model.ts`, `protocol.mjs:5-6` | Local |
| Context and residency | 16,384 tokens, `keep_alive -1s`, reasoning off when the relay is on | `src/lib/ai/local-config.ts:94-112` | Local |
| Embeddings | Cloud embeddings are blocked under local-only, so retrieval falls back to full-text and keyword search. A local `embeddinggemma-2` bridge on :11436 was installed on the Mac 2026-10-08; production activation is pending. | `src/lib/ai/embedding-provider.ts`, `docs/runbooks/embeddinggemma-2-local.md` | Local, not active |
| Email | SMTP through nodemailer | `src/lib/email.ts:108-173`, `render.yaml` SMTP vars | Cloud provider, unverified which |
| SMS | Twilio HTTP API with env vars; no SDK package | `render.yaml` Twilio vars, `src/lib/sms.ts` | Cloud. Dark behind `sms_nudges_enabled_classes`. |
| Errors | Sentry (`@sentry/nextjs` ^10.76.2) | `DEPLOY.md:125-136` | Cloud, provisioning unverified |
| Uptime and warmth | GitHub Actions: `keep-render-warm.yml` every 12 min, `sage-uptime.yml` every 5 min, `ops-status.yml`, nightly `cron-health.yml` at 06:41 UTC | `.github/workflows/` | Cloud (GitHub) |
| Sage status | Probes relay `/health` with a 2.5 s timeout; logs `sage_disconnected` after 5 minutes down; `/api/health` reports `db` and `sage` | `src/lib/sage-availability.ts`, `src/app/api/health/route.ts` | App side |

### F2. Path of one student message (current code)

1. The browser posts to `/api/chat/send` on the Render service. CSRF origin check and JWT check run in `src/proxy.ts` and the route.
2. The route runs deterministic crisis detection on the student text (`crisis-detection.ts`). This happens before any model call.
3. `resolveAiProvider` (`src/lib/ai/provider.ts:183-216`) sees `isDemoLocalOnlyRequired()` and returns the local provider (line 192). `getPromptTier` returns `compact` for Ollama (line 366).
4. `OllamaProvider` posts to native `/api/chat` at `http://127.0.0.1:11437` with a bearer token. `assertLocalDemoTarget` refuses any other origin.
5. The relay adapter queues the request (interactive work preempts background extraction) and sends it over the WebSocket to the Mac.
6. The Mac agent forwards to Ollama on loopback, and the streamed reply returns the same way.
7. The route streams SSE to the browser. If no content arrives within 45 s, the route fails the turn. If the resolver throws, the route returns 503 with the 988 block. After the reply, memory extraction is queued as a `sage_memory` BackgroundJob row, run by a 10 s worker with a 5-minute lease.

What stays local: inference and the prompt in flight on the Mac. What does not: the prompt and reply in transit through Render's process, every stored row (Supabase), every file (Supabase Storage), and the conversation history.

### F3. Scheduled jobs (pg_cron, from migrations)

| Job | Schedule (UTC) |
|---|---|
| appointment-reminders | `0 * * * *` |
| job-processor | `*/10 * * * *` |
| cron-health-monitor | `15 * * * *` |
| connect-nudges | `30 * * * *` (inert until `app.base_url` is set) |
| sage-memory-consolidate | `10 6 * * 0` |
| sage-wager-resolve | `20 6 * * *` |
| job-board-scrape | `5 10 * * 1` |
| alert-sync | `25 10 * * *` |
| evidence-gap-detection | `35 10 * * *` |
| goal-stale-detection | `45 10 * * *` |
| sage-daily-briefing | `0 11 * * *` |
| daily-coaching | `0 13 * * *` |

Every job is an HTTP call from the database back into the single Render instance. pg_net records "succeeded" whatever the route answered, so failures between 06:41 and 00:41 UTC are invisible (`.claude/MEMORY.md`, Known Issues, 2026-10-16). The nightly check needs `CRON_CHECK_DATABASE_URL`, which is on hold because the only value that works is the production admin string and the repository is public (MEMORY Open Items, 2026-12-01).

## 2. History of hosting decisions

| Date | Decision | Reason given | Source |
|---|---|---|---|
| 2026-03-13 | Supabase Storage over Cloudflare R2 | One vendor with the database | `engineering-log.md:140` |
| 2026-04-04 | Approve local AI on a Mac Studio M4 Max 128 GB running Gemma 4 26B A4B | No API cost, data on-premises, 15-30+ concurrent users, no cloud fallback | `docs/superpowers/specs/2026-04-04-local-ai-migration-design.md` |
| 2026-04-07 | Local provider design for a CPU-only Intel PC | Hardware actually on hand | `docs/superpowers/specs/2026-04-07-local-ai-provider-design.md` |
| 2026-04-15 | Cloudflare Tunnel plus Access service token, on an always-on host | ngrok free returned 403 to the hosted app while localhost returned 200 | `docs/plans/2026-04-15-local-ai-tunnel-recommendation.md` |
| 2026-05-13 | Move Access credentials to env vars | Streams failed 502/530 with missing credentials | same doc, follow-up |
| 2026-07-02 | Lean NO-GO for the 8B CPU-only configuration | About 3 tok/s, only 4 of 18 harness cases attempted | `docs/plans/2026-07-02-local-model-acceptance-report.md` |
| 2026-08-21 | Per-role local models (later retired 2026-11-09) | Different jobs need different sizes | `docs/plans/2026-08-21-local-ai-role-models.md` |
| 2026-10-08 | Select Gemma 4 12B; stop broad bake-offs | Superseded per-role selection | `docs/plans/2026-11-09-consolidated-remaining-work.md:20` |
| 2026-10-13 | OpenRouter is a test bench only, synthetic data | No education-records agreement | `engineering-log.md:60` |
| 2026-10-15 | CI Sage evals run through OpenRouter; Google key deleted locally and in production | Key hygiene; cheap model comparisons ($0.08-1.54 per 8-run compare) | `engineering-log.md:32-39, 58-59`; MEMORY Open Items |
| 2026-10-15 | Production to move to OpenRouter (`google/gemini-3.1-flash-lite`) | Owner decision; evals 97.8% tool selection, 35/35 red-team, 9/9 harness on PR #226 | `docs/superpowers/specs/2026-10-15-production-openrouter-design.md`. Sign-off line blank. Not shipped (F5). |
| 2026-10-15 | Shelve the desktop app and per-classroom-PC models | A desktop app talking to Supabase ships database and JWT secrets in every install. The classroom PC (i5-13500T, 7.7 GB, CPU-only) got 0 of 8 first messages under 10 s, 57 s median to first word; only `gemma4:e2b` fit and its replies missed what students said. Revisit at 16 GB plus a GPU Ollama can use, prompt warming and a cache-stable prompt. | `engineering-log.md:42` |
| 2026-10-22 | Replace the Windows host and Cloudflare tunnel with the Mac relay over the Render service | Outbound connection from the Mac; no tunnel vendor | `docs/runbooks/mac-sage-connection.md` |
| 2026-11-10 | One stack used in sequence; launch scope one site, 30 students, Sage on the local model through the Mac relay | Simplest path to a demo | `engineering-log.md:197`; readiness doc |
| 2026-12-02 | Pre-launch; every deploy is a test deploy | No students or instructors | `CLAUDE.md`, Project Stage; `engineering-log.md:216` |
| 2026-12-09 | One Sage install per classroom, 1 to 5 students at once | Owner statement, newer than the repo | Coordinator brief. Not recorded in the repo. |

### F4. The tunnel choice is retired in code but not in the docs

`DEPLOY.md:229-234` still describes the Windows host, cloudflared and the 8,192-token installer. `scripts/install-local-ai-services.ps1` still installs that stack. `src/lib/ai/local-auth.ts:49-52` still builds Cloudflare Access headers and always sends an ngrok header. None of it is on the production path while `VQ_MAC_RELAY_ENABLED` is on.

### F5. OpenRouter in production was decided but never built

`getCloudProvider()` returns only `GeminiProvider` (`src/lib/ai/provider.ts:55`). No production code path calls OpenRouter. `render.yaml:87` calls "no student data goes to a cloud model" the owner's standing decision. The 2026-07-27 eval doc's status note (added 2026-10-19) records that the OpenRouter move was not shipped as of 2026-10-21. In practice the local-only fence superseded the 2026-10-15 decision. Nothing in the repo records that it was withdrawn.

## 3. Measured performance

### F6. Every latency and throughput number on record

| Date | Hardware | Model | Measurement | Source |
|---|---|---|---|---|
| 2026-04-07 | Intel i5-13500T, 32 GB, CPU-only | Gemma 4 8B Q4_K_M | TTFT 5-15 s, about 10 tok/s, 200-token reply 45-70 s | `2026-04-07-local-ai-provider-design.md` |
| 2026-07-02 | Operator PC, CPU-only (`size_vram 0`) | gemma4:latest 8B Q4 | Cold: 13.89 s load, 237 tokens in 87.27 s (about 2.7 tok/s). Warm: 0.38 s load, 220 tokens in 68.81 s (about 3.2 tok/s) | `2026-07-02-local-model-acceptance-report.md` |
| 2026-07-02 | Cloud | Gemini | p50 1,121 ms, p95 8,738 ms | same |
| 2026-07-27 | iMac M4, 32 GB, Ollama 0.32.4 | gemma4:26b-a4b-it-qat (15 GB, 100% GPU) | Cold load 11.2 s, decode 34.5 tok/s, harness p50 20.1 s, p95 84.2 s; tool selection clean mean 89.6% (86.7-91.1); red-team 0 hard, crisis 7/7 | `2026-07-27-local-ai-eval-results.md` |
| 2026-07-27 | same | 8B | Tool selection 66.7-75.6%, p50 16.9 s, p95 28.2 s; 8B and 26B do not co-reside, switching costs about 70 s | same |
| 2026-10-08 | Owner's Mac, 32 GB | embeddinggemma-2 plus chat | 4-input embedding batch 1.35 s while a 128-token chat took 12.47 s | `docs/runbooks/embeddinggemma-2-local.md` |
| 2026-10-15 | Classroom PC, i5-13500T, 7.7 GB, CPU-only | gemma4:e2b | 0 of 8 first messages under 10 s, 57 s median to first word | `engineering-log.md:42` |
| 2026-10-15 | iMac M4, 32 GB, Ollama 0.40.3 | gemma4:latest | Tool selection 62.2% (below the 75% floor), red-team 0 hard and 5 soft, crisis 6/6 at 16K context | MEMORY Open Items |
| 2026-10-22 | Owner's Mac (chip not stated in the runbook) | gemma4:12b, compact prompt plus 33 tools | First text 70.6 s and 79.7 s for the first two synthetic students; third 4.2 s (9.4 s complete); a different question 7.9 s (12.4 s) | `docs/runbooks/mac-sage-connection.md` (line 164 per readiness doc) |
| 2026-10-22 | same | same | Cache case: 7,319 tokens recognized, 6 restored, 110 s to first text. A prefix-only probe brought prompt processing to about 4 s. | same |
| 2026-10-23 | same | gemma4:12b-mlx | Warm-up about 2 minutes after a restart | same |
| 2026-11-10 | Render to Supabase | n/a | `/api/health` 530 ms; about 50 ms per database round trip; dashboard 163 round trips (M1), 190 (M3), 114 (M6) | readiness doc |
| Nightly | Cloud | Gemini | p50 1,283 ms, p95 1,816 ms | `config/sage-slo.json` notes |

The service-level bars are 6,000 ms p95 for Gemini and 90,000 ms for Ollama (`config/sage-slo.json`; `docs/SLO.md`). Local turns of 20-70 s are written down as accepted.

### F7. Numbers the repo itself calls unreliable

- The role-models doc (2026-08-21, section 3) says every earlier local number has an unrecorded host. It lists contradictions it could not resolve: 3.2 against about 10 tok/s, and 70 s per 220 tokens against about 20 s.
- The "9.0 min p50 for 15 students" figure is a projection (`classroomSize × p50`), not a run. Its premise is wrong: `scripts/sage-load-test.mjs` says nothing sets `OLLAMA_NUM_PARALLEL`, but the installer sets it to 4 (MEMORY Known Issues).
- The 2026-04-04 spec's 80-85 tok/s and 30+ concurrent users on a Mac Studio are claims. The Mac Studio was never recorded as bought.
- The 2026-07-27 doc says no honest first-token measurement exists for that host.
- The 2026-10-22 runbook figures are local measurements on the owner's Mac, labeled "not a hosted acceptance test".
- Any number taken over `/v1` before PR #230 (2026-10-15) ran at the host's default context (4,096 under 24 GiB VRAM), with silent truncation of the start of the prompt. Those runs graded a different prompt from the one students would get (MEMORY Known Issues).
- **Unknown:** time to first text with 2 to 5 students at once on any host. Readiness row E0 asks for 1, 5 and 15 students; it has not been done.

### F8. The first-text limit is shorter than the measured cold start

`FIRST_CONTENT_TIMEOUT_MS = 45_000` (`src/lib/ai/ollama-provider.ts:514`). Measured cold first text was 70.6 s and 79.7 s. Readiness risk R11 records the conflict and defers it until E0 is measured. Inference: a cold Mac fails the first one or two student turns of a session, unless something warms the model before class starts.

## 4. The cost model

### F9. What the documents say

| Line | Cost analysis (2026-04-06) | Rollout report (2026-04-01) |
|---|---|---|
| Scope | 11 counties, about 200 students | about 192 students |
| Hosting | Render Starter plus 3 crons, $10/mo | Render Standard, $28-56/mo |
| Database | Supabase Pro, $25/mo | included in total |
| Cloud AI | $50-275/yr | Gemini Flash Lite $85-160/mo ($1,020-1,920/yr); about $140/mo at 80 calls/day |
| Local AI hardware | Mac Studio $3,699 | not used |
| Email and SMS | not listed | Resend free; Twilio $8-17/mo |
| Totals | recurring $435/yr; Year 1 $4,134 | $1,700-3,100/yr; first year $1,990-4,480 |

Sources: `docs/VisionQuest_Annual_Cost_Analysis_2026.md`; `docs/VisionQuest_Regional_Rollout_Report.py`. The 2026-04-04 spec puts Year 1 at about $3,600-4,100, then $60-120/yr in electricity, against Gemini at $300-1,200/yr. It puts break-even at 3 to 5 years.

### F10. Statements the repo calls false or stale

1. Cost analysis line 25: the local path keeps "all student data on-premises". MEMORY Known Issues and the OpenRouter spec both say this is false. On the Cloudflare path, Cloudflare terminated TLS and read every prompt in plaintext. On the current path, every prompt passes through the Render process, and all stored data lives in Supabase.
2. Cost analysis line 40: "cloud AI is not an option… no cloud AI provider currently offers compliant terms". MEMORY Open Items calls this false (peers use contracted cloud models) and asks for a correction, because the document goes to funders. It is still uncorrected.
3. Cost analysis line 25: the Mac Studio "runs 70B models". No measurement in the repo supports this. The largest model measured is 26B on a 32 GB iMac.
4. "Render Starter plus 3 crons" is stale. The crons moved to pg_cron (`render.yaml:232`).
5. The rollout report says VisionQuest is "currently serving one SPOKES classroom of approximately 20 students". `CLAUDE.md` (Project Stage, 2026-12-02) says it is pre-launch with no students.
6. The two documents disagree on cloud AI cost by a factor of about 7. Neither shows its token arithmetic in a form that can be re-run.
7. The rollout report recommends forming an LLC. The funding note (`docs/plans/funding-options-monthly-subscriptions.md`, 2026-04-01) calls that a last resort.

### F11. What a classroom-install cost model would need

Inference, not documented: no cost document prices one machine per classroom. Hardware that meets the 2026-10-15 revisit bar (at least 16 GB and a GPU Ollama can use) is unpriced. The current Render plus Supabase costs would continue as long as any central service remains. Actual monthly spend is unknown, because no billing figure is recorded anywhere in the repo.

## 5. What a per-classroom or downloadable install needs that does not exist

| Need | State in the code today | Source |
|---|---|---|
| Routing by class | None. One agent per Render instance: a second Mac that connects gets `409 Conflict` (`scripts/mac-relay/server.mjs:140-142`). No class or site key in the relay protocol. | `scripts/mac-relay/server.mjs`, `protocol.mjs` |
| Several model hosts | Not possible on the hosted app. `isSafeAiProviderUrl` rejects RFC1918 addresses, so a LAN host in the classroom is refused. The only legal non-loopback shapes were the tunnel and now the relay. | role-models doc, hazards; `src/lib/ai/provider.ts` |
| Concurrency of 1 to 5 | One inference at a time per Mac (`inference-queue.mjs`), queue of 12, 3-minute deadline. Five students would wait on each other. `OLLAMA_NUM_PARALLEL` is not set on the Mac path. | `protocol.mjs:10-12` |
| Installer | Windows: `install-local-ai-services.ps1` (NSSM services, the old tunnel, 8,192 context). Mac: `install.mjs` (52 lines), a LaunchAgent. Neither installs the app, a database or the model's acceptance test. | `scripts/` |
| Updates | No update channel for the Mac agent, the model or a classroom app. Render redeploys on merge (about 5 min, readiness R2), and a deploy drops in-flight replies. | readiness doc; runbook |
| Model choice | Pinned to two tags; anything else throws. A smaller model for a weaker classroom machine would need a code change. | `local-model.ts` |
| Backups | Supabase-managed only (daily, 7 days on Pro; PITR an add-on; Storage objects never backed up). Plan tier, PITR and RPO/RTO are OWNER-CONFIRM. Nothing covers a local install. | `docs/runbooks/backup-restore.md` |
| Monitoring | One `/health` probe and one `sage_disconnected` alarm for one connection. No per-classroom health. Cron health is blind (F3). | `sage-availability.ts` |
| Identity | JWT cookies issued by the hosted app; `TEACHER_KEY`; `sessionVersion`. A desktop or classroom app that talks to Supabase directly would carry database and JWT secrets in every install (the 2026-10-15 shelving reason). | `engineering-log.md:42`; `.claude/rules/security.md` |
| Reporting to a central office | All reports (grant KPIs, DoHS export, outcomes) read the one Supabase database. No sync or export from a local store exists. | MEMORY Open Items (DoHS export, Grant KPI) |
| Embeddings and RAG | Cloud embeddings are blocked under local-only, so retrieval is keyword-only. The local embedding bridge is not active in production. Only 54 of 523 active documents are embedded (MEMORY, 2026-09-04). | embedding runbook |
| Memory | Memory rows have no embeddings under local-only; recall is by keyword. | `local-config.ts`; runbook |

### F12. The newest owner statement conflicts with the repo in four places

1. The engineering log still says per-classroom models are shelved (`engineering-log.md:42`).
2. The auto-memory file says the app has one Sage host for every class.
3. The readiness plan's launch scope is one site and 30 students on one Mac (2026-11-10).
4. The relay protocol assumes one Mac.

None of the revisit conditions from 2026-10-15 is recorded as met: classroom hardware of at least 16 GB with a usable GPU, prompt warming, and a cache-stable prompt.

## 6. Operating burden

### F13. Owner-only steps still pending

| # | Step | Source | Removed by fewer moving parts? |
|---|---|---|---|
| 1 | Paste the heap flag into the Render dashboard Build Command and deploy (OW1); the hosted build is still from Nov 11 | MEMORY Open Items | Yes, if there is no hosted build, or if the blueprint is authoritative |
| 2 | Keep the Mac powered on, logged in, Ollama running, LaunchAgent alive | relay runbook | Yes, with one host per classroom that the classroom owns. But that adds N machines. |
| 3 | `CRON_CHECK_DATABASE_URL` and the MON2 monitor role (on hold: public repo) | MEMORY Open Items | Yes, without pg_cron calling back over HTTP |
| 4 | Render `ADMIN_DATABASE_URL`, `RLS_CONTEXT_INJECTION=true`, fence and relay env vars | MEMORY, PR #207 deploy check; `render.yaml` | Partly |
| 5 | Supabase plan tier, PITR, first restore drill, RPO/RTO | backup runbook | No; any database needs this |
| 6 | Confirm which storage backend is live | backup runbook | Yes, with one backend |
| 7 | Region move (DB in us-west-2, app recalled as Ohio) (O-8) | readiness doc | Yes, if app and data are co-located |
| 8 | Re-run the Windows installer for `OLLAMA_CONTEXT_LENGTH=8192` on the shared host | MEMORY Open Items | Yes; that host is off the production path |
| 9 | Clean up Ollama and a test model on the classroom PC | MEMORY Open Items | Yes |
| 10 | Record host hardware; run the selected-model acceptance (W1, E0 at 1/5/15 students) | consolidated plan; readiness doc | No; any local model needs this |
| 11 | Activate the local embedding model in production | embedding runbook | No |
| 12 | Delete the revoked `GEMINI_API_KEY` repository secret | MEMORY Open Items | Yes |
| 13 | Enable "Allow GitHub Actions to create and approve pull requests" for nightly benchmark results | MEMORY Open Items | No |
| 14 | Correct cost analysis lines 25 and 40 before funders see it again | MEMORY Open Items | No |
| 15 | FERPA rulings D-A to D-K, VQ-R-002/003 | `docs/audits/2026-09-06-ferpa-pii-review.md` Part 8 | Partly; a fully local design narrows the questions |
| 16 | Retention durations (proposed 2026-09-07) | MEMORY Open Items | No |
| 17 | Spanish crisis native review | MEMORY Open Items | No |
| 18 | Review the out-of-order migration before deploy | MEMORY Open Items | No |
| 19 | Twilio, SMTP, Sentry, CareerOneStop credentials and provisioning | MEMORY Open Items | Partly; dropping SMS removes Twilio |
| 20 | Production backfill curl with `CRON_SECRET` | MEMORY Open Items | Yes, without a hosted internal route |
| 21 | Decide R11 (45 s first-text limit against 70-80 s cold) | readiness doc | No |

Inference: steps 1, 3, 6, 7, 8, 9, 12 and 20 exist because of the hosted Render service, the HTTP-calling pg_cron layer or the retired Windows path. Steps 5, 10, 11 and 13 to 18 survive any architecture.

## 7. Constraints any new architecture must honor

### F14. Where student-record prompts may go

- `.claude/rules/sage-ai.md` and the Architecture Notes say `student_record` and `staff_entered` prompts are local-only.
- The code disagrees in its default: `DEFAULT_AI_CLOUD_POLICY = "permissive"` (`src/lib/ai/lanes.ts:81`), and the resolver falls back to cloud when local is unavailable. De-identification fails open on an identity lookup. The local-only fence (`AI_LOCAL_ONLY`) is what holds the rule today, and boot probes refuse a production start without an explicit answer.
- Embeddings and the file-gist path never consulted the rule (FERPA review, 2026-09-06).
- No contracted cloud processor has an education-records agreement (OpenRouter spec, 2026-10-15). The owner's FERPA ruling D-A is open.

### F15. The crisis safety net

Crisis detection is deterministic, runs before and independent of the model, covers English and Spanish, appends the 988 block and raises a CRITICAL StudentAlert to assigned instructors (`crisis-detection.ts`, `crisis-safety-net.ts`; acceptance report section 4). If the provider fails, the route still returns the 988 block. Any classroom install must keep this path, and the alert must reach an instructor even when the classroom machine is offline from the central service. No such offline path exists today.

### F16. Other hard constraints

- TANF/SNAP student PII rules apply at the launch standard now (`CLAUDE.md`, Project Stage; `.claude/rules/security.md`).
- Staff reads of student data are audited (`recordStudentView`).
- RLS through `vq_app` is the second line of defense. A local database would need an equivalent.
- No secrets in any distributed install (2026-10-15 shelving reason).

### Risks

- **R1.** A classroom with 5 students on one local model at one inference at a time will queue. Measured warm turns are 4 to 12 s and cold turns are 70 to 110 s, so the fifth student could wait minutes. This is unmeasured beyond one student at a time.
- **R2.** The 45 s first-text limit fails cold sessions (F8).
- **R3.** The funder-facing cost analysis contains two statements the repo calls false (F10).
- **R4.** The relay is single-instance. Scaling Render to two instances, or a redeploy mid-turn, drops Sage.
- **R5.** The default cloud policy fails open; only the env fence prevents cloud routing. A new deployment that omits the fence variable is refused at boot, but a deployment that sets `AI_CLOUD_INFERENCE=allowed` without the FERPA ruling would route student records to Gemini.
- **R6.** Docs describe three different model paths (Cloudflare tunnel, Mac relay, OpenRouter production). An agent reading `DEPLOY.md` alone would get the wrong one.

### Owner decisions open

- **D1.** Confirm the 2026-12-09 per-classroom plan in the repo and withdraw or restate the 2026-10-15 shelving, including which revisit conditions are now met.
- **D2.** Decide whether each classroom keeps the central hosted app (classroom host as model only) or runs its own app and data. This settles identity, backups, reporting and secret distribution.
- **D3.** Minimum classroom hardware, and who buys it.
- **D4.** R11: the first-text limit and whether to warm the model before class.
- **D5.** FERPA D-A (cloud processor for de-identified prompts); this decides whether any cloud fallback is allowed when a classroom host is down.
- **D6.** Withdraw or keep the 2026-10-15 production-on-OpenRouter decision, which is unbuilt.
- **D7.** Correct or retire the two cost documents.
- **D8.** Retire the Windows installer and Cloudflare code, or keep them as a fallback.

## What could not be verified

Render region, plan and dashboard build command; Supabase plan tier and PITR; which storage backend is live; SMTP, Sentry and Twilio provisioning; the chip and memory of the Mac in the relay runbook; whether the relay is connected now; live cron health; actual monthly spend.
