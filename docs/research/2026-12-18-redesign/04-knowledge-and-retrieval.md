# 04. Knowledge and retrieval (RAG) audit

Research date 2026-12-18. Static analysis of this worktree only; no database, network, build or test run. Every count below says how it was made.

## Summary

1. The production path almost certainly does not use embeddings today. The Mac relay allows only `/api/chat`, `/api/generate` and `/api/show` (`scripts/mac-relay/protocol.mjs:30-32`). The query embedding therefore fails, and `getDocumentContext` falls back to the legacy keyword scorer over document titles and curated notes, with no chunk passages (`src/lib/sage/knowledge-base-server.ts:323-370`, `:267-300`). This is inference from code plus `docs/runbooks/mac-sage-connection.md:19-20,77,214-216`. The live settings were not checked.
2. The corpus Sage can draw on is 67 enabled documents (254 body passages), not 523. The figure of 523 counts every `isActive` row, including logos, certificate images and duplicates. The ".claude/MEMORY.md" note (523 active, 54 embedded, 76 chunks) predates the 2026-09-10 rebuild and is stale (`docs/audits/2026-09-10-supabase-ai-retrieval.md:7-19`).
3. The retrieval layer is about 3,650 lines of app code, 3,650 lines of tests, about 4,100 lines of scripts, 10 migrations (647 lines), 2 tables with vector columns plus one more vector table for memory, one SQL function, one view nobody in `src/` reads, 6 environment knobs, a Python embedding bridge on the Mac, and 5 CI/benchmark suites.
4. Of 84 retrieval and answer-quality eval cases, by my sorting 41 need only structured data the app already holds (forms, certifications, platforms, static topics), 25 need document text, and 18 must get no answer at all.
5. Measured quality: keyword-only retrieval already reached strict top-3 20/20 in May 2026. Hybrid added precision (clean top-3 5/20 to 18/20). The 2026-09-10 run scored 40/40 top-3 and 36/40 clean on the 40-question set, and 17/20 source plus 6/9 abstention on the broader set. None of these numbers measure the production configuration: local `gemma4:12b`, a 2,000-character budget, no embeddings.
6. The two hybrid-quality benchmarks (`rag-retrieval`, `rag-abstention`) have never produced a number in CI, because `BENCH_PROD_READONLY_URL` is unset. The nightly grounding benchmark runs in keyword mode and has errored since 2026-12-16 on exhausted OpenRouter credits.
7. Instructors have no in-app way to add a document. Documents enter through a server folder, operator scripts and a sync API that no UI calls. Moving the source to Markdown takes nothing away from instructors that they have today.
8. My read: option E plus C (structured tools for facts, a curated Markdown card set with an in-process lexical index for the document-text questions, explicit abstention) fits the measured need and matches what production already runs. Prove it with the existing harnesses after two small changes: a backend switch and a production-equivalent budget.

## Method

- Required corpus grep: `grep -ril "rag\|retriev\|embedding\|okf\|knowledge base" docs/plans docs/superpowers docs/audits docs/research docs/runbooks | wc -l` returned 144 files. I read the files the brief named plus `docs/plans/2026-09-08-loose-ends-sprint.md`, `docs/plans/2026-09-10-sage-answer-quality-and-release-sprint.md`, `docs/runbooks/mac-sage-connection.md` and `catalog/log.md`.
- Line counts: `wc -l` on named files. "Tests" means `*.test.ts` files for the same modules.
- Nightly results: `git show <commit>:reports/benchmarks/latest/<suite>.json` for every commit that touched the file (7 commits each, 2026-12-12 to 2026-12-18).

## 1. Pipeline map, source document to cited answer

