import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";

import {
  SERVER_ERROR,
  alertsIn,
  createHookTable,
  elementsIn,
  fire,
  settle,
  stubServer,
  type Answer,
  type SentRequest,
} from "../hook-table.test-support";

/**
 * The small chat loaded the last chat once per page. A chat started in another
 * tab or on a phone did not show when the person opened it again, and their
 * next message went to the old one.
 */

const table = createHookTable();
mock.module("react", { exports: table.react });
mock.module("@/components/progression/ProgressionProvider", {
  exports: { useProgression: () => ({ checkProgression: () => {} }) },
});
mock.module("./ChatInput", { exports: { default: () => null } });

type Said = [role: "user" | "assistant", content: string];

/** What the server holds: the active chat, if any, and what was said in each. */
let active: string | null = null;
let chats: Record<string, Said[]> = {};
/** Answers that are not the server's usual ones. */
let instead: Record<string, Answer | Promise<Answer>> = {};
let sent: SentRequest[] = [];

const LIST = "/api/chat/conversations";
const SEND = "/api/chat/send";

function server({ url }: SentRequest): Answer | Promise<Answer> {
  if (url in instead) return instead[url];
  if (url === LIST) return { status: 200, body: { conversations: active ? [{ id: active, active: true }] : [] } };
  const id = url.split("conversationId=")[1];
  if (!chats[id]) return { status: 404 };
  return { status: 200, body: { messages: chats[id].map(([role, content], n) => ({ id: `${id}-${n}`, role, content })) } };
}

let SageMiniChat: typeof import("./SageMiniChat").SageMiniChat;
before(async () => {
  ({ SageMiniChat } = await import("./SageMiniChat"));
});

beforeEach(() => {
  table.reset();
  instead = {};
  mock.method(console, "error", () => {});
  Object.assign(globalThis, {
    document: { addEventListener: () => {}, removeEventListener: () => {} },
    requestAnimationFrame: () => 0,
  });
  const stub = stubServer(server);
  sent = stub.sent;
  // A reply is a stream, not JSON.
  mock.method(globalThis, "fetch", async (input: string, init?: RequestInit) => {
    const answer = await stub.fetch(input, init);
    const { stream } = (await answer.clone().json()) as { stream?: string };
    return stream ? new Response(stream, { status: 200 }) : answer;
  });
});

afterEach(() => {
  mock.restoreAll();
  Reflect.deleteProperty(globalThis, "document");
  Reflect.deleteProperty(globalThis, "requestAnimationFrame");
});

const chat = (open: boolean) => () => SageMiniChat({ open, onClose: () => {}, role: "teacher" });
const open = () => table.mount(chat(true));
async function reopen(): Promise<void> {
  await table.mount(chat(false));
  await open();
}

const elements = () => elementsIn(table.render(chat(true)));
const shown = () => elements().flatMap(({ props }) => (typeof props.content === "string" ? [props.content] : []));
const cards = () => elements().filter((el) => typeof el.type === "function" && el.type.name === "MiniActionList");
const say = (text: string) => fire(elements().find((el) => typeof el.props.onSend === "function"), "onSend", text);
const lastSentTo = () => (sent.filter(({ url }) => url === SEND).at(-1)?.body as { conversationId: string | null }).conversationId;

/** A streamed reply in chat `id`, with a card to confirm. */
const reply = (id: string, text: string): Answer => ({
  status: 200,
  body: {
    stream: [
      { conversationId: id },
      { text },
      { type: "action", action: "confirm_tool", label: "Confirm", meta: { summary: "Send it?" } },
    ].map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""),
  },
});

