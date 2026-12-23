# The student archive gap (2026-12-23)

Branch `fix/student-archive-gap`, on top of `fix/three-small-faults` (#358). The three-faults handoff covers that work.

## What changed

- **The archive never finished.** `generateStudentArchive` waited for the ZIP stream's "finish" event after the event had been sent. With the real library (`archiver` 7.0.1, Node 24) it waited for ever: nothing was stored, Archive Student Records stayed on "Archiving...", and offboarding never answered or deactivated anyone. Every archive test replaced the library, so all of them passed. It now listens before it closes the ZIP.
- **Every upload goes in.** It used to copy only the `resume` and `general` categories. Chat attachments, resumes the app made, vision board pictures and earlier copies of a form now go in `files/`. A file already in another folder is not copied twice.
- **It says what is missing.** `manifest.json` has a `missing` list with the reason for each file. The count is in both routes' answers, their audit rows, one log line and the staff screen.
- **Offboarding stops when a file could not be read**, before anything changes. It goes on when a file is gone for good. The reason is in the engineering log.
- **It stops at 50 MB of files**, with a sentence for staff, because a larger ZIP could use up the server's memory. Lookout raised it on #359.
- **Deactivation tells staff when no archive was made.** It used to answer before the archive ended and only log a failure. The answer now waits for the archive and carries `archiveError`, which stays on the student page until it is dismissed. The account is turned off either way.

## What was checked

- The new tests failed on the old code and pass now. `src/lib/student-archive.real-zip.test.ts` uses the real library, and it fails when the old wait is put back.
- The untouched archive code was run with the real library: no answer after 15 seconds, even for a student with no files.
- Typecheck, ESLint, the pipeline validators and the full unit suite pass.

## What is not proven

- No archive was made on the hosted site. After the deploy, press Archive Student Records on a test student, download the ZIP and open it.
- The bucket's upload size limit was not checked.

## Merge order

#351 stands alone. #349, #350, #352, #353, #355, #356, #357, #358 and this branch are a stack: each holds the ones before it. Merging the last one with a merge commit brings in all of them.

## Seen on the way, not changed

"A student with more than 50 MB of files cannot be archived or offboarded", in `docs/open-items.md`.
