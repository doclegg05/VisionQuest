import assert from "node:assert/strict";
import { it } from "node:test";
import { checkOpsToken, MIN_OPS_TOKEN_LENGTH } from "./token";

const TOKEN = "a".repeat(64);

it("needs a token of at least 32 characters", () => assert.equal(MIN_OPS_TOKEN_LENGTH, 32));
it("is closed when the token is unset, empty, blank or short", () => {
  for (const configured of [undefined, "", "   ", "a".repeat(31)]) {
    assert.equal(checkOpsToken(`Bearer ${configured ?? ""}`, configured), "unconfigured");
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
