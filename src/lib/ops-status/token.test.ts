import assert from "node:assert/strict";
import { it } from "node:test";
import { checkOpsToken, OPS_TOKEN_PATTERN } from "./token";

const TOKEN = "a".repeat(64);

it("accepts only 64 hex characters as a configured token", () => {
  assert.ok(OPS_TOKEN_PATTERN.test(TOKEN));
  assert.ok(OPS_TOKEN_PATTERN.test("0F".repeat(32)));
});
it("trims surrounding whitespace from the configured token", () => {
  assert.equal(checkOpsToken(`Bearer ${TOKEN}`, `${TOKEN}\n`), "ok");
  assert.equal(checkOpsToken(`Bearer ${TOKEN}`, `  ${TOKEN} `), "ok");
});
it("is unconfigured when the token is unset, empty, blank, short, long or not hex", () => {
  for (const configured of [undefined, "", "   ", "a".repeat(63), "a".repeat(65), `${"a".repeat(63)}\n`, `${"a".repeat(65)}\n`, "g".repeat(64), "a".repeat(32)]) {
    assert.equal(checkOpsToken(`Bearer ${configured ?? ""}`, configured), "unconfigured", JSON.stringify(configured));
  }
});
it("denies a missing, malformed, wrong or near header", () => {
  for (const header of [null, "", TOKEN, `Basic ${TOKEN}`, `Bearer ${"b".repeat(64)}`, `Bearer ${TOKEN}x`, `Bearer ${TOKEN.slice(1)}`, "Bearer "]) {
    assert.equal(checkOpsToken(header, TOKEN), "denied", String(header));
  }
});
it("admits the exact bearer token", () => assert.equal(checkOpsToken(`Bearer ${TOKEN}`, TOKEN), "ok"));
it("compares through the shared constant-time helper", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("./token.ts", import.meta.url), "utf8");
  assert.match(source, /constantTimeEqual\(/);
  assert.match(source, /from "@\/lib\/csrf"/);
  assert.doesNotMatch(source, /[!=]==?\s*`Bearer/);
});
