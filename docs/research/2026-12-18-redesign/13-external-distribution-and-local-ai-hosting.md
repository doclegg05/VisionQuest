# Distribution and local AI hosting for a classroom install

Research date: 2026-12-18. Scope: how to ship the product as software a program downloads and runs, and what hardware and model serving a classroom of 1 to 5 students needs.

## Summary and recommendation

- Recommended: Option C, staged. Build Option B (a local appliance per site) first, and design the data model so a central hub that receives aggregates only can be added later without rework. Keep Option A (one hosted instance) as the fallback for programs with no hardware.
- The appliance should be a Docker Compose stack on one small always-on machine. Reference hardware: Mac mini with M6 and 24 GB (about $1,100) as the floor, or M5 Pro with 48 GB (about $2,300) if each site runs a 12B-class model for 5 students.
- Keep Postgres on the appliance. Row-level security exists only there, and the app has 97 models and a large RLS suite. SQLite or PGlite would force a rewrite of the authorization layer (F9 to F11).
- Model speed is dominated by prompt processing, not generation. At the measured rate for a 12B model on an M2 Max, the 7,000 to 7,500 token coach prompt costs about 20 seconds before the first word unless the prefix is cached (F13).
- A classroom PC with 8 GB RAM and no GPU should be a browser client, not the model host. A 1B to 4B model on that class of hardware is only useful for narrow tasks (F16).
- Ship under a permissive license for the core (Apache-2.0), because state agencies adopt permissive code more easily than AGPL, and Gemma 4 is now Apache-2.0 so model licensing is no longer a blocker (F20, F21).
- The three unknowns that need a hands-on trial: real first-word time with 5 simultaneous students on a Mac mini M6 24 GB, whether Windows-only schools will accept a Mac appliance, and who applies updates at a site with no IT staff.

## Findings

### Exemplars

**F1. Kolibri is the closest model, and it solves sync with a purpose-built engine.** Kolibri is MIT licensed, has about 1.2k GitHub stars, and the latest version on the maker's download page is 0.19.5, released 2026-07-14. Installers: Windows .exe with tray icon, Debian .deb that auto-updates, a Raspberry Pi image that acts as server and hotspot, a macOS .dmg that is explicitly not meant as a server, and a portable Python .pex. Its sync layer, Morango, is an MIT-licensed Django app that replicates selected models between SQLite or PostgreSQL databases peer to peer, tracks changes so only differences cross low-bandwidth links, and uses certificates for authentication. Kolibri docs say that removing a learner from a learn-only device before syncing loses unsynced data permanently. Lessons: (a) ship one installer per OS plus a ready-made appliance image; (b) sync only declared partitions of data; (c) make "sync before you delete" a visible step. Sources: Kolibri download page, GitHub repos, device docs. Release notes for 0.19.x were not retrievable, so what changed in 2026 is unverified.

**F2. Content import between peers is how Kolibri avoids needing internet at every site.** One device with internet downloads content, then other devices on the local network import from it. The docs describe an "Allow peer import" setting for unlisted channels. For this product the equivalent is the coach's reference library (program documents, policies, course catalog): one signed content pack, imported once per site, shared on the local network. Source: Kolibri device docs.

**F3. Open edX with Tutor shows the cost of a heavy stack.** Tutor installs through pip and Docker (Docker 24.0.5 or later with BuildKit, Compose v2), runs on 64-bit Unix systems on AMD64 or ARM64, is AGPL-3.0, and tracks the twice-yearly Open edX releases (June and December), with a major Tutor version per release. Lesson: a program-run install tied to a twice-yearly upstream cadence works only with someone who runs upgrade commands; it is not a non-technical instructor's task. Source: Tutor docs. Windows is not listed as a server platform in the retrieved text.

**F4. Moodle and Kiwix were not researched from fetched sources.** From general knowledge only, unverified: Moodle is GPL-3.0 and mostly runs on a school or host server administered by IT staff; Kiwix ships static offline content bundles. I did not fetch either, so I draw no lesson from them.

### Packaging

