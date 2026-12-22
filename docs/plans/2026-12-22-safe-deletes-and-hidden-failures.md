# Safe deletes, honest nightly checks and hidden failures

Status: **Approved by Britt 2026-12-22, with D1 decided: admins only.** The Order table has each part's state.

This plan fixes the three problems reported after the 2026-12-22 session (`.claude/handoffs/2026-12-22-screens-that-hid-failures.md`). It was written from the code at `4416df1a`, the migrations, issue #339 and the GitHub Actions logs. The database behaviour in F2 was read from the policies and the route. It has not been run.

## What changed since the report

| Code | Reported | Found while planning |
| --- | --- | --- |
| F1 | OpenRouter is out of credit | The key worked again by 14:04 UTC on December 22. The misleading report is still there. |
| F2 | Progress is lost if a delete fails partway | An instructor's delete fails every time, and removes progress every time. Certification requirements have the same fault. |
| F3 | A few screens hide failures | More screens than listed. On one, a failed load can lead a student to erase saved answers. |

## Order

| Pull request | Holds | Needs | State |
| --- | --- | --- | --- |
| 1 | The screens and check-in work of 2026-12-22 | Nothing | Built, #349 |
| 2 | F2, safe deletes | PR 1 (both edit `OrientationManager.tsx`) | Built, #350 |
| 3 | F1, honest nightly report | Nothing. Can run beside PR 2 | Built, #351 |
| 4 | F3, the remaining screens | PR 1 (test helper), PR 2 (both edit `CertManager.tsx`) | Built, `fix/remaining-silent-failures` |

F2 goes before F1 and F3 because it is the only one that destroys records.

## F2: a refused delete removes student progress

**Cause.** Row security lets only an admin write `OrientationItem` and `CertTemplate`. It lets an instructor delete `OrientationProgress` and `CertRequirement` rows for their own students. Two routes admit instructors and delete the student rows first, each in its own transaction:

- `src/app/api/teacher/orientation/route.ts`, `DELETE`
- `src/app/api/teacher/certifications/route.ts`, `DELETE`. These rows hold the completion, the attached file and the instructor's sign-off.

So the student rows go, the database refuses the second delete, and the instructor sees an error. The step or requirement is still listed. Admins are exposed only if the second delete fails for another reason.

`src/app/api/teacher/spokes/config/route.ts` also admits instructors to admin-only tables, but it issues one delete, so it loses nothing. Permission finding P3 records the refusals for orientation and SPOKES. It does not mention certifications or the lost progress.

**Fix.**

1. Refuse a non-admin before any database write. Use `withAdminAuth` for orientation `POST`, `PUT` and `DELETE`, SPOKES config `POST`, `PUT` and `DELETE`, and certifications `POST` and `DELETE`. Certifications `PUT` also carries the instructor's sign-off, so only its template branch gets the check.
2. Make each delete one unit. Orientation: drop the `deleteMany`, because the foreign key already cascades (`OrientationProgress_itemId_fkey`, `ON DELETE CASCADE`). Certifications: put both deletes in one `prisma.$transaction`, because that key is `RESTRICT`.
3. Answer 404 when deleting an id that does not exist, instead of 500. An edit of a missing id still answers 500.
4. Hide add, edit, delete and reorder from instructors in `OrientationManager`, `CertManager` and `SpokesManager`. `ManageDashboard` already receives admin-only flags from its page, so this is one more. Instructors keep the lists.
5. Update finding P3 and regenerate `docs/permissions/who-can-do-what.md`.

No migration. The rules in the database do not change.

**Tests.**

- Route tests, red first: an instructor gets 403 and the fake database records no write. An admin's delete works. A missing id gets 404. An instructor can still sign off a requirement.
- Database tests in CI (`src/lib/db.transactions.db.test.ts`, run as `vq_app`): an instructor's delete of either kind is refused and removes nothing. An admin's removes the item and its student rows.
- Component tests: an instructor sees the lists with no edit controls. An admin sees them.

## F1: the nightly report calls an unpaid bill a regression