| Stage | Modules (lines) | Storage and objects | Config and jobs | Outside dependencies |
|---|---|---|---|---|
| Sources | `docs-upload/` (83 PDFs tracked in git, 24 MB), Supabase Storage bucket (holds the rest, including all `lms/` guides), `catalog/` (43 Markdown files) | `ProgramDocument` rows (`prisma/schema.prisma:1612-1670`) | `config/sage-overrides.json`, `config/catalog-allowlist.json` | Supabase Storage |
| Ingestion | `src/lib/sage/ingest.ts` (470): folder-to-metadata rules, upsert, Gemini summary for two folders, orphan sweep; `scripts/catalog/sync.mjs` (73) + `src/lib/catalog/sync.ts` (65) writes curated notes | `ProgramDocument.sageContextNote`, `usedBySage`, `isActive` | Teacher route `POST /api/teacher/documents/sage-context/sync` (43, no UI caller); scripts `sage-rag-activate` (188), `sage-rag-notes` (300), `sage-rag-triage` (475), `seed-sage-context` (51) | `GeminiProvider` for summaries (`ingest.ts:5,184`) |
| Text extraction | `src/lib/sage/extract.ts` (190), `passage-text.ts` (15); OCR only in `scripts/reindex-ai-corpus.mjs` (128) | none | manual | `pdf-parse`, `mammoth`; macOS Vision for OCR |
| Chunking | `src/lib/sage/chunking.ts` (154), about 512-token chunks with 50 overlap, page and section provenance | `DocumentChunk` (`schema.prisma:1680-1705`) with a generated `fts` tsvector | none | none |
| Embedding | `document-embedding.ts` (118), `backfill-embeddings.ts` (362), `src/lib/ai/embeddings.ts` (108), `embedding-provider.ts` (214), three provider adapters (141 + 229 + 179), types and override key (63) | `vector(768)` on `ProgramDocument`, `DocumentChunk` and `SageMemory`; HNSW indexes | `POST /api/internal/rag/backfill` (69); `sage:rag:backfill`; `migrate-embeddinggemma-index.mjs` (125) | pgvector; Gemini embeddings (cloud) or the EmbeddingGemma 2 bridge (`scripts/embeddinggemma-bridge.py`, 131 lines, Python 3.12, PyTorch, LaunchAgent on the Mac, port 11436); OpenRouter in CI |
| Retrieval | `hybrid-retrieval.ts` (425): query embedding, `sage_hybrid_search` call, four cutoffs, dedupe, title bonus, `getBestChunks`; `knowledge-base-server.ts` (378): keyword fallback, snippets, budget; `retrieval-tokens.ts` (68) | SQL function `visionquest.sage_hybrid_search` (latest body: `prisma/migrations/20260710131500_.../migration.sql`, 119 lines; optimized by `20260910124749`), view `ai_knowledge_passages` | `SAGE_RAG_ENABLED`, `SAGE_RAG_MODE`, `SAGE_RAG_MAX_DISTANCE` (0.55), `SAGE_RAG_MIN_SCORE_RATIO` (0.85), `SAGE_RAG_DISTANCE_MARGIN` (0.02), `SAGE_RAG_ABSTAIN_DISTANCE` (code default 1, `render.yaml:144` sets it) | Postgres FTS (`english` config) |
| Prompt injection | `src/lib/chat/turn-context.ts:196-221` appends `docRag`, `form` and memory blocks each turn; `system-prompts.ts:748,875` adds a keyword-matched static topic | none | budget 6,000 characters on the full tier, 2,000 on compact (`turn-context.ts:203`); compact is chosen for every Ollama provider (`src/lib/ai/provider.ts:366-367`) | none |
| Citation | `formatEntry` (`knowledge-base-server.ts:192-230`): `Link: /api/documents/download?id=<ProgramDocument.id>&mode=view`, `[Title, p.N]` labels, OCR warning; `RAG_GROUNDING_INSTRUCTION` (`system-prompts.ts:991-1000`) | download route reads `ProgramDocument` by id (`src/app/api/documents/download/route.ts:38`) | none | Supabase Storage |

Other knowledge paths that run beside document retrieval on every turn:

| Path | Where | Mechanism |
|---|---|---|
| Static program knowledge | `src/lib/sage/knowledge-base.ts:54-237` (`SPOKES_KNOWLEDGE` 952 words) | always in the full prompt; a compact version on the local tier |
| Static topics | `TOPIC_CONTENT` (16 topics, 1,653 words, `knowledge-base.ts:277-502`) + `TOPIC_KEYWORDS` | keyword match into the prompt, and the `lookup_program_info` tool with an enum of the 16 keys (`src/lib/sage/agent/tools.ts:779-816`) |
| Forms | `FORMS` registry (28 forms, `src/lib/spokes/forms.ts`), `getFormContext` (`knowledge-base.ts:675-701`), `search_forms` tool with in-process embeddings over the 28 forms (`src/lib/spokes/form-search.ts:135-143`), catalog notes read from `config/form-routing.generated.json` (`src/lib/catalog/notes.ts:19-28`) | keyword, plus vectors when embeddings work |
| Certifications, platforms | `certifications.ts` (20 entries), `platforms.ts` (11), tools `find_certification`, `open_resource` | structured lookup |
| Staff snippets | `SageSnippet` table, keyword scored (`knowledge-base-server.ts:82-146`); write API `src/app/api/teacher/sage-snippets/route.ts` has no UI caller (grep of `src/components` and `src/app` `.tsx` for `sage-snippets`: no hits) | keyword |
| Memory | `src/lib/sage/memory/retrieve.ts:70-104`: FTS (`simple`) or pgvector | keyword in local-only deployments per runbook |