**F5. Docker Compose is the right base, with one wrapper on top.** The repo already has a multi-stage Dockerfile that builds a Next.js standalone image on node:24-alpine and runs `node server.js` as a non-root user. What it lacks is a Postgres service, a migration step, and the local-model relay. Compose adds those. A Windows installer would wrap Docker Desktop or WSL2, which adds a licensing and admin burden on school PCs (Docker Desktop's commercial terms were not checked; unverified). A Mac mini or Linux mini PC avoids that.

**F6. Self-host platforms are for operators, not for a school.** Coolify is described as Apache-2.0, Dokploy as split: parts under a source-available license that requires a commercial agreement for production use. Latest versions reported by one comparison dated November 2026 are Coolify 4.6.0 (2 November) and Dokploy 0.30.10 (22 October); a May 2026 comparison conflicts on numbers, so treat versions as unverified. Both install by one command. They suit a regional host that runs many sites, which matters for Option A or a hub, and not for a classroom box. Source: coolify.io comparison page and secondary comparisons.

**F7. Desktop shells and single executables add risk for little gain here.** Tauri 2 supports a Node sidecar bundled as an external binary and an updater plugin. Two reported issues matter: the NSIS installer does not replace the sidecar on a same-version reinstall (GitHub issue 15134), and `externalBin` paths resolve relative to `src-tauri/`. I found no source showing Next.js standalone running as a Tauri sidecar with the updater on Windows, so that combination is unproven. The 2026-10-15 shelving of a desktop app is consistent with this. Embedded Postgres cannot be bundled into a single executable cleanly. Recommendation: no desktop shell for the first release.

**F8. Updates, backup, TLS and discovery need specific choices.**
- Updates: a signed manifest checked daily, pulled by a small agent that runs `docker compose pull` and the migration, with automatic rollback to the previous image and a pre-update database dump. Kolibri's .deb auto-update model is the precedent. Specific agent tooling was not researched.
- Backup: nightly `pg_dump` to an encrypted file on a second disk or USB drive, plus an optional upload to the program's own storage. Restore must be one button in an admin page, tested monthly.
- TLS on a local network: browsers need HTTPS for several features (service workers, microphone). Options not verified in this research: a local certificate authority installed on classroom devices, or a real domain with DNS-challenge certificates for a name that resolves to a private address. Needs a trial.
- Discovery: a fixed name such as the appliance's mDNS name, printed on a card; Windows and Android mDNS support varies and was not verified.

### Database for a single site

**F9. Postgres stays.** Row-level security, pgvector, the `vq_app` role split, and the RLS integration suite all depend on Postgres. The repo's memory file lists RLS context injection and boot probes as production requirements. A single-site install does not reduce that need: the students are on public benefits and the instructor and student roles still must be separated.

**F10. SQLite or libSQL with Litestream is workable only with a different authorization design.** Litestream 0.5 (October 2025) streams SQLite changes to S3-compatible storage with compaction; I found no 2026 release. SQLite has no row-level security, so per-user access moves into application code: every query goes through a data-access layer that adds the owner filter, tested with a mutation suite. Single-site apps commonly do exactly that. The cost here is rewriting 240 routes' data access and losing the database as a second line of defense. Prisma 7 (released 2025-11-19, Rust-free, explicit driver adapters including better-sqlite3 and libSQL) supports SQLite, so the ORM is not the blocker; authorization and pgvector are.

**F11. PGlite is not a production choice here.** Results describe it as single-connection, aimed at local development and tests, and Prisma uses it only for `prisma dev`. The vendor claim of alpha status came from a services company page, not the project. No source showed RLS working under PGlite in production. Skip it.

### Many sites, one picture

**F12. Recommended path: signed aggregate export files pushed over HTTPS.** Compare:

| Method | What leaves the site | Privacy consequence | Effort |
|---|---|---|---|
| Signed export file on a schedule, uploaded by an admin or by the appliance | Counts and rates only, with small-cell suppression | Lowest. Contents are reviewable before sending | Low |
| Plain HTTPS push of aggregates | Same | Low. Needs an always-on hub and a signing key per site | Low to medium |
| Sync engine (PowerSync, ElectricSQL, Zero) | Row-level data subsets | High. These move records, and permissions live in sync rules. PowerSync service is source-available (FSL, converts to Apache-2.0 after two years); Electric reportedly lost its hosted cloud (vendor claim, unverified); Zero reached 1.0 in June 2026 | High |
| CouchDB-style replication or Morango | Row-level data | High, same as above. Morango fits Django, not this stack | High |

Aggregates-only is also what the repo's coordinator rollups need (the memory file shows the coordinator RLS path is already broken). The small-cell rule already used by the forms rollup (suppress counts below 5 students) is the right default. Sources: PowerSync, Electric and Zero search results; no primary documentation was fetched.

### Local model serving

**F13. Prompt processing sets time to first word.** Measured by a third party on an M2 Max with 32 GB, macOS 26.5, Q4_K_M, 1,216-token prompt, 256 generated tokens, temperature 0, context 4,096, medians of 5 runs: Gemma 4 12B generates 34.0 tok/s in Ollama 0.23.4 (32.8 in llama-server b9533) and processes the prompt at 384.7 tok/s (363.6). The same article gives no time-to-first-token and no concurrency numbers. Applying its prompt rate to the 7,000 to 7,500 token coach prompt noted in the repo gives roughly 18 to 20 seconds of prefill with no cache, which is my arithmetic, not a measurement. Prefix cache reuse is therefore the main design lever, more than raw generation speed. Source: modelpiper.com.

**F14. Other measured numbers are thin and mixed in quality.** A VM test with llama.cpp on Gemma 4 12B QAT Q4_0 on bare metal reported 52.38 tok/s generation and 517.88 tok/s prompt processing on 512 tokens (the chip was not confirmed in my summary). A secondary write-up reports Ollama 0.31 added multi-token prediction on Apple Silicon for Gemma 4 through an MLX tag, about 50 to about 90 tok/s on an M5 Max with nvfp4 (vendor-reported, unverified). The Ollama 0.31 blog URL returned 404, so I could not confirm it. A SiliconBench paper (arXiv 2609.19169) compares nine Apple Silicon serving engines including vllm-metal and omlx; I read only its abstract, which says vllm-metal more than doubles throughput from concurrency 1 to 16 on a 0.6B model and keeps first-token latency lower than omlx, and that only three stacks passed all of its gates. No Gemma 12B numbers were available.

**F15. Serving software and concurrency.**

| Software | Concurrency model | Cache behavior | Fit |
|---|---|---|---|
| Ollama | `OLLAMA_NUM_PARALLEL` (default 1 on non-MLX backends; MLX on Metal picks by memory); queue of 512 then HTTP 503; parallel slots multiply effective context (2K x 4 = 8K) so memory grows | Models stay loaded 5 minutes by default | Already used; simplest; weakest under load |
| llama.cpp server | `-np` slots divide the context (`-c 16384 -np 4` gives 4 x 4096); continuous batching on by default in newer builds | `--cache-prompt` default true; `--cache-reuse` shifts KV segments to match a prefix; slot choice uses prompt similarity | Best control over prefix reuse; defaults vary by build, so check the README for the pinned build |
| vLLM | Continuous batching | Prefix caching | Strong at 16 or more users on CUDA; Metal port (vllm-metal) is new |
| MLX and LM Studio | Not verified in this research | Not verified | Skip until tested |

For small models, one source reports Ollama's first token at 9.5 s against vLLM's 135 ms with 16 simultaneous users on one AMD GPU with Qwen3-1.7B, and a Red Hat test on an A100 showed vLLM far ahead at scale. At 5 users the sources say the two are close. Directional only, vendor and blog sources. Sources: Ollama FAQ, llama.cpp search results, Red Hat article.

**F16. CPU-only 8 GB classroom PC: not a model host.** The only measurements found: about 5 to 8 tok/s for 4B-class Q4 models on a Raspberry Pi 5 with 8 GB (one blog), and 13 tok/s for gemma3:4b and qwen3:4b on a 4-vCPU 6 GB CPU-only test (homelabproof.com). The repo's own measurement on an Intel i5-13500T with 7.7 GB took 55 to 58 seconds to first word with a small model, which is the best evidence for this project. Tool-calling comparisons place Qwen3-4B-Instruct-2507 first among 4B-class models, Gemma 4 E4B close, Phi-4-mini slightly behind, based on a BFCL v4 comparison blog and a community bench (sources are secondary; tool-call accuracy on this product's own tools is untested). Conclusion: such a PC can run a 1B model for narrow classification tasks, nothing more.

