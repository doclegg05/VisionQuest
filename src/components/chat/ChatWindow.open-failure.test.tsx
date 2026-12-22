import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";
import React from "react";
import type { ReactNode } from "react";

import {
  SERVER_ERROR,
  alertsIn,
  childIn,
  createHookTable,
  elementsIn,
  fire,
  retryIn,
  stubServer,
  type Answer,
  type SentRequest,
} from "../hook-table.test-support";

/**
 * A chat that would not open said nothing: tapping an old one closed the list
 * and left the screen as it was, and a page that could not find the last chat
 * showed a new, empty one.
 */

const table = createHookTable();
mock.module("react", { exports: table.react });
mock.module("next/navigation", { exports: { useSearchParams: () => new URLSearchParams() } });
mock.module("next/link", {
  exports: { default: ({ href, children }: { href: string; children: ReactNode }) => React.createElement("a", { href }, children) },
});
mock.module("@/components/progression/ProgressionProvider", {
  exports: { useProgression: () => ({ checkProgression: () => {} }) },
});
// Its message box and starter chips need a page; neither is under test here.
mock.module("./ChatInput", { exports: { default: () => null } });
mock.module("./StarterChips", { exports: { StarterChips: () => null } });

const OPEN_FAILED = "We could not open your chat.";
const LIST = "/api/chat/conversations";
const history = (id: string) => `/api/chat/history?conversationId=${id}`;
const saidIn = (id: string): Answer => ({
  status: 200,
  body: { messages: [{ id: `m-${id}`, role: "assistant", content: `Welcome back to chat ${id}.` }] },
});

let view: () => ReactNode;

before(async () => {
  const { default: ChatWindow } = await import("./ChatWindow");
  // The staff chat reads no goals, so only the chat's own requests are sent.
  view = childIn(ChatWindow({ role: "teacher" }), "ChatWindowInner");
});

beforeEach(() => {
  table.reset();
  mock.method(console, "error", () => {});
});

afterEach(() => {
  mock.restoreAll();
});

/** Opens the page. `answers` is read at each request, so a test can change it later. */
async function open(answers: Record<string, Answer>): Promise<SentRequest[]> {
  const stub = stubServer(({ url }) => answers[url] ?? { status: 404 });
  mock.method(globalThis, "fetch", stub.fetch);
  await table.mount(view);
  return stub.sent;
}

const activeChat = (id: string): Answer => ({ status: 200, body: { conversations: [{ id, active: true }] } });
/** What the conversation shows, message by message. */
const shown = () => elementsIn(table.render(view)).flatMap((el) => {
  const { role, content } = el.props as { role?: string; content?: string };
  return role === "assistant" && content ? [content] : [];
});
/** The window's own alert, without the ones its list of chats shows. */
const alerts = () => alertsIn(table.html(view)).filter((text) => text === OPEN_FAILED);
const chatList = () => elementsIn(table.render(view)).find((el) => typeof el.props.onNewChat === "function");

describe("ChatWindow when a chat does not open", () => {
  for (const answer of [SERVER_ERROR, "down"] as const) {
    it(`says so when the last chat cannot be looked up (${answer === "down" ? "no answer" : "refused"})`, async () => {
      await open({ [LIST]: answer });
      assert.deepEqual(alerts(), [OPEN_FAILED]);
    });

    it(`keeps the chat on screen when another one does not open (${answer === "down" ? "no answer" : "refused"})`, async () => {
      await open({ [LIST]: activeChat("a"), [history("a")]: saidIn("a"), [history("b")]: answer });
      await fire(chatList(), "onSelect", "b");
      assert.deepEqual(alerts(), [OPEN_FAILED]);
      assert.deepEqual(shown(), ["Welcome back to chat a."]);
      assert.equal(chatList()?.props.activeId, "a");
    });
  }

  it("Try Again opens the chat that failed", async () => {
    const answers = { [LIST]: activeChat("a"), [history("a")]: saidIn("a"), [history("b")]: SERVER_ERROR };
    await open(answers);
    await fire(chatList(), "onSelect", "b");
    answers[history("b")] = saidIn("b");
    await fire(retryIn(table.render(view)), "onRetry");
    assert.deepEqual(alerts(), []);
    assert.deepEqual(shown(), ["Welcome back to chat b."]);
  });

  it("Try Again looks for the last chat again when that was what failed", async () => {
    const answers = { [LIST]: SERVER_ERROR, [history("a")]: saidIn("a") };
    await open(answers);
    answers[LIST] = activeChat("a");
    await fire(retryIn(table.render(view)), "onRetry");
    assert.deepEqual(alerts(), []);
    assert.deepEqual(shown(), ["Welcome back to chat a."]);
  });

  it("a new chat clears the message", async () => {
    await open({ [LIST]: SERVER_ERROR });
    await fire(chatList(), "onNewChat");
    assert.deepEqual(alerts(), []);
  });

  it("says nothing when there is no earlier chat", async () => {
    await open({ [LIST]: { status: 200, body: { conversations: [] } } });
    assert.deepEqual(alerts(), []);
  });
});
