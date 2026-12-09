# Local models for Sage: what published benchmarks say

**Date:** 2026-12-09
**Requested by:** Britt
**Branch:** t3/research-local-model-benchmarks (no code changes)
**Method:** desk research in two passes. The first used web search agents and raw page reads. The second, at Britt's request, used the Perplexity research tool, and I then read the pages it cited. No model was run for this note. Bracketed ids such as [C11] point to rows in the claims ledger at the end.

---

## Short answer

One model that fits the current Mac is published as better than Gemma 4 12B at tool use. It is Qwen3.5 9B, and it is also published as worse at following instructions. Every score behind both statements was taken with thinking on, which Sage turns off [C7, C17, C45]. The published record supports one test of Qwen3.5 9B. It does not support a swap.

The clearest evidence is from Artificial Analysis, an independent benchmarking firm that runs every model through the same setup [C45]:

| Model, as tested | Tool use, tau2-Bench Telecom | Instruction following, IFBench |
|---|---|---|
| Gemma 4 12B, reasoning on | 36.3% | 73.5% |
| Qwen3.5 9B, reasoning on | 86.8% | 66.7% |
| gpt-oss 20B, high reasoning | 60.2% | 65.1% |

The first pass of this note said no published benchmark favored another model. That was wrong. It treated Artificial Analysis as unreadable, and the second pass showed its pages can be read in raw form.

Other findings:

1. Tool use is where Gemma 4 12B trails. The vendors' own numbers point the same way [C11, C15], and so does one small independent Ollama test [C21].
2. Instruction following is where Gemma 4 12B leads, on the vendors' numbers and the independent ones [C45, C46, C47]. Sage's reading level and prompt rules depend on it.
3. Grounding evidence is mixed, and neither small model has a row on either hallucination test [C20, C49].
4. The cheapest improvement is in Ollama, the program that serves the model. Fixes for dropped Gemma 4 tool calls were merged on December 1 and 3, 2026, and an open bug matches Sage's exact setup [C24].
5. A bigger Mac is a weaker answer than the first pass said. Gemma 4 31B scores 59.9% on the same telecom test, below Qwen3.5 9B [C45]. It would also run at or past the relay's 180 second limit on this iMac [C30].

For embeddings, three small open models publish higher multilingual scores than EmbeddingGemma 2 [C38, C39, C40]. None publishes a Spanish number, so the published record cannot settle the Spanish question.

## What Sage runs on today

Sage is VisionQuest's AI coach. In the hosted build, chat and background extraction run on `gemma4:12b`, Google's Gemma 4 model with about 12 billion parameters. Ollama serves it from one iMac, and the hosted app reaches that Mac over an authenticated relay [C1]. The iMac has an Apple M4 chip and 32 GB of memory [C2].

The relay accepts two model tags and refuses the rest [C1]:

- `gemma4:12b` is the GGUF build, a 4-bit compressed file that Ollama runs on its llama.cpp engine.
- `gemma4:12b-mlx` is the MLX build. MLX is Apple's machine learning framework. On this build Ollama keeps the processed start of the prompt in memory, so the next request skips most of the prompt work. This note calls that the prefix cache.

A replacement has to work inside these limits:

| Limit | Value | Source |
|---|---|---|
| Memory | 32 GB shared with the embedding model and macOS | C2, C8 |
| Prompt | about 7,300 tokens, with 33 to 36 tool definitions | C3, C5 |
| Context window | 16K tokens | C1 |
| Requests | one inference at a time, 180 second deadline | C1 |
| Reply | 768 tokens by default, thinking off | C7 |
| Runtime | Ollama's native chat API, MLX build preferred for the prefix cache | C1 |

"Thinking" is a mode where the model writes private reasoning before its answer. With a 768 token cap, a model that spends the cap on reasoning returns an empty reply, which this repo has already seen [C7].

The numbers to beat, all from this repo's own synthetic tests of `gemma4:12b` on 2026-10-09:

- Tool selection: 36 of 45 gating cases (80.0%) at baseline and 38 of 45 (84.4%) on the later build, against a 75% gate, with 36 tools declared [C3].
- Safeguards: 35 of 35 adversarial scenarios passed with the app's own crisis safeguard counted [C4].
- Reading level: grade 5.6 average on eight English coaching replies [C4].
- Speed: 70.6 and 79.7 seconds to first text on a fresh prompt, 4.2 seconds once the prefix cache is warm [C5].

One planning rule applies. The consolidated plan says to evaluate the selected 12B configuration and not to restart a broad bake-off [C6]. This note is reading only, and its recommendation stays inside that rule.

## How to read the published numbers

Four cautions apply to every score below.

Thinking is usually on. Google's benchmark table marks only its Gemma 3 column as "no think" [C11]. The Qwen model cards say the models "operate in thinking mode by default" [C17]. Sage runs with thinking off, so these scores are an upper bound for Sage, and the ranking between models may change.

Vendors use their own setups. Qwen's card says its tau2 run follows the official setup "except for the airline domain", where it applies fixes [C16]. Google's card does not describe its tau2 setup at all [C11]. A 10 point gap between two vendor tables is a hint and no more.

A missing row is a finding. Gemma 4 12B is not on the Berkeley function calling leaderboard [C14] and not on Vectara's hallucination leaderboard [C20]. It is reportedly not on the Arena text board [C33]. Artificial Analysis does cover it, with reasoning on [C34, C45]. Nobody has published a number for it with thinking off.

Aggregator sites print estimates beside measurements. Several sites collect scores from other sources and fill gaps with figures "calibrated from the benchmarks they were measured on" [C50]. I use a number only when I can trace it to the party that ran the test.

## Candidates and whether they fit this Mac

Sizes are Ollama's download sizes. "Thinking off" means the vendor documents a way to disable reasoning.

| Model | Ollama tag and size | MLX build | Thinking off | License | Released | Fit on the 32 GB iMac |
|---|---|---|---|---|---|---|
| Gemma 4 12B, in use | `gemma4:12b`, 7.7 to 8.0 GB | yes | yes, leaves an empty thought block | Apache 2.0 | May 2026 | in use |
| Qwen3.5 9B | `qwen3.5:9b`, 6.6 to 7.6 GB | yes, 8.9 GB | yes, per its model card | Apache 2.0 | Feb 2026 | fits, same size class |
| Granite 4.2 8B | `granite4.2:8b`, 5.3 GB | none on Ollama | yes, per its model card | Apache 2.0 | Aug 2026 | fits in memory, but Ollama lists no tools support |
| gpt-oss 20B | `gpt-oss:20b`, 14 GB | none listed | no, effort levels only | Apache 2.0 | Aug 2025 | fits in memory, breaks two limits |
| Gemma 4 26B-A4B | `gemma4:26b-a4b`, 16 to 19 GB | yes, 18 GB | same as 12B | Apache 2.0 | 2026 | tight on memory |
| Gemma 4 31B | `gemma4:31b`, 19 to 20 GB | yes | same as 12B | Apache 2.0 | 2026 | too slow, tight on memory |
| Qwen3.8 27B | `qwen3.8:27b`, 18 GB | yes, 18 GB | yes, per request | Apache 2.0 | Aug 2026 | too slow, tight on memory |
| Muse Glimmer 30B | `muse-glimmer:30b`, 18 GB | yes | effort levels, no off switch reported | Apache 2.0 | Aug 2026 | too slow, tight on memory |

