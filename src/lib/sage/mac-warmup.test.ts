import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";
import { buildCacheableSystemPrompt } from "./system-prompts";

type WarmupModule = typeof import("./mac-warmup");
let warmup: WarmupModule;
const audits: Array<Record<string, unknown>> = [];

before(async () => {
  mock.module("../ai/audit", { namedExports: {
    logAiAuditEvent: async (event: Record<string, unknown>) => { audits.push(event); },
  } });
  mock.module("../llm-usage", { namedExports: { logLlmCall: async () => {} } });
  warmup = await import("./mac-warmup");
});

it("prepares both demo roles with their real shared prefixes without dynamic context", () => {
  const requests = warmup.buildMacWarmupRequests();
  assert.equal(requests.length, 2);
  for (const [offset, stage] of [[0, "discovery"], [1, "teacher_assistant"]] as const) {
    const first = requests[offset];
    const live = buildCacheableSystemPrompt(stage, { studentName: "New visitor", programType: "spokes" }, "compact");
    assert.equal(first.messages[0].content, live.text.slice(0, live.systemPrefixLength));
    assert.equal(first.messages.length, 1);
    assert.equal(first.messages[0].role, "system");
    assert.equal(first.stream, false); // preemptible by interactive requests
    assert.equal(first.keep_alive, "-1s");
    assert.equal(first.options.num_predict, 1);
    assert.ok(first.tools.length > 0);
    assert.equal(first.model, "gemma4:12b-mlx");
  }
});

describe("why prompt preparation was deferred", () => {
  const names = ["VQ_MAC_RELAY_ENABLED", "VQ_MAC_RELAY_MODEL", "VQ_MAC_RELAY_APP_TOKEN", "AI_LOCAL_ONLY", "COHORT_DEMO_MODE", "COHORT_DEMO_LOCAL_ONLY", "AI_LOCAL_APPROVED_ORIGIN", "COHORT_DEMO_LOCAL_AI_ORIGIN"];
  const original = new Map(names.map((name) => [name, process.env[name]]));
  const secret = "private reply body with a student's words";
  beforeEach(() => {
    for (const name of names) delete process.env[name];
    process.env.VQ_MAC_RELAY_ENABLED = "true";
    process.env.VQ_MAC_RELAY_MODEL = "gemma4:12b-mlx";
    process.env.VQ_MAC_RELAY_APP_TOKEN = "b".repeat(64);
    process.env.AI_LOCAL_APPROVED_ORIGIN = "http://127.0.0.1:11437";
    audits.length = 0;
  });
  afterEach(() => {
    mock.restoreAll();
    for (const [name, value] of original) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  });

  async function failureOf(): Promise<Record<string, unknown>> {
    const error = await warmup.warmMacSage().then(() => assert.fail("warmup should fail"), (caught: unknown) => caught);
    const logged = warmup.warmupDeferredLog(error);
    const text = JSON.stringify(logged);
    assert.doesNotMatch(text, /private|student|b{64}|Bearer/);
    assert.equal(audits.at(-1)?.status, "failed");
    return logged;
  }

  it("names the HTTP status the relay answered", async () => {
    mock.method(globalThis, "fetch", async () => new Response(secret, { status: 401 }));
    assert.equal((await failureOf()).failure, "http_401");
  });
  it("names a timeout", async () => {
    mock.method(globalThis, "fetch", async () => { throw new DOMException(secret, "TimeoutError"); });
    assert.equal((await failureOf()).failure, "timeout");
  });
  it("names a network failure", async () => {
    mock.method(globalThis, "fetch", async () => { throw new TypeError(secret); });
    assert.equal((await failureOf()).failure, "network");
  });
  it("names an incomplete reply, whether unfinished or not JSON", async () => {
    mock.method(globalThis, "fetch", async () => Response.json({ done: false, message: secret }));
    assert.equal((await failureOf()).failure, "incomplete_reply");
    mock.restoreAll();
    mock.method(globalThis, "fetch", async () => new Response(`{${secret}`, { status: 200 }));
    assert.equal((await failureOf()).failure, "incomplete_reply");
  });
  it("names a missing app token without sending a request", async () => {
    delete process.env.VQ_MAC_RELAY_APP_TOKEN;
    const request = mock.method(globalThis, "fetch", async () => Response.json({ done: true }));
    const error = await warmup.warmMacSage().then(() => assert.fail("warmup should fail"), (caught: unknown) => caught);
    assert.equal(warmup.warmupDeferredLog(error).failure, "auth_unavailable");
    assert.equal(request.mock.callCount(), 0);
  });
  it("logs an unknown kind, and never the message, for any other error", () => {
    const logged = warmup.warmupDeferredLog(new Error(secret));
    assert.deepEqual(logged, { error: { name: "Error" }, failure: "unknown" });
  });
});
