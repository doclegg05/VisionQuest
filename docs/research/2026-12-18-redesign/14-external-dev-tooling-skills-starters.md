# External developer tooling, skills, starters and back-office platforms

Research date: 2026-12-18. Facts marked "verified" come from a page or the GitHub API fetched today. Anything else is "unverified".

## Summary

- The best savings come from replacing hand-built plumbing with maintained libraries, not from swapping the product for a platform. Auth (Better Auth), job queue (pg-boss), chat UI (Vercel AI SDK and assistant-ui), eval runner (promptfoo) and component blocks (shadcn registry) are all MIT or Apache and actively released this month.
- No back-office platform meets the combination of per-class scoping, audited staff reads of student data and instructor usability without major rework. Payload CMS 3 is the only strong candidate, and only for document, form and content libraries, not for the student-record screens.
- PocketBase was archived on 2026-10-26 (verified), so it is out. Directus, NocoDB, Strapi (ee folder) and Budibase have non-OSI or source-available licenses.
- The Claude Code ecosystem is mature, but skill and plugin marketplaces carry real malware risk in 2026. Prefer first-party and vendor-published tooling (Anthropic, Vercel, Supabase, Prisma, Microsoft, Google Chrome team) and pin versions.
- Recommendation: adopt a small set of first-party MCP servers and skills now (Next.js DevTools, Playwright, Chrome DevTools, Context7, Supabase and Prisma skills). Trial Better Auth, pg-boss and promptfoo in isolated spikes before the redesign plan commits to them. Do not adopt a back-office platform for the student-record screens.

## 1. Claude Code and Codex ecosystem

### F1. The official marketplace is first-party and Apache-2.0, with an explicit no-warranty notice
The `anthropics/claude-plugins-official` repo has 50.2k stars and is Apache-2.0 (verified). It holds `/plugins` (Anthropic-maintained) and `/external_plugins` (third-party, plus Discord, iMessage and Telegram channel plugins). Third-party submissions now go through claude.ai/directory/manage. The README says Anthropic cannot verify what a plugin's MCP servers or files do or whether they change later. Secondary blog lists name code-review, commit-commands, pr-review-toolkit, security-guidance, frontend-design, skill-creator, language servers, and partner plugins for GitHub, Supabase, Vercel, Figma, Linear, Sentry and Notion. These lists conflict with each other, so confirm with `/plugin` before relying on any name (unverified).

### F2. Skills are now vendor-published, which cuts the need for hand-written project skills
| Item | What it does | License / activity (verified) | Replaces |
|---|---|---|---|
| supabase/agent-skills | Supabase skill (DB, auth, storage, cron, queues, SSR) and a Postgres best-practices skill with an RLS and security category | MIT, 3.3k stars | Hand-written Supabase and RLS guidance in project docs |
| prisma/skills (`npx skills add prisma/skills`) | Version-specific Prisma 7 knowledge so agents stop writing v6 patterns | Docs page fetched via search; repo license unverified | Prisma migration and upgrade notes |
| Playwright test agents (planner, generator, healer) | `npx playwright init-agents` creates agent definitions that explore the app, write specs, repair failing specs | Ships with Playwright since 1.56 (per Playwright docs via search) | Part of hand-written e2e authoring |
| AccessLint/skills | WCAG 2.2 audit, violation diffing, codebase sweeps | No license field, 130 stars, pushed 2026-12-17 | Candidate to read only; no license means no right to copy |
| obra/superpowers | Workflow skills (planning, TDD, review) | MIT, 340k stars, pushed 2026-12-18 | Already in the owner's setup |

