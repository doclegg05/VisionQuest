# Screens that hid failures: 2026-12-22

Britt asked to "improve VisionQuest". The redesign stays parked, so this session fixed defects in what exists: screens that said nothing, or said something false, when the server refused.

## What changed

| Area | Before | Now |
|---|---|---|
| Documents, Portfolio, Certifications, Vision Board, orientation editor | A failed load showed the empty state, as if the student had nothing saved | An error with Try Again |
| Deletes in Documents, Portfolio, orientation editor, pathways | A refused delete said nothing | A message, next to the item for students |
| Vision Board layout | Every resize saved the pin at the left edge, every move or resize saved `zIndex` 1, and a failed save was dropped | The real position is saved. A failed save shows "Save again" |
| Vision Board toolbar | A failed picture, note or goal said nothing | A message next to the control. A note's words stay in the box |
| Orientation checklist (staff view) | "Orientation complete!" showed when marking it finished had failed, so the student stayed locked out | A failure message and a "Mark it finished" button |
| Daily check-in | One duplicate-key error in the Postgres log per page load (the open question in the 2026-12-08 handoff) | `ON CONFLICT DO NOTHING`, no error |

Staff screens send writes through `sendStudentAction` and show `ActionNotice`, both built for the instructor's student page.

## What was checked

- Typecheck, ESLint and the full unit suite pass.
- The new tests (`*.failures.test.tsx` in each component folder, and `events.test.ts`) were also run against the old code: 39 of 46 failed there, and the 7 that passed cover behavior that was already right.
- Each failure was replayed in real React on jsdom, installed outside the repo, before and after the change.

## What is not proven

- No browser run. Playwright does not work in a Claude session on this Mac.
- The check-in insert has not run against a real Postgres. CI's e2e job does that: its Postgres log should no longer show `ProgressionEvent` duplicate-key errors.

## Seen on the way, not changed

The plan for these is `docs/plans/2026-12-22-safe-deletes-and-hidden-failures.md`. Britt approved it on 2026-12-22, admins only for the Program Setup lists.

- Nightly Benchmarks failed from 2026-12-16 to 2026-12-22 because OpenRouter refused the calls for lack of credit (402), so the AI suites did not run. The key worked again by 14:04 UTC on 2026-12-22. Issue #339 reads like a quality drop.
- An instructor's delete of an orientation step or a certification requirement is refused, but it removes their students' records first. Read from the code and the policies, not run.
- More screens hide failures. On Work Availability a failed load can lead a student to erase saved answers.
