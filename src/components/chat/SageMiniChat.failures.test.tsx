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
  type SentRequest,
} from "../hook-table.test-support";

/** The small chat ignored a failed load, so a person's last chat looked like it had never happened. */

const table = createHookTable();
mock.module("react", { exports: table.react });
mock.module("@/components/progression/ProgressionProvider", {
  exports: { useProgression: () => ({ checkProgression: () => {} }) },
});
mock.module("./ChatInput", { exports: { default: () => null } });

const LOAD_FAILED = "We could not open your last chat.";
const LIST = "/api/chat/conversations";
const HISTORY = "/api/chat/history?conversationId=a";
const ACTIVE: Answer = { status: 200, body: { conversations: [{ id: "a", active: true }] } };
const SAID: Answer = { status: 200, body: { messages: [{ id: "m1", role: "assistant", content: "Welcome back." }] } };

let SageMiniChat: typeof import("./SageMiniChat").SageMiniChat;

before(async () => {
  ({ SageMiniChat } = await import("./SageMiniChat"));
});

beforeEach(() => {
  table.reset();
  mock.method(console, "error", () => {});
  // The panel closes on Escape and moves focus when it opens; a page does both.
  Object.assign(globalThis, {
    document: { addEventListener: () => {}, removeEventListener: () => {} },
    requestAnimationFrame: () => 0,
  });
});

afterEach(() => {
  mock.restoreAll();
  Reflect.deleteProperty(globalThis, "document");
  Reflect.deleteProperty(globalThis, "requestAnimationFrame");
});

const chat = () => SageMiniChat({ open: true, onClose: () => {}, role: "teacher" });

async function open(answers: Record<string, Answer | Promise<Answer>>): Promise<SentRequest[]> {
  const stub = stubServer(({ url }) => answers[url] ?? { status: 404 });
  mock.method(globalThis, "fetch", stub.fetch);
  await table.mount(chat);
  return stub.sent;
}

const shown = () => elementsIn(table.render(chat)).flatMap((el) => {
  const { content } = el.props as { content?: string };
  return content ? [content] : [];
});
const composer = () => elementsIn(table.render(chat)).find((el) => typeof el.props.onSend === "function");

describe("SageMiniChat scrolling", () => {
  for (const reduce of [true, false]) {
    it(`opens with ${reduce ? "instant" : "smooth"} scrolling when reduced motion is ${reduce ? "on" : "off"}`, async () => {
      const end = elementsIn(table.render(chat)).find((el) => el.type === "div" && el.props.ref && !el.props.children);
      assert.ok(end);
      const calls: ScrollBehavior[] = [];
      const ref = end.props.ref as { current: unknown };
      ref.current = { scrollIntoView: ({ behavior }: ScrollIntoViewOptions) => calls.push(behavior!) };
      Object.assign(globalThis, { window: { matchMedia: (query: string) => {
        assert.equal(query, "(prefers-reduced-motion: reduce)");
        return { matches: reduce };
      } } });
      try {
        await open({ [LIST]: ACTIVE, [HISTORY]: SAID });
        assert.deepEqual(calls, [reduce ? "instant" : "smooth"]);
      } finally {
        Reflect.deleteProperty(globalThis, "window");
      }
    });
  }
});

describe("SageMiniChat load failures", () => {
  for (const [name, answers] of [
    ["the list of chats is refused", { [LIST]: SERVER_ERROR }],
    ["the list of chats does not answer", { [LIST]: "down" }],
    ["the chat itself is refused", { [LIST]: ACTIVE, [HISTORY]: SERVER_ERROR }],
  ] as const) {
    it(`says so when ${name}`, async () => {
      await open(answers);
      assert.deepEqual(alertsIn(table.html(chat)), [LOAD_FAILED]);
    });
  }

  it("Try Again opens the last chat", async () => {
    const answers: Record<string, Answer> = { [LIST]: SERVER_ERROR, [HISTORY]: SAID };
    await open(answers);
    answers[LIST] = ACTIVE;
    await fire(retryIn(table.render(chat)), "onRetry");
    assert.deepEqual(alertsIn(table.html(chat)), []);
    assert.deepEqual(shown(), ["Welcome back."]);
  });

  it("sending a message clears the failure", async () => {
    await open({ [LIST]: SERVER_ERROR, "/api/chat/send": SERVER_ERROR });
    await fire(composer(), "onSend", "Hello");
    assert.deepEqual(alertsIn(table.html(chat)), []);
  });

  it("an old chat that loads late does not replace the one just started", async () => {
    let answerLate = (_: Answer) => {};
    const late = new Promise<Answer>((resolve) => { answerLate = resolve; });
    await open({ [LIST]: ACTIVE, [HISTORY]: late, "/api/chat/send": SERVER_ERROR });
    await fire(composer(), "onSend", "Hello");
    answerLate(SAID);
    await settle();
    assert.equal(shown()[0], "Hello");
    assert.ok(!shown().includes("Welcome back."));
  });
});
