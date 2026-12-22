import assert from "node:assert/strict";
import { test } from "node:test";
import { checkUptime, checkDeployedCommit, MAX_BEHIND_MS } from "../uptime.mjs";

const NOW = Date.parse("2026-12-01T12:00:00Z");
const minutesAgo = (m) => new Date(NOW - m * 60_000).toISOString();
const healthy = (commit) => ({ status: "healthy", sage: { connected: true }, commit });
const DEPLOYED = "abc1234";

function jsonResponse(body, ok = true) {
  return { ok, status: ok ? 200 : 500, json: async () => body };
}
const node = (sha, minutes, parents) => ({ sha, parents: parents.map((p) => ({ sha: p })), commit: { committer: { date: minutesAgo(minutes) } } });
/** GitHub's compare answer for base=<deployed>...head=main. */
function compare(commits, extra = {}) {
  return async () => jsonResponse({ status: "ahead", ahead_by: commits.length, behind_by: 0, total_commits: commits.length, commits, ...extra });
}
/** Squash or rebase landings: one linear run of commits on main after production. */
const linear = (...minutes) => minutes.map((m, i) => node(`c${i}`, m, [i === 0 ? "base" : `c${i - 1}`]));
/** A merge-commit landing: an old branch (written days ago) merged `mergedMinutesAgo` minutes ago. */
const mergeOfOldBranch = (mergedMinutesAgo) => [
  node("b1", 5000, ["base"]), node("b2", 4000, ["b1"]),
  node("m", mergedMinutesAgo, ["base", "b2"]),
];

test("30 minutes is the limit", () => assert.equal(MAX_BEHIND_MS, 30 * 60_000));

test("equal commits pass", async () => {
  const fetchImpl = async () => jsonResponse({ status: "identical", total_commits: 0, commits: [] });
  assert.equal((await checkDeployedCommit(DEPLOYED, { fetchImpl, now: NOW })).behindBy, 0);
});

test("production ahead of main passes with a warning", async () => {
  const fetchImpl = async () => jsonResponse({ status: "behind", ahead_by: 0, behind_by: 2, total_commits: 0, commits: [] });
  const result = await checkDeployedCommit(DEPLOYED, { fetchImpl, now: NOW });
  assert.equal(result.behindBy, 0);
  assert.match(result.warning, /main does not have/);
});

test("squash landings under 30 minutes old pass", async () => {
  const result = await checkDeployedCommit(DEPLOYED, { fetchImpl: compare(linear(29, 5)), now: NOW });
  assert.equal(result.behindBy, 2);
  assert.equal(result.warning, undefined);
});

test("squash landings over 30 minutes old fail", async () => {
  await assert.rejects(checkDeployedCommit(DEPLOYED, { fetchImpl: compare(linear(45, 2)), now: NOW }), /behind main.*45 minutes/);
});

test("a merge commit of an old branch made 5 minutes ago passes", async () => {
  const result = await checkDeployedCommit(DEPLOYED, { fetchImpl: compare(mergeOfOldBranch(5)), now: NOW });
  assert.equal(result.behindBy, 3);
});

test("the same merge made 45 minutes ago fails", async () => {
  await assert.rejects(checkDeployedCommit(DEPLOYED, { fetchImpl: compare(mergeOfOldBranch(45)), now: NOW }), /45 minutes/);
});

test("diverged history is measured on main's first-parent chain and warns", async () => {
  const fetchImpl = compare(linear(31), { status: "diverged", behind_by: 1 });
  await assert.rejects(checkDeployedCommit(DEPLOYED, { fetchImpl, now: NOW }), /behind main/);
  const recent = await checkDeployedCommit(DEPLOYED, { fetchImpl: compare(linear(3), { status: "diverged", behind_by: 1 }), now: NOW });
  assert.match(recent.warning, /main does not have/);
});

const NIGHTLY = "chore(bench): nightly benchmark results [skip ci] [skip render]";
/** The same commits, each marked as one Render was told not to deploy. */
const undeployed = (commits) => commits.map((entry) => ({ ...entry, commit: { ...entry.commit, message: NIGHTLY } }));

test("main moving only by commits Render skips is not behind, however old they are", async () => {
  const result = await checkDeployedCommit(DEPLOYED, { fetchImpl: compare(undeployed(linear(5000, 2000))), now: NOW });
  assert.equal(result.behindBy, 0);
});

