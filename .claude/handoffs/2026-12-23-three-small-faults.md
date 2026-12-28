# Three small faults (2026-12-23)

Branch `fix/three-small-faults`, on top of `fix/two-small-faults` (#357). The two-faults handoff covers that work.

## What changed

- **Storage keys in logs**: a storage key starts with the student id, and four log lines held one. They now hold the one-way student key, with the file's row id where the row stays. The resume cleanup and the "archive created" line also keep the last part of the key (`object`), because nothing else says where that file is. ESLint refuses a `storageKey` in a log call.
- **Try again in the full chat**: it sends the attached files again, each time. The message on screen remembers them (`attachmentIds` on `ChatMessage`). The server needed no change.
- **Chat box**: after a file is removed, the box says it "was removed". A file still uploading keeps its own line.
- **Vision board**: resizing a pin raises its saved layer at every step, so a pin could cover the Add Note and Link Goal forms, now and on later visits. #349 made that number save properly, which made this worse. The canvas now keeps its pins' layers to itself (`isolate`). Lookout found it on #358.

## What was checked

- The new tests failed on the old code, 12 in all, and pass now.
- Try again and removing a file were replayed in the full chat in real React on jsdom, old code against new, as a student and as a teacher.
- Typecheck, ESLint, the pipeline validators and the full unit suite pass.

## What is not proven

- No browser run, and no real upload or answer from Sage. Neither works in a Claude session on this Mac.
- Log lines written before this change still hold the old keys.

## Merge order

#351 stands alone. #349, #350, #352, #353, #355, #356, #357 and this branch are a stack: each holds the ones before it. Merging the last one with a merge commit brings in all of them.

## Seen on the way, not changed

Two items in `docs/open-items.md`: "The student archive can leave files out and not say so", which matters most, and "Small fault seen while fixing the three of 2026-12-23".