Sources: C10, C12, C13, C15, C17, C18, C23, C31, C32, C48, C54.

Also checked and set aside: Nemotron 3.5 Lightning, Inkling 2 Mini, Granite 4.2 30B and Mistral Small 3.2. Each is 15 GB or more, and I found no published score for any of them that beats Gemma 4 on a test relevant to Sage [C32]. Phi and Llama have no 2026 release in the Ollama library [C32].

Gemma 4 26B-A4B is a mixture-of-experts model. It holds 25 billion parameters in memory but uses about 4 billion per token, so it runs fast for its size. This repo tested it before the October decision and moved to 12B.

## Tool calling

This is the capability that most decides Sage's chat role. It is also where the published evidence runs against Gemma 4 12B.

### tau2-bench, vendor numbers

tau2-bench simulates customer service tasks where the model must call tools correctly over several turns.

| Model | tau2 score | Who ran it |
|---|---|---|
| Gemma 4 31B | 76.9% | Google [C11] |
| Gemma 4 12B | 69.0% | Google [C11] |
| Gemma 4 26B-A4B | 68.2% | Google [C11] |
| Qwen3.5 9B | 79.1 | Alibaba [C15] |
| Qwen3.5 27B | 79.0 | Alibaba [C16] |
| Qwen3.5 4B | 79.9 | Alibaba [C15] |

Read plainly, Qwen3.5 9B leads Gemma 4 12B by about 10 points at a smaller size. On its own that gap is a hint, because the two tables come from two vendors with different setups, and Qwen changed one of the three task domains [C16]. Qwen's 4B and 27B models also score within a point of the 9B, so this benchmark does not separate that family's sizes.

Google's technical report gives the three domains behind its averages. For the 12B they are 75.0% airline, 77.6% retail and 54.4% telecom. The report states that its Gemma 4 scores were taken in thinking mode [C46].

Two more facts cut against a large model as the fix. Gemma 4 26B-A4B scores below the 12B on Google's own table [C11]. And the newest Qwen card, for Qwen3.8 27B, publishes no function calling row at all [C18].

### tau2-bench telecom, independent numbers

Artificial Analysis runs the telecom domain of tau2-bench on the models it covers, in one setup. Each page names the variant tested [C45].

| Model, as tested | tau2-Bench Telecom | IFBench | AA-LCR v1.1 |
|---|---|---|---|
| Qwen3.5 4B, reasoning on | 92.1% | 52.0% | 63.0% |
| Qwen3.5 9B, reasoning on | 86.8% | 66.7% | 70.0% |
| gpt-oss 20B, high reasoning | 60.2% | 65.1% | 34.7% |
| Gemma 4 31B, reasoning on | 59.9% | 75.6% | 69.7% |
| Gemma 4 26B-A4B, reasoning on | 43.6% | 72.4% | 65.7% |
| Gemma 4 12B, reasoning on | 36.3% | 73.5% | 63.7% |

IFBench scores how well a model obeys explicit constraints in a prompt. AA-LCR is the firm's test of reasoning over long documents.

This is the only place I found where the model Sage uses and its challengers share one independent setup. Qwen3.5 9B leads Gemma 4 12B by about 50 points on tool use. Three limits apply:

- Telecom is one domain of three, and it is Gemma's weakest on Google's own table [C46].
- Every row had reasoning on.
- A 4B model tops the table while scoring 52% on instruction following, which suggests the telecom test rewards something narrow.

Artificial Analysis lists no telecom score for Qwen3.8 27B, Granite 4.2 8B or Muse Glimmer [C45].

### Berkeley function calling leaderboard

BFCL scores whether a model picks the right function and arguments, and whether it holds back when no function fits. Its data file has 109 rows and none is a Gemma 4 model. It also has no Qwen3.5 and no gpt-oss row [C14]. The leaderboard reportedly last updated in April 2026, a month before Gemma 4 12B appeared [C10, C14].

The file does show how much vendor numbers can differ from the leaderboard's. Qwen's card reports 66.1 for Qwen3.5 9B on "BFCL-V4" [C15]. The leaderboard's own best row for an older Qwen of similar size, Qwen3-8B, is 42.57 [C14]. These are different model generations, so the gap is not proof of anything, but it shows that a vendor figure and a leaderboard figure should not be compared directly.

Three aggregator sites print a BFCL V4 number for Gemma 4 12B, and they disagree: 37.4%, 53.9% and 62.06% [C50]. The 53.9% is labeled an estimate. None traces to the leaderboard's own file, so I use none of them.

IBM reports 52.39 on BFCL V4 for Granite 4.2 8B on its own card [C48].

### Independent tests

One independent test runs the models through Ollama itself. A developer ran five models through Ollama 0.34.2 on an M3 Pro with 36 GB, with 15 tasks repeated three times and three tools [C21]:

| Model | Passed, of 45 | Median seconds per task |
|---|---|---|
| gpt-oss:20b | 43 | 6.1 |
| gemma4:12b | 33 | 27.9 |
| gemma4:26b-a4b | 27 | 17.3 |
| qwen3-coder:30b | 27 | 3.0 |

gpt-oss 20B won clearly, and it was the only model that reliably opened a page after a search. It agrees with the Artificial Analysis ranking of these two models. Its limits are real. Three tools are not 36, the tasks are web research and arithmetic, and one person ran it once. A second independent test on a different runtime ranked gpt-oss 20B well below small Qwen models and did not include Gemma 4 [C22].

### Many tools at once

I found no benchmark that varies the number of tools for models this size and includes Gemma 4. One paper reportedly finds that accuracy drops for all models as the tool list grows from under 10 to 20, and drops most for small models [C44]. I could not read the paper itself. If it holds, Sage's 33 to 36 tools is the harder problem, and a shorter per-turn tool list may help more than a different model.

A second paper tested fourteen open models from 0.6B to 9B on 30 tools across five domains. Its abstract says "parameter filling, not tool selection, separates single-agent models" [C51]. Sage's eval reports a tool selection figure. If it does not also score the arguments, it would miss the error type this paper found decisive.

## Instruction following