F1. Retrieval has exactly one runtime caller: `appendRetrieval` in `src/lib/chat/turn-context.ts:203`. A grep for `getDocumentContext`, `hybridSearchDocuments` and `getBestChunks` outside their own modules and tests finds only that call and the chat route's test harness. The view `ai_knowledge_passages` has no reader in `src/`. Its only reader is `scripts/verify-ai-retrieval.mjs:100-114`.

F2. Production retrieval is keyword-over-notes, by strong inference. The relay refuses embedding paths (`scripts/mac-relay/protocol.mjs:32`, only `/api/chat`, `/api/generate`, `/api/show`). The runbook says embeddings are blocked under the relay (`docs/runbooks/mac-sage-connection.md:19-20,77`) and memory runs without embeddings (`:214-216`). When the query embedding throws, `hybridSearchDocuments` returns null (`hybrid-retrieval.ts:225-230`) and `getDocumentContext` uses `keywordDocumentContext` (`knowledge-base-server.ts:367-370`). That path scores only title, certification id, platform id and the first 500 characters of the note (`:95-125`) and never reads `DocumentChunk`. So the 254 passages, the hybrid SQL function and the four tuned cutoffs do no work in production. `search_forms` falls back to keyword for the same reason (`form-search.ts:143-147`). Unknown: whether `ai_provider_url` in the live SystemConfig points at the relay. Every turn also pays a failed embedding attempt first.

## 2. The corpus

| Source | Files | Words | Types | Audience |
|---|---:|---:|---|---|
| `catalog/` | 43 `.md` (37 approved nodes: 18 form, 18 program_document, 1 platform; plus index and log files) | 6,646 (`find catalog -name "*.md" -exec cat {} + \| wc -w`) | Markdown with YAML front matter | 25 STUDENT, 10 BOTH, 2 TEACHER (`grep -rh "^vq_audience:"`) |
| `catalog/documents` | 19 | 3,677 | | |
| `catalog/forms` | 19 | 2,681 | | |
| `docs-upload/` tracked | 83 (forms 28, orientation 12, students 2, teachers 41) | not measured (PDF text not extracted) | 83 PDF (`git ls-files docs-upload \| sed 's/.*\.//' \| sort \| uniq -c`); 22 file names contain "fillable" | folder rule: `teachers/` maps to TEACHER (`ingest.ts` folder switch) |
| In-code knowledge | `knowledge-base.ts` | about 2,600 (topics 1,653 + SPOKES block 952) | TypeScript strings | n/a |
| Database (from docs, not verified) | 530 `ProgramDocument` rows, 523 active, 67 enabled for Sage, 254 body passages (163 native text, 91 OCR) | | | 312 of 321 passage-view rows visible to students |

F3. The "523 active, 54 embedded, 76 chunks" note in `.claude/MEMORY.md:147` dates from 2026-09-04. The 2026-09-10 rebuild reports 67 of 67 enabled documents embedded and 254 meaningful passages, with an empty repair queue (`docs/audits/2026-09-10-supabase-ai-retrieval.md:7-19`). The EmbeddingGemma staging on 2026-10-08 counted 71 document vectors, 257 chunks and 57 memories (`docs/runbooks/embeddinggemma-2-local.md`, "Recoverable production migration"). The 463 non-enabled rows include logos, certificate images and duplicate copies. The repair-queue evidence lists 41 duplicate title families, for example four copies of one virtual background image (`docs/audits/evidence/2026-09-10-supabase-ai-repair-queue.json`). The "triage over 523 documents" open item is a triage of the 463 disabled rows, most of which are not knowledge.

F4. Only 24 of the 60 distinct storage keys named in the two RAG fixtures are tracked in `docs-upload/`. 32 are under `lms/`, which lives only in Storage. Only 16 of the 60 have a catalog node. By question, 14 of 40 top questions and 12 of 20 sourced broader-fixture questions have an expected source in `catalog/`. (Node one-liner over both fixtures, `git ls-files docs-upload`, and `grep -rh "^vq_storage_key:" catalog`.)

F5. The repository is public, and 41 PDFs under `docs-upload/teachers/` are tracked in it (`.gitignore:59-70` un-ignores parts of that tree). Audience filtering therefore protects what Sage says to students, not the files themselves.

## 3. What retrieval is for

I sorted every case in `config/sage-rag-top-questions.json` (40), `config/sage-rag-eval.json` (29) and `config/sage-answer-quality-eval.json` (15). The sort is my judgment against what the registries and `TOPIC_CONTENT` hold.

