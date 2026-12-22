import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";

import {
  SERVER_ERROR,
  alertsIn,
  createHookTable,
  stubServer,
} from "../hook-table.test-support";

/** A tracker that failed to load told the student that no requirements had been set up. */

const table = createHookTable();
mock.module("react", { exports: table.react });

let CertTracker: typeof import("./CertTracker").default;

before(async () => {
  ({ default: CertTracker } = await import("./CertTracker"));
});

beforeEach(() => {
  table.reset();
});

afterEach(() => {
  mock.restoreAll();
});

describe("CertTracker load failure", () => {
  it("is an error with a way to retry, not an empty tracker", async () => {
    mock.method(globalThis, "fetch", stubServer(() => SERVER_ERROR).fetch);
    await table.mount(CertTracker);
    const html = table.html(CertTracker);

    assert.deepEqual(alertsIn(html), ["Failed to load. Please try again."]);
    assert.match(html, /Try Again/);
    assert.ok(!html.includes("No certification requirements have been set up yet."));
  });
});
