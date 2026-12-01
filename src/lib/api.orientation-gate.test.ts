import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { api, apiFetch, ApiClientError } from "./api";
import {
  ORIENTATION_APPROVAL_REQUIRED_CODE,
  ORIENTATION_APPROVAL_REQUIRED_MESSAGE,
  ORIENTATION_PATH,
} from "./orientation-gate";

// FS10: a refused background call becomes the plain sentence and a link to
// Orientation, never a raw 403.

const realFetch = globalThis.fetch;

function answer(status: number, body: unknown): void {
  globalThis.fetch = (async () => Response.json(body, { status })) as typeof fetch;
}

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("the client and the orientation refusal", () => {
  it("apiFetch turns the refusal into the sentence and a link to Orientation", async () => {
    answer(403, { error: "anything", code: ORIENTATION_APPROVAL_REQUIRED_CODE });
    await assert.rejects(apiFetch("/api/goals"), (err: unknown) => {
      assert.ok(err instanceof ApiClientError);
      assert.equal(err.message, ORIENTATION_APPROVAL_REQUIRED_MESSAGE);
      assert.equal(err.href, ORIENTATION_PATH);
      assert.equal(err.code, ORIENTATION_APPROVAL_REQUIRED_CODE);
      return true;
    });
  });

  it("apiFetch leaves any other 403 to the caller, body unread", async () => {
    answer(403, { error: "Forbidden", code: "FORBIDDEN" });
    const res = await apiFetch("/api/goals");
    assert.equal(res.status, 403);
    assert.deepEqual(await res.json(), { error: "Forbidden", code: "FORBIDDEN" });
  });

  it("api.get throws the same error for the refusal", async () => {
    answer(403, { error: "anything", code: ORIENTATION_APPROVAL_REQUIRED_CODE });
    await assert.rejects(api.get("/api/goals"), (err: unknown) => {
      assert.ok(err instanceof ApiClientError);
      assert.equal(err.message, ORIENTATION_APPROVAL_REQUIRED_MESSAGE);
      assert.equal(err.href, ORIENTATION_PATH);
      return true;
    });
  });
});