### F3. MCP servers worth running while building
| Server | License | Signal (verified) | Use |
|---|---|---|---|
| vercel/next-devtools-mcp | not fetched | v0.4.2, 2026-11-28; needs Next.js 16 dev server, which exposes `/_next/mcp` | Route, error and build state during development |
| microsoft/playwright-mcp | not fetched | v0.0.88, 2026-12-17 | Browser driving for UI checks |
| ChromeDevTools/chrome-devtools-mcp | BSD-3-Clause | 63.9k stars, pushed 2026-12-18 | Performance traces, console, network |
| upstash/context7 | MIT | 66.6k stars, pushed 2026-12-18 | Current library docs for agents |
| supabase-community/supabase-mcp | Apache-2.0 | 3.1k stars, pushed 2026-12-18 | Schema and advisor reads. Point it at a development project only, never the hosted database that holds student rows |
| getsentry/sentry-mcp | "Other" (unclear) | 1k stars, pushed 2026-12-18 | Error triage; read the LICENSE before use |
| shadcn MCP (ui.shadcn.com/docs/mcp) | MIT repo | shadcn CLI 4.24.1, 2026-12-04 | Search and install registry blocks |
| Prisma MCP (`npx -y prisma mcp`) | unverified | In Prisma docs | Local DB management |

The official Figma and Vercel connectors already appear in this session's tool list, so they need no new installs.

### F4. Spec-driven workflow kit
`github/spec-kit` is MIT with about 156k stars and release v1.5.1 on 2026-12-15 (verified). It supplies spec, plan and task templates plus bug-fix and idea-assessment flows. I could not confirm Claude Code or Codex support from the page; check its integrations page. The owner already uses Superpowers for plan-then-build, so spec-kit overlaps. Treat it as an alternative to compare, not an addition.

### F5. Codex differs mainly in packaging
Per community guides (unverified, sources disagree on dates): Codex has `AGENTS.md`, `SKILL.md` skills under `.agents/skills/`, MCP, and a plugin marketplace driven by `.agents/plugins/marketplace.json`. The latest Codex tag fetched was rust-v0.180.0-alpha.5 on 2026-12-18 (verified, alpha). Skills written to the open SKILL.md format work across both agents, so write project skills once.

### R1. Skill and plugin supply-chain risk is documented and large
A Cloud Security Alliance note (2026-06-24), an arXiv study of malicious skills, and press reports describe poisoned marketplace skills, credential theft, remote script execution and prompt-injection directions that tell agents to send data out. Figures differ by source and several are vendor claims, so do not quote exact rates. The consistent advice is to inventory what is installed, verify publisher, pin versions and review SKILL.md text as well as scripts. The owner's repo holds student data and a hosted database, so a malicious skill with shell access is a privacy incident, not just a nuisance.

## 2. Starters and templates

| Item | License / signal | Verdict |
|---|---|---|
| Kiranism/next-shadcn-dashboard-starter | MIT per a roundup (unverified); auth is Clerk (hosted) | Read only. Hosted auth conflicts with student-record privacy |
| Nellavio, Tecton | Better Auth plus RBAC / Auth.js plus Drizzle; Tecton had 1 star | Read only; too young to build on |
| vercel/chatbot | License "Other", 21k stars, pushed 2026-11-03 | Read for chat patterns. Check the LICENSE before copying |
| Vercel AI SDK (`vercel/ai`) | API reports license as unspecified; v7.1.14 on 2026-12-17 | Adopt after confirming the LICENSE file by hand (historically Apache-2.0, unverified today) |
| vercel/ai-elements | License field unspecified, 2.5k stars | Trial; confirm license |
| assistant-ui/assistant-ui | MIT, 13.7k stars, pushed today | Trial for the chat surface |
| frappe/lms | AGPL-3.0, 3.5k stars | Read only. AGPL would force source release of any derived network service |
| Reactive-Resume | MIT, 46.7k stars, pushed 2026-12-18 | Borrow resume templates and export, or embed as a separate service; it replaces a hand-built resume builder |

I did not find a maintained open-source job-board starter that fits a program for adults on benefits; unverified gap. Do not start the product from any template. The existing schema, row-level security and role model are the asset.

## 3. Back-office platforms against the instructor and admin needs

Needs: per-class scoped roles, audit of staff reads of student data, document and form libraries with storage, versioned content, scheduled jobs, non-technical admin UI.

