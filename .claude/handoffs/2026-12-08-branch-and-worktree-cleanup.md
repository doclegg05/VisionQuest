# Branch and worktree cleanup: 2026-12-08

Britt asked for every branch and worktree to be graded, then pruned down to the main checkout with everything else pushed, merged or deleted. That is done. The plan and its tools stay in `~/VisionQuest-cleanup-2026-12-08/kit/` (`PLAN.md`, the two cleanup scripts, `landed_check.py`, `verify_archive.py`).

## Where things are

| What | Where |
|---|---|
| Worktrees | The main checkout only, on `main`, clean. The session worktree that ran the cleanup goes when its T3 thread is closed. |
| Local branches | `main` only. 266 were deleted, each with a copy on GitHub, in `main`, or in the bundle (`cleanup-2.log` names the copy for each). |
| Stashes | None. Both are saved as `stash-0.patch` and `stash-1.patch` in the backup folder. |
| GitHub | 15 branches. `.claude/MEMORY.md` Open Items lists them and what each waits on. |
| Backup folder | `~/VisionQuest-cleanup-2026-12-08/` on Britt's Mac, plus a verified copy at `/Volumes/T9/VisionQuest-cleanup-2026-12-08/` (exFAT, not encrypted, by Britt's choice). |

The backup folder holds:

- `all-refs.bundle`: every branch, tag, tracking ref and the top stash as of 09:23. It is the only copy of the 33 GitHub branches deleted today and of the local-only branches kept in the bundle by decision D1.
- `worktrees/`: verified archives, with state files, of `visionquest-dashboard-live`, `visionquest-orientation-packets` and `vq-bundle-0`. They hold about 350 files that git never held, including `uploads/` and `tools/orientation-local/`.
- `spokes-design-sdd/` (49 review files) and `spokes-design-playwright-report/`.
- `main-checkout-edits.patch` and `main-checkout-untracked/`, which holds the four old doc drafts and `prototypes/visionquest-redesign/`.

To restore a branch, give its real name. A `<name>` placeholder breaks in zsh.

```bash
git fetch ~/VisionQuest-cleanup-2026-12-08/all-refs.bundle 'refs/remotes/origin/local-ai/32gb-eval:refs/heads/local-ai/32gb-eval'
git bundle list-heads ~/VisionQuest-cleanup-2026-12-08/all-refs.bundle
```

## What was decided, and why

- The 33 GitHub branches were deleted with no archive tags, on Britt's instruction. The bundle keeps them.
- D1: `fix/intake-banner-truth` was pushed after a read found no names, keys or student data. Eight other local-only branches stay in the bundle only, among them `codex/Supabasedesign` and `codex/sage-local-improvements`.
- D2: the two Codex worktrees, `vq-bundle-0` and `spokes-design` were removed after a verified archive. Their files stay off GitHub because the repository is public and nobody has reviewed the PDFs and uploads.
- D3: the 2026-2027 handbook edits are `chore/handbook-2026-2027`, with no PR until Britt checks them against the handbook.
- D4: the documentation-map Definition of done went into `AGENTS.md` and `CLAUDE.md`.
- D5: `prototypes/visionquest-redesign/` moved to the backup folder.
- D6: the 54 stale `origin/*` tracking refs were to stay until the backup folder had a second copy. Britt pruned them a few minutes before the T9 copy finished; the copy then verified, so nothing was lost.
- The T9 copy is a plain folder, not an encrypted image, at Britt's request. It holds the worktree archives' `uploads/` folders, which are test files while VisionQuest has no students.
- `npm audit` on `main` found 58 findings. PR #329 cleared every critical, high and low one within current major versions (merged as `a8a58ebd`).

## What is not proven

- The handbook branch's unit test never ran locally. The renamed PDFs and `docs-upload/_inventory.txt` are not on this Mac.
- Before 2026-12-08 the first prune script removed 24 worktrees without checking their gitignored files. The five December worktrees checked today held only caches, so a loss is unlikely but cannot be ruled out.
- The Sage evals did not run on #329, because CI skips them for a lockfile-only change.

## Waiting on Britt

- The handbook check, then its PR.
- The calls listed against each GitHub branch in Open Items.
- 11 moderate `npm audit` findings in `glob` and `minimatch` need a major-version bump, a PR of its own.
- The app hits a duplicate-key error on the daily check-in about every two seconds during e2e (85 times in `main`'s last green run). The cause is not known yet.
