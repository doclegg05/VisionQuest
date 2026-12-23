# Screens that hid failures: 2026-12-22

Britt asked to "improve VisionQuest". The redesign stays parked, so this session fixed defects in what exists: screens that said nothing, or said something false, when the server refused. Britt then approved a plan for what turned up on the way (`docs/plans/2026-12-22-safe-deletes-and-hidden-failures.md`), admins only for the Program Setup lists, and all of it is built.

## Pull requests, in merge order

| Order | Pull request | Holds |
|---|---|---|
| 1 | #349 | The first set of screens, the Vision Board layout and the daily check-in insert |
| 2 | #350, contains #349 | Program Setup lists are admin only, and a delete removes everything or nothing |
| 3 | #352, contains both | The remaining screens (S1 to S6 in the plan) |
| Any time | #351 | The nightly report says "not run" when the AI provider refuses or is down |

Issues #339 and #319 should close themselves after the next green nightly run. Next session: read that run.

## What changed in #349

| Area | Before | Now |
|---|---|---|
| Documents, Portfolio, Certifications, Vision Board, orientation editor | A failed load showed the empty state, as if the student had nothing saved | An error with Try Again |
| Deletes in Documents, Portfolio, orientation editor, pathways | A refused delete said nothing | A message, next to the item for students |
| Vision Board layout | Every resize saved the pin at the left edge, every move or resize saved `zIndex` 1, and a failed save was dropped | The real position is saved. A failed save shows "Save again" |
| Vision Board toolbar | A failed picture, note or goal said nothing | A message next to the control. A note's words stay in the box |
| Orientation checklist (staff view) | "Orientation complete!" showed when marking it finished had failed, so the student stayed locked out | A failure message and a "Mark it finished" button |
| Daily check-in | One duplicate-key error in the Postgres log per page load (the open question in the 2026-12-08 handoff) | `ON CONFLICT DO NOTHING`, no error |

Staff screens send writes through `sendStudentAction` and show `ActionNotice`, both built for the instructor's student page.

## What changed in #352

| Screen | Before | Now |
|---|---|---|
| Work Availability, notification settings, job settings | A failed load showed a blank or default form. Saving it replaced the stored answers. On notifications it could turn texts off and end the student's consent. | No form until the stored answers arrive |
| Chat list and opening a chat, both windows | "No conversations yet", or nothing | A message with Try Again. A slow answer no longer replaces a newer chat. |
| Certification requirements, course links, AI key | A failed save, delete or load said nothing | A message, and the form stays open |
| Certification tracker | One failed tick or upload replaced the page | The message sits on that requirement |
| Form statuses, welcome letter, class list, pathway suggestions | A failed check looked like "none" | "We could not check" or "We could not load", with Try Again |
| Career, job list | Every search and every save took the list down while it loaded again, so a status or note not saved yet was lost, and Update could send the old status | The list stays up. "Updating jobs..." shows by the heading. |

The job list fault was already on `main`. CI found it: `e2e/jobs-journey.spec.ts` failed on some runs of #349 and #352 when a reload ended between picking "Applied" and pressing Update.

Branch `fix/job-status-button`, on top of #352, fixes a sixth fault found there: on a tracked job, pressing the button that shows the status ("Applied") saved the job as "Saved". It now goes to the status menu and saves nothing.

`LoadFailed` (`src/components/ui/LoadFailed.tsx`) is the shared message with its Try Again button. Use it for the next screen that loads something.

## What was checked

- Typecheck, ESLint, the pipeline validators and the full unit suite pass on each branch. #352 ran 14,073 tests: 14,071 passed, 2 skipped.
- The new tests (`*.failures.test.tsx` in each component folder) were also run against the old code. In #349, 39 of 46 failed there. In #352, 62 failed, with at least one in every file. The rest cover behavior that was already right.
- #349's failures were also replayed in real React on jsdom, installed outside the repo, before and after the change.
- The job list fault was replayed on jsdom at 36 speed combinations: 12 sent the wrong status before the fix, none after.
- #350's three delete cases passed on Postgres in CI.

## What is not proven

- No browser run by hand. Playwright does not work in a Claude session on this Mac. CI's e2e job passed on #349 and #350.
- The new nightly workflow in #351 has not run on GitHub.

## Seen on the way, not changed

- Five small faults, listed in `docs/open-items.md` under "Small faults seen while fixing the hidden failures".
- Cron Health (issue #321) failed again on 2026-12-22 at 14:37 UTC.
- #342 also edits `.claude/MEMORY.md` and may conflict with #349.
