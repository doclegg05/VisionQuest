# VisionQuest — Team Instructions

## Project Stage: pre-launch (Britt, 2026-12-02)

VisionQuest is still being built. It is not live, and it is not deployed to students or instructors.

- **"Production", "prod" and "live" in this repo name the hosted build**: the Render service at https://visionquest.onrender.com and its Supabase database. No student or instructor works in it.
- **Treat every deploy as a test deploy.** Judge a merge or a deploy by what it does to the build, the data and the tests. Class schedules and harm to current students are not factors, because there are none.
- **On who uses VisionQuest today, this section wins** over any document that describes a pilot, a cohort or students on the site.
- **The launch standard already applies.** `.claude/rules/security.md` and the rules on secrets, PII and the hosted database hold exactly as written: the product is built for TANF/SNAP students, and that database is the only one.
- Britt announces launch. Rewrite this section first when that happens.

## Agent Onboarding Rule
The primary agent MUST read this CLAUDE.md first, then follow the Documentation Context Map below to read only the docs relevant to the current task. Subagents should NOT read the entire project — the primary agent determines which specific files and context each subagent needs.

## Documentation Context Map

Agents should read docs based on what they are doing. Do not read everything — follow the routing below.

### Level 0: Always Read First
- **This file (CLAUDE.md)** — project overview, operating rules, production environment, design context
- **[.claude/MEMORY.md](./.claude/MEMORY.md)** — project state and handoff: current status, last session pointer, architecture notes, and the known issues that can bite in any task (imported below, so it loads with this file). The backlog is [docs/open-items.md](./docs/open-items.md); the other known issues are in [docs/known-issues.md](./docs/known-issues.md), and `MEMORY.md` says when to read each. Session history lives in `.claude/handoffs/`; decisions in `docs/decisions/engineering-log.md`

### Level 1: Product-Shaping Work
Read before any change that affects what users see or how workflows behave.
- **[docs/PRODUCT_GUIDE.md](./docs/PRODUCT_GUIDE.md)** — mission, users, charter, JTBD, 90-day outcomes, current gaps, decision lens

### Level 2: Scope or Framework Questions
Read when deciding what to build, cut, simplify, or automate.
- **[docs/PRODUCT_DECISIONS.md](./docs/PRODUCT_DECISIONS.md)** — authoritative scope decisions, 5-step framework applied to VisionQuest, immediate action plan

### Level 3: Domain-Specific (read only when working in that area)
| Area | Document |
|------|----------|
| Goal/learning/evidence architecture | [docs/ACADEMIC_EFFECTIVENESS_ROADMAP.md](./docs/ACADEMIC_EFFECTIVENESS_ROADMAP.md) |
| Infrastructure & Supabase optimization | [docs/plans/supabase-optimization.md](./docs/plans/supabase-optimization.md) |
| Funding & vendor billing structure | [docs/plans/funding-options-monthly-subscriptions.md](./docs/plans/funding-options-monthly-subscriptions.md) |
| Local AI hosting & tunnel recommendation | [docs/plans/2026-04-15-local-ai-tunnel-recommendation.md](./docs/plans/2026-04-15-local-ai-tunnel-recommendation.md) |
| Frontend redesign implementation | [docs/superpowers/plans/2026-03-30-frontend-redesign.md](./docs/superpowers/plans/2026-03-30-frontend-redesign.md) |
| Job board implementation | [docs/superpowers/plans/2026-03-31-job-board.md](./docs/superpowers/plans/2026-03-31-job-board.md) |
| Match & Connect (student↔employer brokering) — **PROPOSED** | [docs/superpowers/specs/2026-09-05-match-and-connect-design.md](./docs/superpowers/specs/2026-09-05-match-and-connect-design.md) · plan: [docs/superpowers/plans/2026-09-05-match-and-connect.md](./docs/superpowers/plans/2026-09-05-match-and-connect.md) |
| Benchmark suite (numeric quality, safety, performance floors) — **PROPOSED** | [docs/superpowers/specs/2026-09-05-benchmark-suite-design.md](./docs/superpowers/specs/2026-09-05-benchmark-suite-design.md) |
| Remaining plan work (one backlog for the 18 dated plans) | [docs/plans/2026-11-09-consolidated-remaining-work.md](./docs/plans/2026-11-09-consolidated-remaining-work.md) |
| Deployment & hosting | [DEPLOY.md](./DEPLOY.md) |
| Developer setup & scripts | [README.md](./README.md) |
| SPOKES content reference | [catalog/index.md](./catalog/index.md) |
| Recursive self-improving loop (Ouroboros) — **DRAFT** | [docs/plans/self-improving-loop-architecture.md](./docs/plans/self-improving-loop-architecture.md) |
| Org-knowledge catalog (OKF) + the two agent memory systems | [docs/superpowers/specs/2026-06-30-okf-catalog-codex-review.md](./docs/superpowers/specs/2026-06-30-okf-catalog-codex-review.md) |
| `<gate>-pipeline` command contracts (CI-enforced) | [docs/superpowers/specs/2026-07-22-ci-pipeline-command-design.md](./docs/superpowers/specs/2026-07-22-ci-pipeline-command-design.md) |

