# Local model published benchmarks research: 2026-12-09

Britt asked for a round of desk research on published benchmarks for other local models, to see whether any looks like a better fit than the models Sage runs on. A second pass used the Perplexity research tool at Britt's request. No model was run and no code changed.

## Where things are

| What | Where |
|---|---|
| Findings | `docs/research/2026-12-09-local-model-published-benchmarks.md`, with a 53-row claims ledger as its appendix |
| Branch | `t3/research-local-model-benchmarks`, in a T3 worktree. Committed 2026-12-09 at Britt's request. Not pushed. |
| Ledger grades | 14 verified, 28 likely, 10 unverified, 1 disputed, 0 wrong |
| Raw downloads used for checking | `/tmp/claude-501/vq-verify*/` on Britt's Mac. Temporary, not kept. |

## What the research found

- Qwen3.5 9B is published as better than `gemma4:12b` at tool use and worse at following instructions. Artificial Analysis, one independent setup with reasoning on, scores tau2-Bench Telecom at 86.8% for Qwen3.5 9B, 60.2% for gpt-oss 20B and 36.3% for Gemma 4 12B. On IFBench it scores them 66.7%, 65.1% and 73.5%.
- Every one of those scores was taken with thinking on. Sage runs with thinking off, and nobody has published a thinking-off number for any of these models.
- The first pass concluded that no published benchmark favored another model. That was wrong: it treated Artificial Analysis as unreadable. The file's short answer now says so.
- Gemma 4 31B scores 59.9% on the same telecom test, below Qwen3.5 9B, so a bigger Mac is not the fix for tool use.
- Grounding evidence is mixed. On Vectara the listed Qwen3.5 and 3.6 models add unsupported facts about twice as often as the listed Gemma 4 models. On Artificial Analysis's closed-book test the Gemma 4 models rank low. Neither test has a row for both small models.
- Ollama merged two Gemma 4 tool-call parser fixes on December 1 and 3, 2026 (pull requests 20049 and 20046). Issue 18861, an empty reply after a tool result with thinking off, is still open and matches Sage's setup.
- Granite 4.2 8B has the highest published instruction-following score in the review, but Ollama lists no tools support for it.
- Embeddings: Granite Embedding 311M Multilingual R2 and Qwen3-Embedding-0.6B publish higher multilingual retrieval scores than EmbeddingGemma 2. No model publishes a Spanish score.
- Perplexity's answers were leads. Several of its statements were contradicted by the pages it cited, such as vendor scores being taken with thinking off. The file's limits section lists them.

## What Britt needs to decide

- Whether the W1 acceptance run gets one extra arm, `qwen3.5:9b` with thinking off, run locally through the existing `--model=` flag. The research now recommends it. The consolidated plan says not to restart a broad bake-off, so this is an exception to approve or decline.
- Whether to compare Granite R2 and Qwen3-Embedding-0.6B against EmbeddingGemma 2 before the first local embedding backfill. A larger Spanish query set comes first either way.

## Not done

- No push and no pull request. Britt asked for the commit only.
- No `published` records filed in `/Users/brittlegg/MacDev/docs/test-library/`. The session sandbox cannot write there.
- Ten ledger rows rest on an agent's page summary, a Perplexity answer or a search snippet. The file marks each one `unverified`.

## Next steps

1. Update Ollama on the Mac once a release includes pull requests 20049 and 20046, then rerun `sage:agent:eval` as part of W1. The 80 to 84% baseline was measured on Ollama 0.35.1.
2. If Britt approves the extra arm, run the tool selection, red-team and quality evals on `qwen3.5:9b` with thinking off. Watch reading level, grounded answers and tool calls lost to Ollama's Qwen parser bugs.
3. Write 20 or more Spanish queries against English documents and rerun the embedding search test.
