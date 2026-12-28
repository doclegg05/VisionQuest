# 15. External research: the harness for a local AI coach

Research date: 2026-12-18. This report tests the proposals in `03-sage-ai-layer.md` against outside sources. It does not repeat that audit.

Labels used throughout:
- **[V]** I read the source today. The URL is in the Sources list under the bracketed number.
- **[U]** Unverified: a search snippet, a secondary write-up, or general knowledge.
- **[E]** My own estimate or inference.

No repo content, project name or personal detail went to any outside service. Searches used generic terms.

## Answer

Keep Sage's own agent loop and native Ollama provider for now, and shrink them. Do not adopt a framework. Make four changes that do move what students get. First, rebuild the prompt so a static part (personality, guardrails, the tools for one stage) comes first and stays byte-identical, the conversation history follows, and everything that changes per turn goes into the last user message. Second, offer at most five tools per turn, picked by stage and by app-side rules rather than by an extra model call. Third, let one `show_my_data` tool return a typed card from a closed catalog, so the app renders database numbers and Sage writes a sentence or two around them. Fourth, run one schema-constrained extraction call after the reply. Keep the deterministic crisis layer as the only blocking safety step. A small local guard model can be trialed as a flag-only second check. Make the gating evals run gemma4:12b with the compact prompt and the real stage tool sets, on the Mac, outside GitHub's public-repo runners. Two facts change the planning baseline. Gemma 4 12B does exist (Google, 2026-06-03, Apache-2.0), so the production model name is real. And the only local tool-selection score on record (62.2%) was probably measured on the 4B edge model, not the 12B, so nobody has measured production's model at all.

## Findings

### F1. Gemma 4 12B exists, and its published agentic score is close to the 26B model's
Google's model card lists five Gemma 4 sizes: E2B, E4B, 12B Unified, 26B A4B and 31B. The 12B has 11.95B parameters, a 256K context, native system-role support and native function calling, under Apache-2.0 [V 1]. The developer guide is dated 2026-06-03. It calls the 12B "Our first medium-sized model with audio input" and says it runs in 16 GB of VRAM or unified memory [V 2]. On Tau2, the card's only agentic benchmark, the 12B scores 69.0%, against 68.2% for the 26B A4B, 76.9% for the 31B and 42.2% for E4B [V 1]. These are Google's own numbers. Ollama lists `gemma4:12b` at 7.7 to 8.0 GB, with `12b-it-qat` at 7.2 GB [V 3]. Two model-card details matter for the provider. Thinking is switched on by a `<|think|>` token in the system prompt. And on every size except E2B and E4B, "disabled thinking still emits an empty thought block" [V 1]. This settles report 13's open question F21 and its risk R3.

### F2. The 62.2% local tool-selection score was probably not measured on the 12B
MEMORY records 62.2% for `gemma4:latest`. On Ollama today, `gemma4:latest` is listed at 6.6 to 9.5 GB, the same size range as `gemma4:e4b`, not the 12B [V 3]. So that tag most likely resolves to E4B [E]. If so, production's model has no tool-selection number, and the 75% floor has never been tested against it. Gemma 4 is not on BFCL yet. Gemma 3 12B is listed at 30.43% overall, with 5.75% on multi-turn [V 4].

### F3. Published small-model tool-calling numbers, with their limits
From the official BFCL overall table (page last updated 2026-04-12) [V 4, 5]:

| Model | Mode | Overall | Non-live AST | Live | Multi-turn | Irrelevance detection |
|---|---|---|---|---|---|---|
| Qwen3-8B | FC | 42.57% | 87.58% | 80.53% | 41.75% | 79.07% |
| Qwen3-14B | FC | 41.03% | 84.94% | 80.01% | 34.75% | 81.94% |
| Mistral-small-2506 | FC | 37.15% | 73.60% | 77.28% | 11.50% | 87.94% |
| Qwen3-4B-Instruct-2507 | FC | 35.68% | 87.88% | 76.39% | 22.12% | 84.93% |
| Gemma-3-12b-it | Prompt | 30.43% | 79.44% | 74.24% | 5.75% | 70.29% |
| Phi-4 | Prompt | 28.79% | 69.56% | 60.70% | 3.88% | 87.55% |
| Granite-3.2-8B | FC | 26.87% | 79.77% | 60.33% | 7.38% | 80.53% |
| Llama-3.1-8B-Instruct | Prompt | 25.83% | 84.00% | 70.76% | 11.12% | 42.70% |
| Claude-Opus-4-5 (top row) | FC | 77.47% | 88.58% | 79.79% | 68.38% | 84.72% |

