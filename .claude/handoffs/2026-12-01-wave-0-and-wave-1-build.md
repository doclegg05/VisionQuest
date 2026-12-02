# Wave 0 and wave 1 build: 2026-12-01

This continues `2026-12-01-project-review-and-build-plan.md`, the same day. Britt approved the plan and asked for it to be built by subagents on Opus 5.5, with the orchestrator briefing, checking and shipping but not building. Wave 0 was built and partly merged. Wave 1 was built and reviewed on local branches and is not pushed. Five pieces of wave 2 that needed none of Britt's answers were then built and reviewed the same way. The plan's Progress table is the record for every task; this file says where to look and what is waiting.

**Update, 2026-12-02 afternoon.** Britt merged #301, #302, #305, #310 and #314 to #317, then #324 (the pre-launch note) and #325 (wave 1 without the orientation lock, `aad9ae9f`, squash). #325 went green on every check after three fixes the sandbox could not have found: Playwright could not load the icon package through `src/lib/tour-stops.ts`, the teacher's phone tab label wrapped and pushed the tab bar and More button out of place at 320 px and 150% text, and the command list lost the keyboard's highlight when it scrolled under a resting pointer. The table and lists below are the state before those merges, kept as written; where a row says "Not pushed" for wave 1 without the orientation lock, read "merged as #325". FS10 and FS14 are still local only.

## Where the work is

| What | Where | State |
| --- | --- | --- |
| The plan, the specs, `decisions.tsv` | Branch `t3/visionquest-review-recommendations`, pull request #301 | Local commits since the last push are held. Lookout failed #301 with "push nothing more", so nothing is pushed there until Britt says so. |
| Wave 0 | `main` and open pull requests | TS1, TS2, MON1 and MON2 are on `main`. SG8, PM3, DB2, MON3, RH2 and TS3 are built and reviewed and not merged. DB1 is done and red on purpose. PM2 and IH2a are done. |
| All of wave 1 | Local branch `fs14/scheduled-messages-skip-locked`, head `72cfb6c5` | 186 commits on top of `c6048f7e`. It holds FS1, FS2, FS4, FS5, FS6, FS7, FS10, FS14, SH2, SH3 and the menu tests. Not pushed. |
| Wave 1 without the orientation lock | Local branch `wave1/integration-2026-12-01`, head `22a46112` | Everything above except FS10 and FS14. Merged 2026-12-02 as #325 (`aad9ae9f`). |
| The orientation lock alone | Local branch `fs10/orientation-approval`, head `0e75b33c` | FS10 on top of the integration branch. Not pushed. |
| FS8, the empty Goals page | Local branch `fs8/empty-goals-one-field`, head `0da1548f` (on the wave 1 integration head) | Through review. Its browser test has never run. |
| FS13, Sage goals need confirmation | Local branch `fs13/sage-goal-needs-confirmation`, head `a7e12869` (on the wave 1 integration head) | Through review. |
| RH1, the permissions table | Branch `rh1/permission-table`, head `9d8eb9d5` (on `c6048f7e`, apart from wave 1), draft pull request #322 since 2026-12-02 | Built and reviewed by reading. Its database test passed its first CI run (46886566902, `verify` green). Lookout failed it twice with no finding, because the diff carries #317's commits; it stops at 2 of 5. Merge #317 first. |
| OW1, the Render build fix | Branch `ow1/build-heap-limit`, head `085c195e` (on `origin/main`), pull request #323, merged 2026-12-02 as `1fb1fa95` | Built by a builder, tests rerun by the orchestrator. Sets a 4 GB heap on the build command in `render.yaml`. Render still built with its old dashboard command and failed again, so Britt pastes the new command into the dashboard. |
| The two home-screen mocks | Local branches `sh1/student-home-mock` (`4c0c1f6c`) and `ih1/instructor-home-mock` (`296f8f32`), one HTML file each under `docs/mocks/` | Rendered and looked at. Waiting for Britt's yes. The rendered images are on Britt's Mac, not in the repository. |

`c6048f7e` is `main` plus the open test-infrastructure pull requests. Every wave 1 branch starts there.

## What was decided, and why

- **Wave 1 stays on local branches until Britt says who is merging.** Pull requests were merged and marked ready from Britt's GitHub account during the session, some within seconds of being marked ready and one with "Do not merge" at the top. Nobody in the session did it and Lookout's code does not. On 2026-12-02 Britt said they merged them personally, so this hold is over. Wave 1 is still local: Britt asked only for RH1 to be pushed, Render is failing deploys, and the orientation lock's questions are open. Wave 1 changes what the live demo shows, and the plan says Britt names the day it merges.
- **Nothing merges until OW1 is answered.** Production has not deployed `main` since Nov 10. A merge starts a Render deploy, and the likeliest cause of the stall is a start-up check added in #300. Corrected 2026-12-02: the cause is the build, which runs out of memory in its type check. Draft pull request #323 fixes it. Britt said on 2026-12-02 that VisionQuest is pre-launch: it is not live, and it is not deployed to students or instructors. A deploy reaches nobody, so no merge waits on class time. Pull request #324 writes that into `CLAUDE.md`, `AGENTS.md` and `.claude/MEMORY.md`.
- **The orientation lock (FS10) keeps its approval in a new table.** `OrientationApproval` is insert-only for the app's database role. One column on the student row mirrors it and only a database trigger sets it, so the session reads the lock in the query it already makes and both launch-metric pins stay where they were. Routes open during orientation by declaring it, and two walk tests fail when a route or page has no declaration. This design passed security, database, code and UX review. Britt has not yet seen the schema change.
- **OW3 is on hold.** As first written it would have put the production admin database key in a secret on a public repository. MON2 built a role that reads a health summary only.
- **Wave 2 started only where no answer from Britt is needed.** FS11 and FS12 are held because they build on FS10's table.