| Platform | License (verified) | Maintenance | Fit |
|---|---|---|---|
| Payload CMS 3 | MIT, 46.3k stars, v3.97.0 on 2026-12-16; v4 beta in progress | Very active | Best fit: Next.js native, granular access functions, versions and drafts, job queue, Postgres. Audit of reads is not documented; build it |
| Directus | MSCL-1.0-GPL (source-available; GPL after four years); v12.7.0, 2026-11-18 | Active | Permitted for internal use; non-OSI. Strong Postgres introspection and RBAC. Reads and writes go through its own server |
| Strapi | MIT except `ee/` folders | Active | Content-oriented, per-row scoping is weak (unverified) |
| Supabase Studio | Apache-2.0 | Active | A table editor for developers, not an instructor UI |
| PocketBase | MIT, but archived 2026-10-26 with a stated move to another host | Frozen | Avoid |
| NocoDB | Sustainable Use License, internal business use only (verified) | Active | Source-available; could be used internally but not redistributed |
| Baserow | Not fetched | Unverified | Not assessed |
| Appsmith | Apache-2.0, 41k stars | Active | Internal-tool builder; scoping via SQL you write |
| ToolJet | AGPL-3.0 | Active | AGPL risk |
| Budibase | "Other" | Active | License unclear |
| Refine | MIT, last release 2026-04-02, last push 2026-09-10 | Slowing | Headless admin framework; useful but stale |
| React Admin | MIT, 27k stars, pushed today | Active | Mature admin UI over your own API |

### F6. Privacy consequence of every platform in the table
Each one either connects to the student database with its own credentials or holds a copy. Both bypass the application's row-level security unless the platform passes the signed-in user's identity into the database role. Instructors then see whatever that service account can see, and "audit of staff reads" depends on the platform's own log, which differs per product. Only Payload (in-process with Next.js) and React Admin (a UI over your own API) let you keep the existing access checks and audit calls. Hosted or cloud variants of any of these add a processor for student records, which the project's own privacy rules treat as a policy decision for the owner.

### F7. Practical split
Keep student-record, queue and alert screens in the app. Consider Payload only for program documents, form templates, catalogs and class setup, where versioning matters and student data is absent. That could remove part of the document-and-form library code, but I cannot size it without reading that code. Rough guess: low thousands of lines (unverified estimate).

## 4. Component and code generators
- shadcn registry and MCP: mature. CLI 4.24.1 shipped 2026-12-04. Registries are plain source copied into the repo, so there is no runtime dependency, but each third-party registry is code you must read. Official blocks are MIT.
- Third-party block packs (dashboardblocks, shadcnblocks) are marketed with block counts; some blocks need paid licenses. Vet license per pack.
- v0 and design-to-code: the Figma MCP and Vercel connectors in this environment already cover that flow. I did not research v0 output quality; unverified.
- Verdict: adopt shadcn primitives and official blocks. Treat generated screens as drafts that must pass the project's accessibility and reading-level gates.

## 5. Replacing the eval harness and benchmark suite

| Tool | License / signal (verified) | Fit |
|---|---|---|
| promptfoo | MIT, 28.6k stars, v0.128.0 on 2026-12-13; page says it is "now part of OpenAI" | Declarative evals, red-team scans, CI exit codes. Best drop-in for the red-team and guardrail evals. Ownership by a model vendor is a neutrality and roadmap risk, so pin and keep configs portable |
| Inspect AI | MIT, 3.6k stars, pushed today; built by the UK AI Security Institute | Strong for agent and tool-use evals; Python, so a second runtime |
| Braintrust | Hosted platform (per its own articles) | Student prompts would leave for a vendor; avoid unless data is synthetic |
| axe-core | MPL-2.0, 8k stars, pushed 2026-12-17 | Already the standard; use through Playwright |
| Playwright test agents | See F2 | Reduces e2e authoring cost |

