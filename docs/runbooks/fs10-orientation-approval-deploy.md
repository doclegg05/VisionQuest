# Deploying FS10: orientation approval

FS10 adds the record of an instructor approving a student's orientation. The deploy runs two database migrations:

- `20261202120000_add_orientation_approval` adds the `OrientationApproval` table, a new column on `Student`, and the triggers and policies that guard them.
- `20261202120100_backfill_orientation_approval` gives every student already marked complete a `backfill` approval, and every existing demo student a `demo` approval. It also marks each of those demo students complete in their saved progress, so they are approved and complete together. A demo student whose saved progress could not be read, or who had none, gets fresh progress that says complete. For demo students only the completion flag is set: no points, no Onboarded badge. They are fictional accounts.

Render runs both when the new build starts (`npm run prisma:migrate:deploy` in `render.yaml`).

## Before you merge

FS10 merges after the pull request that carries `20261201180000_cron_health_function_hardening`. Merge that one first, and let it deploy.

## Step 1: run the preflight

Run it before the merge, from a checkout of the FS10 branch, in the Terminal panel:

```
node --import tsx scripts/fs10-preflight.mjs
```

The script reads one file: `.env.local` at the root of the checkout it runs from. It takes no connection string from the command line, so never type one there. The file needs this line, with the postgres-role connection string after the `=`:

```
ADMIN_DATABASE_URL=
```

If the same file also has a `DIRECT_URL=` line, the script runs its migration-owner check through that connection as well, and prints those two lines under their own label. Render migrates with `DIRECT_URL`, so put the `DIRECT_URL` value Render uses there. The `DIRECT_URL` lines describe Render only when the `DIRECT_URL=` line in the checkout's `.env.local` is Render's own value; otherwise treat those lines as unknown.

It only reads, in read-only transactions, and prints counts. It never prints a name, an email, an id or a connection string. What each line means:

| Line | What it tells you |
|---|---|
| expected backfill rows | Students already marked complete who are not demo accounts. Each gets a `backfill` approval and keeps their access. |
| of those, students with every instructor-verified item verified | How many of those an instructor actually checked step by step. The rest were marked complete before instructor checks existed. |
| expected demo rows | Demo students. Each gets a `demo` approval. |
| active students not marked complete | Students who will be locked out of everything but orientation once the gate ships, until an instructor approves them. |
| of those, students with every required step done | The students who will show up as "Orientation ready for your approval" on the first morning. Until an instructor approves them, they no longer count as orientation complete in reports. |
| active students with no instructor | Students no instructor is assigned to. Their "ready for approval" alert goes to every active teacher instead. |
| approval rows from the backfill, for demo students, from instructors, from seeds | Before the migrations these say "not available". After them, the backfill and demo lines should match the two expected lines above. |
| approval rows whose student is not marked complete | Must be 0 after the migrations. Anything else means an approval without the milestone, which shows "Orientation approval did not finish" to instructors. Stop and look. |
| student rows with the mirror set and no approval row | Must be 0 after the migrations. Anything else means the approval and the `Student` column disagree: stop and look. |
| migration owner, through ADMIN_DATABASE_URL | The connection the counts used. |
| migration owner, through DIRECT_URL | The connection the deploy migrates with. At least one of these two lines must say yes, or the first migration fails when it sets its function's owner. If it says "not checked", add the `DIRECT_URL=` line to `.env.local` and run the preflight again. |

The marked-complete counts can run slightly high. The preflight matches the flag in the saved text, and also counts a copy of it inside a nested part of the saved state, which the backfill ignores.

## Step 2: deploy

The first migration takes a brief lock on the `Student` table to add the new column. It waits at most five seconds for that lock. The same five-second limit stays in force while the backfill runs.

If the lock is not granted in five seconds, the migration stops and nothing from it is applied. Render keeps the old build live, so students notice nothing. But Prisma records the failed migration, and every later deploy stops until you clear it. To clear it, run this from a checkout whose `.env.local` has the production `DATABASE_URL=` and `DIRECT_URL=` lines. The command reads them from that file:

```
node --env-file=.env.local node_modules/prisma/build/index.js migrate resolve --rolled-back 20261202120000_add_orientation_approval
```

Then deploy again, ideally at a quiet time.

## Step 3: check

1. Run the preflight again, from the same checkout. The backfill and demo lines should match the expected lines from step 1, and the two "must be 0" lines must be 0.
2. Expect a burst of "Orientation ready for your approval" alerts on the first morning. The daily alert sync raises one for every student whose required steps are all done and who has no approval yet. They go to each student's instructors, or to every active teacher when the student has none.
3. Messages already queued when the lock deploys still send once to a student who is now locked, and messages already stored in the bell keep their links: goal nudges link to Goals, and the daily Sage prompt links to chat. A locked student who taps one is sent to the welcome tour if they have not finished it, and to Orientation otherwise. Only the Sage briefing checks again when its queued job runs.
4. Where a scheduled message has a roster cap (50 students a run for the briefing, and the weekly jobs text's cap), locked students no longer take places on the roster, so an approved student who used to fall past the cap can now get the weekly jobs text or the briefing.
