# Project Memory

## Project Overview
- **Name**: VisionQuest
- **Description**: AI-coach portal for SPOKES workforce development. Sage is the AI coach. Production serves it from a local model, `gemma4:12b`, through the Mac relay with cloud inference blocked; Gemini 3.1 Flash Lite is the model CI's evals call. Students land on a dashboard home with Sage one tap away
- **Tech stack**: Next.js 16, TypeScript, Prisma 6, Supabase Postgres (pgvector) + Storage, Tailwind 4, Playwright
- **Repo**: https://github.com/doclegg05/VisionQuest.git · Hosted build: https://visionquest.onrender.com

## Current Status
The October summary is in `.claude/handoffs/2026-10-21-status-archive.md`. Check GitHub for current issue and pull request states.
- **Stage**: pre-launch. Not live, and not deployed to students or instructors (Britt, 2026-12-02). `CLAUDE.md`, Project Stage, has the full text.
- **Redesign on hold** — Britt parked VisionQuest on 2026-12-18. The 2026-12-28 request covers existing open work. The design stages remain unscheduled. See `docs/plans/2026-12-18-visionquest-redesign-plan.md` and the December entries in `docs/PRODUCT_DECISIONS.md`.
- **Merged to `main`**: Sage chat-first coach, the 2026-09 security wave (#185 to #202), Match & Connect and the benchmark suite (#204, dark behind flags), the charter Phases 1 to 5 (#158), log-PII lint (#164), the crisis re-cut (#173), HIG Phases 1 and 2 (#223), Sage Evals and nightly benchmarks on OpenRouter (#234, #241), the benchmark runner stack (#243, #245, #246) and the scheduled stall detectors and alert sync (#240, #244, #247).
- **December work** — The transaction tests and fixes (#306, #310), permission inventory (#322) and first-session changes (#325) merged. The permission inventory documents 35 findings. It did not change access rules.
- **SPOKES Design System** — The foundation (#239), student components (#295) and remaining components (#296, including #297) merged. ESLint flags off-palette colors in covered components.
- **Cron re-registration**: #187 (F1) is merged. The F1 owner-step record is in `docs/decisions/closed-items.md`.
- **Blocked on Britt**: the FERPA ruling on cloud fail-open (VQ-R-002 and 003), CareerOneStop credentials, the first per-role local model bake-off, and retention durations.
- **Cron Health #321** — The 2026-12-28 run stopped before connecting. Only the `cron-health` environment restricted to `main` may hold the monitor key. See the owner steps in `docs/plans/pg-cron-setup-runbook.md`.
- **Shelved**: the desktop app and per-classroom models (2026-10-15). Classes stay on the hosted app and the shared local AI host.
- **Branches**: `docs/open-items.md` lists the ones on GitHub waiting on Britt ("Branches after the 2026-12-08 cleanup").

## Last Session
- **Date**: 2026-12-28
- **Handoff**: .claude/handoffs/2026-12-28-open-work.md

## Open Items
- The backlog is `docs/open-items.md`: read its "Waiting on Britt" section before you ask Britt for a decision or plan new work, and search it for the area you are changing. Add items there, and move finished ones to `docs/decisions/closed-items.md`.
- In progress: the 2026-12-01 review findings build plan, `docs/plans/2026-12-01-review-findings-build-plan.md` (73 tasks; its Progress table has each one's state).

## History and Decisions
- Session handoffs, one file per session: `.claude/handoffs/`
- Engineering decisions log, append new rows here: `docs/decisions/engineering-log.md`
- Closed Open Items and superseded Known Issues: `docs/decisions/closed-items.md`

## Architecture Notes
- Auth: JWT in httpOnly cookies (SameSite=strict), scrypt password hashing (legacy PBKDF2 rehashed on login), TOTP MFA, `sessionVersion` invalidation
- AI providers: `src/lib/ai/` abstraction — Gemini (cloud) + Ollama (local), routed by data sensitivity (`resolveAiProvider`; student_record/staff_entered are local-only per FERPA policy); explicit safetySettings; transient-failure retry pre-first-token; prompt revisions stamped via `SAGE_PROMPT_REVISION`
- Chat: SSE streaming from `/api/chat/send` (heartbeats, disconnect handling), two-call pattern (conversation + prioritized async extraction in `src/lib/chat/post-response.ts`); token-budget-aware history trimming
- RAG: live hybrid pgvector + FTS retrieval with RRF (`src/lib/sage/hybrid-retrieval.ts`), `ProgramDocument` corpus + `catalog/` OKF layer, gating red-team/guardrail evals in CI (`.github/workflows/sage-evals.yml`)
- Safety: deterministic crisis detection (English + Spanish) with 988 safety net, structured crisis context cards to assigned instructors, failed extractions dead-lettered for teacher review
- Verification layer: orientation instructor-led steps, Sage-proposed goals, and certifications require human confirmation (intervention-queue-driven); staff reads of student data are audited
- File storage: local `./uploads/` in dev, Supabase Storage (S3-compatible) in prod
- CSRF: Origin header validation middleware for all POST/PUT/PATCH/DELETE to /api/*; Postgres RLS with spoofable-header stripping in `src/proxy.ts`
- Student routes: `(student)` route group, Teacher routes: `(teacher)` route group
- Data lifecycle: retention policy in `docs/DATA_RETENTION_POLICY.md` (durations pending OWNER-CONFIRM), admin-only offboarding with export-before-deactivate
- Sage agent: `src/lib/sage/agent/` — registry, executor (role-gated), HMAC confirm cards (`confirmation.ts`), write tools, career tools; every write ledgered in SageOperation + AuditLog
- Memory: `src/lib/sage/memory/` — RLS student-scoped, fire-and-forget extraction, weekly pg_cron consolidation
- Retrieval: hybrid pgvector+FTS RRF (`sage_hybrid_search` SQL fn); eval harnesses: `sage:rag:harness`, `sage:memory:eval`, `sage:agent:eval`
- Evals are hard gates — run all three before merging Sage-affecting changes
- Design tokens: SPOKES values in `src/app/globals.css`. Role utilities come from Tailwind 4 per-property namespaces (`--text-color-*`, `--border-color-*` read before `--color-*`), pinned by `src/app/globals.theme-utilities.test.ts`. Class sweeps: `node scripts/spokes-class-sweep.mjs`

## Known Issues
These can bite in any task. The rest are in `docs/known-issues.md`; read its section before you:
- set up a worktree, or a command fails only in this session: "Worktrees, sessions and local tools"
- write or debug a test, a benchmark, a lint rule or a CI job: "Tests, CI and type checking"
- touch RLS, a cron job, logins, the cache or an upload: "Database, scheduled jobs and server code"
- touch Sage, a local model, Ollama or an eval: "Sage and AI providers"
- change CSS, the theme or browser behavior: "Browser, CSS and theme"

- **The Render build type checks every file, tests included, under the heap set in `render.yaml`'s build command** (found 2026-12-02; every deploy from Nov 12 failed on it). CI builds on larger machines and passes, so growth shows only as a failed deploy until task TS7 adds a capped check. Measure with `node --max-old-space-size=<MB> node_modules/typescript/bin/tsc --noEmit --extendedDiagnostics` after deleting `tsconfig.tsbuildinfo`. Never set `NODE_OPTIONS` as a Render environment variable: it reaches the small running instance too. The service's Build Command is a Render dashboard setting and does not follow `render.yaml` (seen 2026-12-02, when #323's merge still built with the old command), so change both.
- **A commit message that quotes `[skip ci]` skips every workflow for that commit, and a squash merge carries it onto `main`** (found 2026-12-01 on #311). GitHub reads the phrase anywhere in the head commit's message, so a commit that only explains the phrase gets no CI, no secret scan and no Sage evals, and its required checks never report. Squash merges here copy commit messages (`squash_merge_commit_message: COMMIT_MESSAGES`), so the phrase would also skip CI on `main`; Render's `[skip render]` would skip that deploy the same way. Describe a skip phrase in words in commit messages. Check with `gh api "repos/doclegg05/VisionQuest/actions/runs?head_sha=<full sha>" --jq .total_count`.
- **No local Postgres on this Mac, and the only Supabase project is production** (2026-09-02): `.env.local` `DATABASE_URL` is the prod ref; Homebrew postgresql@16/17 are installed but stopped, Docker absent. RLS integration proof comes from the PR's CI run (hermetic pgvector container); never set `RLS_TEST_ENABLED` locally. The F1 builder validated a migration by starting an ephemeral loopback Postgres 16 with stubbed `cron`/`net`/`vault` objects and deleting it afterwards, a workable pattern for SQL that needs a real parser. Harness auto-memory holds the detail (`visionquest-only-supabase-project-is-prod`)
- **A worktree's `.env.local` is either absent or a symlink to the main checkout's production file** (corrected 2026-10-13: `festive-rosalind-3b3278` has the symlink, created 2026-08-20). Scripts that call `loadEnvFile()` then load production `DATABASE_URL`; export dummy loopback database variables first (see `docs/runbooks/openrouter-test-bench.md`). Where it is absent, it is gitignored and lives only in the main checkout, so from a worktree there is no `DATABASE_URL`, no dev server, and no Playwright run. Browser and e2e verification of a UI change is therefore not available from a worktree unless you deliberately copy the file in, which points the run at the shared dev DB (and several e2e specs mutate it). Say so plainly rather than implying a UI fix was seen working
