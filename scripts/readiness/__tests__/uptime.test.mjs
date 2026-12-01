import assert from "node:assert/strict";
import { test } from "node:test";
import { checkUptime, checkDeployedCommit, MAX_BEHIND_MS } from "../uptime.mjs";

const NOW = Date.parse("2026-12-01T12:00:00Z");
const minutesAgo = (m) => new Date(NOW - m * 60_000).toISOString();
const healthy = (commit) => ({ status: "healthy", sage: { connected: true }, commit });

function jsonResponse(body, ok = true) {
  return { ok, status: ok ? 200 : 500, json: async () => body };
}

/** compare: GitHub's compare API answer for base=<deployed>...head=main. */
function github({ status = "identical", commits = [], ok = true } = {}) {
  return async () => jsonResponse({ status, commits }, ok);
}
const commit = (minutes) => ({ commit: { committer: { date: minutesAgo(minutes) } } });

test("30 minutes is the limit", () => assert.equal(MAX_BEHIND_MS, 30 * 60_000));

test("equal commits pass", async () => {
  const result = await checkDeployedCommit("abc1234", { fetchImpl: github({ status: "identical" }), now: NOW });
  assert.equal(result.behindBy, 0);
});

test("production ahead of main passes", async () => {
  const result = await checkDeployedCommit("abc1234", { fetchImpl: github({ status: "behind" }), now: NOW });
  assert.equal(result.behindBy, 0);
});

test("production behind by commits under 30 minutes old passes", async () => {
  const fetchImpl = github({ status: "ahead", commits: [commit(29), commit(5)] });
  const result = await checkDeployedCommit("abc1234", { fetchImpl, now: NOW });
  assert.equal(result.behindBy, 2);
});

test("production behind by a commit over 30 minutes old fails", async () => {
  const fetchImpl = github({ status: "ahead", commits: [commit(45), commit(2)] });
  await assert.rejects(checkDeployedCommit("abc1234", { fetchImpl, now: NOW }), /behind main.*45 minutes/);
});

test("diverged history counts the commits production lacks", async () => {
  const fetchImpl = github({ status: "diverged", commits: [commit(31)] });
  await assert.rejects(checkDeployedCommit("abc1234", { fetchImpl, now: NOW }), /behind main/);
});

test("an unreadable deployed commit fails with a clear message", async () => {
  for (const value of [undefined, null, "", "zzz", "abc"]) {
    await assert.rejects(checkDeployedCommit(value, { fetchImpl: github(), now: NOW }), /deployed commit is unreadable/);
  }
});

test("an unreadable main fails with a clear message", async () => {
  await assert.rejects(checkDeployedCommit("abc1234", { fetchImpl: github({ ok: false }), now: NOW }), /could not compare .* with main/);
  const bad = async () => jsonResponse({ status: "ahead", commits: [{ commit: {} }] });
  await assert.rejects(checkDeployedCommit("abc1234", { fetchImpl: bad, now: NOW }), /could not compare .* with main/);
  const thrown = async () => { throw new Error("network"); };
  await assert.rejects(checkDeployedCommit("abc1234", { fetchImpl: thrown, now: NOW }), /could not compare .* with main/);
});

test("checkUptime keeps the health and Sage checks and then checks the commit", async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(String(url));
    return String(url).includes("api.github.com") ? jsonResponse({ status: "identical", commits: [] }) : jsonResponse(healthy("abc1234"));
  };
  await checkUptime("https://example.test/api/health", { fetchImpl, now: NOW });
  assert.equal(calls.length, 2);
  assert.match(calls[1], /\/compare\/abc1234\.\.\.main$/);
});

test("checkUptime still fails when Sage is down or the app is unhealthy", async () => {
  const down = async () => jsonResponse({ status: "healthy", sage: { connected: false }, commit: "abc1234" });
  await assert.rejects(checkUptime("https://x.test", { fetchImpl: down, now: NOW }), /unavailable/);
  const sick = async () => jsonResponse({ status: "unhealthy" }, false);
  await assert.rejects(checkUptime("https://x.test", { fetchImpl: sick, now: NOW }), /unavailable/);
});

test("checkUptime fails when the health answer carries no commit", async () => {
  const fetchImpl = async () => jsonResponse(healthy(null));
  await assert.rejects(checkUptime("https://x.test", { fetchImpl, now: NOW }), /deployed commit is unreadable/);
});
