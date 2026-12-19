# 16. Retrieval alternatives: files, Obsidian and lexical search, checked against outside sources

Research date 2026-12-18. This report tests the recommendation in `04-knowledge-and-retrieval.md` against outside sources. It does not repeat that audit. Labels used below:

- **Verified [Sn]**: I read the source on 2026-12-18. The source list is at the end.
- **Measured**: I ran it on this Mac (Node 24.22.1) in a scratch folder outside the repo.
- **Unverified**: the claim comes from secondary coverage or from memory, and I could not confirm it.
- **Estimate**: my own arithmetic.

No repo contents, project names or personal details went to outside services. Search queries used generic terms.

## Answer to the owner's question

Yes. VisionQuest can drop its RAG system and use a folder of Markdown files as Sage's knowledge source. An Obsidian vault can be the editor for those files, but it is not needed to make the change. The deciding facts: the corpus is about 67 documents and a few hundred passages, and production already runs keyword search over curated notes (04, F2). An in-process lexical index over the same files builds in under 100 ms and answers a query in about 1 ms (measured). Outside evidence does not show that embeddings would beat a well-curated lexical index at this size. The one real gap is paraphrase. The dress-code card never uses the word "wear", so "what do I wear to class" finds nothing useful (measured). Adding a list of real student phrasings to each card closes that gap more cheaply than vectors do. Two other approaches suit this model badly. Letting the model navigate a table of contents (PageIndex) or browse files with grep costs extra model calls, and the local model chose the correct tool only 62.2% of the time on the repo's one recorded run. So the app should pick the card itself and place it in the prompt with no tool call. Sage's per-student memories are a different case. They stay in Postgres under row-level security, recalled by a pinned profile plus Postgres full-text search. Once memory vectors go too, pgvector and the whole embedding stack can be removed.

## Findings

**F1. The small-corpus libraries work, but several are stale. Postgres's ranking is not BM25.** npm registry data (verified [S1], 2026-12-18):

| Library | License | Latest release | Ranking | Fuzzy / stemming | Runs in | Notes |
|---|---|---|---|---|---|---|
| MiniSearch | MIT | 7.2.0, 2025-09-16 | BM25+ (verified [S2]) | Levenshtein fuzzy, prefix; stemming through a custom `processTerm` hook | Node and browser | Pure JS, no dependencies, 872 KB unpacked. One maintainer. Repo last pushed 2025-09-16, 17 open issues ([S3]) |
| FlexSearch | Apache-2.0 | 0.8.212, 2025-09-06 | Its own contextual "resolution" scoring, not BM25 (verified [S4]) | Encoders and an English pack | Node and browser; SQLite, Postgres and Redis adapters | Repo pushed 2026-06-28 ([S3]) |
| Orama | Apache-2.0 per README ([S5]); GitHub's API reports "NOASSERTION" ([S3]) | 3.1.18, 2025-12-19 | BM25 listed as a feature | Typo tolerance; stemming in 30 languages | Node, browser, edge | Also does vector and hybrid search. Serialized index is 8 times MiniSearch's (measured) |
| Lunr | MIT | 2.3.9, 2020-08-19 | BM25 variant (unverified) | Stemmer built in | Node and browser | No release in six years |
| wink-bm25-text-search | MIT | 3.1.2, 2022-11-21 | BM25F | Bring your own preprocessing | Node | Stale |
| okapibm25 | MIT | 2.2.0, 2026-11-29 | Okapi BM25 | none | Node | A scoring function, not an index |
| Fuse.js | Apache-2.0 | 7.5.0, 2026-07-13 | Fuzzy string distance, not BM25 | Fuzzy only | Node and browser | Wrong tool for ranking passages |
| `node:sqlite` FTS5 | Built into Node (SQLite 3.53.4) | ships with Node 24.22.1 | `bm25()`, a documented BM25 variant with column weights (verified [S6]) | Porter stemmer, trigram, prefix indexes ([S6]) | Node server | Measured: FTS5 with the porter tokenizer works in Node 24.22.1 with no flag and no warning |
| better-sqlite3 | MIT | 13.2.0, 2026-11-14 | FTS5 | as above | Node server | Native module; not needed now that Node includes SQLite |
| Postgres FTS (already in use) | PostgreSQL | Postgres 19 current per docs | `ts_rank`, `ts_rank_cd` | Snowball stemming per config | Database | Docs: ranking functions "do not use any global information" (verified [S7]), so there is no IDF and ranking is not BM25 |

