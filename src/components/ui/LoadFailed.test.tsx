import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";

import { alertsIn, buttonIn, createHookTable, fire } from "../hook-table.test-support";

const table = createHookTable();
mock.module("react", { exports: table.react });

let LoadFailed: typeof import("./LoadFailed").LoadFailed;

before(async () => {
  ({ LoadFailed } = await import("./LoadFailed"));
});

beforeEach(() => {
  table.reset();
});

afterEach(() => {
  mock.restoreAll();
});

describe("LoadFailed", () => {
  it("says what did not load, with a 44px Try Again", () => {
    const html = table.html(() => LoadFailed({ message: "We could not load your chats.", onRetry: () => {} }));
    assert.deepEqual(alertsIn(html), ["We could not load your chats."]);
    assert.match(html, /<button[^>]*class="[^"]*min-h-11[^"]*"[^>]*>Try Again</);
  });

  it("shows that it is trying, asks once, and says so again when it fails again", async () => {
    let answer = () => {};
    const onRetry = mock.fn(() => new Promise<void>((resolve) => { answer = resolve; }));
    const view = () => LoadFailed({ message: "We could not load your chats.", onRetry });

    const waiting = fire(buttonIn(table.render(view), "Try Again"), "onClick");
    assert.deepEqual(alertsIn(table.html(view)), ["Trying again..."]);
    await fire(buttonIn(table.render(view), "Try Again"), "onClick");
    assert.equal(onRetry.mock.callCount(), 1, "a second tap sends nothing");

    answer();
    await waiting;
    assert.deepEqual(alertsIn(table.html(view)), ["We could not load your chats."]);
  });
});