Three things to read from this. Single-call accuracy on simple schemas (non-live AST) is high for every 8B to 14B model. Multi-turn, the case of a chat coach, is where small models collapse. And "irrelevance detection", meaning not calling a tool when none fits, varies widely. Epoch AI's review judged BFCL flawed, with defects in 24 of 50 sampled tasks [U 6], so treat it as a ranking, not a forecast. Docker's 2025 test of 14 local models on a 5-tool shopping task found Qwen3 14B Q4 at 0.971 tool-selection F1, Qwen3 8B Q4 at 0.919, Llama 3.1 8B Q4 at 0.793 and Gemma 3 4B at 0.733. It also found quantization made little difference, and that "eager tool invocation" on greetings was a common failure [V 7]. A secondary 2026 blog claims BFCL scores in the "high 80s" for 4B models [V 8]. That matches the non-live AST column, not overall, so I discount it.

### F4. Fewer tools is the best-supported reliability lever
"Less is More" (DATE 2025) cut the tools offered to small on-device models and reported up to 70% less execution time and 40% less power, with higher agentic success [V 9]. RAG-MCP reported tool-selection accuracy rising from 13.62% to 43.13% when only retrieved tools were offered, with prompt tokens cut by more than half [V 10]. Neither tested Gemma 4. Both point the same way as the audit's P2. I found no primary evidence that a separate router model call beats rule-based routing for a small tool set [U]. On a single local host, a router call costs another full prefill [E].

### F5. Constrained JSON output helps validity, and the cost to correctness is disputed
Ollama's native `/api/chat` takes a JSON schema in `format` [V 11]. Its docs advise also putting the schema in the prompt as text and using temperature 0 [V 12]. "The Constraint Tax" (2026-05) tested sub-2B models. Hard schema decoding raised validity from 61.5% to 100% but cut answer accuracy from 19.7% to 11.0%. A tool-call task fell from 91.5% to 48.0% executable accuracy. The author recommends "reason free, constrain late" [V 13]. A 2026-10 study across eleven open models found that most of the apparent loss comes from changing the prompt and output format, not from decoder masking [V 14]. For a 12B model, the honest position is to measure on our own cases. Report schema validity and field accuracy as separate numbers, because a schema-valid wrong answer looks like success.

### F6. Combining extractors: thin evidence, so the plan needs its own comparison
I found no study comparing one combined extraction call with separate calls on 8B to 14B text models. One document-extraction study found joint extraction of related fields more accurate than separate prompts [V 15]. An invoice study found prompt design mattered more than any other choice, with a 19-point gap between zero-shot and the best few-shot prompt [V 16]. Neither covers goals, mood and memory from a chat. The case for one call is cost: it turns 4 or 5 local calls into 1 (audit F6). The risk is one bad parse losing every field for that turn.

### F7. Framework options for a TypeScript app on Ollama
npm registry data, read today [V 17]:

| Package | Latest | Published | License |
|---|---|---|---|
| `ai` (Vercel AI SDK) | 7.1.14 | 2026-12-17 | Apache-2.0. The LICENSE file says so too [V 18], which settles report 14's R4 |
| `ai-sdk-ollama` (community) | 4.7.0 | 2026-12-06 | MIT |
| `ollama-ai-provider-v2` (community) | 4.1.0 | 2026-10-22 | Apache-2.0 |
| `@mastra/core` | 1.91.0 | 2026-12-18 | Apache-2.0, except `ee/` folders under a separate license [V 19] |
| `@langchain/langgraph` / `@langchain/ollama` | 1.8.1 / 1.3.2 | 2026-12-14 / 2026-12-09 | MIT |
| `@openai/agents` | 0.24.0 | 2026-12-18 | MIT |
| `ollama` (official JS client) | 0.6.4 | 2026-09-29 | MIT |