test("an old skipped commit does not age a new one that needs a deploy", async () => {
  const commits = linear(5000, 5);
  const mixed = [...undeployed(commits.slice(0, 1)), commits[1]];
  const result = await checkDeployedCommit(DEPLOYED, { fetchImpl: compare(mixed), now: NOW });
  assert.equal(result.behindBy, 1);
});

test("a commit that needs a deploy still fails when skipped commits sit around it", async () => {
  const commits = linear(5000, 45, 10);
  const mixed = [...undeployed(commits.slice(0, 1)), commits[1], ...undeployed(commits.slice(2))];
  await assert.rejects(checkDeployedCommit(DEPLOYED, { fetchImpl: compare(mixed), now: NOW }), /behind main by 1 commit.*45 minutes/);
});

test("a commit whose body only mentions the skip phrase still counts as behind", async () => {
  const [entry] = linear(45);
  const message = "docs: explain nightly commits\n\nThey carry [skip render] in their title.";
  const mentions = [{ ...entry, commit: { ...entry.commit, message } }];
  await assert.rejects(checkDeployedCommit(DEPLOYED, { fetchImpl: compare(mentions), now: NOW }), /behind main by 1 commit/);
});

test("a skipped commit does not hide unreadable history", async () => {
  const future = undeployed([node("c0", -90, ["base"])]);
  await assert.rejects(checkDeployedCommit(DEPLOYED, { fetchImpl: compare(future), now: NOW }), /dated in the future/);
});

test("a compare answer too large to walk fails rather than passing", async () => {
  const fetchImpl = compare(linear(1, 1), { total_commits: 400 });
  await assert.rejects(checkDeployedCommit(DEPLOYED, { fetchImpl, now: NOW }), /too far behind main to walk/);
});

test("a future-dated commit on main's chain is unreadable and fails", async () => {
  const future = [node("c0", -90, ["base"])];
  await assert.rejects(checkDeployedCommit(DEPLOYED, { fetchImpl: compare(future), now: NOW }), /could not compare .*dated in the future/);
});

test("an unreadable deployed commit fails with a clear message", async () => {
  for (const value of [undefined, null, "", "zzz", "abc"]) {
    await assert.rejects(checkDeployedCommit(value, { fetchImpl: compare([]), now: NOW }), /deployed commit is unreadable/);
  }
});

test("an unreadable main fails with a clear message", async () => {
  await assert.rejects(checkDeployedCommit(DEPLOYED, { fetchImpl: async () => jsonResponse({}, false), now: NOW }), /could not compare .* with main/);
  const undated = [{ sha: "c0", parents: [{ sha: "base" }], commit: {} }];
  await assert.rejects(checkDeployedCommit(DEPLOYED, { fetchImpl: compare(undated), now: NOW }), /could not compare .* with main/);
  const headless = [node("x", 1, ["y"]), node("y", 1, ["x"])];
  await assert.rejects(checkDeployedCommit(DEPLOYED, { fetchImpl: compare(headless), now: NOW }), /could not compare .* with main/);
  const thrown = async () => { throw new Error("network"); };
  await assert.rejects(checkDeployedCommit(DEPLOYED, { fetchImpl: thrown, now: NOW }), /could not compare .* with main/);
});

test("checkUptime keeps the health and Sage checks and then checks the commit", async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(String(url));
    return String(url).includes("api.github.com") ? jsonResponse({ status: "identical", total_commits: 0, commits: [] }) : jsonResponse(healthy(DEPLOYED));
  };
  await checkUptime("https://example.test/api/health", { fetchImpl, now: NOW });
  assert.equal(calls.length, 2);
  assert.match(calls[1], /\/compare\/abc1234\.\.\.main\?per_page=100$/, 'one page of up to 100 commits, not the default page size');
});

test("checkUptime still fails when Sage is down or the app is unhealthy", async () => {
  const down = async () => jsonResponse({ status: "healthy", sage: { connected: false }, commit: DEPLOYED });
  await assert.rejects(checkUptime("https://x.test", { fetchImpl: down, now: NOW }), /unavailable/);
  const sick = async () => jsonResponse({ status: "unhealthy" }, false);
  await assert.rejects(checkUptime("https://x.test", { fetchImpl: sick, now: NOW }), /unavailable/);
});

test("checkUptime fails when the health answer carries no commit", async () => {
  await assert.rejects(checkUptime("https://x.test", { fetchImpl: async () => jsonResponse(healthy(null)), now: NOW }), /deployed commit is unreadable/);
});