| Group | Count | Examples | Where the answer already lives |
|---|---:|---|---|
| (a) needs document text | 25 | dress code rules, dental services coverage, virtual acceptable-use rules, Burlington account setup, Khan enrollment and activity report, LearningExpress registration, USA Learns activity, Aztec study steps, A Game exams, ECP instructions, sign-in rule in the orientation checklist | PDFs; 6 of the 12 platform how-to questions point at `lms/` guides only in Storage |
| (b) needs structured data the app holds | 41 | which DFA form (TS-12, WVW-25, WVW-70, PRC-1, SSP-1), where the rights and responsibilities form is, media release, attendance contract, IC3, MOS, QuickBooks, WorkKeys, Ready to Work, what Essential Education or Khan Academy is, first-day paperwork | `FORMS` (28), `certifications.ts` (20), `platforms.ts` (11), `TOPIC_CONTENT` (16), orientation packet |
| (c) needs neither; must abstain | 18 | capital of France, back-pain medication, refund policy, next GED test date, SSDI, recipes | refusal and referral instruction (`RAG_GROUNDING_INSTRUCTION`) |

By fixture: top questions a 12 / b 28 / c 0; broader fixture a 11 / b 9 / c 9; answer quality a 2 / b 4 / c 9.

F6. Half the cases (41 of 84) are form, certification or platform lookups that the app answers from typed registries and tools. The form questions are already gated by a separate deterministic benchmark (`form-ranking`, gate tier, top-1 0.917 baseline in `reports/benchmarks/baseline.json`). The document-text need is 25 cases, and they cluster in two places: about 6 policy documents and about 7 LMS platform guides.

## 4. Measured quality

| Date | Instrument and corpus | Mode | Result | Source |
|---|---|---|---|---|
| 2026-05-13 | `sage:rag:harness`, 20 questions, 30 then 50 docs | keyword | strict top-3 20/20, top-1 17 then 19 then 16/20, clean top-3 1/20 then 5/20 | `docs/plans/2026-05-13-sage-rag-activation-sprint.md:72-115` |
| 2026-06-10 | same, 50 docs | keyword baseline before hybrid | top-1 16/20, clean 5/20 | `docs/superpowers/plans/2026-06-10-phase1-semantic-rag.md:19` |
| 2026-06-24 | same | hybrid after tuning | clean 18/20 | `docs/superpowers/specs/2026-06-24-rag-chunk-citations-design.md` §1 |
| 2026-06-30 | `config/sage-rag-eval.json`, 14 cases | hybrid | first reported top-1 1/14 (harness parser bug); corrected top-1 9/14, clean 6/14, abstention 0/3, leakage 0 | `docs/superpowers/specs/2026-06-30-okf-phase1-findings-and-reassessment.md:9` |
| 2026-06-30 | `config/sage-form-eval.json`, 12 cases | form hybrid | top-1 12/12; with catalog notes in the index 10/12 | same file, table |
| 2026-07-10 | `sage-rag-eval.json` | hybrid, cutoffs retuned | clean top-3 10/20 to 15/20 | `src/lib/sage/hybrid-retrieval.ts:55-57` comment |
| 2026-08-19 | 20 questions | hybrid | top-1 15/20, top-3 20/20, clean 18/20 | `docs/plans/2026-08-19-what-better-means-charter.md:86` |
| 2026-09-10 | 40 top questions, 67 docs rebuilt | hybrid, abstain 0.40 | top-3 40/40, top-1 37/40, clean 36/40 (34/40 before repair) | `docs/audits/2026-09-10-supabase-ai-retrieval.md`, Validation |
| 2026-09-10 | broader fixture | hybrid, abstain 0.40 | source 17/20, abstention 6/9, leakage 0 | same |
| 2026-11-12 | answer-quality chat run (CI run id in the log) | hybrid, Gemini via OpenRouter | gating suites passed; calibration supplied the daily sign-in sheet for a first-day paperwork question, fixed by query expansion (`retrieval-tokens.ts:54-68`) | `docs/decisions/engineering-log.md:200` |
| 2026-12-12 to 12-16 | nightly `sage-grounding`, 3 cases | keyword, notes-only catalog seed | pass_rate 1 (5 runs) | `reports/benchmarks/latest/sage-grounding.json` history |
| 2026-12-16, 12-18 | same | | error: OpenRouter 402, credits exhausted | same |
| every nightly | `rag-retrieval`, `rag-abstention` | | skipped: `BENCH_PROD_READONLY_URL` not set | `reports/benchmarks/latest/rag-*.json` |

What failed and why:

- Abstention. Three near-miss lures (back-pain medication, refund policy, GED date) still return reference material at the 0.40 floor. A distance gate cannot separate a related-topic lure from a real question (`config/benchmarks/rag-abstention.json` reason text). The answer-time instruction (`system-prompts.ts:991-1000`) carries this, not retrieval.
- Sibling confusion. Similar forms crowd the top three. The OKF work showed that adding "when not to use" text to an index makes it worse, because negation reads as matching tokens (`src/lib/catalog/sync.ts:9-14`, `schema.ts:38-42`).
- Instrument errors. One parser bug turned 9/14 into 1/14 for a day. Fixture expectations named disabled documents (3 of the 20 broader-fixture misses on 2026-09-10).

F7. Keyword retrieval already found the right document in the top three for 20 of 20 questions in May. Hybrid's measured gain is precision (clean top-3), and part of that gain came from curated notes and dedupe that a lexical index would also get.

F8. No recorded number describes production. The harnesses use a 6,000-character budget (`scripts/sage-chat-harness.mjs:413`, `scripts/sage-rag-harness.mjs` default), Gemini 3.1 Flash Lite through OpenRouter, and hybrid mode. Production runs `gemma4:12b` on the compact tier with a 2,000-character budget and, per F2, keyword mode. The nightly grounding suite does run keyword mode (`scripts/bench/suites/sage-grounding.mjs:60-67`), but on 3 cases and a cloud model.

## 5. Full cost of the retrieval layer

| Item | Count | How counted |
|---|---:|---|
| App code: retrieval (`hybrid-retrieval`, `knowledge-base-server`, `retrieval-tokens`, `passage-text`) | 886 lines | `wc -l` |
| App code: ingest, extract, chunk, embed, backfill | 1,294 lines (extract 190 is shared with attachment classification and file gist) | `wc -l` |
| App code: embedding providers (`src/lib/ai/*embedding*`, `embeddings.ts`) | 934 lines | `wc -l` |
| App code: catalog (`src/lib/catalog/*.ts`, non-test) | 341 lines | `wc -l` |
| API routes: internal backfill, sage-context PATCH, sync | 203 lines | `wc -l` |
| Tests for the above | 1,929 (sage) + 1,383 (ai embedding) + 333 (catalog) = 3,645 lines | `wc -l` on matching `*.test.ts` |
| Scripts (RAG ops, harness, triage, catalog, bench suites, bridge, migration tool) | about 4,100 lines in 30 files | `wc -l` on the list in §1 plus bench suites |
| Migrations | 10 folders, 647 lines | `ls prisma/migrations \| grep` for pgvector, embeddings, hybrid, chunk, retrieval |
| Tables and objects | `ProgramDocument.embedding`, `embeddingModel`; `DocumentChunk`; `SageMemory.embedding`; `SageSnippet`; function `sage_hybrid_search`; view `ai_knowledge_passages`; 2 HNSW + 1 GIN indexes; RLS policies `document_chunk_read`, `document_chunk_write`, `document_chunk_tree_reader_no_insert`; legacy `SourceDocument`, `ContentChunk`, `EmbeddingJob` outside Prisma (`00000000000000_baseline/migration.sql:4202-4255`) | | schema and migration grep |
| Config files | `sage-rag-*.json` (4), `sage-answer-quality-*.json` (3), `catalog-allowlist.json`, `sage-overrides.json`, `form-routing.generated.json`, `config/benchmarks/{rag-retrieval,rag-abstention,sage-grounding,form-ranking}.json` | 13 | `ls config` |
| Environment knobs | 6 `SAGE_RAG_*` | | `hybrid-retrieval.ts`, `knowledge-base-server.ts` |
| npm scripts | 13 (`sage:rag:*` 7, `catalog:*` 4, `sage:index:integrity`, `test:embeddingindex`) | | `grep package.json` |
| CI | Sage Evals answer-quality step (informational, `.github/workflows/sage-evals.yml:205-220`); nightly `sage-grounding`, `rag-retrieval`, `rag-abstention`; gate `form-ranking`; catalog seed step (`benchmarks.yml:126-131`) | 5 | |
| Runtime dependencies | pgvector; an embedding host (Gemini key, or the Mac bridge with Python, PyTorch, a pinned 768-dim checkpoint and a LaunchAgent); `pdf-parse`, `mammoth`, `gray-matter`; macOS Vision for OCR | | |
| Operating work owed | dispose of 463 disabled rows; run the EmbeddingGemma index migration and build a secured route to the bridge (`embeddinggemma-2-local.md`, "activation boundary"); set `BENCH_PROD_READONLY_URL`; refill OpenRouter credits; the career-grounding Phase B upload (`docs/runbooks/career-grounding-sync.md` §1-2) | | docs, not verified |

## 6. History

