# 06. Tests, scripts, CI and operations tooling audit

Date: 2026-12-18. Static analysis of the worktree at `94e2bb75`. Nothing was run against a database, the network, a test runner or a build. Counts come from `git ls-files`, `wc -l` and small node scripts; each table says how it was counted.

## Summary

1. The quality system is about the same size as the product: 964 tracked test files (174,184 lines) under `src/` against about 195,000 app lines, plus 357 script files (58,971 lines), 44 e2e files (6,300 lines), 222 config files and 8 workflows (2,038 lines).
2. The benchmark system alone is 259 files and 65,131 lines across `scripts/bench`, `config/benchmarks` and `e2e/bench-*` (F6). Of its 51 suites, 13 measure Match & Connect, nudges or SMS, which ship dark, and 3 more measure job ingestion (F7).
3. The newest committed nightly results (2026-12-18) measured 4 of 15 nightly and watch suites. Six were skipped for missing secrets and four errored because the OpenRouter eval budget ran out (F9).
4. The gating Sage evals call `google/gemini-3.1-flash-lite` through OpenRouter (`.github/workflows/sage-evals.yml:64`), while students get local `gemma4:12b`. The safety gate measures a model production does not use (F10, R1).
5. Of 162 route test files, 125 mock the database module and 154 mock at least one module; 128 test files read source or config text to pin it (F4). These are the brittle majority.
6. The real-risk gates are strong and worth keeping: 13 database suites with pinned minimum test counts (747 tests in total), PII-in-logs lint, the OpenRouter import ban, crisis benchmarks, axe and touch-target gates, the reading-level gate, migration drift, secret scan, and two "every test file ran" checks (F11).
7. Deploy fragility on record: the Render heap failure (fixed inside `scripts/build.mjs`, but CI cannot reproduce it), the unguarded `[skip ci]` phrase, an out-of-order migration with no ordering check, and a cron health workflow that exits 2 every night while its secret is on hold (F13 to F16).
8. Recommendation: keep 14 gates; archive about 239 files and 33,900 lines of quality tooling outright (about 276 files and 44,000 lines once the benchmark runner goes), and about 80 more files with any feature the redesign cuts (Recommendation section).

## Evidence

### Q1. Script inventory by purpose

Method: every tracked file under `scripts/` (356 tracked plus `scripts/ci/unwired-tests.txt`) was assigned to a purpose by path pattern. A file counts as referenced when its path or base name appears in `package.json`, any file under `.github/`, `render.yaml` or `Dockerfile`, any doc (`docs/`, `.claude/`, root Markdown), or another code file. Script: `$TMPDIR/refs.mjs` and `$TMPDIR/cat.mjs`, both throwaway.

| Purpose | Files | Lines | Test files | Named in package.json | Named in a workflow | Named in docs | Orphans |
|---|---|---|---|---|---|---|---|
| Benchmarks (`scripts/bench`) | 147 | 24,674 | 56 | 4 | 5 | 31 | 0 |
| Sage evals and RAG tools (`sage-*`, eval libs) | 44 | 11,448 | 4 | 24 | 6 | 31 | 0 |
| Database backfills, preflights, RLS checks | 21 | 3,016 | 6 | 11 | 1 | 12 | 0 |
| Mac relay and local AI host (`mac-relay/`, `ollama-relay`, `.ps1`, `.bat`, embedding bridge) | 14 | 2,253 | 3 | 3 | 1 | 11 | 1 |
| Terminal helpers (`scripts/terminal`) | 10 | 2,243 | 4 | 0 | 0 | 7 | 0 |
| Readiness and launch gates (`scripts/readiness`) | 12 | 2,186 | 5 | 1 | 2 | 3 | 0 |
| CI helpers (`scripts/ci`) | 21 | 2,078 | 13 | 0 | 8 | 5 | 0 |
| Smoke and UAT (includes 4 Python files) | 11 | 1,644 | 0 | 5 | 0 | 5 | 2 |
| Seeds | 8 | 1,625 | 0 | 4 | 2 | 5 | 0 |
| UI and design sweeps, readability gate | 6 | 1,202 | 0 | 1 | 1 | 5 | 1 |
| Ops jobs and cron (`cron-*`, `run-*`, retention, backup) | 11 | 1,159 | 0 | 5 | 1 | 9 | 1 |
| Shared libs (other) | 9 | 1,108 | 1 | 1 | 0 | 7 | 0 |
| Developer preview (macOS) | 8 | 915 | 2 | 3 | 0 | 5 | 0 |
| Reports (pathway outcomes, DoHS, demo closeout, PDF) | 4 | 757 | 0 | 2 | 0 | 3 | 1 |
| Admin one-offs (promote, cleanup, upload, OCR) | 7 | 690 | 0 | 2 | 0 | 4 | 2 |
| Pipeline and API-auth validators | 3 | 463 | 0 | 3 | 0 | 2 | 0 |
| Memory and handoff validators (`scripts/memory`) | 4 | 400 | 2 | 1 | 0 | 4 | 0 |
| Build and deploy | 5 | 304 | 1 | 3 | 1 | 4 | 0 |
| Catalog tools (`scripts/catalog`) | 4 | 276 | 0 | 4 | 1 | 4 | 0 |
| Ops status (`scripts/ops`) | 2 | 172 | 0 | 0 | 2 | 0 | 0 |
| Git hooks | 2 | 143 | 1 | 0 | 0 | 2 | 0 |
| Permission docs generators (`scripts/permissions`) | 3 | 126 | 0 | 0 | 0 | 0 | 0 |
| Platform map | 1 | 89 | 0 | 1 | 1 | 1 | 0 |
| Total | 357 | 58,971 | | | | | 8 |