**F2. Build and query cost are negligible at this size (measured).** I split `catalog/` into its real sections: 43 files, 116 sections, 4,172 body words. I then built a synthetic set of 300 passages of about 380 words each (about 114,000 words, more than the real corpus of 254 passages). Times on this Mac, single run:

| Index | Build, 300 passages | Serialized size | 5 queries |
|---|---|---|---|
| MiniSearch 7.2.0 | 61 ms | 464 KB JSON | 7.5 ms |
| FlexSearch 0.8.212 | 89 ms | not measured | 0.6 ms |
| Orama 3.1.18 | 68 ms | 3.75 MB JSON | 4.4 ms |
| `node:sqlite` FTS5, in memory | 9 ms | n/a | 1.0 ms |

Any of these can rebuild the index at server start, or at build time into a JSON file. Index speed is not the question. Card wording is.

**F3. Lexical search fails on vocabulary mismatch, and fuzzy matching adds false hits (measured on the real catalog).** I used MiniSearch with stop words removed, title and tag boosts, and fuzzy 0.2:

| Query | Top hit, OR matching | Any card with all terms (AND) |
|---|---|---|
| dress code | Dress Code Policy (score 112) | Dress Code Policy |
| what do I wear to class | SPOKES Certifications (8.7), wrong | SPOKES Certifications, wrong: a fuzzy match |
| how do I log in to aztec | Aztec PLUS (54.5) | Aztec PLUS |
| refund policy (a lure) | Dress Code Policy (15.8) | none |
| next GED test date (a lure) | Bridge Descriptors (6.5) | none |
| capital of France (a lure) | none | none |
| papers I gotta sign first day | Student Sign-in Sheet (59.9), the known calibration miss (04 §4) | none |

The dress-code card contains neither "wear" nor "clothes". This is exactly the paraphrase gap 04 calls R5. Requiring every content word to match (AND) rejected all three lures, but it also rejected two real needs. A score threshold alone will not do (scores range from 6 to 112), and a word list alone will not do either.

**F4. Outside evidence for hybrid over BM25 at a few hundred passages is thin.**
- Anthropic's Contextual Retrieval study found that adding BM25 to embeddings lowers top-20 retrieval failure, from 5.7% (embeddings alone) to 2.9% (contextual embeddings plus contextual BM25). The same post says a knowledge base under 200,000 tokens, about 500 pages, can go into the prompt whole. Verified [S8], published 2024-09-19. The test corpora were far larger than VisionQuest's, and the model was a frontier one.
- The only small-corpus head-to-head I found used 373 chunks and 32 queries. Recall@5 was BM25 26/32, dense 26/32, hybrid 28/32. On paraphrase queries, BM25 scored 4/10 against dense 6/10; on mixed queries, BM25 10/10 against dense 8/10. The author calls it "a direction, not a significance test." Verified [S9], a blog post, so weak evidence.
- BEIR-era results show BM25 is a strong zero-shot baseline that dense models fail to beat on every dataset. Verified as Elastic's summary [S10]. Newer embedding models have improved since, so the result is dated.
- VisionQuest's own history agrees: keyword search reached strict top-3 20/20 in May 2026, and the gain from hybrid was precision, partly earned by notes and dedupe (04, F7).

Conclusion: no outside source shows that hybrid would measurably beat BM25 plus curated phrasings on this corpus. The repo's own harness is the only fair test (04 §7e).

**F5. "Vectorless" tree retrieval (PageIndex) is built for long documents and strong models.** PageIndex is MIT-licensed. It builds a table-of-contents tree per document, and an LLM reasons its way down the tree. Its examples run from 9 to 1,098 pages. It says "a basic model is sufficient" for indexing but the chat model "should be the best you can afford". It gives no count of model calls per query. Verified [S11]. Its FinanceBench score of 98.7% is the maintainers' own claim. The design solves problems VisionQuest does not have, long PDFs and too much material for the context window. It adds what VisionQuest cannot afford: serial model calls on a 12B local model whose prompt processing runs near 385 tokens per second (doc 13, F13). Each extra hop re-reads the prompt.