| Date | Layer added | Why, in one line | Doc |
|---|---|---|---|
| 2026-03-17 | Static knowledge base and keyword topics | Give Sage program facts in the prompt | first commit of `knowledge-base.ts` |
| 2026-04-07 | `ProgramDocument` ingestion with keyword scoring and summaries | Sage had a retrieval path and zero documents. The design deferred pgvector "until corpus exceeds ~200 active documents" | `docs/superpowers/specs/2026-04-07-sage-rag-ingestion-design.md`, Non-Goals |
| 2026-05-13 | Curated notes, activation batches, source-based harness | Clean top-3 was 1/20 | `docs/plans/2026-05-13-sage-rag-activation-sprint.md` |
| 2026-06-10 | pgvector, FTS, RRF hybrid, cutoffs | Raise clean top-3 from 5/20 | `docs/superpowers/plans/2026-06-10-phase1-semantic-rag.md` |
| 2026-06-24 | Chunks with page provenance and citations | Sage ranked the right document but read only its blurb | `2026-06-24-rag-chunk-citations-design.md` §1 |
| 2026-06-25 | Form search with in-process vectors | Wrong forms retrieved | `src/lib/spokes/form-search.ts` header |
| 2026-06-30 | OKF catalog (`catalog/`) | Owner complaint: "the AI makes a lot of mistakes by retrieving incorrect forms or information" | `2026-06-30-okf-catalog-codex-review.md` §1 |
| 2026-07-01 | Abstention floor (default off); metadata rerank descoped | Off-topic queries got documents; no measured failure for the rerank to fix | `2026-07-01-metadata-aware-doc-rag-design.md` |
| 2026-07-02, 07-10 | Embedding-model provenance guard; chunk text in FTS; storage key returned | Mixed vector spaces; duplicate titles | migrations `20260702*`, `20260710131500` |
| 2026-09-10 | Rebuilt 67-document corpus with OCR; SQL optimization; passage view | 23 enabled documents had no passages; parser noise | `docs/audits/2026-09-10-supabase-ai-retrieval.md` |
| 2026-10-08 | EmbeddingGemma 2 bridge on the Mac | Local-only embeddings | `docs/PRODUCT_DECISIONS.md:415-423`, runbook |
| 2026-11-12 | Onboarding paperwork query expansion | Sign-in sheet returned for first-day paperwork | `docs/decisions/engineering-log.md:200` |

What the OKF reviews found (2026-06-30): the catalog content was sound, but feeding curated notes into the index regressed form top-1 from 12/12 to 10/12. The reviewers then found that the doc-RAG "regression" was a harness parser bug. The decision was to keep notes at answer time only (`docs/superpowers/2026-06-30-okf-catalog-handoff.md:64`). The handoff also recorded that `sageContextNote` both feeds the embedding and is the summary Sage reads, so the two cannot be improved separately (`:74`).

F9. The vector layer was built for a corpus that never grew. The April design set about 200 active documents as the threshold for pgvector. The enabled corpus peaked at 67.

## 7. A file-based replacement, judged from the code

### (a) Call sites and the interface to satisfy

| Consumer | Call | What it needs back |
|---|---|---|
| Chat turn | `getDocumentContext(userMessage, "student" \| "staff", 3, 2000 \| 6000, { studentId, signal })` at `turn-context.ts:203` | one string block headed `PROGRAM DOCUMENT REFERENCE`, or `""`; audience filter by role; at most 3 sources; budget trimming that drops passages before sources (`knowledge-base-server.ts:240-265`); links of the form `/api/documents/download?id=<ProgramDocument.id>&mode=view`; `[Title, p.N]` labels, or title-and-section labels when there is no page; abort on Stop |
| `sage-rag-harness`, `sage-chat-harness` grounding family | same function | the `Link: ...id=` format, which the harness parses (`scripts/sage-rag-harness.mjs:48-60`), and ids that resolve to a `storageKey` in the database |
| Static topics, `lookup_program_info`, `search_forms`, `getFormContext` | separate paths | unaffected; they are already file- or code-based |

The download route, the Library pages (`src/app/(teacher)/teacher/library/page.tsx`, `(admin)/admin/library/page.tsx`, via `LibraryBrowser` and `GET /api/documents`) and the view-tracking XP event all read `ProgramDocument`. A replacement should keep `ProgramDocument` as the file registry and replace only its retrieval columns.

### (b) What could be deleted