Column counts are files in the row that match; a file can match several columns. Test files under `__tests__` count as referenced because a glob in `package.json` runs them (`bench:test`, `test:process-tools`, `readiness:test`).

F1. Eight scripts are referenced by nothing (1,271 lines): `scripts/automation-sample-event.mjs`, `scripts/cleanup-broken-documents.mjs`, `scripts/fix-hardcoded-theme-colors.mjs`, `scripts/mac-relay/install.mjs`, `scripts/md_to_pdf_cost_analysis.py`, `scripts/test-concurrent-job-claim.mjs`, `scripts/uat_security_question_reset.py`, `scripts/ui_layout_audit.py`. Nineteen more (1,800 lines) are named only in docs, never by `package.json`, a workflow or code, among them four `run-*.mjs` cron stand-ins, `verify-prisma-merge.mjs`, `verify-dashboard-ui.mjs`, `reindex-ai-corpus.mjs` and `start-sage-tunnel.bat`. The doc mentions may be stale; a person would have to read each before deleting it.

F2. Only 39 of the 100 npm scripts appear in a workflow `run:` line (node scan of `.github/` for `npm run <name>`). Most of the rest are operator tools for a database that has no students in it yet. The 100 include 13 single-suite database test aliases (`test:rls` through `test:embeddingindex`, `package.json` scripts) that exist so CI can pin each suite's test count.

F3. Python is a second runtime for the quality system. CI installs Python 3.13 and Python Playwright only to run `scripts/smoke_public_routes.py` and `scripts/smoke_api_routes.py`, which `scripts/run-smoke-public-routes.mjs:9-10` spawns. The e2e job already installs Node Playwright (`ci.yml:626-627`), so the smoke step could be ported and the Python install dropped (inference).

### Q2. CI

Workflows (`wc -l .github/workflows/*`, triggers from each `on:` block):

| Workflow | Lines | Trigger | Jobs | What it gates |
|---|---|---|---|---|
| `ci.yml` | 868 | push and PR to main | `verify` (45 steps), `e2e` (21 steps) | Lint, readability, API auth audit, pipeline validators, platform map, bench and readiness unit tests, relay and process-tool tests, script tests, unwired-test check, catalog integrity, typecheck, unit tests, reported-files check, 13 database suites, gate-tier benchmarks, build, smoke; then e2e journeys, axe, cohort demo, SPOKES screenshots, browser benchmarks, first-day gate proof |
| `sage-evals.yml` | 305 | nightly 07:27 UTC, PRs touching Sage paths (`:31-42`), dispatch | `sage-evals`, `sage-memory-eval`, `catalog-drift`, `sage-freshness-eval` | Red-team (gating), quality (informational), tool selection at 75% (gating), chat harness families (gating), memory retrieval at 90% (gating), freshness |
| `benchmarks.yml` | 533 | nightly 06:00 UTC (`:42`), dispatch | `benchmarks`, `commit-results`, `monitor` | Nightly and watch tiers; opens a regression issue; commits results through a PR |
| `cron-health.yml` | 117 | nightly 06:41 UTC (`:19`) | `cron-health`, `monitor` | Reads pg_cron health through `CRON_CHECK_DATABASE_URL` |
| `sage-uptime.yml` | 57 | every 5 minutes (`:5`) | `uptime`, `monitor` | App health, Sage connected, production not behind main by over 30 minutes (`scripts/readiness/uptime.mjs:1-22`) |
| `keep-render-warm.yml` | 29 | every 12 minutes (`:8`) | `ping` | Curls `/api/health` |
| `ops-status.yml` | 55 | dispatch only | `status` | Prints production status after a shape check |
| `secret-scan.yml` | 74 | push, PR, dispatch | `gitleaks` | Checksum-pinned Gitleaks over the event's commits |