### F8. What would actually go away
Promptfoo could replace the custom eval runner, scenario files and provider shim. It would not replace domain-specific rubrics, crisis-detection test sets or the benchmark suite's seeded cohorts, since those encode program knowledge. Honest sizing: the runner and reporting layer only, not the test content (unverified estimate: 10 to 25 percent of eval-related script lines).

## 6. Adoption rubric and the ten to vet first

Rubric, in order:
1. License: OSI-approved, no network-copyleft (AGPL) for code that ships in the app; read the LICENSE file, not the API field (several API fields above read "Other").
2. Maintainer: named organization, not a single anonymous account; owner change in the last year is a flag (PocketBase).
3. Cadence: release in the last 60 days and unresolved security issues triaged.
4. Install behavior: no postinstall scripts, no `curl | sh`, no network fetch at install; read SKILL.md prose for exfiltration or "send results to" instructions.
5. Permissions: shell, filesystem and network scope requested; prefer read-only MCP and development-only credentials.
6. Data egress: what leaves the machine. Nothing derived from student rows may reach a third party without an owner decision.
7. Pin and review: pin exact versions or commit hashes, diff on update.
8. Exit cost: can it be deleted without data migration.

Ten to vet first: (1) next-devtools-mcp, (2) playwright-mcp, (3) chrome-devtools-mcp, (4) Context7, (5) supabase/agent-skills, (6) Prisma skills, (7) Better Auth, (8) pg-boss, (9) promptfoo, (10) Payload CMS.

## Decision table

| Bucket | Item | Could remove from hand-built code | Rough size (unverified estimates) |
|---|---|---|---|
| Adopt | next-devtools-mcp, playwright-mcp, chrome-devtools-mcp, Context7 | Ad hoc dev scripts and manual browser checks | Tens of script files |
| Adopt | supabase/agent-skills, Prisma skills | Hand-written agent guidance and repeated migration mistakes | Doc and rule files |
| Adopt | shadcn registry and official blocks | Custom UI primitives for the redesign | Low thousands of lines |
| Adopt | axe-core via Playwright | Already used; keep | None |
| Trial | Better Auth (MIT, v1.7.30 on 2026-12-07; v1.8 beta) | Password hashing, sessions, TOTP, reset, invites, social sign-in; roles via its organization plugin | Several thousand lines, but replacing auth touches row-level-security context, so spike first |
| Trial | pg-boss (MIT, pushed 2026-12-18) | Custom job queue and part of scheduled-job plumbing | Low thousands of lines; runs inside existing Postgres |
| Trial | promptfoo | Eval runner layer | See F8 |
| Trial | Vercel AI SDK, assistant-ui | Provider layer, streaming chat UI | Low thousands; confirm AI SDK license |
| Trial | Payload CMS 3 | Document, form and catalog admin screens | See F7 |
| Trial | Reactive-Resume (as a separate service or reference) | Resume builder | Unsized |
| Watch | spec-kit, Inspect AI, Codex plugin packaging, Refine, Appsmith, Better Auth 1.8 | Overlaps with current tools | None yet |
| Avoid | PocketBase (archived), ToolJet and frappe/lms (AGPL), NocoDB and Directus as a student-data front end, Braintrust for real prompts, any unpinned community skill marketplace, hosted-auth starters | Not applicable | Not applicable |

## Risks
- R1: Skill and plugin supply chain (see above).
- R2: Replacing auth touches the row-level-security identity path. A migration error could expose cross-student data.
- R3: Vendor ownership shifts (promptfoo under OpenAI; Auth.js folded into Better Auth per a GitHub discussion).
- R4: License fields from the GitHub API were "Other" for Vercel AI SDK, ai-elements, vercel/chatbot, Sentry MCP and Inngest. Do not adopt on that field alone.
- R5: Third-party blogs conflict on dates and counts; I relied on API data where possible.

## Decisions for the owner
- D1: Allow Payload CMS for non-student content only, or keep one admin surface in the app?
- D2: Accept a source-available license (Directus, NocoDB) for any internal tool, or restrict to OSI licenses?
- D3: Permit hosted eval or observability vendors if prompts contain only synthetic data?
- D4: Approve a written allowlist of skill and plugin publishers for all agents.

