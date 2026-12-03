// `npm run build`. Runs `next build` with a larger Node heap, then stages the
// standalone assets.
//
// The type check inside `next build` needs about 2.4 GB (measured 2026-12-02),
// more than Node's default heap of about 2 GB, so Render builds died with
// "JavaScript heap out of memory". The ceiling lives here, not in a build
// command, because the live service's Build Command is a Render dashboard
// setting that does not follow render.yaml. Whatever command calls
// `npm run build` now gets it.
//
// The ceiling goes in NODE_OPTIONS for the `next build` child only, so Next's
// own worker processes inherit it. It never reaches `npm start`: the running
// instance is much smaller. src/lib/deploy/render-build-memory.test.ts holds
// both rules.

import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const BUILD_HEAP_MB = 4096;

/** NODE_OPTIONS for the build: any value already set, then the heap ceiling last so it wins. */
export function withBuildHeap(existing) {
  const flag = `--max-old-space-size=${BUILD_HEAP_MB}`;
  const current = (existing ?? "").trim();
  return current ? `${current} ${flag}` : flag;
}

function run(args, env) {
  const result = spawnSync(process.execPath, args, { stdio: "inherit", env });
  if (result.error) {
    console.error(`build: could not start ${args.join(" ")}: ${result.error.message}`);
    return 1;
  }
  if (result.signal) {
    console.error(`build: ${args.join(" ")} was stopped by ${result.signal}`);
    return 1;
  }
  return result.status ?? 1;
}

function main() {
  const nextBin = join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
  const buildEnv = { ...process.env, NODE_OPTIONS: withBuildHeap(process.env.NODE_OPTIONS) };
  // Extra arguments pass through: `npm run build -- --debug`.
  const buildStatus = run([nextBin, "build", ...process.argv.slice(2)], buildEnv);
  if (buildStatus !== 0) return buildStatus;

  // Loaded through tsx so it can import the TypeScript form catalog. It gets
  // the caller's environment, without the build heap ceiling.
  return run(["--import", "tsx", join("scripts", "prepare-standalone-assets.mjs")], process.env);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  process.exit(main());
}