Scheduled load: 288 uptime runs a day with a monitor job each, 120 warm pings, and one run each of benchmarks, Sage evals and cron health, about 700 scheduled jobs a day (computed from the cron expressions). The repository is public, so standard GitHub-hosted minutes cost nothing (general GitHub pricing, not verified for this account).

Required checks: unknown. Branch protection on `main` exists; the 2026-09-11 decision to land nightly results through a PR says protection rejected a direct push (`docs/decisions/engineering-log.md:61`). Which checks are required is a GitHub setting the repo does not record. `.claude/MEMORY.md:37` says `grok-review` is not required.

Durations: no workflow run time is recorded in the repo. The only measured durations are benchmark `durationMs` fields; the nightly `coverage` suite took 423,141 ms, about 7 minutes (`reports/benchmarks/latest/coverage.json`). Unit and e2e step times are unknown without the GitHub API, which this audit did not call.

Known flaky checks (from `.claude/MEMORY.md` Known Issues and Open Items, which are point-in-time notes; the code was checked where noted):

| Check | Symptom | Source | Code check |
|---|---|---|---|
| ReDoS timing-ratio tests | A pattern read 13.0x against a 10x bar on a CI runner | MEMORY `:63`, `:191` | `src/lib/sage/agent/explain-faithfulness.test.ts:421-439` takes the median of timed rounds |
| Evidence-gap escalation route test | `daysAgo(14)` runs after the route reads the clock | MEMORY `:35` | `src/app/api/internal/evidence-gap-detection/route.test.ts:168` |
| e2e strict locators | Streamed segment exists twice for about 200 ms | MEMORY `:203` | Fixed by scoping to `#main-content`, per the note |
| e2e logins | Per-account limiter at 5 attempts, Playwright retries triple the spend | MEMORY `:242` | `ci.yml:687-701, 744-810` re-run the seed between invocations to clear buckets |
| `sage-memory-eval` | 89.3% against a 90% floor, rerun passed | MEMORY `:51` | not verifiable statically |
| Model-backed evals | Tool selection is not deterministic at temperature 0; gating uses 2-of-3 votes | `sage-evals.yml:138-149` | |

Cost of the nightly evals and benchmarks. `docs/runbooks/sage-eval-budget.md:35` records that one run of the three gating evals cost $0.10 to $0.17 in October 2026. Nightly runs alone would be about $3 to $5 a month, plus every PR that touches Sage paths, plus the four OpenRouter-backed nightly benchmark suites, whose cost is not recorded (inference from the runbook figure). The key has a spending limit. On 2026-12-18 it was spent: four suites errored with "OpenRouter eval budget exhausted" (`reports/benchmarks/latest/explain-faithfulness.json`, `sage-grounding.json`). Whether that night's Sage Evals workflow also read NOT RUN is unknown.

### Q3. The test suite

Counts: `git ls-files 'src/**/*.test.ts' 'src/**/*.test.tsx'` (964 files, 174,184 lines). Code lines are non-test `.ts`, `.tsx`, `.mjs` and `.js` files in the same folder.

| Kind | Files | Lines | How identified |
|---|---|---|---|
| Unit and component tests, `src/lib` | 571 | 115,331 | path |
| Unit and component tests, `src/components` | 182 | 19,658 | path |
| Route tests, `src/app/api` | 162 | 34,679 | path |
| Page and layout tests, rest of `src/app` | 49 | 4,516 | path |
| Database-backed suites (real Postgres in CI) | 15 | about 10,000 | `*.db.test.ts` (13) plus `rls.test.ts` (5,584 lines) and `org-tree-rls.test.ts` (661) |
| Browser e2e specs | 31 specs, 44 files | 6,300 | `e2e/` |
| of which accessibility | 4 | 487 | `a11y.spec.ts`, `a11y-authenticated.spec.ts`, `bench-axe-authenticated`, `bench-touch-targets` |
| of which benchmark collectors | 7 | 1,485 | `e2e/bench-*` |
| Script tests (`scripts/**/*.test.mjs`) | 88 | not summed | path |

