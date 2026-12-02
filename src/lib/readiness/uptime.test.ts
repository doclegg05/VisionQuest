import assert from "node:assert/strict";
import { it } from "node:test";
import { checkUptime } from "../../../scripts/readiness/uptime.mjs";

// RH2: a healthy answer now also names the deployed commit, and the check
// compares it with main through GitHub's compare API (faked here).
const health = (body: unknown) => async (url: string | URL) =>
  String(url).includes("api.github.com") ? Response.json({ status: "identical", commits: [] }) : Response.json(body);

it("uptime fails when Sage is disconnected even while the app is healthy", async () => {
  await assert.rejects(
    checkUptime("https://example.test", { fetchImpl: health({ status: "healthy", sage: { connected: false }, commit: "abc1234" }) }),
    /unavailable/,
  );
});
it("uptime fails closed when an older app omits Sage's connection flag", async () => {
  await assert.rejects(checkUptime("https://example.test", { fetchImpl: health({ status: "healthy", commit: "abc1234" }) }), /unavailable/);
});
it("uptime passes only when the app and Sage connection are healthy and production is current", async () => {
  await checkUptime("https://example.test", { fetchImpl: health({ status: "healthy", sage: { connected: true }, commit: "abc1234" }) });
});
it("uptime fails when the app names no deployed commit", async () => {
  await assert.rejects(
    checkUptime("https://example.test", { fetchImpl: health({ status: "healthy", sage: { connected: true } }) }),
    /deployed commit is unreadable/,
  );
});
