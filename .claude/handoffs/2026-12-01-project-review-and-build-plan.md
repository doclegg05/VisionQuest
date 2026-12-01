# Project review and build plan: 2026-12-01

Britt asked for a whole-project review after a month's pause, then for a plan a build agent can run, then answered its decisions, asked for research on the open ones, and approved the result. No application code changed. The work is on branch `t3/visionquest-review-recommendations`.

## What was written

- `docs/plans/2026-12-01-review-findings-build-plan.md`: steps, decisions V1 to V8, owner steps OW1 to OW10, waves, and 60 task rows in streams FS, SH, IH, RH, SG, DB, TS, DS, MON and PM. Status: approved by Britt 2026-12-01. No task has started.
- `docs/plans/2026-12-01-review-findings-build-plan.md`: steps, decisions V1 to V8, owner steps OW1 to OW10, waves, and 61 task rows in streams FS, SH, IH, RH, SG, DB, TS, DS, MON and PM. Status: approved by Britt 2026-12-01. Wave 0 started the same day.
- `docs/plans/2026-12-01-review-findings-specs.md`: one section per larger task, with the research sources.
- Five rows in `docs/decisions/engineering-log.md` for Britt's decisions.

The plan runs under the readiness plan (`docs/plans/2026-11-10-deployment-readiness.md`) and respecifies four of its tasks: C4 as IH1, D4 as SH1, F4's transaction work as DB2, and E4 as SG6.

## Britt's decisions, 2026-12-01

- V1: orientation first, with a tour of VisionQuest. Then career discovery, Sage, certifications, portfolio, interview prep, resume and Ready-to-Work.
- V3: safety alerts are their own level, with the strongest wording and the only red. Due dates and assignments get calm wording and no red.
- V4: the tool-score ladder, SG9 to SG13. Rule out the server, cut tools per turn to about 8, rename confusable tools, then a model and server bake-off on the Mac.
- V5: status columns stay strings and gain a CHECK constraint and `prisma-json-types-generator`, after a probe. The new dependency is approved.
- V6: memory in layers. Known issues as path-scoped rules, open items as GitHub issues, documents with a status line and an index, CodeGraph turned on, the Scriptorium as a window onto the same files.
- V7: orientation is a hard gate. The student finishes the checklist, an instructor approves, and the rest unlocks.
- V7a: the career interest assessment and the Education and Career Plan both stay in orientation. The assessment comes first and its results load into the plan.
- V7b: orientation paperwork is hybrid. Paper originals stay, and a scanned copy is filed on each checklist item. Eight questions go to the state office (OW8).
- V8: one permission table and one policy function used by routes, the menu and Sage, with row-level security as the backstop. No outside service and no IT account. A read-only production check from the harness (RH2).

- V2, instructor home: a class dashboard in three layers (the class in numbers, the list behind each number, then the student) that fits one screen. Britt approved the structure from a clickable sketch. Task IH1.

Open: the student-home half of V2. Britt reviews it when wave 2 reaches it.

## What the review found, checked on 2026-12-01

- Production is on the Nov 10 build. The live `/api/health` has no `sage` field, the process started minutes after #299 merged, and the student home still shows the banner #300 removed. #300 merged on 2026-11-12 as `65438f46`. R2 records that a merge deploys, so the deploy probably failed. Not confirmed: nobody has read the Render Events page.
- Three scheduled workflows are red: Sage uptime (61 of 61 runs since 2026-11-12), Cron Health (47 nights since 2026-10-15), Benchmarks (60 nights since 2026-10-03, results step only).
- The gating Sage evals run Gemini Flash Lite with the full prompt and all tools. Production serves `gemma4:12b` with the compact prompt, read-only tools and keyword search.
- `src/lib/db.ts:210` wraps each query in its own batch, so 15 interactive `prisma.$transaction` sites may not roll back. Unverified. Task DB1 settles it.
- The claude.ai Supabase connector shows only "The Barn at Sunset Farm". It cannot see VisionQuest's project. Britt was given steps to add a read-only, project-scoped connection.

## How it was done

Five code review passes, a walk of the live demo through its "Explore as a student" and "Explore as an instructor" buttons, and five web research passes. The main claims of each code pass were re-read before they went into the plan. Claims not re-read are marked `pass` in the plan's Src column, and research figures that sources only self-report are marked so in the specs.

## Where we left off

Next: Britt does OW1 (the Render deploy), then a build session starts wave 0, which needs no further decision. Wave 1 is the first session and has a date on it: the cohort demo ends 2026-12-18.

Not done: `.claude/MEMORY.md` still holds stale lines (its second Open Item says #300 is open). Correcting them is task PM2.
Britt asked for the plan to be built by subagents on Opus 5.5, with the orchestrator briefing, checking and shipping but not building. Wave 0 started on that basis.

- PM2 is done (`951583f0`): the stale lines in `.claude/MEMORY.md`, the Sage rule and the product brief are corrected.
- IH2a is done. Its table of every alert type, with a proposed level and wording, is in the specs file under IH2. It found that low mood and a crisis phrase share one alert type and one daily key, so a later low mood can overwrite a crisis alert. The IH2b spec now gives low mood its own type. It also added task IH2c, two guards for known false alarms.
- TS1 and SG8 builders were running when this was written. Each opens a draft pull request against `main` and merges nothing.

Waiting on Britt: sign-off on the IH2a table and its three choices (the low-mood notice, the two guards, the good-news item), and OW1. Nothing merges until OW1 is answered, because a merge to `main` starts a Render deploy.

Next for the orchestrator: when TS1 and SG8 report, verify each from its diff and CI run, send it to a separate reviewer, then start MON1, PM3, TS2, TS3, DB1 and RH2 in the order the plan gives. Wave 1 has a date on it: the cohort demo ends 2026-12-18.