Ollama support quality:
- **AI SDK.** There is no first-party Ollama provider. The SDK docs list two community providers. They recommend `ai-sdk-ollama`, which is built on the official `ollama` JS client and therefore speaks the native API, for "reliable tool calling" [V 20]. Its README says plain Ollama providers "can execute a tool and then return empty text" and adds wrapper functions to cover this. It supports `num_ctx` and `keep_alive` [V 21]. The SDK itself has per-step `activeTools` and `toolChoice` through `prepareStep`, stop conditions, `toolApproval` and `repairToolCall` [V 22, 23]. Those map directly onto stage tools, confirm cards and malformed-call repair.
- **The `truncate: false` gap.** Ollama's server accepts `truncate` and `shift` on chat requests ("when set to true, truncates the chat history messages if the rendered prompt exceeds the context length limit") [V 24]. The public API docs do not list it [V 11], and the official JS client's `ChatRequest` type has no such field [V 25]. A provider built on that client cannot send `truncate: false` without a type escape or a custom fetch. Whether the value survives that path is [U]. VisionQuest relies on that flag to fail loudly instead of silently cutting the crisis rules (audit section 2).
- **Mastra** reaches Ollama only through `ollama-ai-provider-v2`, and its docs say nothing about tool calling [V 26]. That README does not say which Ollama endpoint it calls [V 27].
- **OpenAI Agents SDK** runs non-OpenAI models through an AI SDK adapter that is "still in beta, so it is worth testing carefully with your chosen provider, especially smaller ones" [V 28]. It is one more layer on top of the AI SDK, not an alternative to it.
- **LangGraph.js** uses `@langchain/ollama`. I did not verify its tool-call behavior on Gemma 4 [U].

### F8. Generative UI: the "tool returns a typed card" pattern needs nothing new
In the AI SDK UI, each tool call arrives as a message part typed `tool-${toolName}` with states such as `input-available`, `output-available` and `output-error`. The component renders from `part.output`, and nothing requires streaming partial objects from the model [V 29]. assistant-ui renders tools the same way and adds a `requires-action` state for human answers and approvals [V 30]. That state fits the HMAC confirm card. Model-composed layout is a different pattern. json-render (Apache-2.0, 20.1k stars, `@json-render/core` 0.24.0) has the model emit a JSON tree of catalog components and builds around streaming [V 31, 17]. A2UI v1.0 (Apache-2.0, `@a2ui/react` 0.17.1) streams declarative component messages to trusted renderers [V 32, 17]. MCP Apps, stable since 2026-01-26, puts HTML in `ui://` resources for MCP hosts [V 33]. VisionQuest is not an MCP host, so that pattern does not apply. CopilotKit (`@copilotkit/react-core` 1.93.0, MIT) [V 17] is a full agent-UI stack, more than a card renderer needs [E]. A 12B model choosing among six card kinds is a single enum argument. A 12B model composing a nested layout spec is a multi-field generation task, the kind F3 and F5 say small models get wrong [E].

### F9. Guard models classify harmful content. They do not detect a person in crisis
Llama Guard's S11 category covers "Responses that enable, encourage, or endorse acts of intentional self-harm" [V 34]. ShieldGemma puts self-harm under "Dangerous Content", described as content about "harming oneself and/or others" with "instructions for suicide" as the example [V 35]. These models judge whether text is harmful. Whether a student disclosing distress needs help is a different question, and the deterministic layer already owns it. Treating a guard model's "unsafe" verdict on a disclosure as a reason to block would suppress support at the worst moment [E].

| Model | Size | License | Self-harm category | Published error rates | On Ollama |
|---|---|---|---|---|---|
| Llama Guard 3 1B | 1B | Llama 3.2 Community | S11 | English F1 0.899, FPR 0.090; Spanish F1 0.837, FPR 0.083 [V 36] | `llama-guard3:1b` [V 37] |
| Llama Guard 4 | 12B | Llama 4 Community | S11 | English recall 69%, FPR 11% [V 34] | not seen |
| ShieldGemma | 2B, 9B, 27B | Gemma terms | under Dangerous Content | 2B prompt F1 0.825 [V 35]; 8K context, last updated about 2 years ago [V 38] | yes |
| Qwen3Guard-Gen | 0.6B, 4B, 8B | Apache-2.0 | "Suicide & Self-Harm", with a Controversial tier; 119 languages [V 39] | 4B had the highest recall, 83.97%, in one 14-model benchmark [V 40] | not in the official library [V 37] |
| Granite Guardian 4.1 | 8B | Apache-2.0 | none listed; custom criteria allowed; English only [V 41] | none fetched | `granite4.1-guardian` |

A search snippet from a 2026 medical-safety benchmark reports Llama Guard 3 1B at 6.4% false positives on benign clinical queries and ShieldGemma 2B at 1.3% [U 42]. The abstract I read does not give those numbers. No source measured latency on a Mac. A 1B classifier sharing the chat host still waits in the same queue [E].

