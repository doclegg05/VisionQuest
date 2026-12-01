import { pathToFileURL } from "node:url";

/**
 * The scheduled uptime check (sage-uptime.yml, every 5 minutes): the app is
 * healthy, Sage is connected, and production is not behind main for more
 * than 30 minutes.
 *
 * "Behind for more than 30 minutes" is measured as the age of the OLDEST
 * commit on main that production lacks, from GitHub's compare API
 * (base = deployed commit, head = main). Production has been behind since
 * that commit landed. The newest missing commit's age would reset with every
 * push, so a busy main could keep a days-old deploy looking fresh. The check
 * keeps no state between runs: each run asks GitHub again.
 */
export const MAX_BEHIND_MS = 30 * 60 * 1000;
const COMMIT_PATTERN = /^[0-9a-f]{7,40}$/i;
const DEFAULT_REPOSITORY = "doclegg05/VisionQuest";

function compareUrl(repository, commit) {
  return `https://api.github.com/repos/${repository}/compare/${commit}...main`;
}

/** Ages, in ms, of the main commits production lacks; throws when GitHub's answer is unreadable. */
async function missingCommitAges(commit, { fetchImpl, now, repository, token }) {
  const headers = { accept: "application/vnd.github+json", "user-agent": "visionquest-uptime" };
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetchImpl(compareUrl(repository, commit), { headers, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  const body = await response.json();
  if (body.status === "identical" || body.status === "behind") return [];
  if ((body.status !== "ahead" && body.status !== "diverged") || !Array.isArray(body.commits)) throw new Error("unexpected compare answer");
  return body.commits.map((entry) => {
    const time = Date.parse(entry?.commit?.committer?.date ?? "");
    if (Number.isNaN(time)) throw new Error("a commit has no date");
    return now - time;
  });
}

export async function checkDeployedCommit(commit, options = {}) {
  const { fetchImpl = fetch, now = Date.now(), repository = DEFAULT_REPOSITORY, token } = options;
  if (typeof commit !== "string" || !COMMIT_PATTERN.test(commit)) {
    throw new Error("The deployed commit is unreadable: /api/health gave no commit. Check RENDER_GIT_COMMIT on Render.");
  }
  let ages;
  try {
    ages = await missingCommitAges(commit, { fetchImpl, now, repository, token });
  } catch (error) {
    throw new Error(`The check could not compare the deployed commit ${commit} with main: ${error.message}.`);
  }
  const oldest = Math.max(0, ...ages);
  if (oldest > MAX_BEHIND_MS) {
    const minutes = Math.floor(oldest / 60_000);
    throw new Error(`Production (${commit}) is behind main by ${ages.length} commit(s); the oldest landed ${minutes} minutes ago. Deploy main on Render.`);
  }
  return { commit, behindBy: ages.length };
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
    ({ commit, behindBy }) => console.log(`VisionQuest and Sage connection checks passed. Deployed ${commit}, ${behindBy} commit(s) behind main.`),
    (error) => { console.error(`::error::${error.message}`); process.exitCode = 1; },
  );
}