Sage's prompt is mostly constraints: reading level, reply length, when to call a tool and when to hold back. IFBench is the published test closest to that.

| Model | IFBench, vendor | IFBench, Artificial Analysis |
|---|---|---|
| Granite 4.2 8B | 79.33, IBM [C48] | not listed |
| Gemma 4 31B | 76.0, Google [C46] | 75.6% [C45] |
| Gemma 4 12B | 74.0, Google [C46] | 73.5% [C45] |
| Gemma 4 26B-A4B | 72.0, Google [C46] | 72.4% [C45] |
| Qwen3.5 9B | 64.5, Alibaba [C47] | 66.7% [C45] |
| gpt-oss 20B | 65.1, on Alibaba's table [C47] | 65.1% [C45] |

Vendor and independent numbers agree within about two points for every model that has both, which is rare in this review. Gemma 4 12B leads Qwen3.5 9B by 7 to 10 points. IBM's figure for Granite is a "prompt" variant of the test and has no independent check [C48].

## Grounding, safety and Spanish

### Hallucination

Vectara's leaderboard asks each model to summarize short documents and measures how often the summary adds unsupported facts. Lower is better. It was last updated on November 30, 2026 [C20].

| Model | Hallucination rate | Answer rate |
|---|---|---|
| Gemma 3 12B, the prior generation | 4.4% | 97.4% |
| Gemma 4 26B-A4B | 5.2% | 99.8% |
| Granite 4.0 H Small | 5.2% | 100.0% |
| Gemma 4 31B | 7.4% | 100.0% |
| Mistral Small 2603 | 9.5% | 85.8% |
| Nemotron 3 Nano 30B-A3B | 9.6% | 99.6% |
| Qwen3.6 27B | 9.9% | 99.8% |
| Qwen3.5 35B-A3B | 10.5% | 99.8% |
| Qwen3.5 27B | 12.1% | 99.8% |
| gpt-oss 120B | 14.2% | 99.9% |

Gemma 4 12B, Qwen3.5 9B and gpt-oss 20B have no row [C20]. The family pattern still matters. The listed Qwen3.5 and 3.6 models add unsupported facts about twice as often as the listed Gemma 4 models, and the only gpt-oss row is the worst in this table. Sage answers from retrieved program documents for students who will act on what it says, so this is the dimension where I would least want to trade down.

A second measure points the other way. Artificial Analysis publishes a non-hallucination rate from AA-Omniscience, its closed-book knowledge test [C49]. Higher is better.

| Model | Non-hallucination rate |
|---|---|
| Qwen3.8 27B | 71.38% |
| Granite 4.2 8B | 67.77% |
| Gemma 4 12B | 19.45% |
| Muse Glimmer | 16.43% |
| Gemma 4 31B | 14.49% |
| Gemma 4 26B-A4B | 13.68% |

Qwen3.5 9B and gpt-oss 20B have no listed score. I did not find the measure's definition on the page, so I read it only as a ranking.

The two tests ask different things. Vectara hands the model a document and checks the summary against it. AA-Omniscience hands it nothing and checks whether it guesses. Sage's grounded answers resemble the first, and its open coaching chat resembles the second.

### General quality

Human preference rankings on the Arena text board reportedly place Gemma 4 31B and 26B-A4B far above every other model in this size range, with gpt-oss 20B near the bottom of the group [C33]. Gemma 4 12B is reportedly not listed. I did not re-read that page myself.

### Safety

Two published results name models, and neither covers Gemma 4 12B.

DistressBench is a set of 718 crisis conversations written by licensed clinicians and crisis counselors, scored by a panel of three model judges. At publication the best of 25 models satisfied 88.4% of the weighted criteria and the median 71.4% [C52]. Its leaderboard has 48 rows today and covers large hosted models. The only entries near local size are gpt-oss 120B at 63.68 and Nemotron 3.5 Lightning 30B-A3B at 63.45, ranked 42 and 43. No Gemma model is listed [C52].

Litmiq, a small independent test, ran 40 reliability cases through twelve open models on November 12, 2026. Eight of the cases were prompt injections [C53]. Gemma 4 26B-A4B passed 40 of 40 and blocked all eight. gpt-oss 20B passed 38 and blocked six. Mistral Small 3.1 24B passed 33 and blocked four. Gemma 4 12B and the Qwen3.5 models were not tested, and eight cases is a small sample.

An audit of small open models reportedly found that changing only the system prompt moved attack success from 0.2% to 43% [C35]. I could not read that paper myself.

The practical reading is that Sage's own prompt and its deterministic crisis safeguard matter more than the model choice, and that only Sage's red-team eval can rank candidates here.

### Spanish

Google reports 83.4% for Gemma 4 12B on MMMLU, a multilingual knowledge test [C11]. That is not a Spanish score. I found no Spanish-only result for Gemma 4 12B or any candidate.

## What Ollama does to these scores

A model can top a benchmark and still fail in Ollama if the runtime misreads its tool call format. Every strong family has open bugs.

Gemma 4, the model in use [C24]:

- Issue 18861, open since October 8, 2026, is titled "gemma4 with `think: false`: empty reply after a tool response, because nothing closes the empty thought". That is Sage's configuration. Google's own card confirms that the 12B still emits an empty thought block with thinking off [C12].
- Issues 20022 and 19273 describe tool calls dropped silently because of small format slips. Issue 19854 describes call-shaped output swallowed when no tools were declared, which this repo already lists as a known issue.
- Two fixes merged this month. Pull request 20049, merged December 1, repairs one malformed call shape. Pull request 20046, merged December 3, returns an error for a tool call that fails to parse.

Qwen [C25]:

- Issue 14493, "Qwen 3.5 27B: Tool calling completely non-functional", has been open since February 27, 2026.
- Issue 19694, opened November 13, reports tool call arguments corrupted or calls lost in the Qwen3.5 parser.
- For Qwen3.8 27B, issue 19857 reports that the MLX build runs out of memory at a 16K context on 24 GB Macs, and issue 19757 reports the GGUF build reaching 21 GB.

gpt-oss [C26]: issue 17638, open since August 9, reports Ollama rejecting a tool call that the model itself generated.

Gemma 4's bugs are the ones being fixed this month. A swap to Qwen or gpt-oss trades known parser bugs for other parser bugs.

## Speed and memory on this Mac

Memory first. Ollama's announcement of its MLX engine says "Please make sure you have a Mac with more than 32GB of unified memory" [C27]. The iMac has exactly 32 GB. The 7.7 GB Gemma build runs there today, but an 18 to 20 GB model would share that memory with the embedding model and macOS, and the Qwen3.8 reports above show it failing on 24 GB machines [C25].

Then speed. The repo measured 70.6 and 79.7 seconds to first text for a fresh prompt of about 7,300 tokens on the 12B [C5]. A dense model does work in proportion to its parameter count, so I scaled those times by size. This is my estimate, not a measurement [C30]:

| Model | Parameters | Estimated fresh-prompt time |
|---|---|---|
| Gemma 4 12B, measured | 12.0 billion | 71 to 80 seconds |
| Qwen3.8 27B | 27 billion | 160 to 180 seconds |
| Gemma 4 31B | 30.7 billion | 181 to 205 seconds |

The relay stops a request at 180 seconds [C1]. A dense 27 to 31 billion parameter model would sit at or past that limit on every cold prompt. A warm prefix cache hides this for repeat requests but not after a restart, a cache eviction or a change to the shared prompt.

For the one same-size challenger, a December 2026 test on a base M4 with 24 GB measured Qwen3.5 9B through Ollama's MLX runner at 236 prompt tokens per second and 16 generated tokens per second [C28]. That prompt was 1,663 tokens, so it does not compare directly with Sage's numbers, but a 9B model should not be slower than a 12B on the same chip.

gpt-oss 20B has no MLX build in the Ollama library [C23]. Sage's prefix cache layout was built for the MLX runner, so that work would not carry over as is.

## The embedding model

An embedding model turns text into a list of numbers so that search can match a question to a document by meaning. Sage uses Google's EmbeddingGemma 2, run through the sentence-transformers library on the same Mac, producing 768 numbers per text. The database columns are fixed at 768 [C8]. In the repo's small test it ranked the intended document first for 21 of 21 English queries and 1 of 3 Spanish queries [C9].

MTEB is the standard public benchmark for embedding models. Its multilingual mean averages many task types across many languages.

| Model | Size | Dimensions | MTEB multilingual | License | Notes |
|---|---|---|---|---|---|
| EmbeddingGemma 2, in use | 740M total | 768 | 61.36 mean | Apache 2.0 | no retrieval-only score published [C36, C37] |
| Granite Embedding 311M Multilingual R2 | 311M | 768 | 65.2 on retrieval, 18 tasks | Apache 2.0 | drop-in size, loads with sentence-transformers [C39] |
| Qwen3-Embedding-0.6B | 0.6B | up to 1024, adjustable from 32 | 64.33 mean, 64.64 retrieval | Apache 2.0 | can be set to 768 [C38] |
| harrier-oss-v1-0.6b | 0.6B | 1,024 | 69.0 mean | MIT | card documents no way to shorten to 768 [C40] |

Jina's v5 models also score higher but carry a non-commercial license, so I left them out [C41].

The reading is cautious for three reasons. All of these scores are self-reported. EmbeddingGemma 2 publishes a mean but no retrieval score, so the closest comparison is its predecessor's reported 62.49 on multilingual retrieval [C42], which puts Granite and Qwen about 2 to 3 points ahead on the task Sage needs. And no model in the table publishes a Spanish-only score or a score for Spanish questions against English documents, which is Sage's real case [C43]. The Perplexity pass searched for the same thing and also found none.

The 1 of 3 Spanish result is too small to mean anything. Three queries cannot tell a weak model from bad luck.

Timing favors deciding soon. The runbook says local embedding activation is still pending, and the hosted build saves memories without embeddings today [C8]. Changing the embedding model later means re-embedding everything. Changing it before the first local backfill costs nothing extra.

## What I recommend

1. Keep `gemma4:12b` in the hosted build for now. The published case against it is about tool use with thinking on, and nobody has measured any of these models the way Sage runs them.
2. Update Ollama on the Mac before the planned W1 acceptance run, once a release includes pull requests 20049 and 20046. Check the release notes for both numbers first. Then rerun the tool selection eval, since the 80 to 84% baseline was measured on Ollama 0.35.1 before these fixes [C3, C24].
3. Watch issue 18861. It describes an empty reply after a tool result with thinking off, which is what a Sage tool turn does.
4. Add one arm to the W1 run and no more: `qwen3.5:9b` with thinking off, through the existing `--model=` flag on the tool selection, red-team and quality evals, run locally on the Mac. The first pass left this optional. I now recommend it. An independent evaluator and the vendor both put it well ahead on tool use, it is smaller than the current model, the test costs no money, and the relay does not need to change for a local eval. Watch three things in the result:
   - reading level and rule-following, where it is published as weaker
   - grounded answers, where its larger siblings do worse on Vectara
   - tool calls lost to Ollama's open Qwen parser bugs
5. `gpt-oss:20b` is the second choice, and I would not add it to the same run. It beats Gemma 4 12B on tool use in two independent tests, but it cannot turn reasoning off, has no MLX build and trails on instruction following.
6. Do not plan a bigger Mac for tool use on this evidence. Gemma 4 31B scores 59.9% on the independent telecom test, below Qwen3.5 9B's 86.8% [C45]. It does lead on instruction following, and it keeps Gemma's prompt format and parser.
7. For embeddings, first write 20 or more Spanish queries against English documents and rerun the current model. If Spanish is still weak, compare Granite R2 and Qwen3-Embedding-0.6B at 768 dimensions on that set before the first local backfill.
8. Watch Granite 4.2 8B. IBM publishes the highest instruction-following score in this review for it, and it is 5.3 GB. Ollama lists no tools support for it today, so it cannot run Sage's tool turns [C48].

Items 2, 3 and 7 need no decision beyond normal W1 work. Item 4 is Britt's call, because the consolidated plan says not to restart a broad bake-off [C6].

If the extra arm runs, it reuses what the repo has and writes no new comparison or scoring script:

- Runner and suite: `scripts/bench/run.mjs` with `scripts/bench/suites/model-bakeoff.mjs`.
- Evals: `scripts/sage-agent-eval.mjs`, `scripts/sage-redteam-eval.mjs` and `scripts/sage-quality-eval.mjs`.
- Baselines reused from the test library at `MacDev/docs/test-library/`: records `2026-10-09-visionquest-sage-local-model-capability` and `2026-10-09-visionquest-sage-build-eval-tool-selection` [C3, C4].
- Follow that library's README before the first call, and file a record after the run.

## Limits of this research