Test-to-code ratio by area (test lines / code lines):

| Area | Test lines | Code lines | Ratio |
|---|---|---|---|
| `src/lib` overall | 115,331 | 106,374 | 1.08 |
| `src/lib` top-level files | 41,690 | 28,833 | 1.45 |
| `src/lib/ai` | 11,895 | 8,485 | 1.40 |
| `src/lib/sage` | 22,487 | 23,253 | 0.97 |
| `src/lib/connect` | 8,093 | 8,978 | 0.90 |
| `src/lib/demo` | 5,081 | 3,929 | 1.29 |
| `src/lib/readiness` | 1,729 | 260 | 6.65 |
| `src/lib/permissions` | 1,245 | 4,212 | 0.30 |
| `src/lib/registry` | 324 | 2,509 | 0.13 |
| `src/app/api` | 34,679 | 25,220 | 1.38 |
| `src/components` | 19,658 | 55,882 | 0.35 |

The nightly coverage suite reports 75.2% line coverage over 1,165 of 1,168 eligible files, with 253 untested modules and 193 import failures (`reports/benchmarks/latest/coverage.json`).

F4. Brittle patterns (counted with `grep -l` over the 964 test files):

| Pattern | Files | Note |
|---|---|---|
| `mock.module(` | 404 (1,388 calls) | Node's experimental module mocks; every run needs `--experimental-test-module-mocks` |
| Mocks `@/lib/db` | 263 | 125 of the 162 route test files; average 4 module mocks per route test |
| Reads a source, CSS, SQL, YAML or script file as text | 128 | Structural pins on wording or file shape; they fail on harmless edits |
| `renderToString` or `renderToStaticMarkup` | 144 | No DOM library is installed (MEMORY `:194`), so component tests assert on HTML strings |
| `setTimeout` or sleep | 38 | |
| Wall-clock timing (`performance.now`, `hrtime`) | 4 | ReDoS and redaction speed checks |

The repo's own Known Issues name the cost of the mock-heavy shape: "A route test that mocks the module under test is green for the life of the bug it hides" (MEMORY `:253`, the `reassign-class` case).

F5. Tests that cover dark or optional features (path keyword match, so approximate and overlapping):

| Feature | Test files | Test lines | State |
|---|---|---|---|
| Match & Connect | 49 | 11,427 | dark behind `connect_enabled_classes` |
| Nudges | 9 | 3,373 | dark behind `sms_nudges_enabled_classes` |
| SMS | 5 | 1,185 | needs Twilio keys that are not set |
| Demo and cohort demo | 45 | 8,396 | demo surface |
| Placement bridge | 9 | 1,120 | off by default |
| Gamification (XP, streaks) | 11 | 2,901 | pilot verdict removed 2026-10-15 |
| Job board and jobs | 55 | 7,906 | live |

The Connect, nudge and SMS source is about 86 files and 18,000 lines (`git ls-files src | grep -iE 'connect|nudge|/sms'`).

### Q4. Process encoded in the repo

