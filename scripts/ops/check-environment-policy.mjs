// RH2: the guard step of the "Ops status" job. It reads the `ops-status`
// environment's deployment branch rule with the job's own token and stops
// the job unless the rule is "selected branches" with `main` alone. GitHub
// creates a missing environment with no rule the first time a job names it,
// so a run on main without the owner's setup is refused here.
//
// It catches a wrong setup on main; it is not the control. Environment
// secrets reach the runner when the job starts, and a run dispatched on
// another branch runs that branch's copy of this file. The environment's
// main-only rule is the control (docs/runbooks/incident-basics.md).
//
// The job grants `actions: read`, which GitHub's documentation lists for the
// environment endpoints. A failed read is reported as such, with its HTTP
// status, so the owner can tell it from a wrong rule; both stop the job.
import { pathToFileURL } from 'node:url';

export const ENVIRONMENT = 'ops-status';

/** null when the rule is main only; otherwise the reason, which names the environment. */
export function evaluatePolicy({ environment, policies, readFailure = null }) {
  if (readFailure) return `The guard could not read the ${ENVIRONMENT} environment's rule (${readFailure}), so the job stops.`;
  const wrong = (reason) => `The ${ENVIRONMENT} environment's rule is wrong: ${reason}`;
  const rule = environment?.deployment_branch_policy;
  if (!rule) return wrong('it has no deployment branch rule, so any branch could read its token.');
  if (rule.custom_branch_policies !== true || rule.protected_branches !== false) {
    return wrong('it must use "Selected branches", not protected branches or all branches.');
  }
  const list = policies?.branch_policies;
  const mainOnly = Array.isArray(list) && list.length === 1 && policies.total_count === 1
    && list[0]?.name === 'main' && (list[0]?.type === undefined || list[0]?.type === 'branch');
  return mainOnly ? null : wrong('it must allow the branch main and nothing else.');
}

/** The parsed body, or the reason it could not be read. */
async function readJson(url, token) {
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'visionquest-ops-status' };
  if (token) headers.authorization = `Bearer ${token}`;
  try {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
    if (!response.ok) return { failure: `HTTP ${response.status}` };
    return { body: await response.json() };
  } catch {
    return { failure: 'a network error' };
  }
}

async function main() {
  const repository = process.env.GITHUB_REPOSITORY || 'doclegg05/VisionQuest';
  const base = `https://api.github.com/repos/${repository}/environments/${ENVIRONMENT}`;
  const token = process.env.GITHUB_TOKEN;
  const environment = await readJson(base, token);
  const policies = environment.failure ? { failure: null } : await readJson(`${base}/deployment-branch-policies`, token);
  const problem = evaluatePolicy({
    environment: environment.body ?? null,
    policies: policies.body ?? null,
    readFailure: environment.failure ?? policies.failure ?? null,
  });
  if (problem) {
    console.error(`::error::${problem} See docs/runbooks/incident-basics.md, "Ops status".`);
    process.exitCode = 1;
    return;
  }
  console.log(`The ${ENVIRONMENT} environment allows main only.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