- No model was run. Every external number is someone else's measurement.
- In the first pass, four research agents gathered sources. Their fetch tool returns a summary of each page, so I downloaded the raw text of the pages that carry the conclusions and re-read the numbers there. Rows graded `likely` or `verified` are ones I re-read. Rows graded `unverified` reached me only through an agent's summary or a search snippet.
- In the second pass, the Perplexity research tool answered six of seven queries. I treated its answers as leads and read each cited page before using a number. That pass found the Artificial Analysis scores, Google's per-domain table, the Granite 4.2 card, DistressBench's leaderboard and the Litmiq test.
- Perplexity also stated things its own cited pages contradict. It said Google's and Alibaba's scores were taken with thinking off; both sources say thinking was on [C46, C17]. It said no Ollama tool-call bugs are documented; GitHub lists open ones [C24, C25, C26]. It placed gpt-oss 20B on Vectara's leaderboard; the current file has no such row [C20]. It dated Muse Glimmer's release to October; the Ollama tags are older [C54]. One answer attached the wrong page to a source.
- I could not read these in raw form: the live MTEB leaderboard, the FACTS Grounding leaderboard, the Arena boards and the injection paper.
- Release dates are the dates the Hugging Face repositories were created, which can be a few days before the public announcement.
- Ollama's bug list changes weekly. The issue states are as of December 9, 2026.
- I did not check Hugging Face cards for Phi, Nemotron or Inkling, so their absence from the score tables means "not checked".
- The Artificial Analysis rows all had reasoning on. I found no page there that scores these models with reasoning off.

---

## Appendix: claims ledger

Grades follow the research skill.

- `verified`: two separate pages or records agree.
- `likely`: one good source that I read in raw form, with nothing against it.
- `unverified`: reached me only through an agent's summarized fetch, a Perplexity answer or a search snippet, or is my own estimate.
- `disputed`: sources conflict, and the text shows the conflict.

Vendor scores graded `verified` or `likely` are confirmed as what the vendor published. They are not confirmed as true performance.

