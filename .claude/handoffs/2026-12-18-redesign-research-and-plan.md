# Redesign research and plan: 2026-12-18

Britt asked for information gathering and planning only: how to strengthen or restructure every VisionQuest feature, cut bloat (Sage and the RAG system included), meet what other administrators in the AI Leadership Academy expect, redesign the UI around simpler screens with Sage presenting secondary data, and reuse open source instead of building. No app code changed. At the end of the session Britt parked VisionQuest.

## Where things are

| What | Where |
|---|---|
| The plan (revision 2) | `docs/plans/2026-12-18-visionquest-redesign-plan.md` |
| Internal audits | `docs/research/2026-12-18-redesign/01` to `10` (student, staff, Sage, retrieval, data model, tests and CI, product history, hosting, privacy, Academy) |
| Outside research | `11` to `19` (administrator expectations, learning platforms, distribution and local AI, dev tooling, AI coach harness, retrieval alternatives, jobs data, UI patterns, reporting and platform) |
| Reviews of draft 1 | `20` smallest path, `21` privacy and safety, `22` user experience |
| Britt's answers | `docs/PRODUCT_DECISIONS.md`, entry dated 2026-12-18 |

## What was decided

- SPOKES first (Britt's class), built so West Virginia adult education or an adjacent program can adopt it later through a per-program profile. `PRODUCT_GUIDE.md` still says SPOKES-specific and needs updating before build work.
- Real SPOKES students may take part in user tests; real-world tests choose the home screen.
- VisionQuest is parked. Nothing in the plan is scheduled.

## Still open

- Instructor access to chats (D4): Britt is weighing a summary view. Three options are in the plan.
- Sage's model (D16): Stage 0a compares candidates on the frozen evals.
- The other decisions are listed in the plan by the stage that needs them.

## Findings worth knowing before any Sage or RAG work

- The production retrieval path is most likely keyword-only, because the Mac relay does not pass embedding calls (report 04).
- Per-turn context blocks sit before the conversation history, so each turn likely re-reads the history; moving them into the user turn is the largest expected latency gain (reports 15, 16).
- Nobody has evaluated `gemma4:12b` itself; the 62.2% tool-selection figure probably came from a smaller Gemma 4 (report 15).
- CareerOneStop/NLx has likely paused data requests until 2027 (report 17).
- Records that are wrong today: the funder cost analysis ("on-premises", "cloud AI is not an option"), the 523-document corpus figure in this repo's MEMORY.md (it is 67), and the chat-first rule in `.claude/rules/ui-patterns.md`.

## Not done

- The shared project status (hootie) update failed: the session sandbox blocks writes to the vault. Current Priorities in the vault does not yet show VisionQuest as parked.
- `.claude/MEMORY.md` is about four times its 25 KB cap; trimming it is Stage 1 work in the plan.
- Nothing was pushed.

## Next owner

Britt, when VisionQuest is unparked: answer the six "decide before Stage 0" items in the plan, then Stage 0a (measurements, run from the Terminal panel on the Mac) can start.