**F6. Agentic file search works with frontier models. No study shows it working with a local 12B model.**
- Anthropic recommends a hybrid: some context goes into the prompt up front (CLAUDE.md), and the agent fetches the rest "just in time" with glob and grep. The same post warns that "runtime exploration is slower than retrieving pre-computed data". Verified [S12], 2025-09-29.
- In "Is Grep All You Need?" (arXiv, 2026-05-14), grep generally beat vector retrieval inside agent harnesses on 116 LongMemEval questions. Scores "still depend strongly on which harness and tool-calling style is used". Verified [S13]. The abstract does not name the models.
- "Keyword search is all you need" (arXiv, 2025-12-19) reports that agentic keyword search reaches over 90% of RAG's metrics with no vector database. Verified [S14]. Models not named in the abstract.
- Claude Code is reported to have dropped an early local vector index in favor of agentic search. Unverified: only secondary sources, which disagree on where the statement was made.
- Small models are brittle in multi-step tool loops. One source reports that 1.7B search agents "hallucinate answers or struggle with syntactic requirements of tool calling". Unverified [S15], search summary only.
- The best evidence for this model is VisionQuest's own: 62.2% correct tool selection for gemma4 on one 2026-10-15 run, below the 75% floor (MEMORY).

**F7. EmbeddingGemma beside Ollama would fix the relay problem only if the relay changes too.** The relay allows only `/api/chat`, `/api/generate` and `/api/show`, and only models named in `LOCAL_MODELS` (`scripts/mac-relay/protocol.mjs`, read 2026-12-18). Ollama serves embeddings on `/api/embed`. Ollama's `embeddinggemma` tag is the 300M v1 model: a 622 MB download, a 2K context, Ollama 0.11.10 or later (verified [S16]). Google says v1 runs in under 200 MB of RAM when quantized (verified [S17], 2025-09-04). EmbeddingGemma 2, the model the repo's Python bridge targets (04 §1), has 740M parameters, an 8,192-token context, 768 dimensions, and an Apache 2.0 license (verified [S18]). I found no Ollama tag for v2. So the fallback needs three changes: add `/api/embed` and the embedding model to the relay allowlist, keep a second model loaded on the Mac, and re-embed every card when it changes. On a per-classroom appliance, the app and Ollama sit on the same box, so the relay limit disappears. I found no measured embedding latency for Ollama on Apple silicon. My estimate for one short query is tens of milliseconds.

**F8. Obsidian is free for organizations, but it is not open source and its plugins are not sandboxed.**
- License page, "Last updated February 20, 2025": free "for any purpose", including commercial, educational and government use. The page says the app's code is protected by copyright, so the app is not open source. Verified [S19].
- Properties are YAML front matter. The defaults are `tags`, `aliases` and `cssclasses`. Nested YAML cannot be edited in the properties panel, and internal links inside properties must be quoted. Verified [S20]. The existing catalog's flat `vq_*` keys are compatible.
- The plugin-security page says "Obsidian cannot reliably restrict plugins to specific permissions or access levels". Restricted Mode, which blocks third-party code, is the default. Verified [S21].
- The obsidian-git README says: "The Git implementation on mobile is **very unstable**!" On mobile there is no SSH, repo size is limited, and there are no submodules. The plugin is MIT-licensed. Verified [S22].
- Decap CMS is a web editor for Markdown in git, with a GitHub backend. Its blog says 3.17.0 lets editors sign in without a Git account. A 2026 post says its markdown widget is deprecated in favor of a rich-text widget. Unverified: search summaries only [S23].

**F9. The agent-memory systems split memory into a pinned part and a searched part, and the searched part does not need embeddings.**
- Letta keeps size-limited "memory blocks" always in context (push). Archival and recall stores are searched only on request (pull). Its conversation search falls back to SQL text search when no vector service is configured. Unverified: docs search summary [S24].
- Anthropic's memory tool is a directory, `/memories`, that the app maps onto "a per-user directory or keys in a database". It has six commands (`view`, `create`, `str_replace`, `insert`, `delete`, `rename`) and no search command. Claude "automatically checks its memory directory before starting a task". Verified [S25].
- mem0's defaults are an OpenAI embedding model, a vector store (Postgres with pgvector for its self-hosted server) and an OpenAI LLM. Verified [S26]. It does not fit a no-embeddings, no-cloud rule without reconfiguration.
- Zep/Graphiti search combines BM25, vectors and graph traversal with no LLM at query time. Building the graph needs an LLM and a graph database such as Neo4j or FalkorDB. Unverified [S27]. That moves student records out of Postgres row-level security.

