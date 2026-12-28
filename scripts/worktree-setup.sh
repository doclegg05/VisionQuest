#!/usr/bin/env bash
# Give this git worktree its own node_modules and its own Prisma client, by
# cloning the main checkout's packages. Usage, from inside the worktree:
#
#   bash scripts/worktree-setup.sh
#
# Without its own node_modules a worktree borrows the main checkout's, client
# included, and `prisma generate` there rewrites the client every other
# worktree borrows. Cloning also works inside a Claude session's sandbox,
# where `npm ci` does not.
#
# The script only adds files to this worktree. It stops if packages are already
# here, or if the lockfiles differ (then run `npm ci` here, from a normal
# terminal). It fails if the main checkout's client changed while it ran.
set -euo pipefail

fail() { echo "worktree-setup: $*" >&2; exit 1; }

top="$(git rev-parse --show-toplevel)"
main="$(cd "$(git rev-parse --path-format=absolute --git-common-dir)/.." && pwd -P)"
top="$(cd "$top" && pwd -P)"

[ "$top" != "$main" ] || fail "this is the main checkout; run npm ci here instead"
if [ -e "$top/node_modules" ] || [ -L "$top/node_modules" ]; then
  fail "this worktree already has node_modules; nothing was changed"
fi
main_client="$main/node_modules/.prisma/client/index.d.ts"
[ -f "$main_client" ] || fail "the main checkout has no installed packages; run npm ci in $main first"
cmp -s "$top/package-lock.json" "$main/package-lock.json" ||
  fail "package-lock.json differs from the main checkout's, so its packages are the wrong ones; run npm ci here from a normal terminal"

scratch="$(mktemp -d "${TMPDIR:-/tmp}/worktree-setup.XXXXXX")"
done_ok=0
cleanup() {
  rm -rf "$scratch"
  # Everything under node_modules was created by this run: see the check above.
  if [ "$done_ok" -ne 1 ]; then rm -rf "$top/node_modules"; fi
}
trap cleanup EXIT

# -c clones on APFS: instant, and no extra disk until a file changes.
if [ "$(uname)" = "Darwin" ]; then clone=(cp -cR); else clone=(cp -R --reflink=auto); fi

checksum() { cksum < "$main_client"; }
before="$(checksum)"

echo "worktree-setup: cloning packages from $main"
"${clone[@]}" "$main/node_modules" "$top/node_modules" 2> "$scratch/cp.log" || true
# The sandbox refuses to write these names anywhere. No package needs them.
refused='(\.claude/settings(\.local)?\.json|\.gitmodules): (clonefile failed: )?Operation not permitted$'
if grep -vE "$refused" "$scratch/cp.log" >&2; then fail "the clone is incomplete; it was removed"; fi

# prisma generate writes to its cache folder, which the sandbox keeps
# read-only, so it gets a copy. The copy spares it a download.
mkdir "$scratch/cache"
if [ -d "$HOME/.cache/prisma" ]; then
  "${clone[@]}" "$HOME/.cache/prisma" "$scratch/cache/prisma" 2>/dev/null || true
fi
(cd "$top" && XDG_CACHE_HOME="$scratch/cache" node node_modules/prisma/build/index.js generate) ||
  fail "prisma generate failed; the clone was removed"

[ "$(checksum)" = "$before" ] ||
  fail "the main checkout's Prisma client changed while this ran; run npx prisma generate in $main"

done_ok=1
echo "worktree-setup: ready. This worktree has its own packages and Prisma client."