**What happened.** From the December 16 to the December 22 run, OpenRouter answered 402 (`limit_source=openrouter_credits`, `reason=weight_exceeds_budget`): the request cost more than the balance would cover. The last good scores, on December 16, were full marks on all three suites. The same key failed in Sage Evals at 13:23 UTC on December 22 and in the benchmarks at 13:31, then passed from 14:04. No code change explains that, so credit or the key's limit was most likely raised. This session cannot see the OpenRouter account.

Issues #339 and #319 close themselves after the next green nightly run. No baseline was overwritten: `baseline.json` has no rows for these suites.

**Cause.** The eval scripts already exit with code 3 for no credit and 4 for no provider. `scripts/bench/suites/lib/run-cli.mjs` turns both into a plain error, `run.mjs` records "scorer error", and the workflow always writes "reported a regression".

**Fix.**

1. `run-cli.mjs` keeps the meaning of exit codes 3 and 4. `run.mjs` does the same for `explain-faithfulness`, which calls the model in-process.
2. The result stays `error` and gains an optional `notRun` field (`credits` or `unavailable`), added to `config/benchmarks/result.schema.json`. It must not become `skipped`: a skip exits 0, which would turn the night green and close a real regression issue.
3. Move the issue text out of the workflow into a tested function under `scripts/bench/lib/`. A night where suites only failed to run leaves "Benchmark regression" alone. The run stays red, its last line says why the AI tests did not run, and the "Monitor red: Benchmarks" issue opens as it does today. A mixed night lists the two groups apart.
4. Update `docs/runbooks/benchmarks.md` and the pin in `src/lib/ci-benchmarks-openrouter.test.ts`.

**Tests.** The stubbed 402 in `scripts/lib/test-fixtures/stub-openrouter-fetch.mjs` drives a bench run with no real call and no cost. Cases: no credit, no provider, a real floor breach, and a mix. An unknown scorer crash must still read as a failure.

## F3: screens that still hide a failure

Each keeps what is already on screen, says what did not happen in plain words, and offers Try Again with a 44px target.

| Code | Screen | Today | After |
| --- | --- | --- | --- |
| S1 | Work Availability, student Settings | A failed load shows a blank form. Saving it replaces the stored answers with blanks. | The form waits until the answers load. |
| S2 | Chat list, and opening an old chat (`ConversationList`, `ChatWindow`, `SageMiniChat`) | "No conversations yet", or nothing happens | "We could not load your chats", with Try Again |
| S3 | Certification requirements and course links, Program Setup (`CertManager`, `LmsManager`) | A failed save, delete or load says nothing | A message, through `sendStudentAction` |
| S4 | Personal AI key, staff Settings (`ApiKeySection`) | A failed remove says nothing. A failed load looks like no key. | A message for each |
| S5 | Certification tracker, student (`CertTracker`) | One failed tick or upload replaces the whole page | The message sits on that requirement |
| S6 | Orientation form statuses, the welcome letter, class list in job settings, pathway suggestions | A failed check looks like "none" | "We could not check this" |

While building S1, check whether the phone number and birth date in `SettingsView` can be blanked the same way. Fix them there if so.

**Left alone on purpose:** chat warm-up, celebration checks and the birthday reminder. They run in the background and a failure costs the student nothing.

**Tests.** One `*.failures.test.tsx` per screen, using `src/components/hook-table.test-support.ts`, run against the old code first to prove it fails.

## Checks before each pull request

ESLint, `tsc --noEmit` with a 4096 MB heap, the full unit suite, `audit:api-auth`, `bench:validate` and `memory:validate`. The database tests and browser specs run only in CI from here, so PR 2 is not proven until its CI run is green.

## Decision

**D1, Britt, 2026-12-22: only an admin may change orientation steps, SPOKES checklists and certification requirements. Instructors view them.** It matches the database today and the role table in the plan approved 2026-12-01. Every class shares these lists, so one instructor's delete would have removed progress in all of them. Opening them to instructors would need a migration to four policies and a rule for other classes' students.