**F17. Browser inference is not realistic for these devices.** WebLLM needs WebGPU, stable on Chrome and Edge 113 and later; reports on iOS Safari conflict. A blog (unmeasured method) lists 4 to 6 tok/s on a $300 Chromebook with Intel UHD graphics. A 4-bit 1B model needs about 880 MB of GPU memory and a 695 MB download per device; a 2026 arXiv paper notes some browsers cap per-tab memory and crash. A 1B model cannot carry the coach. Use browser inference, if at all, for on-device speech or small classification, and not for coaching. Sources: pinggy, sitepoint, arXiv 2605.20706 (search summaries).

### Hardware and prices

**F18. Apple prices (announced 2026-08-25, shipping 2026-09-22), from Daring Fireball's configuration table; Apple's page showed no prices in the fetch.**

| Machine | Chip | Memory | Price |
|---|---|---|---|
| Mac mini | M6, 12-core GPU | 16 GB | $900 |
| Mac mini | M6 | 24 GB | $1,100 (+$200) |
| Mac mini | M6 | 32 GB | $1,300 (+$400) |
| Mac mini | M5 Pro 15/16 | 24 GB | $1,700 |
| Mac mini | M5 Pro | 48 GB | $2,300 (+$600) |
| Mac mini | M5 Pro | 64 GB | $2,700 (+$1,000) |
| Mac Studio | M5 Max 18/32 | 36 GB | $2,500 |
| Mac Studio | M5 Max 18/40 | 48 GB | $3,100 |
| Mac Studio | M5 Ultra 30/64 | 96 GB | $5,500 |

