# The student archive gap (2026-12-23)

Branch `fix/student-archive-gap`, built on `fix/three-small-faults` (#358). The three-faults handoff covers that work. `main` was merged in after #353 and #351 landed.

## What changed

- **The archive never finished.** `generateStudentArchive` waited for the ZIP stream's "finish" event after the event had been sent. With the real library (`archiver` 7.0.1, Node 24) it waited for ever: nothing was stored, Archive Student Records stayed on "Archiving...", and offboarding never answered or deactivated anyone. Every archive test replaced the library, so all of them passed. It now listens before it closes the ZIP.
- **Every upload goes in.** It used to copy only the `resume` and `general` categories. Chat attachments, resumes the app made, vision board pictures and earlier copies of a form now go in `files/`. A file already in another folder is not copied twice.
- **It says what is missing.** `manifest.json` has a `missing` list with the reason for each file. The count is in both routes' answers, their audit rows, one log line and the staff screen.
- **Offboarding stops when a file could not be read**, before anything changes. It goes on when a file is gone for good. The reason is in the engineering log.
- **It stops at 50 MB of files**, with a sentence for staff, because a larger ZIP could use up the server's memory. Lookout raised it on #359.
- **Deactivation tells staff when no archive was made.** It used to answer before the archive ended and only log a failure. The answer now waits for the archive and carries `archiveError`, which stays on the student page until it is dismissed. The account is turned off either way. When no answer comes back, or the server fails, the page says it could not confirm the change and reloads the student. It used to say the account was still active. Lookout raised it on #359.

## What was checked

- The new tests failed on the old code and pass now. `src/lib/student-archive.real-zip.test.ts` uses the real library, and it fails when the old wait is put back.
- The untouched archive code was run with the real library: no answer after 15 seconds, even for a student with no files.
- Typecheck, ESLint, the pipeline validators and the full unit suite pass.

## What is not proven

- No archive was made on the hosted site. After the deploy, press Archive Student Records on a test student, download the ZIP and open it.
- The bucket's upload size limit was not checked.

## Merge order

#353 and #351 are on `main`, as squash merges. #353 held #349, #350 and #352, which are closed. This branch holds #355, #356, #357 and #358, so merging #359 brings in all four, and they can then be closed. Do not merge them one by one: after a squash merge, the next one conflicts.

## Seen on the way, not changed

"A student with more than 50 MB of files cannot be archived or offboarded", in `docs/open-items.md`.