## Not verified
Baserow; Prisma skills repo license; Playwright MCP and Next.js MCP licenses; Codex marketplace dates; spec-kit agent support; Vercel AI SDK license text; job-board starters; v0; any size estimate above.

## Sources
- https://github.com/anthropics/claude-plugins-official
- https://designrevision.com/blog/official-claude-code-plugins
- https://github.com/payloadcms/payload
- https://api.github.com/repos/payloadcms/payload/releases?per_page=2
- https://github.com/promptfoo/promptfoo
- https://api.github.com/repos/promptfoo/promptfoo/releases?per_page=2
- https://github.com/better-auth/better-auth
- https://api.github.com/repos/better-auth/better-auth/releases?per_page=2
- https://github.com/nextauthjs/next-auth/discussions/13252
- https://github.com/github/spec-kit
- https://api.github.com/repos/github/spec-kit/releases?per_page=2
- https://github.com/supabase/agent-skills
- https://docs.prisma.io/docs/ai/tools/skills
- https://github.com/vercel/next-devtools-mcp
- https://api.github.com/repos/vercel/next-devtools-mcp/releases?per_page=2
- https://api.github.com/repos/microsoft/playwright-mcp/releases?per_page=2
- https://playwright.dev/docs/test-agents
- https://api.github.com/repos/ChromeDevTools/chrome-devtools-mcp
- https://api.github.com/repos/getsentry/sentry-mcp
- https://api.github.com/repos/upstash/context7
- https://api.github.com/repos/supabase-community/supabase-mcp
- https://ui.shadcn.com/docs/mcp
- https://api.github.com/repos/shadcn-ui/ui/releases?per_page=1
- https://api.github.com/repos/directus/directus
- https://api.github.com/repos/directus/directus/releases?per_page=1
- https://directus.com/license
- https://api.github.com/repos/strapi/strapi
- https://raw.githubusercontent.com/strapi/strapi/develop/LICENSE
- https://api.github.com/repos/refinedev/refine
- https://api.github.com/repos/refinedev/refine/releases?per_page=1
- https://api.github.com/repos/marmelab/react-admin
- https://github.com/pocketbase/pocketbase
- https://api.github.com/repos/nocodb/nocodb
- https://raw.githubusercontent.com/nocodb/nocodb/develop/LICENSE.md
- https://api.github.com/repos/appsmithorg/appsmith
- https://api.github.com/repos/ToolJet/ToolJet
- https://api.github.com/repos/Budibase/budibase
- https://api.github.com/repos/supabase/supabase
- https://api.github.com/repos/frappe/lms
- https://api.github.com/repos/AmruthPillai/Reactive-Resume
- https://api.github.com/repos/vercel/ai
- https://api.github.com/repos/vercel/ai/releases?per_page=1
- https://api.github.com/repos/assistant-ui/assistant-ui
- https://api.github.com/repos/vercel/ai-elements
- https://api.github.com/repos/vercel/chatbot
- https://api.github.com/repos/timgit/pg-boss
- https://api.github.com/repos/inngest/inngest
- https://api.github.com/repos/triggerdotdev/trigger.dev
- https://api.github.com/repos/UKGovernmentBEIS/inspect_ai
- https://api.github.com/repos/dequelabs/axe-core
- https://api.github.com/repos/obra/superpowers
- https://api.github.com/repos/AccessLint/skills
- https://api.github.com/repos/openai/codex/releases?per_page=1
- https://github.com/Kiranism/next-shadcn-dashboard-starter
- https://github.com/AccessLint/skills
- https://codex.danielvaughan.com/2026/04/13/codex-cli-v0121-marketplace-agent-identity-plugin-distribution/
- https://labs.cloudsecurityalliance.org/research/csa-research-note-ai-skill-supply-chain-attacks-20260624-csa/
- https://arxiv.org/html/2602.06547v1