Memory bandwidth: M6 170 GB/s, M5 Pro 307 GB/s (The Register). The Register notes memory prices are up because of AI demand and that Apple passes costs on. Education pricing exists but no amount was confirmed for the mini. My estimate, not measured: a 12B Q4 model reads about 7 to 8 GB per generated token, so the M6's 170 GB/s caps one stream near 20 tok/s and the M5 Pro's 307 GB/s near 38 tok/s; the M2 Max in F13 (400 GB/s, 34 tok/s) shows real speeds sit below such ceilings. Treat the M6 figure as a hypothesis for the trial.

**F19. Non-Apple options.** AMD Ryzen AI Max+ 395 mini PCs with 64 GB were listed on 2026-12-15 at about $2,200 to $2,600 (GMKtec EVO-X2 $2,199.99 for 1 TB, Minisforum MS-S1 Max $2,599) and a Framework Desktop 64 GB at $1,959 list but reportedly pre-order only (price roundup sources; stock volatile). No Strix Halo inference benchmark was retrieved, so I cannot rate its speed. A discrete GPU option, RTX 5060 Ti 16 GB, shows street prices of roughly $499 to $549 in mid-2026 against a $429 list (secondary sources, one Nov 27 test); no 12B benchmark exists in my sources, and one source's claim that the card is end of life is unverified. The card needs a Windows or Linux desktop around it, adding $600 to $900 (my estimate), so total cost lands near a Mac mini M5 Pro and with more fan noise and power draw in a classroom.

### Hybrid routing

**F20-A. Keep routing short.** A gateway such as LiteLLM or similar can send prompts that carry student records to the local model and prompts with no record data to an optional contracted cloud model. I did not research gateways in this pass, so no product is recommended. The repo already enforces local-only for student records through `AI_LOCAL_ONLY`; an appliance keeps that rule and adds a per-site allowance, which should default off.

### Licensing and distribution

**F20. License for the product.** Reasoning, not a fetched source: Apache-2.0 or MIT lets any state agency or vendor adopt, fork, and bundle without copyleft review. AGPL requires anyone who offers the app over a network to publish their changes, which some agencies and integrators avoid, but it blocks a vendor from closing the code. Source-available licenses block "open source" procurement checkboxes. Bundling AGPL components (Tutor is AGPL-3.0; Dokploy has source-available parts) inside the appliance image forces the combined distribution to meet their terms; keep such tools outside the shipped image. An owner decision (D2).

**F21. Model licenses changed this year.** Google's open source blog states Gemma 4 models are "the first in the Gemmaverse" released under Apache 2.0 (announced around 2026-04-02), replacing the earlier custom license that restricted redistribution. Model sizes described by secondary sources: effective 2B and 4B edge models, a 26B mixture-of-experts, and a 31B dense model. I could not find a 12B Gemma 4 in any source, although one blog titled "Gemma 4 12B" and the repo's configuration name `gemma4:12b` assume one. The 12B is therefore unverified; check the exact model card and license text before shipping weights. The gemma.ai redirect from the old terms page was not followed.