**F10. Where per-turn text sits in the prompt decides how much of the prompt is re-read.**
- llama.cpp server: with `cache_prompt` (default on), "only the 'unseen' suffix is evaluated". `--cache-reuse` (KV shifting) is off by default. Caching "can cause nondeterministic results". Verified [S28].
- Ollama v0.5.13's runner finds the cached slot with the longest common prefix, keeps the matched part, and deletes everything after it from the KV cache (`LoadCacheSlot`, `countCommonPrefix`, `KvCacheSeqRm`). Verified [S29]. The file has since moved in Ollama's repo. I assume the current release behaves the same, but that is unverified.
- VisionQuest appends retrieval, form and memory blocks to the system prompt (`src/lib/chat/turn-context.ts:196-221`). In Mac prompt-cache mode it splits the system prompt into a stable prefix plus a second system message with the per-turn text, and both go before the conversation history (`src/lib/ai/ollama-provider.ts:429-437`). So every turn re-reads the per-turn block and the whole history after it.
- Models use information at the start and end of a long context better than information in the middle. Verified [S30] (TACL 2023). Chroma reports reliability falling as input grows and as distractors are added. Unverified [S31]; Chroma is a vector-database vendor.

## Prompt budget

Token counts come from 03 (chars/4, which is an estimate). Prefill uses the third-party figure of 385 tokens/s for Gemma 4 12B on an M2 Max (13, F13). A Mac mini may be slower.

| Context | Fixed part | Output reserve | Left for history, memory, cards |
|---|---|---|---|
| 8,192 | compact prompt 3,400-3,700 + 20 tool schemas about 2,330 | 768 | about 1,400-1,650 (03, F2) |
| 8,192 | the owner's framing: a 7,000-token prompt | 768 | about 420 |
| 16,384 (relay) | as row 1 | 768 | about 9,700 (03) |

| Cost per turn (estimate) | Tokens | Prefill at 385 tok/s |
|---|---|---|
| Two cards at the current 2,000-character cap | about 500 | about 1.3 s |
| Re-reading 3,000 tokens of history because the per-turn block sits before it | about 3,000-3,500 | about 8-9 s |
| Cold prompt with nothing cached | about 9,000 | about 23 s |

Two conclusions follow. Cards fit at 16K but not at 8K once there is any history; that is a prompt problem 03 already covers. Placement matters more than retrieval method: moving per-turn text after the history should save more time than any change to the index (estimate, needs measurement).

## Adopt, trial, avoid

| Item | Verdict | License | Latest release | Why |
|---|---|---|---|---|
| Curated Markdown cards in the repo (evolve `catalog/`) | Adopt | repo's | n/a | Matches what production already runs, reviewable, no runtime dependency |
| MiniSearch as the in-process index | Adopt | MIT | 7.2.0, 2025-09-16 | BM25+, field boosts, small JSON index, pure JS. One maintainer, so pin the version; the code is small enough to vendor |
| `node:sqlite` FTS5 | Trial (backup to MiniSearch) | Node / SQLite | Node 24.22.1 | Zero dependencies, real BM25, porter stemmer. FTS5 query syntax must be escaped |
| Deterministic card injection, no retrieval tool call | Adopt | n/a | n/a | 62.2% tool selection on the local model |
| `questions:` and `aliases:` lists on each card | Adopt | n/a | n/a | Fixes the F3 vocabulary gap at authoring time |
| Per-turn blocks placed after the history | Trial | n/a | n/a | Biggest latency lever (F10). Changes model behavior, so gate it on evals |
| Obsidian as the editor for the owner or staff | Trial | proprietary, free for organizations | terms dated 2025-02-20 | Plain Markdown and YAML; no plugins needed for editing |
| obsidian-git | Trial on desktop only; avoid on mobile | MIT | not shown | README: mobile "very unstable" |
| GitHub web editor plus pull request | Adopt for developer and owner edits | n/a | n/a | Zero new tooling; CI validates |
| Decap CMS | Trial later, if instructors must edit | unverified (MIT reported) | 3.17.0 reported | Git-backed web editor; only secondary sources read |
| Postgres FTS for per-student memory recall | Adopt | PostgreSQL | n/a | Already the production path; stays under RLS |
| EmbeddingGemma beside Ollama | Avoid now; trial only if paraphrase evals fail after phrasings are added | v2 Apache 2.0; v1 terms unverified | v1 2025-09-04 | Needs relay and model changes plus re-embedding (F7) |
| Orama | Avoid | Apache-2.0 (check LICENSE; GitHub API says NOASSERTION) | 3.1.18, 2025-12-19 | Vector features not needed; index 8 times larger |
| FlexSearch | Avoid | Apache-2.0 | 0.8.212, 2025-09-06 | Not BM25; scoring is harder to explain and tune |
| Lunr, wink-bm25-text-search | Avoid | MIT | 2020, 2022 | Unmaintained |
| Postgres FTS for program knowledge | Avoid | PostgreSQL | n/a | No IDF in `ts_rank`; keeps migrations and RLS for public text |
| PageIndex / table-of-contents navigation | Avoid | MIT | active Dec 2026 | Multiple serial calls on a slow local model; built for long PDFs |
| Agentic grep for student turns | Avoid | n/a | n/a | No evidence at 12B; adds model calls. Fine for authoring with a coding agent |
| mem0, Zep/Graphiti | Avoid | not checked | not checked | Need embeddings, cloud LLM defaults or a graph database outside RLS |

