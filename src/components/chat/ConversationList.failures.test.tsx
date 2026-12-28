import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";

import {
  SERVER_ERROR,
  alertsIn,
  createHookTable,
  elementsIn,
  fire,
  retryIn,
  settle,
  stubServer,
  type Answer,
} from "../hook-table.test-support";

/** A failed load told the student "No conversations yet. Start one!", as if their chats were gone. */

const table = createHookTable();
mock.module("react", { exports: table.react });

const LOAD_FAILED = "We could not load your chats.";
const EMPTY = "No conversations yet";
const chats = (...ids: string[]): Answer => ({
  status: 200,
  body: {
    conversations: ids.map((id) => ({
      id, module: "sage", stage: "general", title: `Chat ${id}`, active: false,
      createdAt: "2026-12-01T12:00:00.000Z", updatedAt: "2026-12-01T12:00:00.000Z",
    })),
  },
});

let ConversationList: typeof import("./ConversationList").default;

before(async () => {
  ({ default: ConversationList } = await import("./ConversationList"));
});

beforeEach(() => {
  table.reset();
  mock.method(console, "error", () => {});
});

afterEach(() => {
  mock.restoreAll();
});

const list = () => ConversationList({ onSelect: () => {}, onNewChat: () => {}, activeId: null });

/** The chats listed, by id. */
const listed = () => elementsIn(table.render(list)).flatMap((el) => {
  const { conv } = el.props as { conv?: { id: string } };
  return conv ? [conv.id] : [];
});

describe("ConversationList load failures", () => {
  for (const answer of [SERVER_ERROR, "down"] as const) {
    it(`says the chats did not load, not that there are none (${answer === "down" ? "no answer" : "refused"})`, async () => {
      mock.method(globalThis, "fetch", stubServer(() => answer).fetch);
      await table.mount(list);
      const html = table.html(list);
      assert.deepEqual(alertsIn(html), [LOAD_FAILED]);
      assert.ok(!html.includes(EMPTY));
    });
  }

  it("still says there are none when there are none", async () => {
    mock.method(globalThis, "fetch", stubServer(() => chats()).fetch);
    await table.mount(list);
    const html = table.html(list);
    assert.deepEqual(alertsIn(html), []);
    assert.ok(html.includes(EMPTY));
  });

  it("Try Again lists the chats", async () => {
    let answer: Answer = SERVER_ERROR;
    mock.method(globalThis, "fetch", stubServer(() => answer).fetch);
    await table.mount(list);
    answer = chats("a", "b");
    await fire(retryIn(table.render(list)), "onRetry");
    assert.deepEqual(listed(), ["a", "b"]);
    assert.deepEqual(alertsIn(table.html(list)), []);
  });

  it("a refresh that fails keeps the chats already listed", async () => {
    let answer: Answer = chats("a");
    mock.method(globalThis, "fetch", stubServer(() => answer).fetch);
    await table.mount(list);
    answer = SERVER_ERROR;
    await table.mount(list);
    assert.deepEqual(listed(), ["a"]);
    assert.deepEqual(alertsIn(table.html(list)), [LOAD_FAILED]);
  });

  it("an older load that fails late does not hide a newer one that worked", async () => {
    let failOlder = (_: Answer) => {};
    const answers: Array<Answer | Promise<Answer>> = [new Promise((resolve) => { failOlder = resolve; }), chats("a")];
    mock.method(globalThis, "fetch", stubServer(() => answers.shift()!).fetch);
    await table.mount(list);
    await table.mount(list);
    failOlder(SERVER_ERROR);
    await settle();
    assert.deepEqual(listed(), ["a"]);
    assert.deepEqual(alertsIn(table.html(list)), []);
  });
});