**F22. Signing costs.** Microsoft Artifact Signing (formerly Trusted Signing) is reported at $9.99 per month for 5,000 signatures (Basic) and $99.99 per month for 100,000 (Premium) on a Chinese-language page; the English page showed blanks, so unverified. It needs a paid Azure subscription. Traditional OV certificates were reported at $150 to $300 per year; SignPath Foundation offers free signing to qualifying open-source projects. Apple's Developer Program fee and notarization steps were not confirmed from a fetched page; the commonly cited $99 per year is unverified here. A Docker appliance avoids installer signing for Windows entirely; it matters only if a Windows installer or desktop app is built.

### Security of installs

**F23. A site box is a student-records server in a room with no IT staff.** Required controls, from standard practice and the repo's security rules, not from fetched sources: full-disk encryption with the key held by the program coordinator and escrowed centrally (FileVault on Mac, LUKS on Linux); secrets in the OS keychain or an encrypted file, never in a world-readable `.env`; a break-glass admin recovery code printed at setup; remote wipe or key revocation procedure for a stolen unit; automatic security updates for the OS and containers with the maintainer, not the instructor, as the party responsible; and the existing audit log and MFA kept on. Device theft is the main new risk compared with Option A.

## Architecture options

**Option A, one hosted instance per program (today, simplified).** Render plus Supabase, with the model on a Mac in the program's office reached through a tunnel and relay. **Option B, all-local appliance per site.** Compose stack with app, Postgres, model server, nightly backups, signed update agent; no internet required for teaching. **Option C, appliance plus optional hub.** B, plus a signed aggregate export (file or HTTPS push) to a regional hub that has no student-level data.

| Criterion | A | B | C |
|---|---|---|---|
| Student privacy | Medium. Records in a vendor database; prompts cross a tunnel (docs note Cloudflare terminates TLS) | High. Records never leave the room | High. Only suppressed aggregates leave |
| Cost per site | About $36 per month hosting (cost analysis) plus a model host, about $435 per year; shared model host $2,500 to $3,700 | Hardware $1,100 to $2,300 once, plus backup drive; no monthly fee | B plus a share of one hub (small VM) |
| Work for a non-technical instructor | Lowest; open a URL | Medium; plug in, set up admin, rotate backup drive | Same as B |
| Tolerance of bad internet | Low. Coach and app stop with the link | High | High |
| Update path | Single deploy by maintainers | Signed pull by each appliance; needs rollback; support burden grows with site count | Same as B, plus hub versioning |
| Multi-site reporting | Native, all in one database | None without export work | Aggregates only, by design |
| Engineering effort | Lowest (exists) | High: installer, update agent, backup/restore UI, remove Supabase and Render assumptions (storage, pg_cron, Cloudflare) | Highest, but is B plus a small hub |

**Recommendation.** Build B with C's export format defined up front. Keep A for programs that have no hardware or want no responsibility. Reasoning: privacy is the first-order purpose; classroom hardware is cheap against the cost analysis; and the cron, storage and tunnel pieces tied to Render and Supabase must be replaced anyway.

## Hardware bill of materials (per site, late 2026)

| Item | Choice | Price | Source |
|---|---|---|---|
| Appliance, floor | Mac mini M6, 24 GB, 512 GB (adds $200 storage) | about $1,300 | Daring Fireball table |
| Appliance, 5 concurrent users with margin | Mac mini M5 Pro, 48 GB, 1 TB (+$300 storage) | about $2,600 | Daring Fireball table |
| Non-Apple alternative | AMD Ryzen AI Max+ 395, 64 GB mini PC | $2,200 to $2,600 | Amazon roundup of 2026-12-15 via search; stock varies |
| Backup | 1 TB external SSD, encrypted | about $100 (my estimate; no source) | unverified |
| Power protection | Small UPS | about $100 (unverified) | unverified |
| Student clients | Existing school PCs, Chromebooks, phones through the browser | $0 | repo constraint |

Check Apple education pricing before buying; no amount for the mini was confirmed.

## Risks

- R1. First-word time with 5 students may exceed what students tolerate; the repo's own PC test took 55 to 58 seconds. No measured Mac mini M6 number exists.
- R2. Apple prices and memory supply are moving (The Register); the BOM may be stale within weeks.
- R3. Gemma 12B existence and license are unverified; the product's model name may not match a published model.
- R4. Update fleet management with no IT staff is the likeliest cause of abandoned installs.
- R5. A stolen or failed box without verified backups loses student records.
- R6. Windows-first schools may reject a Mac appliance; a Linux or AMD alternative lacks benchmark data.
- R7. Third-party benchmark sources here are blogs and aggregators; some conflict with each other.