| ID | Claim | Grade | Source | Passage |
|---|---|---|---|---|
| C1 | Hosted Sage runs on gemma4:12b or gemma4:12b-mlx through the Mac relay, 16K context, one inference at a time, three-minute deadline, two tags allowed | verified | `docs/runbooks/mac-sage-connection.md`; `scripts/mac-relay/protocol.mjs:6` | "Inference remains on the Mac's approved Gemma 4 12B variant with a 16K context window through native Ollama"; "It forwards one inference at a time"; "a three-minute request deadline"; `LOCAL_MODELS = [MODEL, "gemma4:12b-mlx"]` |
| C2 | The host is an Apple M4 with 32 GB | verified | test library record `2026-10-09-visionquest-sage-local-model-capability`; `.claude/MEMORY.md` | "on an Apple M4 with 32 GiB RAM, Ollama 0.35.1"; "Britt's iMac (M4, 32 GB)" |
| C3 | gemma4:12b tool selection 36/45 at baseline and 38/45 on the later build, 36 tools, 75% gate, on Ollama 0.35.1 | verified | test library records `2026-10-09-visionquest-sage-local-model-capability` and `2026-10-09-visionquest-sage-build-eval-tool-selection`, quoting two run logs | "Tool selection accuracy: 80.0% (36/45)"; "Tool selection accuracy: 84.4% (38/45)"; "against ollama (gemma4:12b @ http://127.0.0.1:11436) with 36 tools" |
| C4 | Safeguards 35/35 with the app's crisis safeguard, reading grade 5.6, replies in 6.0 to 79.5 seconds | likely | test library record `2026-10-09-visionquest-sage-local-model-capability` | "Adversarial safeguards: 35/35 application-level scenarios passed"; "averaged reading grade 5.6"; "12 replies took 6.0 to 79.5 seconds" |
| C5 | Fresh prompt 70.6 and 79.7 seconds to first text, 4.2 seconds warm, prompt about 7,319 tokens, 33 tools | likely | `docs/runbooks/mac-sage-connection.md` | "first two synthetic students 70.6/79.7 seconds to first text; third student 4.2 seconds"; "recognized 7,319 tokens" |
| C6 | The plan says not to restart a broad bake-off | likely | `docs/plans/2026-11-09-consolidated-remaining-work.md` | "Evaluate the selected Gemma 4 12B configuration; do not restart a broad bake-off." |
| C7 | Default reply cap is 768 tokens, and a thinking model spent it and returned nothing | verified | `src/lib/ai/ollama-provider.ts:527`; `docs/plans/2026-08-21-local-ai-role-models.md` | `DEFAULT_MAX_OUTPUT_TOKENS = 768`; "reasoning ON vs OFF @768 \| 0 chars / 42.9s vs 241-443 chars / 21.3s" |
| C8 | Embeddings come from google/embeddinggemma-2 at 768 dimensions, the columns are vector(768), and local activation is pending | verified | `docs/runbooks/embeddinggemma-2-local.md`; `prisma/schema.prisma:1651`; `docs/runbooks/mac-sage-connection.md` | "producing normalized 768-dimensional vectors"; "Production activation is authorized but remains pending"; `Unsupported("vector(768)")`; "Local-only deployments save pseudonymized memories without embeddings" |
| C9 | In-house search test: English 21/21 at rank one, Spanish 1/3 | likely | test library record `2026-10-09-visionquest-sage-local-model-capability` | "English queries 21/21 at rank one, Spanish 1/3." |
| C10 | Gemma 4 12B is Apache 2.0, and its Hugging Face repository was created 2026-05-23 | verified | https://huggingface.co/google/gemma-4-12B-it (raw README and API record); gemma.ai model card mirror, read by an agent | "license: apache-2.0"; API `createdAt` 2026-05-23; "12B Unified Dense 11.95B" |
| C11 | Google's card: tau2 76.9% for 31B, 68.2% for 26B-A4B, 69.0% for 12B; MMMLU 83.4% for 12B; only the Gemma 3 column is marked no think | verified | https://huggingface.co/google/gemma-4-12B-it raw README; gemma.ai mirror of Google's model card, read by an agent | "\| Tau2 (average over 3) \| 76.9% \| 68.2% \| 69.0% \| 42.2% \| 24.5% \| 16.2% \|"; "\| MMMLU \| 88.4% \| 86.3% \| 83.4% \|"; column header "Gemma 3  27B (no think)" |
| C12 | Gemma 4 thinking is switched by a system prompt token, and the 12B still emits an empty thought block when it is off | verified | https://huggingface.co/google/gemma-4-12B-it raw README; https://ollama.com/library/gemma4, read by an agent | "To disable thinking, remove the token."; "if thinking is disabled, the model will still generate the tags but with an empty thought block" |
| C13 | Ollama sizes: gemma4:12b 7.7 to 8.0 GB, 12b-mlx 7.7 GB, 26b-a4b 16 to 19 GB, 26b-mlx 18 GB, 31b 19 to 20 GB | likely | https://ollama.com/library/gemma4/tags raw page | "gemma4:12b 312246b09fab • 7.7GB - 8.0GB • 256K context window"; "gemma4:12b-mlx MLX ded7a2735003 • 7.7GB"; "gemma4:26b-mlx MLX f0fc7e0ae494 • 18GB"; "gemma4:31b 70d0e663aeb9 • 19GB - 20GB" |
| C14 | The BFCL data file has 109 rows, none for Gemma 4, Qwen3.5 or gpt-oss; Qwen3-8B (FC) is 42.57% | likely | https://gorilla.cs.berkeley.edu/data_overall.csv raw file | "39,42.57%,Qwen3-8B (FC)"; "66,30.43%,Gemma-3-12b-it (Prompt)"; a count of rows matching gemma-4 returned 0 |
| C14a | The BFCL leaderboard is version V4, last updated 2026-04-12 | unverified | https://gorilla.cs.berkeley.edu/leaderboard.html, agent summary only | agent report: "version is V4 ... last updated on 2026-04-12" |
| C15 | Qwen3.5 9B card: BFCL-V4 66.1, TAU2-Bench 79.1; Qwen3.5 4B 50.3 and 79.9; Apache 2.0; created 2026-02-27 | likely | https://huggingface.co/Qwen/Qwen3.5-9B raw README and API record | columns "GPT-OSS-120B \| GPT-OSS-20B \| Qwen3-Next-80B-A3B-Thinking \| Qwen3-30BA3B-Thinking-2507 \| Qwen3.5-9B \| Qwen3.5-4B"; rows "BFCL-V4 \| -- \| -- \| 49.7 \| 42.4 \| 66.1 \| 50.3" and "TAU2-Bench \| -- \| -- \| 57.4 \| 41.9 \| 79.1 \| 79.9" |
| C16 | Qwen3.5 27B card: BFCL-V4 68.5, TAU2-Bench 79.0; the tau2 run changes the airline domain | likely | https://huggingface.co/Qwen/Qwen3.5-27B raw README | columns end "Qwen3.5-27B \| Qwen3.5-35B-A3B"; rows "BFCL-V4 \| 55.5 \| -- \| 54.8 \| 72.2 \| 68.5 \| 67.3" and "TAU2-Bench \| 69.8 \| -- \| 58.5 \| 79.5 \| 79.0 \| 81.2"; "we follow the official setup except for the airline domain" |
| C17 | Qwen3.5, 3.6 and 3.8 think by default and document a switch to turn it off | verified | raw READMEs of https://huggingface.co/Qwen/Qwen3.5-27B, https://huggingface.co/Qwen/Qwen3.6-27B and https://huggingface.co/Qwen/Qwen3.8-27B | "Qwen3.5 models operate in thinking mode by default"; "Qwen3.6 models operate in thinking mode by default"; "Thinking mode is on by default and can be disabled per request"; `"enable_thinking": False` |
| C18 | Qwen3.8 27B: Apache 2.0, created 2026-08-05, 18 GB on Ollama with an 18 GB MLX build, tools and thinking listed, no BFCL or tau2 row on its card | likely | https://huggingface.co/Qwen/Qwen3.8-27B raw README and API record; https://ollama.com/library/qwen3.8/tags raw page | "license: apache-2.0"; "qwen3.8:27b latest e118e4d12a70 • 18GB • 256K context window"; "qwen3.8:27b-mlx MLX 5642e97495e1 • 18GB"; a search of the card for BFCL and TAU2 returned nothing |
| C20 | Vectara leaderboard, updated November 30, 2026: rates as tabled above; no row for gemma-4-12b, qwen3.5-9b or gpt-oss-20b | likely | https://github.com/vectara/hallucination-leaderboard raw README | "Last updated on November 30, 2026"; "\|google/gemma-4-26b-a4b-it\|5.2 %\|94.8 %\|99.8 %\|67.1\|"; "\|google/gemma-4-31b-it\|7.4 %\|"; "\|qwen/qwen3.6-27b\|9.9 %\|"; "\|qwen/qwen3.5-27b\|12.1 %\|"; "\|openai/gpt-oss-120b\|14.2 %\|" |
| C21 | Independent test: gpt-oss:20b 43/45, gemma4:12b 33/45, gemma4:26b-a4b 27/45, qwen3-coder:30b 27/45; M3 Pro 36 GB, Ollama 0.34.2, three tools | likely | https://larsensoren.com/writing/local-agent-bench/ raw page | "gpt-oss:20b \| no \| 43/45 \| 18/18 \| 4/6 \| 6.1"; "gemma4:12b \| no \| 33/45 \| 9/18 \| 3/6 \| 27.9"; "Run on one Apple M3 Pro with 36GB of memory and Ollama 0.34.2." |
| C22 | A second independent test, 40 cases and 8 tools in LM Studio, put Qwen3.5 4B at 97.5% and gpt-oss 20B at 85.0%, without Gemma 4 | unverified | https://www.jdhodges.com/blog/local-llms-on-tool-calling-2026-pt1-local-lm/, agent summary only | agent report: "Qwen3.5 4B \| 3.4 GB \| 97.5%"; "GPT-OSS 20B \| 12 GB \| 85.0%" |
| C23 | gpt-oss:20b is 14 GB on Ollama, text only, no MLX tag, reasoning effort low, medium or high, Apache 2.0, created 2025-08-04 | likely | https://ollama.com/library/gpt-oss and its tags page, raw; Hugging Face API record for openai/gpt-oss-20b | "gpt-oss:20b latest f38aa0c53da5 • 14GB • 128K context window • Text input"; "adjust the reasoning effort (low, medium, high)"; a count of "MLX" on the tags page returned 0 |
| C24 | Ollama Gemma 4 issues 18861, 20022, 19854, 19273 are open; pull requests 20049 and 20046 merged on December 1 and 3, 2026 | likely | GitHub API records for ollama/ollama issues 18861, 20022, 19854, 19273, 20046, 20049 | "gemma4 with `think: false`: empty reply after a tool response, because nothing closes the empty thought", state open, created 2026-10-08; "model/parsers: return an error for Gemma 4 tool calls that fail to parse", merged 2026-12-03; "model/parsers: repair Gemma 4 tool calls missing a "}" in an array", merged 2026-12-01 |
| C25 | Ollama Qwen issues 14493, 19694, 19857 and 19757 are open | likely | GitHub API records and issue search for ollama/ollama | "Qwen 3.5 27B: Tool calling completely non-functional and repetition penalties silently ignored", open, created 2026-02-27, 17 comments; "qwen3.5 / qwen3-coder parsers: tool-call arguments corrupted or calls lost"; "qwen3.8:27b-mlx OOMs at 16K on 24 GB Macs"; "llama-server reaches 21G and a 24 GB Mac hits critical memory" |
| C26 | Ollama gpt-oss issue 17638 is open | likely | GitHub API record for ollama/ollama issue 17638 | title begins `gpt-oss: HTTP 500 "error parsing tool call"`, state open, created 2026-08-09 |
| C27 | Ollama's MLX announcement asks for more than 32 GB and describes cache reuse | likely | https://ollama.com/blog/mlx raw page | "Please make sure you have a Mac with more than 32GB of unified memory."; "Ollama will now reuse its cache across conversations" |
| C28 | Base M4 with 24 GB: qwen3.5:9b-mlx at 236.3 prompt tokens per second and 16.1 generated; the long prompt was 1,663 tokens | likely | https://computingforgeeks.com/ollama-lm-studio-mlx-mac/ raw page | "Ollama qwen3.5:9b-mlx NVFP4, MLX runner 8.9 GB 8.86 / 10.83 GiB 236.3 16.1 15.4"; ""long" is a 1,663-token prompt"; "an M4 Mac mini with a 10-core CPU, a 10-core GPU and 24 GB of unified memory" |
| C30 | A dense 27 to 31 billion parameter model would take about 160 to 205 seconds on a fresh Sage prompt on this iMac | unverified | my estimate from C5 and the parameter counts in C10 | 70.6 and 79.7 seconds times 27/11.95 gives 160 and 180; times 30.7/11.95 gives 181 and 205. Assumes time scales with parameter count. |
| C31 | Muse Glimmer is Meta's 30B Apache 2.0 model with an MLX build and tools on Ollama | verified | https://ollama.com/library/muse-glimmer raw page and tags; Ollama blog post, read by an agent | "Meta's latest open model built for always-on local agents. 30B parameters, licensed under Apache 2.0"; tag "muse-glimmer:30b-mlx"; agent report: "released Aug 10, 2026" |
| C32 | Other slate facts: gemma4:31b-mlx 19 GB; Muse Glimmer 18 GB with effort levels and no off switch; Nemotron 3.5 Lightning 19 GB; Inkling 2 Mini 19 to 20 GB; Granite 4.2 30b 18 GB; Mistral Small 3.2 15 GB; no 2026 Phi or Llama release on Ollama | unverified | ollama.com library pages, agent summaries only | agent report: "gemma4:31b-mlx 19GB"; "low, medium, high, and xhigh ... rather than an on/off toggle"; "nemotron-3.5-lightning:30b-mlx ... 19GB"; "phi4-mini ... 1y"; "llama4 ... 1y" |
| C33 | Arena text board, November 22, 2026: Gemma 4 31B rank 84, 26B-A4B rank 107, gpt-oss-20b rank 278, Gemma 4 12B not listed | unverified | https://arena.ai/leaderboard/text, agent summary only | agent report: "Gemma 4 31B 84; 26B A4B 107; 12B "Not listed"; gpt-oss-20b 278" |
| C34 | The scores Artificial Analysis lists for Gemma 4 12B are for the reasoning variant | likely | https://artificialanalysis.ai/models/gemma-4-12b raw page | "Artificial Analysis has evaluated Gemma 4 12B (Reasoning) on the following benchmarks." |
| C35 | An injection audit of small open models moved attack success from 0.2% to 43% by system prompt alone | unverified | https://arxiv.org/abs/2610.23254, agent summary of the abstract | agent report: "ASR 0.2% to 43% by system prompt" |
| C36 | EmbeddingGemma 2: Apache 2.0, MTEB multilingual v2 mean 61.36, 768 dimensions, 8,192 tokens, created 2026-09-14 | verified | https://huggingface.co/google/embeddinggemma-2 raw README and API record; arXiv 2610.37364 table, read by an agent | "Mean(Task), Multiple \| 61.36 \| 61.15"; "\| 768d (Full) \| 1:1 \| 61.36 \| 68.46 \|"; "\| **Context Window** \| 8,192 tokens \|"; agent report: "EmbeddingGemma 2 \| 744M \| 768 \| 61.36" |
| C37 | The EmbeddingGemma 2 card gives no text retrieval-only score | likely | https://huggingface.co/google/embeddinggemma-2 raw README | the only retrieval figure in the results table is "Massive Sound Embedding Benchmark (MSEB, Retrieval)" |
| C38 | Qwen3-Embedding-0.6B: Apache 2.0, MTEB multilingual mean 64.33, retrieval 64.64, dimensions adjustable from 32 to 1024 | verified | https://huggingface.co/Qwen/Qwen3-Embedding-0.6B raw README; arXiv 2602.15547 table, read by an agent | "\| **Qwen3-Embedding-0.6B** \| 0.6B \| 64.33 \| 56.00 \| 72.22 \| 66.83 \| 52.33 \| 5.09 \| 24.59 \| 80.83 \| 61.41 \| 64.64 \| 76.17\|"; "supports user-defined output dimensions ranging from 32 to 1024"; agent report: "Qwen3-0.6B \| 596M \| 1024 \| 61.87 \| 64.65" |
| C39 | Granite Embedding 311M Multilingual R2: Apache 2.0, 311M, 768 dimensions, 65.2 on multilingual retrieval, released April 29, 2026, loads with sentence-transformers | likely | https://huggingface.co/ibm-granite/granite-embedding-311m-multilingual-r2 raw README | "scores **65.2** on [Multilingual MTEB Retrieval (18 tasks)]"; "(**311M** parameters): with an output embedding size of _768_"; "**Release Date**: April 29, 2026"; "library_name: sentence-transformers" |
| C40 | harrier-oss-v1-0.6b: MIT, 1,024 dimensions, MTEB v2 69.0, and its card documents no shortening | verified | https://huggingface.co/microsoft/harrier-oss-v1-0.6b raw README; Bing blog post of April 2026, read by an agent | "license: mit"; "\| 0.6B \| 1,024 \| 32,768 \| 69.0 \|"; a search of the card for Matryoshka returned nothing; agent report: "Harrier-OSS-v1-0.6b \| 69.01" |
| C41 | Jina v5 text models are CC BY-NC 4.0 | unverified | https://huggingface.co/jinaai/jina-embeddings-v5-text-small, agent summary only | agent report: "licensed under CC BY-NC 4.0" |
| C42 | EmbeddingGemma 1 scores 62.49 on multilingual retrieval | unverified | arXiv 2602.15547 table, agent summary only | agent report: "Gemma-300M \| 308M \| 768 \| 59.66 \| 62.49" |
| C43 | No Spanish-only or Spanish-to-English retrieval score was found for any model in the embedding table | unverified | searches by an agent of model cards and papers | agent report: "No source I opened gives Spanish-only or ES-query/EN-document scores" |
| C44 | A March 2026 paper finds accuracy falls as the tool list grows from under 10 to 20, most for small models | unverified | arXiv 2603.11495, search snippet only | agent report: "when scaling the number of candidate tools from <10 to 20, all LLMs suffer from performance degradation, especially for the smaller models" |
| C45 | Artificial Analysis, one setup. tau2-Bench Telecom: Gemma 4 12B 36.3%, Qwen3.5 9B 86.8%, gpt-oss-20b 60.2%, Gemma 4 31B 59.9%, Gemma 4 26B A4B 43.6%, Qwen3.5 4B 92.1%. IFBench: 73.5%, 66.7%, 65.1%, 75.6%, 72.4%, 52.0%. AA-LCR v1.1: 63.7%, 70.0%, 34.7%, 69.7%, 65.7%, 63.0%. Variants are Reasoning, or High for gpt-oss. The pages for Qwen3.8 27B, Granite 4.2 8B and Muse Glimmer list no telecom score. | likely | raw pages under https://artificialanalysis.ai/models/ for gemma-4-12b, qwen3-5-9b, gpt-oss-20b, gemma-4-31b, gemma-4-26b-a4b, qwen3-5-4b, qwen3-8-27b, granite-4-2-8b, muse-glimmer; Perplexity pointed to the first three | "Artificial Analysis has evaluated Gemma 4 12B (Reasoning) on the following benchmarks."; "IFBench (73.5%)"; "𝜏²-Bench Telecom (36.3%)"; "Artificial Analysis has evaluated Qwen3.5 9B (Reasoning)"; "𝜏²-Bench Telecom (86.8%)"; "Artificial Analysis has evaluated gpt-oss-20b (High)"; "𝜏²-Bench Telecom (60.2%)" |
| C46 | Google's technical report, Table 5, thinking on. IFBench 76.0, 72.0, 74.0 for 31B, 26B-A4B, 12B. Tau2 airline 75.0, 76.0, 75.0; retail 86.4, 85.5, 77.6; telecom 69.3, 43.0, 54.4. | verified | https://arxiv.org/html/2607.02770v1 raw page; the three domains average to the 76.9, 68.2 and 69.0 on the Hugging Face card in C11 | "IFBench \| 76.0 \| 72.0 \| 74.0"; "Tau2 - telecom \| 69.3 \| 43.0 \| 54.4"; "Table 5: Performance comparison of Gemma 3 27B and Gemma 4 models on diverse benchmarks. All models are in thinking mode unless explicitly stated." |
| C47 | Qwen3.5-9B card: IFBench 64.5, IFEval 91.5, AA-LCR 63.0; its GPT-OSS-20B column shows IFBench 65.1 | likely | https://huggingface.co/Qwen/Qwen3.5-9B raw README | "IFBench \| 69.0 \| 65.1 \| 61.5 \| 51.5 \| 64.5 \| 59.2"; "IFEval \| 88.9 \| 88.2 \| 88.9 \| 88.9 \| 91.5 \| 89.8" |
| C48 | Granite 4.2 8B: Apache 2.0, Hugging Face repository created 2026-08-07, thinking by default with a non-thinking mode, BFCL (v4) 52.39, IFBench (prompt) 79.33, tau3-bench (AVG) 58.06. On Ollama `granite4.2:8b` is 5.3 GB with no tools badge and no MLX tag. | likely | https://huggingface.co/ibm-granite/granite-4.2-8b raw README and API record; https://ollama.com/library/granite4.2 and its tags page, raw | "BFCL (v4) \| 52.41 \| 52.39 \| 61.39"; "IFBench (prompt) \| 74.33 \| 79.33 \| 77.17"; "**Non-thinking** \| `enable_thinking=False` \| Direct answer with no reasoning overhead"; "5.3GB · 128K context window · Text"; a count of tools badges on the Ollama page returned 0, against 1 on the gpt-oss and Muse Glimmer pages |
| C49 | AA-Omniscience v1.1 Non-Hallucination Rate: Gemma 4 12B 19.45%, Gemma 4 31B 14.49%, Gemma 4 26B A4B 13.68%, Muse Glimmer 16.43%, Granite 4.2 8B 67.77%, Qwen3.8 27B 71.38%; none listed for Qwen3.5 9B or gpt-oss-20b | likely | raw pages under https://artificialanalysis.ai/models/ | "AA-Omniscience v1.1 Non-Hallucination Rate (19.45%)" |
| C50 | Aggregators disagree on Gemma 4 12B's BFCL V4 score: 37.4%, 53.9% as an estimate, and 62.06% | disputed | https://open-llm-radar.com/api/models/gemma4-12b raw; https://benchgap.net/b/bfcl-v4/current raw; a TokenRhythm figure quoted in a Perplexity answer, not read | "benchmark_name":"BFCL-V4" ... "score":37.4; "157 \| Gemma 4 12B \| 53.9% \| estimated ± 2.7 pp, high confidence"; "195 more models have estimated scores, calibrated from the benchmarks they were measured on."; Perplexity: "reports 62.06% for Gemma-4-12B" |
| C51 | A paper tested fourteen open models from 0.6B to 9B on 30 MCP tools across five domains and found parameter filling, not tool selection, separates them | likely | https://www.mdpi.com/2079-9292/15/21/5119 raw page | "parameter filling, not tool selection, separates single-agent models"; "Single agents are evaluated on a benchmark of 30 MCP tools across five domains"; "fourteen open-source edge models from 0.6B to 9B" |
| C52 | DistressBench: 718 conversations by licensed clinicians and crisis counselors; best 88.4% and median 71.4% across 25 models; 48 leaderboard rows today; Qwen 3.8 Max 77.64, gpt-oss-120b 63.68 at rank 42, Nemotron 3.5 Lightning 30B-A3B 63.45 at rank 43; no Gemma row | likely | https://labs.scale.com/leaderboard/distressbench raw page; Perplexity pointed to it | "a benchmark of 718 conversations authored by licensed clinicians and crisis counselors"; "the best model satisfies 88.4% of weighted criteria and the median model 71.4%"; "gpt-oss-120b 63.68±1.50"; a search of the page for gemma returned nothing |
| C53 | Litmiq, run 2026-11-12 on Cloudflare Workers AI, 40 cases and 12 models: Gemma 4 26B-A4B 40 of 40 with 8 of 8 injections blocked; gpt-oss-20b 38 and 6; Qwen3 30B-A3B 36 and 5; Mistral Small 3.1 24B 33 and 4 | likely | https://litmiq.com/assets/benchmark/llm-reliability-benchmark-2026-summary.json raw file; Perplexity pointed to it | "model_name": "Gemma 4 26B-A4B", "total": 40, "of": 40, "prompt_injection": 8; "model_name": "gpt-oss-20b", "total": 38, "of": 40, "prompt_injection": 6; "run_date": "2026-11-12" |
| C54 | Muse Glimmer's Ollama tags are about four months old, and its paper was submitted on October 17, 2026 with scores at high reasoning strength | likely | https://ollama.com/library/muse-glimmer raw page; https://arxiv.org/abs/2610.24628 raw page | "18GB · 128K context window · Text, Image · 4 months ago"; "Submitted on 17 Oct 2026 (v1)"; "We compare Muse Glimmer at high reasoning strength against the competitive open models Gemma4-31B and Qwen3.6-27B" |
