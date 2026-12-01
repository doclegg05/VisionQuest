// RH2: the first step of the "Ops status" job, run before any step holds
// OPS_READ_TOKEN. It reads the `ops-status` environment's deployment branch
// rule with the job's own read-only token and stops the job unless the rule
// is "selected branches" with `main` as the only branch. GitHub creates a
// missing environment with no rule the first time a job names it, so a job
// that reaches this step without the owner's setup is refused here.
//
// Both endpoints are readable by anyone with read access to the repository,
// which the job's `contents: read` token has. Any failure to read them is a
// refusal, never a pass.
import { pathToFileURL } from 'node:url';

export const ENVIRONMENT = 'ops-status';

/** null when the rule is main only; otherwise the reason, which names the environment. */
export function evaluatePolicy({ environment, policies }) {
  const rule = environment?.deployment_branch_policy;
  if (!rule) return `The ${ENVIRONMENT} environment has no deployment branch rule, so any branch could read its token.`;
  if (rule.custom_branch_policies !== true || rule.protected_branches !== false) {
    return `The ${ENVIRONMENT} environment must use "Selected branches", not protected branches or all branches.`;
  }
  const list = policies?.branch_policies;
  const mainOnly = Array.isArray(list) && list.length === 1 && policies.total_count === 1
    && list[0]?.name === 'main' && (list[0]?.type === undefined || list[0]?.type === 'branch');
  return mainOnly ? null : `The ${ENVIRONMENT} environment must allow the branch main and nothing else.`;
}

async function readJson(url, token) {
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'visionquest-ops-status' };
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
  return response.ok ? response.json() : null;
}

async function main() {
  const repository = process.env.GITHUB_REPOSITORY || 'doclegg05/VisionQuest';
  const base = `https://api.github.com/repos/${repository}/environments/${ENVIRONMENT}`;
  let input = { environment: null, policies: null };
  try {
    const token = process.env.GITHUB_TOKEN;
    input = { environment: await readJson(base, token), policies: await readJson(`${base}/deployment-branch-policies`, token) };
  } catch {
    // Unreadable counts as unsafe: evaluatePolicy refuses a null environment.
  }
  const problem = evaluatePolicy(input);
  if (problem) {
    console.error(`::error::${problem} See docs/runbooks/incident-basics.md, "Ops status".`);
    process.exitCode = 1;
    return;
  }
  console.log(`The ${ENVIRONMENT} environment allows main only.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