## Decisions for the owner

- D1. Option B/C as the main path, with A as fallback, or A only.
- D2. Core license: Apache-2.0 or MIT, AGPL, or source-available.
- D3. Who is responsible for patching and backup restore at a site: the program, the maintainers under a support agreement, or a regional host.
- D4. Whether cloud inference is allowed at all in an appliance (default off), given the pending FERPA ruling in the repo.
- D5. Reference hardware: Mac only, or also a tested Windows or Linux unit.

## Unknowns that need a hands-on trial

1. Time to first word and tokens per second with 5 simultaneous students, with and without prefix cache reuse, on a Mac mini M6 24 GB and an M5 Pro 48 GB, using the real coach prompt and tools, on Ollama and llama.cpp server.
2. Local-network HTTPS and device discovery on school Windows and Chromebook devices, behind typical school filters.
3. A real update cycle at a site with no technical staff: a signed update, a failed update with rollback, and a restore from backup, performed by an instructor following the written steps.

## Sources

- https://learningequality.org/download/
- https://github.com/learningequality/kolibri
- https://github.com/learningequality/morango
- https://kolibri.readthedocs.io/en/latest/manage/device.html
- https://docs.tutor.edly.io/install.html
- https://docs.tutor.edly.io/gettingstarted/requirements.html
- https://coolify.io/compare/coolify-vs-dokploy
- https://wz-it.com/en/blog/self-hosted-paas-comparison-coolify-dokploy-caprover/
- https://v2.tauri.app/learn/sidecar-nodejs/
- https://github.com/tauri-apps/tauri/issues/15134
- https://fly.io/blog/litestream-v050-is-here/
- https://www.prisma.io/blog/announcing-prisma-orm-7-0-0
- https://www.prisma.io/docs/postgres/database/local-development
- https://electric.ax/blog/2026/06/25/pglite-reaches-10-million-weekly-downloads
- https://docs.powersync.com/migration-guides/electric.md
- https://infoq.com/news/2026/06/zero-version-1
- https://modelpiper.com/blog/ollama-vs-llamacpp-benchmark-mac
- https://cua.ai/blog/gpu-passthrough-macos-vms
- https://byteiota.com/ollama-031-gemma4-apple-silicon-multi-token-prediction/
- https://arxiv.org/abs/2609.19169
- https://docs.ollama.com/faq
- https://github.com/ggml-org/llama.cpp/discussions/4130
- https://developers.redhat.com/articles/2025/08/08/ollama-vs-vllm-deep-dive-performance-benchmarking
- https://itnext.io/from-ollama-to-vllm-9-5-s-to-135-ms-first-token-e3370130623f
- https://www.actian.com/blog/developer/phi-4-mini-vs-gemma-4-vs-qwen3-best-llm-for-raspberry-pi-5/
- https://www.ertas.ai/blog/on-device-tool-calling-2026-qwen3-gemma4-phi4
- https://homelabproof.com/guides/ollama-cpu-only/
- https://arxiv.org/html/2605.20706
- https://pinggy.io/blog/run_llm_in_browser_webgpu/
- https://www.sitepoint.com/local-first-ai-webgpu-chrome-guide/
- https://daringfireball.net/2026/08/configurations_and_pricing_for_new_mac_minis_and_mac_studios
- https://tollbit.theregister.com/ai-and-ml/2026/08/25/apple-defies-memory-shortage-with-new-mac-minis/5292406
- https://www.apple.com/shop/buy-mac/mac-mini
- https://9to5mac.com/2026/08/25/apple-unveils-next-generation-mac-studio-with-m5-max-and-m5-ultra/
- https://computingforgeeks.com/mini-pc-prices/
- https://store.minisforum.com/products/minisforum-ms-s1-max-64gb
- https://insiderllm.com/guides/rtx-5060-ti-local-ai-benchmarks/
- https://opensource.googleblog.com/2026/03/gemma-4-expanding-the-gemmaverse-with-apache-20.html
- https://www.ghacks.net/2026/04/06/google-releases-gemma-4-in-four-model-sizes-under-apache-2-0-license/
- https://azure.microsoft.com/en-us/pricing/details/artifact-signing/
- https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options
- https://developer.apple.com/support/compare-memberships/