| Item | Lines or objects | Condition |
|---|---|---|
| `hybrid-retrieval.ts` | 425 + its 2 test files | any of B to E (B keeps an FTS-only rewrite) |
| `document-embedding.ts`, `chunking.ts`, the document half of `backfill-embeddings.ts` | 118 + 154 + about 290 | C, D, E |
| `ingest.ts` | 470 (keep folder-to-metadata rules if Storage sync stays) | C, D, E |
| `src/lib/ai/*embedding*`, `embeddings.ts` | 934 + 1,383 test lines | only if memory and form search also go lexical (production already runs them that way, F2) |
| Routes `internal/rag/backfill`, `sage-context` PATCH and sync | 203 | C, D, E |
| Scripts: backfill, reindex, integrity, verify, activate, notes, triage, audit, metadata-audit, calibrate-abstention, preflight, migrate-embeddinggemma, bridge | about 2,600 lines | C, D, E |
| Objects | `DocumentChunk`, `ProgramDocument.embedding` and `embeddingModel`, `sage_hybrid_search`, `ai_knowledge_passages`, HNSW and GIN indexes, 3 chunk policies, legacy `SourceDocument`, `ContentChunk`, `EmbeddingJob`; the pgvector extension only if `SageMemory.embedding` goes too | one forward migration |
| Runtime | the Mac embedding bridge, its LaunchAgent and Python stack; the pending index migration and secured route | if no embeddings anywhere |
| Env knobs | 4 of 6 `SAGE_RAG_*` (keep an on/off switch) | C, D, E |

Applied migrations stay in the ledger; deletion is a new migration that drops objects.

### (c) What would be lost

| Capability | Today in code | Today in production (F2) | Loss under C or E |
|---|---|---|---|
| Paraphrase matching | embeddings plus curated aliases ("papers I gotta sign", "work folder") | aliases in notes only | small if cards carry aliases; must be proven on the 4 low-literacy cases |
| Spanish queries | multilingual embeddings could match; FTS is `english`; no Spanish case in any RAG fixture | keyword over English notes, so effectively none | none against production; unknown against the code's potential |
| Audience filter and RLS | SQL filter plus `document_chunk_read` policy | keyword path filters in Prisma (`knowledge-base-server.ts:59-61`) under RLS | RLS defense in depth for program content; the app-side filter remains. The content is program material, not student data, and teacher PDFs are already public (F5) |
| Page-level citations | chunk page numbers | none (keyword path cites the title only) | page numbers, unless cards carry them |
| Runtime documents from instructors | none: no UI calls the sync or PATCH routes (grep of `src/components` and `src/app` `.tsx` for `sage-context`: no hits) | none | nothing |
| OCR text of scanned guides | 91 OCR passages | unused | the 91 passages, unless transcribed into cards once |

### (d) How documents get in today, and what changes

Today a document reaches Sage through one of these: a file placed in the server's `docs-upload/` plus a sync call (`ingest.ts:253`); a catalog node plus `npm run catalog:sync -- --apply` with database credentials (`scripts/catalog/sync.mjs:42-68`); or the triage, activate and notes scripts against `.env.local`. Every path needs a developer, database credentials, Storage credentials or the OCR workflow on a Mac. An instructor can only browse the Library.

R1. The sync route is dangerous on the hosted build. It marks as not used by Sage every enabled document whose key is missing from the local `docs-upload/` tree (`ingest.ts:444-460`). The hosted tree holds only the 83 tracked PDFs (inference: Render builds from the git checkout), so one teacher POST would disable every enabled `lms/` guide. The runbook calls this the "orphan trap" (`career-grounding-sync.md:52`). The rate limit (`sync/route.ts:15`) does not prevent it.

R2. The PATCH route updates `sageContextNote` without re-embedding the document vector, so the semantic leg drifts from the note Sage reads. It also parses `req.json()` without Zod (`sage-context/route.ts:36-66`), against `.claude/rules/security.md`.

With a Markdown folder as the source, an instructor change becomes a text edit plus a pull request, or an in-app editor that writes the card. With an Obsidian vault, the instructor edits notes in a desktop app, and a sync step (git, or a file upload) brings the vault into the repo or Storage. Either is a new workflow, but it replaces a developer-only process, not an instructor one. The PDF files still need a home for the download link: Storage plus a `ProgramDocument` row, as today.

### (e) Can the existing harness compare two backends offline?

Partly. `scripts/sage-rag-harness.mjs` calls the real `getDocumentContext`, takes `--fixture`, `--role`, `--maxResults` and `--tokenBudgetChars`, and grades by source key. The backend switch is only `SAGE_RAG_MODE=hybrid|keyword` plus the threshold knobs. A hermetic corpus exists: `scripts/bench/seed-catalog-corpus.mjs` (159 lines) seeds `ProgramDocument` rows from `catalog/`, notes only, with optional embeddings through the eval-only OpenRouter override. What a fair comparison would take:

1. A third mode (`SAGE_RAG_MODE=files`) behind the same function and output format, with ids mapped to `ProgramDocument` rows by storage key.
2. Cards for the 44 fixture keys with no catalog node (F4), or the comparison only measures coverage.
3. Runs at the production budget (2,000) and on `gemma4:12b` for the chat harness, which today hard-codes 6,000 (`sage-chat-harness.mjs:413`).
4. Embeddings for the hybrid arm in a hermetic database: possible through the OpenRouter override, but the arm then measures Gemini embeddings, not EmbeddingGemma.