describe("SageMiniChat opened again", () => {
  beforeEach(() => {
    active = "a";
    chats = { a: [["user", "Hi"], ["assistant", "Hello."]] };
  });

  it("shows a chat started elsewhere, and answers in it", async () => {
    await open();
    assert.deepEqual(shown(), ["Hi", "Hello."]);

    active = "b";
    chats.b = [["user", "From my phone"], ["assistant", "Got it."]];
    await reopen();
    assert.deepEqual(shown(), ["From my phone", "Got it."]);

    instead[SEND] = SERVER_ERROR;
    await say("Next");
    assert.equal(lastSentTo(), "b");
  });

  it("shows what was added elsewhere to the same chat", async () => {
    await open();
    chats.a.push(["user", "One more thing"], ["assistant", "Sure."]);
    await reopen();
    assert.deepEqual(shown(), ["Hi", "Hello.", "One more thing", "Sure."]);
  });

  it("starts fresh when the chat was deleted elsewhere", async () => {
    await open();
    active = null;
    chats = {};
    await reopen();
    assert.deepEqual(shown(), []);

    instead[SEND] = SERVER_ERROR;
    await say("New start");
    assert.equal(lastSentTo(), null);
  });

  it("keeps a card that is still waiting for an answer", async () => {
    await open();
    instead[SEND] = reply("a", "Shall I send it?");
    await say("Write to them");
    chats.a.push(["user", "Write to them"], ["assistant", "Shall I send it?"]);
    await reopen();
    assert.deepEqual(shown(), ["Hi", "Hello.", "Write to them", "Shall I send it?"]);
    assert.equal(cards().length, 1);
  });

  it("keeps a message that did not reach the server", async () => {
    await open();
    instead[SEND] = SERVER_ERROR;
    await say("Do not lose this");
    active = "b";
    chats.b = [["user", "From my phone"]];
    await reopen();
    assert.ok(shown().includes("Do not lose this"));
  });

  it("keeps a reply that is still coming", async () => {
    await open();
    let answer = (_: Answer) => {};
    instead[SEND] = new Promise((resolve) => { answer = resolve; });
    const sending = say("Take your time");
    await settle();
    await reopen();
    assert.ok(shown().includes("Take your time"));

    answer(reply("a", "Here it is."));
    await sending;
    assert.equal(shown().at(-1), "Here it is.");
  });

  it("does not let a slow earlier load replace a later one", async () => {
    let answerFirst = (_: Answer) => {};
    instead[LIST] = new Promise((resolve) => { answerFirst = resolve; });
    await open();
    delete instead[LIST];
    active = "b";
    chats.b = [["user", "From my phone"]];
    await reopen();
    answerFirst({ status: 200, body: { conversations: [{ id: "a", active: true }] } });
    await settle();
    assert.deepEqual(shown(), ["From my phone"]);
  });

  it("says so when it cannot check, and keeps the chat on the screen", async () => {
    await open();
    instead[LIST] = SERVER_ERROR;
    await reopen();
    assert.deepEqual(alertsIn(table.html(chat(true))), ["We could not open your last chat."]);
    assert.deepEqual(shown(), ["Hi", "Hello."]);
  });

  it("answers a question from a page in a new chat, not in the one that is open", async () => {
    await open();
    const ask = (question: string) => () =>
      SageMiniChat({ open: true, onClose: () => {}, role: "teacher", initialMessage: question });

    instead[SEND] = reply("b", "About Ana.");
    await table.mount(ask("Help with Ana"));
    assert.equal(lastSentTo(), null);
    assert.deepEqual(shown(), ["Help with Ana", "About Ana."]);

    instead[SEND] = reply("c", "About Ben.");
    await table.mount(ask("Help with Ben"));
    assert.equal(lastSentTo(), null);
    assert.deepEqual(shown(), ["Help with Ben", "About Ben."]);

    await say("Tell me more");
    assert.equal(lastSentTo(), "c", "what they type next stays with it");
  });

  it("sends the files a person attached, and only with that message", async () => {
    await open();
    const box = () => elements().find((el) => typeof el.props.onSend === "function");
    const lastFiles = () => (sent.filter(({ url }) => url === SEND).at(-1)?.body as { attachmentIds?: string[] }).attachmentIds;

    instead[SEND] = reply("a", "I see it.");
    await fire(box(), "onSend", "Is this signed?", ["file-1", "file-2"]);
    assert.deepEqual(lastFiles(), ["file-1", "file-2"]);
    assert.equal(lastSentTo(), "a");

    await say("Thanks");
    assert.equal(lastFiles(), undefined);
  });

  it("warms the model up once per page", async () => {
    await open();
    await reopen();
    assert.equal(sent.filter(({ url }) => url === "/api/chat/warmup").length, 1);
  });
});
