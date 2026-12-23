# Four small faults (2026-12-23)

Branch `fix/four-small-faults`, on top of `fix/five-small-faults` (#355). The five-faults handoff covers that work.

## What changed

- **Small chat**: a question sent from a page starts a new chat. It used to join the chat already open, so one staff chat could hold two students. What the person types next stays in the new chat.
- **Award logs**: `awardEvent` logs `studentLogKey(studentId)` in place of `sourceId`, and the event id when an event could not be removed.
- **Sort order**: a new SPOKES item goes where the box says. Blank still means last, and text answers 400.
- **Job notes**: the status and notes a student has not saved live on the Career page, not in each card. They stay when a card moves to another group or down the list, and when a reload fails. A job shown in both lists shows the same words in both. The store is `src/components/jobs/job-drafts.ts`. Do not make it global: on a shared computer the next student would see the notes.

## What was checked

- The new tests for the chat, the logs and the sort order failed on the old code.
- The chat and the job cards were replayed in real React on jsdom, old code against new.
- Typecheck, ESLint, the pipeline validators and the full unit suite pass.

## What is not proven

- No browser run. It does not work in a Claude session on this Mac.
- A card can still move after a save. Only its words are safe. Notes are still lost when the student leaves the Career page without pressing Update.

## Merge order

#351 stands alone. #349, #350, #352, #353, #355 and this branch are a stack: each holds the ones before it. Merging the last one with a merge commit brings in all of them.

## Seen on the way, not changed

Two small faults, listed in `docs/open-items.md` under "Small faults seen while fixing the four of 2026-12-23".
