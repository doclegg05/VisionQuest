import { pathToFileURL } from "node:url";

/**
 * The scheduled uptime check (sage-uptime.yml, every 5 minutes): the app is
 * healthy, Sage is connected, and production is not behind main for more
 * than 30 minutes.
 *
 * "Behind for more than 30 minutes" is measured from when main first moved
 * past production, not from when its commits were written. GitHub's compare
 * API (base = deployed commit, head = main) lists main's new commits with
 * their parents; the check walks the first-parent chain from the head of
 * main back to production and takes the oldest commit on it. For a squash or
 * rebase landing that is the first commit main gained; for a merge commit it
 * is the merge itself, so an old branch merged a minute ago reads as one
 * minute behind, not as old as its first commit. The check keeps no state
 * between runs.
 *
 * A commit whose message tells Render to skip it is never deployed, so it
 * does not put production behind. The nightly benchmark results land that
 * way every night, and counting them kept this check red (found 2026-12-22).
 *
 * Production on a commit main does not have (ahead, or diverged) prints a
 * warning and does not fail. A chain commit dated more than a minute in the
 * future, or an answer too large to walk, fails as unreadable.
 */
export const MAX_BEHIND_MS = 30 * 60 * 1000;
const CLOCK_SKEW_MS = 60 * 1000;
const COMMIT_PATTERN = /^[0-9a-f]{7,40}$/i;
/** What Render reads in a commit message to leave that commit undeployed. */
const SKIPS_DEPLOY = /\[skip render\]/i;
const DEFAULT_REPOSITORY = "doclegg05/VisionQuest";
/** GitHub pages the compare API's commits; 100 is its largest page. More than that fails as too far to walk. */
const COMPARE_PAGE_SIZE = 100;

function compareUrl(repository, commit) {
  return `https://api.github.com/repos/${repository}/compare/${commit}...main?per_page=${COMPARE_PAGE_SIZE}`;
}

async function fetchCompare(commit, { fetchImpl, repository, token }) {
  const headers = { accept: "application/vnd.github+json", "user-agent": "visionquest-uptime" };
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetchImpl(compareUrl(repository, commit), { headers, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  return response.json();
}

function commitTime(entry, now) {
  const time = Date.parse(entry?.commit?.committer?.date ?? "");
  if (Number.isNaN(time)) throw new Error("a commit on main has no date");
  if (time > now + CLOCK_SKEW_MS) throw new Error("a commit on main is dated in the future");
  return time;
}

/**
 * Whether a commit asks in its title to stay undeployed. Render reads the whole
 * message, so a phrase quoted in the body skips a deploy by accident, and that
 * is a stale production this check must still report.
 */
function skipsDeploy(entry) {
  const [title] = String(entry?.commit?.message ?? "").split("\n", 1);
  return SKIPS_DEPLOY.test(title);
}

/** main's first-parent chain from its head back to the commit after production. */
function firstParentChain(commits) {
  const bySha = new Map(commits.map((entry) => [entry?.sha, entry]));
  const parents = new Set(commits.flatMap((entry) => (entry?.parents ?? []).map((parent) => parent?.sha)));
  const heads = commits.filter((entry) => typeof entry?.sha === "string" && !parents.has(entry.sha));
  if (heads.length !== 1) throw new Error("the answer has no single head of main");
  const chain = [];
  for (let entry = heads[0]; entry && chain.length < commits.length; entry = bySha.get(entry.parents?.[0]?.sha)) {
    chain.push(entry);
  }
  return chain;
}

/**
 * The commits production still owes a deploy, and when the first of them
 * reached main (ms; null when there are none).
 */
function undeployedOnMain(body, now) {
  if (body.status === "identical" || body.status === "behind") return { behindBy: 0, movedAt: null };
  if ((body.status !== "ahead" && body.status !== "diverged") || !Array.isArray(body.commits)) {
    throw new Error("unexpected compare answer");
  }
  if (typeof body.total_commits !== "number" || body.total_commits > body.commits.length) {
    throw new Error(`production is too far behind main to walk (${body.total_commits} commits)`);
  }
  // Every date is read before any commit is dropped, so a skipped commit
  // cannot hide an unreadable history.
  const landings = firstParentChain(body.commits).map((entry) => ({ time: commitTime(entry, now), skipped: skipsDeploy(entry) }));
  const owed = landings.filter((landing) => !landing.skipped);
  if (owed.length === 0) return { behindBy: 0, movedAt: null };
  return {
    behindBy: body.commits.filter((entry) => !skipsDeploy(entry)).length,
    movedAt: Math.min(...owed.map((landing) => landing.time)),
  };
}

function divergenceWarning(body, commit) {
  if (body.status !== "behind" && body.status !== "diverged") return undefined;
  return `Production (${commit}) is on a commit main does not have (${body.behind_by ?? "some"} commit(s) not on main).`;
}

export async function checkDeployedCommit(commit, options = {}) {
  const { fetchImpl = fetch, now = Date.now(), repository = DEFAULT_REPOSITORY, token } = options;
  if (typeof commit !== "string" || !COMMIT_PATTERN.test(commit)) {
    throw new Error("The deployed commit is unreadable: /api/health gave no commit. Check RENDER_GIT_COMMIT on Render.");
  }
  let body;
  let owed;
  try {
    body = await fetchCompare(commit, { fetchImpl, repository, token });
    owed = undeployedOnMain(body, now);
  } catch (error) {
    throw new Error(`The check could not compare the deployed commit ${commit} with main: ${error.message}.`);
  }
  const { behindBy, movedAt } = owed;
  if (movedAt !== null && now - movedAt > MAX_BEHIND_MS) {
    const minutes = Math.floor((now - movedAt) / 60_000);
    throw new Error(`Production (${commit}) is behind main by ${behindBy} commit(s); main moved past it ${minutes} minutes ago. Deploy main on Render.`);
  }
  return { commit, behindBy, warning: divergenceWarning(body, commit) };
}

export async function checkUptime(url, options = {}) {
  const { fetchImpl = fetch } = options;
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(10_000), redirect: "error" });
  const body = await response.json();
  if (!response.ok || body.status !== "healthy" || body.sage?.connected !== true) {
    throw new Error("VisionQuest or Sage is unavailable. Follow docs/runbooks/incident-basics.md.");
  }
  return checkDeployedCommit(body.commit, { ...options, fetchImpl });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const options = { repository: process.env.GITHUB_REPOSITORY || DEFAULT_REPOSITORY, token: process.env.GITHUB_TOKEN };
  checkUptime("https://visionquest.onrender.com/api/health", options).then(
    ({ commit, behindBy, warning }) => {
      if (warning) console.log(`::warning::${warning}`);
      console.log(`VisionQuest and Sage connection checks passed. Deployed ${commit}, ${behindBy} commit(s) behind main.`);
    },
    (error) => { console.error(`::error::${error.message}`); process.exitCode = 1; },
  );
}