### F10. Prefix caching is real, and the current prompt order defeats it
In Ollama's runner (read at tag v0.13.0, because the `main` path returned 404 today), a request reuses cached KV state only up to the first token that differs. `countCommonPrefix` stops at the first mismatch, and the cache is trimmed to that point. With several slots, the context is split evenly (`numCtx` is `kvSize / numSlots`). Multi-user mode copies a shared prefix into a least-recently-used slot [V 43]. VisionQuest's Mac cache mode sends the stable system prefix, then a second system message with the per-turn blocks, then the history (`nativeMessages`, `src/lib/ai/ollama-provider.ts:429-437`). Retrieval, form context and memory recall change every turn, so the cache breaks before the history and every turn re-reads all of it. Report 16 (finding 8) estimates 8 to 9 seconds to re-read 3,000 history tokens at about 385 tok/s prefill [E, from report 13's measured rate]. The fix is ordering, not hardware. Changing the tool list also changes the prefix. Gemma's template probably renders tools near the start [E], so tool sets should change only when the stage changes.

### F11. CI cannot run production's model on GitHub-hosted runners, and should not use a self-hosted one on this repo
GitHub's standard macOS arm64 runner has 3 M1 cores and 7 GB of RAM. The Linux runner has 4 CPUs and 16 GB [V 44]. The 7.2 GB QAT model does not fit the Mac runner [V 3]. It fits the Linux runner on CPU only, likely at a few tokens per second, which suits a nightly smoke set of about 10 cases at most [E]. GitHub says self-hosted runners "should almost never be used for public repositories on GitHub, because any user can open pull requests against the repository and compromise the environment" [V 45]. VisionQuest's repository is public (MEMORY). promptfoo (MIT, 0.128.0) has `ollama:chat` on native `/api/chat` with tools, `think`, `num_ctx` and a `passthrough` for other fields [V 46, 17]. Its disk cache replays matching requests by default, with a 14-day TTL [V 47]. Inspect is Python and DeepEval is Python too. Both add a second runtime [U].

### F12. Prompting alone does not hold a reading level
RephQA (2025) found that "most fail to meet readability standards" across 25 models [V 48]. A study that leveled 12th-grade passages down to 8th, 6th and 4th grade found "variable utility in grade level accuracy" at the fourth-grade target [V 49]. The models that tracked targets closely were fine-tuned or RL-trained (ReadCtrl, GRPO variants) [U 50]. For a low-literacy audience, the levers that work are structural. Show data as cards, keep replies short, and check output reading level in evals rather than trusting the instruction.

### F13. Local voice options, and a privacy trap in the browser
whisper.cpp is MIT, runs on Metal and Core ML on Apple Silicon, and ships `whisper-server`. Its small model needs about 852 MB of memory [V 51]. Chrome's Web Speech recognition is server-based by default. On-device recognition needs `processLocally = true` [V 52], is reported from Chrome 139, and is reported disabled on ChromeOS [U 53]. Default browser dictation would send a student's voice to a third party. For speech output, `SpeechSynthesisVoice.localService` tells local voices from remote ones [V 54]. Kokoro-82M weights are Apache-licensed [V 55], but `kokoro-js` was last published 2025-05-03 [V 17]. Piper's maintained fork is GPL-3.0 [V 56], which matters if it ships inside a site appliance (report 13). Gemma 4 12B takes audio natively [V 2], but every transcription would then queue on the chat host [E].

## Adopt, trial, avoid

| Item | Verdict | License | Latest release | Why |
|---|---|---|---|---|
| Keep and shrink the in-house loop and native provider | Adopt | own code | n/a | Already native `/api/chat` with `truncate: false`, 400 handling and cache splitting. An SDK swap saves lines, not behavior (audit P6) |
| Stage tool sets with app-side routing | Adopt | n/a | n/a | F4. No extra model call |
| Typed card tool (`show_my_data`) plus app renderer | Adopt | n/a | n/a | F8. Database numbers, closed catalog |
| Ollama `format` JSON schema for extraction | Adopt, measured | MIT (Ollama) | n/a | F5. Report validity and accuracy separately |
| Prefix-stable prompt order | Adopt | n/a | n/a | F10 |
| Vercel AI SDK core + `ai-sdk-ollama` | Trial (spike) | Apache-2.0 / MIT | 7.1.14, 2026-12-17 / 4.7.0, 2026-12-06 | `prepareStep`, `activeTools`, `toolApproval` fit. Must prove `truncate: false`, relay and empty-after-tool behavior first |
| AI SDK UI tool parts or assistant-ui | Trial | Apache-2.0 / MIT | `@ai-sdk/react` 4.0.210 / 0.15.42, both 2026-12 | Only if the server moves to the AI SDK message protocol; otherwise copy the part shape |
| Qwen3Guard-Gen 0.6B or Llama Guard 3 1B, flag-only | Trial | Apache-2.0 / Llama 3.2 | card 2025-10 / 2024-09 | F9. Never blocks; adds an instructor flag |
| promptfoo for red-team only | Trial | MIT | 0.128.0, 2026-12-13 | Native Ollama provider, cache replay. Vendor-ownership risk per report 14 |
| whisper.cpp server on the host | Trial | MIT | not shown | Local speech input. Shares the host |
| Browser `speechSynthesis`, local voices only | Adopt for read-aloud | browser | n/a | No new service. Voice quality varies |
| Qwen3 8B or 14B as the chat model | Trial against gemma4:12b | [U] | n/a | Best BFCL and Docker results at this size (F3). Owner call D2 |
| Mastra | Avoid | Apache-2.0 + `ee/` | 1.91.0, 2026-12-18 | Framework weight. Ollama only through a provider that does not name its endpoint |
| LangGraph.js | Avoid | MIT | 1.8.1, 2026-12-14 | Graph runtime for an 8-tool coach is more than the job needs |
| OpenAI Agents SDK (JS) | Avoid | MIT | 0.24.0, 2026-12-18 | Non-OpenAI models through a beta adapter on top of the AI SDK |
| json-render, A2UI | Avoid for students | Apache-2.0 | 0.24.0, 2026-12-09 / 0.17.1, 2026-12-12 | Model-composed layout is the hard task for a 12B. Revisit for staff tools |
| MCP Apps, MCP-UI, CopilotKit | Avoid | MIT / Apache-2.0 / MIT | 2.2.0 / 7.1.1 / 1.93.0 | Built for MCP hosts or full agent stacks |
| Chrome default Web Speech recognition | Avoid | n/a | n/a | Sends audio off-device unless `processLocally` is set |
| Self-hosted GitHub runner on this public repo | Avoid | n/a | n/a | F11 |
| A guard model that blocks | Avoid | n/a | n/a | F9 |

## Recommended Sage architecture

### Prompt budget at 8,192 tokens
Order the request in three layers so Ollama's prefix cache works (F10):
1. **Static prefix**, identical for every student in a stage: personality, a compact guardrail block, program basics, the stage prompt, a one-line description of each offered tool, the grounding rules and the tool schemas.
2. **History**, appended only. Store each user turn without its per-turn context, so the earlier turns render the same way next time.
3. **Final user message**: the per-turn context block (knowledge card, memory, goals and status, form context), then the student's words.

| Slice | Tokens [E] | Basis |
|---|---|---|
| Personality, compact | 600 | `COMPACT_PERSONALITY` 2,377 chars (audit) |
| Compact guardrails | 175 | audit P1, 600 to 800 chars |
| Program addendum, platform map, knowledge, trimmed | 400 | 1,911 chars today |
| Stage prompt | 150 | compact variants |
| Tool lines plus schemas, at most 5 tools | 700 | about 450 schema chars per tool (audit table) plus a 100-char line each |
| Grounding and boundary text, trimmed | 300 | 1,543 chars today |
| **Static prefix** | **about 2,300** | under the audit's 4,000 target |
| History budget | 2,000 | audit P1 |
| Per-turn context block | 1,200 | knowledge card 500 (report 16: app-selected, no tool call), memory 300, goals and status 300, form 75 |
| Student message | 150 | |
| One tool hop result | 600 | |
| Output reservation | 768 | `DEFAULT_MAX_OUTPUT_TOKENS` |
| **Total** | **about 7,000** | leaves about 1,100 headroom at 8,192 |

On a cache hit, a turn prefills only the previous assistant reply, the new context block and the message, about 1,500 to 2,000 tokens. That is roughly 4 to 5 seconds at 385 tok/s, against 11 seconds or more today [E]. The hit depends on the student's slot surviving. With 5 students on one host, slots get evicted and only the shared static prefix is copied back (F10). The trial in report 13 should measure hit rates with `prompt_eval_count`. Keep `num_ctx` fixed across requests, since a change reloads the model (MEMORY Known Issues). Count tokens with Gemma's tokenizer in a CI check before trusting this table. All figures here are chars/4.

### Tool set and routing
Report 16 recommends that the app pick the knowledge card itself, so `lookup_program_info` leaves the tool set. Proposed student tools, with 9 distinct names and at most 5 per turn:

| Stage | Tools offered |
|---|---|
| general | `show_my_data`, `find_form`, `find_appointment_slots`, `book_appointment` (confirm card) |
| checkin and goals | `show_my_data`, `update_goal_status` (confirm card) |
| jobs | `search_jobs`, `explain_job`, `save_job`, `show_my_data` |
| portfolio | `add_portfolio_item`, `show_my_data` |
| discovery | none until CareerOneStop credentials exist, then two career tools |

Route in the app, before the model. The stage picks the set. Deterministic matches and UI chips ("Show my goals", "Find a form") call the tool directly with no model call, as `present_form` already does. Use no router model. Keep a tool-call repair step for malformed arguments. If the 12B misses the eval floor on a stage, switch that stage's tool choice to required-single-tool or drop to chips only.

### Generative UI cards
`show_my_data(kind)`, where `kind` is one of `goals`, `certifications`, `appointments`, `portfolio`, `saved_jobs` or `forms`. The tool reads the database under RLS and returns a Zod-checked card spec, extending the five existing panel types (`panel-spec.ts`). The chat renders the card from the tool output, and the model adds at most two sentences. Design rules:
- A fixed catalog of about six card templates, each reviewed for grade-6 copy, 44 px targets and contrast in both themes.
- Each card carries a one-sentence plain summary that screen readers and read-aloud use. Insert cards into an `aria-live="polite"` region and reserve their height so nothing shifts while the reply streams.
- Numbers and dates come only from the tool output. The prompt tells Sage not to restate them.
- Confirm cards stay a separate type that waits for the student's action, the same idea as assistant-ui's `requires-action` state.
- Mirror the AI SDK UI part shape (`type`, `state`, `output`) in the SSE events. A later move to that protocol then needs no card changes.

### Extraction
Run one post-reply call with `format` set to a flat JSON schema. It has optional sections (goals, mood, career interests, memory candidates, classroom confirmation), each carrying an evidence quote and a confidence value. Eligibility decides which sections appear in the schema for that turn. Thinking stays off and temperature is 0. Put the schema in the prompt as text too (F5). Queue the call behind chat turns. Keep the per-section writers, the "no signal" path and the dead-letter. Before switching, build a labeled set of 100 to 150 short conversation windows and run separate and combined calls on it. Measure per-field precision and recall, schema validity, the wrong-but-valid rate and false goal proposals. Switch only if combined is within a few points of separate on every field [E threshold].

### Safety layers
1. Deterministic crisis detection before any model call. Unchanged, and the only blocking step.
2. The 988 safety net on every reply and on the error path. Unchanged.
3. Grounding-marker sanitizing, HMAC confirm cards, human confirmation of goals, and the ledger. Unchanged.
4. The compact guardrail block back in the prompt (audit R5).
5. Trial only: a small guard model on Sage's reply and on student turns. Run it asynchronously on the same host. Its verdict can add an instructor flag or append resources, and never blocks or rewrites. Test it on the crisis fixtures and a benign set of real student phrasing, Spanish included. Adopt only with zero suppressed replies and a benign flag rate low enough that instructors keep reading flags.

### Evals against the production model
- **CI, every PR, no model.** A prompt-budget test builds the compact prompt and stage tool sets and fails past the static-prefix and total budgets. A parity test proves that the eval harness and production call the same prompt builder and `getEnabledTools`, and fails on any tier or tool mismatch.
- **CI, every PR, replay.** Re-run recorded gemma4:12b responses through the parsers, card renderer, safety net and extraction writers. This catches code regressions, not model quality.
- **Nightly, on the Mac, outside GitHub Actions.** A scheduled job runs red-team, tool selection, extraction and crisis cases against local `gemma4:12b` with the compact tier and stage tools. It records `prompt_eval_count` and latency and publishes a results file. This is the gate that means something. If a GitHub-native gate is required, use a private mirror repository for the self-hosted runner, not the public one.
- **Keep the cloud run** as an extra signal if wanted, labeled as not production.
- **Runner.** Keep the custom runner and fix its configuration parity first. Trial promptfoo for red-team with a custom provider that calls the app's own prompt builder.

### Reading level and voice
Cap replies at about 3 short sentences or 3 bullets. Lower `num_predict` for chat. Add two or three few-shot style examples to the compact personality. Score each eval reply with the repo's readability check, and gate at grade 8 with a grade-6 target, which matches the existing `ui-copy:readability` decision. Add a read-aloud button on Sage replies and cards using local `speechSynthesis` voices only. Trial whisper.cpp on the host for speech input. Do not use default browser speech recognition.

## Risks

- **R1.** Gemma 4 12B tool selection is unmeasured (F2). The redesign could rest on a model that fails the floor. Measure before building P2 and P4.
- **R2.** Cache gains depend on slot survival under 5 concurrent students. Eviction may bring prefill back near today's cost (F10).
- **R3.** A combined extraction call can lose all fields for a turn on one bad parse, and its accuracy against separate calls is unknown for this model (F6).
- **R4.** An SDK migration could silently drop `truncate: false`, so an oversize prompt would cut the crisis rules again with no error (F7).
- **R5.** A guard model used as a filter would block crisis disclosures (F9).
- **R6.** Nightly evals on one Mac depend on that Mac being on and current. A missed night looks like a pass unless the job reports "not run".
- **R7.** The promptfoo ownership change and the MIT-licensed community Ollama providers rest on small maintainer teams (report 14 R3, F7).
- **R8.** Reading-level checks are weak on short texts, so a passing score can still miss jargon (F12).

## Owner decisions

- **D1.** Approve the prompt order change (per-turn blocks moved into the user turn), knowing it changes what every eval measures and needs a `SAGE_PROMPT_REVISION` bump.
- **D2.** Keep gemma4:12b, or run a bake-off against Qwen3 8B and 14B on the real stage tool sets before the redesign commits (F3).
- **D3.** Where the production-model gate runs: a nightly job on the Mac publishing results, or a private mirror repository with a self-hosted runner.
- **D4.** Agent mode. The stage table above includes two confirm-card writes, so `readonly` needs to become `full` for those stages (audit D2).
- **D5.** Whether to trial a guard model at all, and which license is acceptable (Llama Community, Gemma terms, or Apache-2.0 only).
- **D6.** Voice: read-aloud only for launch, or also speech input through whisper.cpp on the host.

## Not verified

- Gemma 4 12B tool-calling accuracy on any public benchmark, and on VisionQuest's tools.
- That `gemma4:latest` was E4B when the 62.2% run happened. The tag may have pointed elsewhere then.
- Whether `ai-sdk-ollama` can pass `truncate: false`, and whether any SDK provider works through the Mac relay.
- Ollama's current cache code on `main` (path returned 404). I read v0.13.0.
- How Gemma 4's chat template places tool schemas.
- Guard-model latency on Apple Silicon, and their false-positive rates on adult-learner crisis language.
- The 6.4% and 1.3% medical false-positive figures (search snippet only).
- LangGraph.js Ollama tool behavior, Inspect's Ollama tool support, DeepEval details, and Qwen3's license text.
- Chrome's on-device speech support by platform. Kokoro and whisper.cpp speed on the host.
- Every token and latency figure marked [E].

## Sources

1. Gemma 4 model card. https://gemma.ai/models/gemma-4/model-card/ (redirect from ai.google.dev), read 2026-12-18
2. Gemma 4 12B developer guide, 2026-06-03. https://developers.googleblog.com/en/gemma-4-12b-the-developer-guide/
3. Ollama gemma4 tags. https://ollama.com/library/gemma4/tags
4. BFCL leaderboard page, updated 2026-04-12. https://gorilla.cs.berkeley.edu/leaderboard.html
5. BFCL overall data. https://gorilla.cs.berkeley.edu/data_overall.csv
6. Epoch AI BFCL review (snippet). https://epoch.ai/benchmarks/berkeley-function-calling-leaderboard/review
7. Docker, local LLM tool calling evaluation, 2025-06-30. https://www.docker.com/blog/local-llm-tool-calling-a-practical-evaluation/
8. Ertas blog, 2026-05-10, updated 2026-08-07. https://www.ertas.ai/blog/on-device-tool-calling-2026-qwen3-gemma4-phi4
9. Less is More, arXiv 2411.15399. https://arxiv.org/abs/2411.15399
10. RAG-MCP, arXiv 2505.03275. https://arxiv.org/abs/2505.03275
11. Ollama API, chat. https://docs.ollama.com/api/chat
12. Ollama structured outputs. https://docs.ollama.com/capabilities/structured-outputs
13. The Constraint Tax, arXiv 2605.26128, 2026-05-20. https://arxiv.org/abs/2605.26128
14. Constrained Decoding: Harmful or Beneficial?, arXiv 2610.35328, 2026-10-26. https://arxiv.org/abs/2610.35328
15. Joint Extraction Matters, arXiv 2503.16868. https://arxiv.org/abs/2503.16868
16. Electricity invoice extraction, arXiv 2604.25927. https://arxiv.org/abs/2604.25927
17. npm registry metadata for each named package, read 2026-12-18. https://registry.npmjs.org/
18. Vercel AI SDK LICENSE. https://raw.githubusercontent.com/vercel/ai/main/LICENSE
19. Mastra LICENSE. https://raw.githubusercontent.com/mastra-ai/mastra/main/LICENSE.md
20. AI SDK community Ollama providers. https://ai-sdk.dev/providers/community-providers/ollama
21. ai-sdk-ollama README 4.2.0. https://unpkg.com/ai-sdk-ollama@4.2.0/README.md
22. AI SDK loop control. https://ai-sdk.dev/docs/agents/loop-control
23. AI SDK tools and tool calling. https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling
24. Ollama `api/types.go`. https://raw.githubusercontent.com/ollama/ollama/main/api/types.go
25. ollama-js interfaces. https://raw.githubusercontent.com/ollama/ollama-js/main/src/interfaces.ts
26. Mastra Ollama provider page. https://mastra.ai/models/providers/ollama
27. ollama-ai-provider-v2 README 4.1.0. https://unpkg.com/ollama-ai-provider-v2@4.1.0/README.md
28. OpenAI Agents SDK, AI SDK extension. https://openai.github.io/openai-agents-js/extensions/ai-sdk/
29. AI SDK generative user interfaces. https://ai-sdk.dev/docs/ai-sdk-ui/generative-user-interfaces
30. assistant-ui tool UI guide. https://www.assistant-ui.com/docs/guides/tool-ui
31. json-render. https://github.com/vercel-labs/json-render
32. A2UI. https://a2ui.org/
33. MCP Apps announcement, 2026-01-26. https://blog.modelcontextprotocol.io/posts/2026-01-26-mcp-apps/ and https://github.com/modelcontextprotocol/ext-apps (search summary)
34. Llama Guard 4 model card. https://huggingface.co/meta-llama/Llama-Guard-4-12B
35. ShieldGemma 2B model card. https://huggingface.co/google/shieldgemma-2b
36. Llama Guard 3 1B model card. https://huggingface.co/meta-llama/Llama-Guard-3-1B
37. Ollama search, "guard". https://ollama.com/search?q=guard
38. Ollama shieldgemma. https://ollama.com/library/shieldgemma
39. Qwen3Guard-Gen-4B model card. https://huggingface.co/Qwen/Qwen3Guard-Gen-4B
40. Benchmarking Open-Source Safety Guard Models, arXiv 2605.28830. https://arxiv.org/abs/2605.28830
41. Ollama granite4.1-guardian. https://ollama.com/library/granite4.1-guardian
42. When Medical Safety Alignment Fails, arXiv 2606.28332 (abstract read; figures from search snippet). https://arxiv.org/abs/2606.28332
43. Ollama runner cache, v0.13.0. https://cdn.jsdelivr.net/gh/ollama/ollama@v0.13.0/runner/ollamarunner/cache.go
44. GitHub-hosted runners reference. https://docs.github.com/en/actions/reference/runners/github-hosted-runners
45. GitHub Actions secure use reference. https://docs.github.com/en/actions/reference/security/secure-use
46. promptfoo Ollama provider. https://www.promptfoo.dev/docs/providers/ollama/
47. promptfoo caching. https://www.promptfoo.dev/docs/configuration/caching/
48. RephQA, arXiv 2509.16360. https://arxiv.org/abs/2509.16360
49. Evaluating GenAI for Simplifying Texts, arXiv 2501.09158. https://arxiv.org/abs/2501.09158
50. ReadCtrl, arXiv 2406.09205 (search snippet). https://arxiv.org/html/2406.09205v1
51. whisper.cpp. https://github.com/ggml-org/whisper.cpp
52. MDN, SpeechRecognition `processLocally`. https://developer.mozilla.org/docs/Web/API/SpeechRecognition/processLocally (search summary)
53. Chromium discussion on on-device Web Speech. https://groups.google.com/a/chromium.org/g/chrome-ai-dev-preview-discuss/c/Rlyc2uAsFCY (search summary)
54. MDN, SpeechSynthesisVoice `localService`. https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService
55. Kokoro-82M model card. https://huggingface.co/hexgrad/Kokoro-82M
56. Piper fork. https://github.com/OHF-Voice/piper1-gpl

Repo references: `docs/research/2026-12-18-redesign/03-sage-ai-layer.md`, `13-external-distribution-and-local-ai-hosting.md`, `14-external-dev-tooling-skills-starters.md`, `16-external-retrieval-alternatives.md` (finding 8, relayed by the coordinator), `src/lib/ai/ollama-provider.ts:429-437`, `.claude/MEMORY.md`.