| Mechanism | Where | Size | Protects |
|---|---|---|---|
| PII-in-logs lint: 19 identifier keys, plus `Error` messages and `error:` strings | `eslint.config.mjs:47-74` | in a 472-line config | Real risk: student PII in logs |
| Student code may not read `StudentAlert` | `eslint.config.mjs:104-108` | | Real risk: a student seeing the staff crisis card |
| OpenRouter import ban outside evals | `eslint.config.mjs:120-126` | | Real risk: student data to an uncovered vendor |
| Awaited alert sync ban | `eslint.config.mjs:85-95` | | Performance incident of 2026-09-07 |
| SPOKES palette rule | `eslint-rules/spokes-palette.mjs` | 84 lines | Design consistency, partly contrast |
| `ui-copy:readability --gate` | `scripts/ui-copy-readability.mjs`, `ci.yml:69-77` | | Real risk: low-literacy users. Allowlist is empty (`config/ui-readability-allowlist.json` `exemptions: []`) |
| `audit:api-auth` | `scripts/audit-api-auth.mjs` | | Real risk: unauthenticated routes |
| Database suite wrapper with pinned `--min` counts | `scripts/ci/check-db-suite.mjs`, `ci.yml:213-408` | 747 pinned tests | Real risk: RLS and transaction regressions that would otherwise skip green |
| Every test file runs in a workflow | `scripts/ci/check-unwired-tests.mjs`, `ci.yml:154-159` | 2 listed exceptions | Silent loss of coverage |
| Every unit file reported | `scripts/ci/check-test-files-reported.mjs`, `ci.yml:204-211` | | Silent loss of coverage |
| Benchmark floors (51 suites, 32 gate tier) | `config/benchmarks/*.json`, `npm run bench:validate` | 65,131 lines with runner and fixtures | Mixed: see F7 |
| Readiness scorecard, 96 gate files | `config/readiness/gates/`, `scripts/readiness/scorecard.mjs` | 111 files, 4,550 lines | Launch bookkeeping; only its unit tests run in CI (`ci.yml:124-129`) |
| Pipeline command validators | `validate-ci-pipeline-command.mjs`, `validate-a11y-pipeline-command.mjs` | 463 lines | Agent process: `.claude/commands/*-pipeline.md` shape |
| Memory validator | `scripts/memory/validate-memory-file.mjs:6-8` | 300-line cap | Agent process |
| Handoffs, decision logs | `.claude/handoffs/` (53 files), `docs/decisions/` (313 lines), root `decisions.tsv` (261), `JOURNAL.md` (461), `handoff.md` (351) | | Agent process |
| Agent definitions and commands | `.claude/agents` (8), `.claude/commands` (9), `.claude/rules` (7), `.claude/skills` (5) | | Agent process |

F6. The benchmark system is 259 files and 65,131 lines: the runner and libs (37 files, 9,645 lines), 110 suite and suite-test files (14,882), 105 config files with 908 KB of fixtures and a 284 KB synthetic cohort, and seven e2e collectors. It duplicates the test runner's job with its own discovery, tiers, floors, baselines, regression issues and results PRs, and `docs/runbooks/benchmarks.md` (513 lines) to operate it.

F7. Benchmarks by area and whether they guard a real risk or a feature that may be cut (`config/benchmarks/*.json` `tier` and `area`):

| Area | Suites | Gate tier | Guards |
|---|---|---|---|
| connect (8) and nudges (4), plus `sms-readability`, `job-refresh`, `matching-scale`, `posting-injection` | 16 | 15 | Dark Match & Connect and SMS features, plus job-board ingestion |
| data-integrity | 6 | 6 | Real risk: RLS coverage, consent scopes, PII log grep, offboarding, migration drift (2) |
| safety | 4 | 2 | Real risk: crisis English recall at 0.98 and latency; Spanish is watch tier; FERPA routing needs a production URL |
| a11y | 4 | 4 | Real risk: axe, touch targets, reading level |
| journeys | 4 | 3 | Product flows that the redesign will change |
| performance | 6 | 3 | Query plans, job refresh, matching scale |
| retrieval and sage-quality | 7 | 1 | RAG and grounding; RAG may be replaced |
| ops | 5 | 1 | Cron drift; four need production access or a local model |
| meta, quality | 2 | 0 | `example-smoke`, coverage |

F8. Process tooling aimed at agents, not at the product, is large: 53 handoffs, 117 dated plan and spec files, a 100,891-byte `.claude/MEMORY.md` with 96 open checkbox items, and validators for the agent pipeline commands. The memory validator caps lines at 300 but not bytes (`scripts/memory/validate-memory-file.mjs:6`), so a file four times the 25 KB the global instructions ask for passes. Root `JOURNAL.md` and `handoff.md` were last changed 2026-07-21 and 2026-07-08 (`git log -1`) and describe July work.

F9. Benchmarks that never measure. In the latest committed nightly (`reports/benchmarks/latest/*.json`, 2026-12-18): `cohort-simulation`, `coverage`, `crisis-es` and `example-smoke` passed; `cost-per-student`, `cron-health`, `ferpa-routing`, `rag-abstention`, `rag-retrieval` (need `BENCH_PROD_READONLY_URL`), `sage-latency` (needs a Gemini key, which no longer exists) and `page-timing` (needs a browser) were skipped; `explain-faithfulness`, `sage-grounding`, `sage-readability` and `sage-career` errored on the exhausted budget. Four more suites are `manual` (`classroom-concurrency`, `model-bakeoff`, `career-classifier`, `backup-drill`). So 11 of 51 suites have no path to a measurement today without an owner action.