## Recommended design

**Authoring surface.** Cards live in the repo's `catalog/` folder, which already holds 43 files with front matter. Britt and developers edit in Obsidian or any Markdown editor. Git is the sync. CI runs the existing `scripts/catalog/validate.mjs`, extended. Instructors do not edit files at first. They report a wrong answer through a "this is wrong" note the owner reviews. An instructor editor (Decap CMS or in-app) waits until there are instructors. If Obsidian is used:
- Open only `catalog/` as the vault, never a personal vault.
- Keep `.obsidian/` gitignored and Restricted Mode on.
- Turn off wiki links so links stay standard Markdown. The exact setting name is unverified.

**File layout and front matter.** Keep today's structure (`documents/`, `forms/`, `platforms/`, `certifications/`) and add `policies/` and `how-to/` for the 25 document-text questions (04 §3). One card answers one question family in 250 words or fewer, written at a 6th-grade level. Keep the current keys (`title`, `description`, `tags`, `vq_id`, `vq_audience`, `vq_category`, `vq_storage_key`, `vq_status`) and add:

```yaml
questions:            # 3-8 real student phrasings; indexed with a high boost
  - what can I wear to class
  - is there a dress code
aliases: [clothes, outfit, uniform]
source_page: 2        # page in the PDF the card summarizes, for the citation
reviewed_by: owner
reviewed_on: 2026-12-18
review_by: 2027-06-30 # CI warns after this date
lang: en
```

The validator rejects a card that lacks `questions`, is too long, or has a passed `review_by` date. It also rejects patterns that look like student data (emails, phone numbers, SSN shapes). That check is a guard, not a guarantee.