## What is not proven

Chromium and Postgres do not run in the session sandbox. For wave 1 these have never run:

- Every browser spec: the three harness specs, day one, the student journey, the teacher loop and the benchmark journeys.
- The database suite on Postgres 16, with its new minimum of 334 cases. The builder used an in-process Postgres (PGlite) as a stand-in.
- The Sage evaluations. FS10 changed what the daily briefing is given and bumped `SAGE_PROMPT_REVISION` to `2026-12-02.1`.
- `next build`. It also cannot run with the new heap flag from #323, so the first Render build that runs the new command is the proof of the OW1 fix. The build after #323's merge did not run it. A session with the Render plugin can read the build log.

Unit suite on `72cfb6c5`: 12,008 passing. Two tests always fail in the sandbox because they start the `tsx` program: the forms-delivery "stages a bundled PDF" test and the strict-CSP test in `zod-csp.test.ts`. Launch-metric pins are unchanged at 34 cold, 30 warm and 7.1 statements a minute.

Britt can run the three harness specs on the Mac, with no server, database or network, using `run-wave1-harness-specs.sh` from the orchestrator's session folder. That folder is temporary and a restart can clear it.

## Waiting on Britt

1. Answered 2026-12-02: Britt merges and marks pull requests ready personally. Done: wave 1 without the orientation lock was pushed as #325 and merged 2026-12-02.
2. OW1: cause found 2026-12-02 (the build runs out of memory). #323 is merged, and Render still built with its old command. Britt's one step, at any time: paste the new Build Command into the Render dashboard and deploy. The plan's OW1 row has the exact line and what to do if a boot probe refuses to start.
3. May the held plan commits be pushed to #301.
4. Sign-off on IH2a's alert table and its three choices (the low-mood notice, the two crisis-detector guards, the good-news item).
5. The orientation lock. Sixteen questions are listed under "Open for Britt" in the FS10 section of the specs file. The ones that block a merge: the schema change, which existing students are let through at deploy, and what a locked student can reach in a crisis (the mood check-in and chat are closed while locked; Help shows the 988 lines).
6. From SH3: a "new reply" button for a reader who scrolled up, the unused space under the phone chat, and whether "About Sage" opens in the same tab.
7. From SG15: which staff-worded alerts a student's Sage should hear about.
8. Whether to reset the `journey-day1` benchmark baseline from 14 taps to 15.
9. Whether to drop the benchmark suite's production cron-health path.
10. Done for wave 1 without the orientation lock (#325, merged 2026-12-02). Open: when FS10 and FS14 go up.

11. Whether instructors keep access to a student's whole chat history. The archive an instructor can build and download for a student in their classes holds every chat with Sage, and the AI Review screen shows up to 8,000 characters of one. Both are logged. The 2026-07-20 decision says "no teacher transcript access". Found by RH1's security review and read in the code.
12. From FS13: what to do with Sage goals already counted with no confirmation (a read-only count is written and has been run nowhere), whether a second confirm may replace the first confirmer, and whether a student may reword a goal after an instructor confirmed it.
13. The student home mock (`sh1/student-home-mock`) and its nine choices, and the instructor home mock (`ih1/instructor-home-mock`) once its second round is rendered.
14. From FS8: whether "Big Vision" should be renamed for students, and whether the mountain waits until a monthly goal exists.

15. The permissions page from RH1: `docs/permissions/who-can-do-what.md` on local branch `rh1/permission-table` (head `9d8eb9d5`). Britt approves the table, reads the list of things the code does today, and says which to fix. The ones to read first: instructors and chat archives (item 11), the coordinator packet download, the staff sign-up key, and grant targets being broken for regional coordinators.
16. Answered 2026-12-02: yes. RH1 is draft pull request #322.

One cleanup for Britt's terminal: `pkill -f "bridge.mjs 55433"` stops a leftover in-memory database process a builder started.

## Next for the orchestrator

1. Nothing is running. Every wave 2 task not already built waits on Britt: SH1 and IH1 on the mocks, IH2b on the alert table, IH2c on a yes, FS11 and FS12 on the orientation lock's table, FS9 and SH4 on SH1.
2. RH1 is draft pull request #322, starting from `c6048f7e`, so #317 merges first. Its first CI run passed the step "Run permission table RLS agreement test". Do not run Lookout on it again until #317 merges: two of its five runs are spent on fails with no finding. FS8 and FS13 sit on the wave 1 stack and stay local with it. When FS8 meets the orientation lock, the day-one benchmark's tap count returns to 14 and its note needs one edit.
3. Wave 1 without the orientation lock is merged (#325). FS10 and FS14 go up on a new branch from `main` once Britt answers the orientation lock questions; FS8 and FS13 need rebasing onto `main` before they go up.
4. Older follow-ups: close #306 once #310 merges; reconcile #305's OW3 step with #315; rename `INSTRUCTOR_GOAL_REVIEW`.