F10. The gating Sage evals measure Gemini, not the production model. `sage-evals.yml:64` pins `OPENROUTER_MODEL: google/gemini-3.1-flash-lite` and the red-team, tool-selection and harness steps call it (`:111-149`). Students get local `gemma4:12b` with the `compact` prompt tier (CLAUDE.md project overview; MEMORY `:221`). The only recorded local-model numbers (2026-10-15, a different gemma4 tag on a different host) put tool selection at 62.2%, below the 75% floor CI holds Gemini to (MEMORY `:124`). The gate protects prompt text; it says little about what students would see.

F11. The gates that protect real risks are well built and should survive any redesign: the database suites with pinned counts (`ci.yml:229-408`), PII and OpenRouter lint (`eslint.config.mjs:47-74, 120-126`), the crisis benchmarks, axe with zero violations in the gating e2e step (`ci.yml:687-690`), touch targets, the readability gate, migration drift with a shadow database (`ci.yml:440-467`), Gitleaks, and the two "every test ran" checks.

F12. CI pins a runner image (`ci.yml:519-522`: Ubuntu 26.04 cannot install Chromium for Playwright 1.59.1) and spends many steps working around its own login limiter (`ci.yml:681-810`: the seed runs again before nine later Playwright invocations, only to clear rate-limit buckets). Both are cost the redesign can remove by giving e2e a test-only auth path that never ships in production builds (inference; needs a security review).

### Q5. Build and deploy fragility on record

F13. Render heap. The type check inside `next build` needs about 2.4 GB, over Node's default; every deploy from 2026-11-12 to 2026-12-02 failed on it (MEMORY `:181`). The fix now lives in `scripts/build.mjs:1-14, 20` (`BUILD_HEAP_MB = 4096`), so the dashboard Build Command no longer matters, and `src/lib/deploy/render-build-memory.test.ts` pins it. CI builds on larger runners, so CI cannot see the next growth past 4 GB. The capped type check planned as task TS7 is not in `ci.yml` (searched for `max-old-space-size`; only `render.yaml:14` and `scripts/build.mjs` carry it). The service runs on the `starter` plan (`render.yaml:5`) and applies migrations at boot (`render.yaml:15`).

F14. `[skip ci]`. GitHub reads the phrase anywhere in a head commit message, and squash merges copy commit messages, so a commit that only mentions the phrase skips CI, the secret scan and Sage evals on `main` (MEMORY `:182`). The nightly results commits use `[skip ci] [skip render]` on purpose (`git log`, `benchmarks.yml`). No check in the repo rejects the phrase in PR commits (`grep -rn "skip ci"` finds only the benchmarks workflow, a test of it and the readability script).

F15. Out-of-order migration. `20260903120000_add_student_must_change_password` sorts before `20260905*` migrations that production applied first (MEMORY `:33`); it is migration 43 of 66 by name (`ls prisma/migrations | sort`). `prisma migrate deploy` applies it out of order. No test checks migration ordering against the production ledger. Whether production has applied it: unknown.

F16. Cron health. `cron-health.yml:54-63` exits 2 when `CRON_CHECK_DATABASE_URL` is unset, and the owner put that secret on hold because the only working value was the production admin string (MEMORY `:50`). A monitor role (`vq_cron_monitor`) and its database test now exist (`package.json` `test:cronmonitor`; `ci.yml:290-296`). Whether the secret has since been set: unknown. If not, the workflow is red every night and the monitor job keeps a `monitor-red` issue open, which teaches people to ignore it (inference). Separately, no check sees an HTTP failure from jobs that run between 06:41 and 00:41 UTC (MEMORY `:183`).

F17. The `Dockerfile` (42 lines) is not used by Render (`render.yaml:4` `runtime: node`) or any workflow. It is the only container path and matters if the redesign ships a downloadable self-hosted build.

## Risks

R1. A Sage change can pass every gate and still fail students, because the gating model is not the shipped model (F10).
R2. The monitors read red for setup reasons (cron secret, budget, missing production URL), so a real failure looks like the usual noise (F9, F16).
R3. Mock-heavy route tests stay green through behavior changes in the data layer; a redesign that reshapes the schema will break hundreds of mocks without testing anything (F4).
R4. Build memory growth past 4 GB fails only on Render (F13).
R5. A misplaced `[skip ci]` lands an unchecked commit on `main` (F14).
R6. Deleting the benchmark system without first moving its four safety and privacy floors into plain tests would drop real guards (crisis recall, PII log grep, RLS coverage, offboarding completeness).

