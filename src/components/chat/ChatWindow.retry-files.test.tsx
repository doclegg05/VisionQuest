import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";
import React from "react";
import type { ReactNode } from "react";

import { childIn, createHookTable, elementsIn, fire, stubServer, type SentRequest } from "../hook-table.test-support";

/**
 * Try again sent the words without the attached files, so Sage answered as if
 * there were none, below a message that asked about them.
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
mock.module("./ChatInput", { exports: { default: () => null } });
mock.module("./StarterChips", { exports: { StarterChips: () => null } });

const SEND = "/api/chat/send";
const SAVED_ID = "cjld2cjxh0000qzrmn831i7rn";

let view: () => ReactNode;
let sent: SentRequest[];

before(async () => {
  const { default: ChatWindow } = await import("./ChatWindow");
  view = childIn(ChatWindow({ role: "teacher" }), "ChatWindowInner");
});
beforeEach(async () => {
  table.reset();
  mock.method(console, "error", () => {});
  // A message's id is the time it was made. Only a test can make two in one millisecond.
  let now = Date.now();
  mock.method(Date, "now", () => now++);
  const stub = stubServer(({ url }) => {
    if (url === "/api/chat/conversations") return { status: 200, body: { conversations: [] } };
    if (url !== SEND) return { status: 404 };
    return { status: 503, body: { error: "Sage is busy.", failure: "busy", userMessageId: SAVED_ID, conversationId: "a" } };
  });
  sent = stub.sent;
  mock.method(globalThis, "fetch", stub.fetch);
  await table.mount(view);
});
afterEach(() => mock.restoreAll());

const elements = () => elementsIn(table.render(view));
const say = (text: string, files?: string[]) => fire(elements().find((el) => typeof el.props.onSend === "function"), "onSend", text, files);
const tryAgain = () => fire(elements().find((el) => el.props.offerRetry === true), "onRetry");
const sends = () => sent.filter(({ url }) => url === SEND).map(({ body }) => body as { message: string; retryOf?: string; attachmentIds?: string[] });

describe("Try again in the full chat", () => {
  it("sends the attached files again, each time", async () => {
    await say("Is this signed?", ["file-1", "file-2"]);
    await tryAgain();
    await tryAgain();
    assert.deepEqual(
      sends().map(({ message, retryOf, attachmentIds }) => ({ message, retryOf, attachmentIds })),
      [undefined, SAVED_ID, SAVED_ID].map((retryOf) => ({ message: "Is this signed?", retryOf, attachmentIds: ["file-1", "file-2"] })),
    );
  });

  it("does not bring back files from an earlier message", async () => {
    await say("Is this signed?", ["file-1"]);
    await say("What is next?");
    await tryAgain();
    assert.equal(sends().at(-1)?.message, "What is next?");
    assert.equal(sends().at(-1)?.attachmentIds, undefined);
  });
});