## 8. Five options, judged from the internals

| Option | Deletes | Risks | Proof with existing evals |
|---|---|---|---|
| A. Keep hybrid, finish the backfill | nothing | Needs a secured embedding route to the Mac (not built), the index migration, an always-on Python bridge, and the 463-row triage. Keeps about 11,000 lines across code, tests and scripts for 67 documents. Production keeps the keyword fallback until all that lands (F2) | Already measured best on the 40-question set, but on cloud models; must add a production-config run |
| B. Postgres FTS only | embeddings for documents, bridge, cutoffs, chunk vectors; keeps `DocumentChunk.fts` and a simplified SQL function | Loses semantic paraphrase. Keeps database objects, migrations and RLS for program text that is public. An FTS-only leg was never measured on its own | Set the harness to an FTS-only function; run both fixtures at 2,000 characters; compare to the 2026-09-10 numbers |
| C. Curated Markdown folder, in-process lexical index, navigable table of contents | §7(b) list; Storage stays for PDFs | Must write about 44 more cards to cover the fixtures. Card curation becomes the ongoing job. A table of contents the model navigates costs tool calls on a 12B local model; tool selection on gemma4 measured 62.2% on 2026-10-15 (`.claude/MEMORY.md`, open item on the per-role bake-off) | Seam in §7(e); run `sage-rag-harness` on both fixtures plus the 3 grounding and 15 answer-quality cases; must meet top-3 40/40, clean at least 36/40, source 17/20, abstention at least 6/9, leakage 0 |
| D. Obsidian vault as authoring surface, synced into C | same as C | Adds a sync step and a desktop tool; wiki links and plug-in syntax must be stripped or validated (`scripts/catalog/validate.mjs`, 109 lines, already validates front matter); private vault content must not land in a public repo | Same as C; the vault changes authoring, not retrieval |
| E. No retrieval on most turns: structured tools plus a small set of policy cards | §7(b) list, plus the per-turn `docRag` injection; cards load by tool or by a strict lexical match | A question outside the tools and cards gets a referral instead of a passage. Depends on tool calling, which is the local model's weak point (see C) | 41 of 84 cases go through `form-ranking` and tool evals; the 25 document-text cases through the card harness; the 18 abstention cases through the answer-quality family |

My read: E for the 41 structured cases and the 18 abstention cases, with C's card set and lexical index for the 25 document-text cases, injected deterministically (no extra tool call) within the 2,000-character budget. This matches what production already does (keyword over curated notes), keeps citations to the PDF, and removes the embedding stack. D is an authoring choice on top of C; it does not change retrieval. Keep A only if the owner wants Sage to quote arbitrary passages from many unreviewed PDFs, which the measured questions do not ask for.

## Risks

- R1. The sync route can disable every `lms/` guide on the hosted build (§7d).
- R2. The PATCH route skips re-embedding and Zod validation (§7d).
- R3. Decisions about retrieval rest on numbers from a configuration production does not run (F8).
- R4. The hybrid benchmarks have never run in CI, and the grounding benchmark has errored since 2026-12-16 (§4).
- R5. Dropping vectors risks low-literacy paraphrase misses. The 4 low-literacy cases are the test.
- R6. Abstention on related-topic lures depends on the prompt, not retrieval, under every option (3 of 9 lures pass retrieval).
- R7. Cards in a public repository publish their text. Teacher-audience cards would be public, as the teacher PDFs already are (F5).

## Decisions for the owner

- D1. Choose among options A to E.
- D2. Should Sage quote document text, or name and link the document and summarize from a reviewed card?
- D3. Authoring surface for instructors: an in-app editor, Markdown files through pull requests, or an Obsidian vault with a sync step.
- D4. Keep vectors for Sage memory, or make memory lexical everywhere, as production already does? pgvector can be removed only if memory goes too.
- D5. Is Spanish retrieval a requirement? No fixture tests it today.
- D6. Close the 463-row triage item by archiving the disabled rows instead of reviewing them one by one.
- D7. Should the retrieval and grounding evals run the production model and budget, and who funds the eval key?

## Unknowns

- Live SystemConfig values: `ai_provider`, `ai_provider_url`, embedding model, and whether the EmbeddingGemma migration was activated.
- Current database counts; I could not query the database.
- Word and page counts of the 83 tracked PDFs; I did not extract PDF text.
- Keyword-only retrieval quality on the current 67-document corpus with the 2026-09-10 notes; no run is recorded.