## Decisions for the owner

D1. Should gating Sage evals run against the production model (a self-hosted runner on the Mac relay host, or a hosted open-weight gemma build), and the Gemini lane become informational?
D2. Fund the eval key at a level that covers nightly plus PR runs, or cut the nightly model suites to the ones that gate?
D3. If Match & Connect and SMS stay dark in the redesign, archive their 16 benchmark suites and tests with the feature?
D4. Set `CRON_CHECK_DATABASE_URL` to the monitor role, or disable the nightly cron health workflow until launch?
D5. Keep `keep-render-warm` (every 12 minutes) and `sage-uptime` (every 5 minutes) before launch, or move both to hourly?
D6. Is the Dockerfile the base for a downloadable build, or should it go?

## Recommendation: a lean quality system

Keep these 14 gates. Each either protects a named risk or proves the other gates ran.

| # | Gate | Today | Why it stays |
|---|---|---|---|
| 1 | Lint with the PII, `StudentAlert` and OpenRouter rules | `npm run lint` | Privacy, enforced at write time |
| 2 | Typecheck under a capped heap equal to Render's | `npm run typecheck` | Catches F13 in CI; add the cap |
| 3 | Unit tests plus "every file reported" | `npm test`, `check-test-files-reported.mjs` | Core correctness; stops silent drops |
| 4 | "Every test file runs somewhere" | `check-unwired-tests.mjs` | Same, across workflows |
| 5 | RLS and database suites with pinned counts | `check-db-suite.mjs`, `test:rls`, `test:permissionrls` | Cross-student data exposure |
| 6 | PII log grep and offboarding completeness | gate benchmarks | Privacy; move to plain tests |
| 7 | Crisis detection, English and Spanish, recall and latency | `crisis-en`, `crisis-latency`, unit tests | Safety; promote Spanish after native review |
| 8 | Sage red-team on the shipped model | `sage:redteam:eval` | Safety; fix the model mismatch (D1) |
| 9 | Axe with zero violations, public and signed in | `a11y.spec.ts`, `a11y-authenticated.spec.ts` | WCAG AA |
| 10 | Touch targets and reading level | `touch-targets`, `ui-copy:readability --gate` | Low-literacy, phone-first users |
| 11 | Migration drift, plus a new ordering check | `migration-drift*` | F15; schema safety |
| 12 | Secret scan | `secret-scan.yml` | Public repository |
| 13 | Build and public smoke, in Node only | `npm run build`, smoke | Deployability; drop Python (F3) |
| 14 | Two e2e journeys, one student and one instructor, rewritten for the new flows | `student-journey`, `teacher-loop` | One end-to-end proof per side |

Keep the tool-selection eval only if Sage keeps tool calls after the Sage audit, and run it on the shipped model.

Archive (move to an archive branch or tag, not delete in place), with counts from `wc -l` over the named files:

| Set | Files | Lines |
|---|---|---|
| Connect, nudge, SMS and job-matching benchmark suites, configs, fixtures and the connect e2e collector | 56 | 19,720 |
| Benchmark suites that cannot run today (5 production-read-only, 4 manual, `sage-latency`, `example-smoke`) | 39 | 4,989 |
| Readiness scorecard, 96 gate files and reports (keep `uptime.mjs` if the uptime check stays) | 111 | 4,550 |
| Orphan scripts (F1) | 8 | 1,271 |
| Doc-only scripts, after a read of each (F1) | 19 | 1,800 |
| Stale root process files: `JOURNAL.md`, `handoff.md`, `decisions.tsv` | 3 | 1,073 |
| Pipeline command validators | 3 | 463 |
| Total | 239 | 33,866 |

With the remaining safety and privacy floors moved into plain tests, the bespoke benchmark runner (37 files, 9,645 lines) and its runbook can go too, for about 276 files and 44,000 lines in total. If the redesign cuts Connect, SMS and the cohort demo, their source tests (roughly 80 files and 20,000 lines, overlapping counts in F5) go with the features.

Replace, rather than archive, the mock-heavy route tests as routes are rewritten: one real-database test per route family, run in the existing hermetic Postgres service, in place of four module mocks per file (F4, R3).
