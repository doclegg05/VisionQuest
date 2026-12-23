# Two small faults (2026-12-23)

Branch `fix/two-small-faults`, on top of `fix/four-small-faults` (#356). The four-faults handoff covers that work.

## What changed

- **Files in the small chat**: the small chat sends attached files with the message. It used to send only the words, so Sage never got the file.
- **File limit in both chats**: the chat box stops at three files and says why. The server refuses a message with more than three, words included, and the box had no limit. The full chat already had this fault. The number is `MAX_CHAT_ATTACHMENTS` in `src/lib/chat/commands.ts`, and the server check uses it too.
- **Memory logs**: `operation-memory.ts` logs the event name and `studentLogKey(studentId)` in place of `sourceId`.

## What was checked

- The new tests for the small chat, the limit and the logs failed on the old code.
- Attaching files in the small chat was replayed in real React on jsdom, old code against new, as a student and as a teacher. Coordinators still get no attach button.
- Typecheck, ESLint, the pipeline validators and the full unit suite pass.

## What is not proven

- No browser run, and no real upload or answer from Sage. Neither works in a Claude session on this Mac.

## Merge order

#351 stands alone. #349, #350, #352, #353, #355, #356 and this branch are a stack: each holds the ones before it. Merging the last one with a merge commit brings in all of them.

## Seen on the way, not changed

Three small faults, listed in `docs/open-items.md` under "Small faults seen while fixing the two of 2026-12-23".