**Index.** A build step reads `catalog/**/*.md`, drops cards whose `vq_status` is not `approved`, and writes one MiniSearch index per audience into a JSON file shipped with the app (or on an appliance's image). Field boosts: `questions` 3, `title` 3, `aliases` 2, `tags` 2, `body` 1. Stop words are removed. Prefix matching is on. Fuzzy matching is on only for terms of six or more characters, because F3 showed short fuzzy terms create false hits. No database tables.

**Interface.** Replace `getDocumentContext` internals behind the same signature and output format, so the harnesses keep working (04 §7a):

```ts
findProgramCards(query: string, audience: "student" | "staff",
  opts: { max: 2; budgetChars: 2000; signal?: AbortSignal })
  : { matched: boolean; block: string }   // block keeps the "PROGRAM DOCUMENT REFERENCE" header and "Link:" lines
```

The router runs before it, in order: crisis detection, then the structured lookups (forms, certifications, platforms, static topics) that answer 41 of the 84 eval cases (04, F6), then cards. Sage gets no search tool on student turns. A trial can add one staff-only tool, `open_program_card(vq_id)`, for follow-up questions.

**Abstention.** A card counts as matched only when both are true:
1. At least one content word of the query hits the card's `title`, `questions` or `aliases` fields.
2. The top score clears a floor calibrated on the 84 cases.

When nothing matches, the block says so in one line ("No program document matches this question"), and the existing grounding instruction makes Sage refer the student to an instructor. This turns most abstention into a code decision. Related-topic lures still depend on the prompt (04, R6).

**Placement.** Move the per-turn blocks (cards, form context, memory recall) out of the system prompt and after the conversation history, attached to the current user turn. The stable part (system prompt, tool schemas, history) then stays cached between turns. Gate this on the Sage evals, because it changes what the model reads last. Whether Gemma's chat template handles a second system message is unverified. Putting the block in the user turn avoids that question.

**Memory.** `SageMemory` stays in Postgres under RLS:
- **Pinned part:** the existing profile block (up to 6 memories), loaded every turn.
- **Searched part:** Postgres FTS with recency and confidence weighting. Production already runs this path; switch it from the `simple` to the `english` configuration only if the memory eval improves.
- **What not to copy:** Anthropic's model-writes-files pattern. Today's extraction pipeline with staff suppression is safer for student records.

Re-run the memory eval (last 89.3% against a 90% floor, on cloud embeddings) on the FTS path before dropping the vector column.

**What is deleted.** Everything in 04 §7(b), plus:
- `SageMemory.embedding`, once the memory eval passes on FTS, and with it the pgvector extension.
- The in-process vectors in `form-search.ts`, which production already bypasses (04, F2).
- The Python EmbeddingGemma bridge and its LaunchAgent.

The relay stays as it is.

## Risks

- **R1. Paraphrase misses.** Low-literacy wording will miss cards whose `questions` lists are thin (F3). Test: the 4 low-literacy cases plus new phrasings collected in pilot sessions.
- **R2. Fuzzy false hits.** Fuzzy matching can surface a confident wrong card (measured: "wear to class" matched Certifications). Keep fuzzy off for short terms and log zero-match and low-margin queries.
- **R3. Cards drift from PDFs.** A card becomes the answer Sage gives. If the PDF changes and the card does not, Sage is wrong with a citation. `review_by` dates and owner review are the control.
- **R4. Cards are public.** The repository is public, so every card is public, teacher cards included (04, F5).
- **R5. Obsidian risks.** Plugins run with full access, a personal vault can leak into git, and mobile git sync is unstable. Use a dedicated vault, keep Restricted Mode on, and edit only on desktop.
- **R6. One-maintainer library.** MiniSearch has a single maintainer, and its last release was 15 months ago. FTS5 in `node:sqlite` is the fallback, and the index sits behind one function.
- **R7. Placement change.** Moving per-turn text after the history changes model behavior (F10, [S30]) and may change eval results either way.
- **R8. Prompt fit.** None of this fixes the 8K-context problem. The relay's 16K setting or 03's prompt cut is still required.

## Decisions for the owner

- **D1.** Approve cards plus a lexical index, with embeddings removed for documents. This is 04's option E plus C, confirmed here.
- **D2.** Who edits cards before launch: the owner only (Obsidian or GitHub web editor), or instructors through a web editor too?
- **D3.** Remove memory vectors and pgvector once the memory eval passes on FTS?
- **D4.** Should Sage answer only from reviewed cards and link the PDF, never quoting unreviewed PDF text? (04, D2.)
- **D5.** Is Spanish in scope? If yes, add Spanish cards with `lang: es` and a Spanish index. Lexical search does not cross languages.
- **D6.** Are public teacher-audience cards acceptable, or should cards live in a private repository or in Storage?
- **D7.** Approve the placement trial (F10), measured by first-word time and the Sage evals.

## What I could not verify

- Whether current Ollama still uses the v0.5.13 prefix-cache logic. The file moved, and I read the old version.
- Gemma 4's handling of two system messages, and its tool-calling scores on public benchmarks. None were published for 12B.
- Measured EmbeddingGemma latency on Apple silicon through Ollama, and whether an Ollama tag exists for EmbeddingGemma 2.
- EmbeddingGemma v1's license wording.
- The models used in the two agentic-search papers [S13, S14].
- Letta's and Zep's current behavior from primary docs (search summaries only).
- Decap CMS's license and release details.
- Lunr's exact scoring.
- The Obsidian setting name for turning off wiki links.
- The origin of the Claude Code "dropped RAG" statement.
- Whether keyword retrieval with `questions` fields meets 04's bar (top-3 40/40, clean at least 36/40, abstention at least 6/9). Only the harness run can show that.

## Sources

All accessed 2026-12-18.

| Id | Source | URL |
|---|---|---|
| S1 | npm registry metadata for each package | https://registry.npmjs.org/minisearch (same path per package) |
| S2 | MiniSearch design document | https://github.com/lucaong/minisearch/blob/master/DESIGN_DOCUMENT.md |
| S3 | GitHub REST API, repo metadata (minisearch, flexsearch, orama) | https://api.github.com/repos/lucaong/minisearch |
| S4 | FlexSearch README | https://github.com/nextapps-de/flexsearch |
| S5 | Orama README | https://github.com/oramasearch/orama |
| S6 | SQLite FTS5 | https://sqlite.org/fts5.html |
| S7 | PostgreSQL 19 docs, text search ranking | https://www.postgresql.org/docs/current/textsearch-controls.html |
| S8 | Anthropic, Introducing Contextual Retrieval (2024-09-19) | https://www.anthropic.com/news/contextual-retrieval |
| S9 | "Hybrid search, measured" (dev.to blog) | https://dev.to/tridaai/hybrid-search-measured-2p82 |
| S10 | Elastic, benchmarking passage retrieval (BEIR) | https://www.elastic.co/blog/improving-information-retrieval-elastic-stack-benchmarking-passage-retrieval |
| S11 | PageIndex README | https://github.com/VectifyAI/PageIndex |
| S12 | Anthropic, Effective context engineering for AI agents (2025-09-29) | https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents |
| S13 | Sen et al., Is Grep All You Need? (arXiv 2605.15184) | https://arxiv.org/abs/2605.15184 |
| S14 | Subramanian et al., Keyword search is all you need (arXiv 2602.23368) | https://arxiv.org/abs/2602.23368 |
| S15 | Search Do Not Guess (arXiv 2604.04651), summary only | https://arxiv.org/html/2604.04651 |
| S16 | Ollama library, embeddinggemma | https://ollama.com/library/embeddinggemma |
| S17 | Hugging Face, Welcome EmbeddingGemma (2025-09-04) | https://huggingface.co/blog/embeddinggemma |
| S18 | Google, EmbeddingGemma model page | https://gemma.ai/models/embeddinggemma/ |
| S19 | Obsidian license | https://obsidian.md/license |
| S20 | Obsidian help, Properties | https://obsidian.md/help/properties |
| S21 | Obsidian help, Plugin security | https://obsidian.md/help/plugin-security |
| S22 | obsidian-git README | https://github.com/Vinzent03/obsidian-git |
| S23 | Decap CMS blog and features (search summary) | https://decapcms.org/blog/ |
| S24 | Letta docs, agent memory (search summary) | https://docs.letta.com/guides/agents/architectures/memgpt |
| S25 | Claude docs, Memory tool | https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool |
| S26 | mem0 open-source overview | https://docs.mem0.ai/open-source/overview |
| S27 | Graphiti on Neo4j blog and README (search summary) | https://github.com/getzep/graphiti |
| S28 | llama.cpp server README | https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md |
| S29 | Ollama v0.5.13 `runner/llamarunner/cache.go` (jsDelivr mirror) | https://cdn.jsdelivr.net/gh/ollama/ollama@v0.5.13/runner/llamarunner/cache.go |
| S30 | Liu et al., Lost in the Middle (TACL) | https://arxiv.org/abs/2307.03172 |
| S31 | Chroma, Context Rot (summary only) | https://research.trychroma.com/context-rot |

Repo files read: `docs/research/2026-12-18-redesign/04-knowledge-and-retrieval.md`, `03-sage-ai-layer.md` (prompt sizes), `13-external-distribution-and-local-ai-hosting.md` (prefill rate), `scripts/mac-relay/protocol.mjs`, `src/lib/chat/turn-context.ts`, `src/lib/ai/ollama-provider.ts`, `src/lib/sage/memory/retrieve.ts`, `catalog/`. The measurement scripts live in the session's temporary folder, not in the repo.
