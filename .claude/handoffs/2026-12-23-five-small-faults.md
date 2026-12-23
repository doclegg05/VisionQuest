# Five small faults (2026-12-23)

Branch `fix/five-small-faults`, on top of `fix/job-status-button` (#353). It holds every commit of #349, #350, #352 and #353. The 2026-12-22 handoff covers those.

## What changed

- **Sort order**: leaving it blank while editing a SPOKES item keeps the item's place. Text such as "abc" answers 400.
- **Missing ids**: editing an orientation step, SPOKES item or certification requirement that is gone answers 404, through `nullWhenGone` in `src/lib/program-setup.ts`.
- **Lost progress**: `updateProgression` throws after three lost races. `awardEvent` then removes the event so it can be awarded again, and follows `rethrowOnFailure` for that step as well. Finishing a main (BHAG) goal awards its XP before the goal is marked complete, so a failure leaves the goal open to try again. The welcome video step works the same way: XP first, then the step.
- **Job list**: "Show more jobs" stays open through a reload.
- **Small chat**: it loads the latest chat each time it opens. It leaves the screen alone while a reply is coming, after a reply failed, and when nothing is new.

## What was checked

- The new tests were run against the old code, and at least one failed there for every fault.
- Both screen fixes were replayed in real React on jsdom, old code against new.
- Typecheck, ESLint, the pipeline validators and the full unit suite pass.

## What is not proven

- No browser run, and no Postgres run of the event removal. Neither works in a Claude session on this Mac.

## Merge order

#351 stands alone. #349, #350, #352, #353 and this branch are a stack: each holds the ones before it. Merging the last one with a merge commit brings in all of them.

## Seen on the way, not changed

Four small faults, listed in `docs/open-items.md` under "Small faults seen while fixing the five of 2026-12-22".