### Level 4: The dated plan/spec corpus — search it, don't enumerate it
`docs/plans/` and `docs/superpowers/{plans,specs}/` hold ~80 dated working documents. They are
deliberately NOT listed here — listing them would bloat every session — but they are load-bearing,
and an agent that doesn't know they exist will draw confident, incomplete conclusions.

- **Naming**: `YYYY-MM-DD-<slug>.md`. A `plans/` file and its `specs/` counterpart usually pair up.
- **Status**: point-in-time records, not current state. On any conflict, `.claude/MEMORY.md` and
  `docs/PRODUCT_DECISIONS.md` win. A doc may describe something planned, deferred, or since undone —
  verify against the code before treating it as fact.
- **Before architecture, memory, or AI-infrastructure work, grep the corpus first**:
  `grep -ril "<subject>" docs/plans docs/superpowers`
  Do not declare a survey of any such subject complete without running it. This rule exists because a
  2026-07-27 review of the memory system mapped six layers and called the map complete, having missed
  two more that were described only here (MemPalace, CodeGraph).

### Archived (do not read unless explicitly asked)
- `docs/archive/GAMIFICATION_BACKLOG.md` — frozen planning artifact
- `docs/archive/SETUP_WIZARD_PLAN.md` — frozen planning artifact

## Project Memory (state, handoff, engineering decisions)
The live handoff is maintained in `.claude/MEMORY.md` and imported here so it loads with this file. At session end, write a new `.claude/handoffs/YYYY-MM-DD-<slug>.md` and repoint the `## Last Session` lines at it. Edit other `.claude/MEMORY.md` sections only when their facts change. Backlog items go in `docs/open-items.md` and new traps in `docs/known-issues.md`. Append decisions to `docs/decisions/engineering-log.md`. `npm run memory:validate` enforces the shape and the 25 KB limit.

@.claude/MEMORY.md

## Production Environment
- Render build/start commands live in `render.yaml` — read it rather than trusting a copy here.
- **TEACHER_KEY**: Stored in Render env vars and `.env.local` only (not tracked in git)

## Product Scope Authority
- **Authoritative doc**: `docs/PRODUCT_DECISIONS.md` — governs all product scope decisions (5-step framework: Question → Delete → Simplify → Accelerate → Automate)
- **Key decision (April 1, 2026, superseded June 10, 2026)**: Vision Board, Files, and Resources features are retained; the chat-first redesign (user-approved 2026-06-09) moved Resources into Learning and renamed Files to "Documents" in nav. See the 2026-06-10 entry in PRODUCT_DECISIONS.md.

## Design Context
- **Full design context**: See [.impeccable.md](./.impeccable.md) for complete design principles, color system, typography, and accessibility requirements
- **Brand source of truth**: the SPOKES Design System (https://claude.ai/artifact/5cF3cJB5x5K4qj4wb9G2dh). VisionQuest follows it strictly with three approved exceptions, listed in `.impeccable.md`
- **Brand personality**: Bold, Supportive, Practical — direct, action-oriented ally
- **Emotional goals**: Confidence, Momentum, Safety, Pride
- **Reference**: Khan Academy — warm, educational, progress-focused, not childish
- **Accessibility**: WCAG AA + low literacy focus (plain language, visual cues, large touch targets, 6th-grade reading level)
- **Design principles**: (1) Clarity over cleverness (2) Progress is visible (3) Warm but not childish (4) Action-first surfaces (5) Inclusive by default

## Definition of done

- After changing a documentation-map link, open its target in the same checkout.
  - Check: follow the edited link from this file.
    Expected: the referenced document opens and covers the named topic.
