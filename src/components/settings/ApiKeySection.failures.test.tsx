import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";

import {
  SERVER_ERROR,
  alertsIn,
  createHookTable,
  elementsIn,
  fire,
  retryIn,
  stubServer,
  type Answer,
} from "../hook-table.test-support";

/** A failed load looked like no key at all, and Remove key said nothing when it did not work. */

const table = createHookTable();
mock.module("react", { exports: table.react });

const WITH_KEY: Answer = { status: 200, body: { hasKey: true, keyHint: "...test", platformKeyConfigured: false } };
const LOAD_FAILED = "We could not check for a saved key.";

let ApiKeySection: typeof import("./ApiKeySection").ApiKeySection;

before(async () => {
  ({ ApiKeySection } = await import("./ApiKeySection"));
});

beforeEach(() => {
  table.reset();
  mock.method(console, "error", () => {});
});

afterEach(() => {
  mock.restoreAll();
});

/** Opens the section with these answers to a load and to a remove. */
async function open(answers: { load: Answer; remove?: Answer }) {
  const stub = stubServer(({ method }) => (method === "GET" ? answers.load : answers.remove ?? { status: 200 }));
  mock.method(globalThis, "fetch", stub.fetch);
  await table.mount(ApiKeySection);
  return stub.sent;
}

const removeControl = () => elementsIn(table.render(ApiKeySection)).find((el) => typeof el.props.onRemove === "function");

describe("ApiKeySection failures", () => {
  for (const load of [SERVER_ERROR, "down"] as const) {
    it(`says it could not check for a key (${load === "down" ? "no answer" : "refused"})`, async () => {
      await open({ load });
      assert.deepEqual(alertsIn(table.html(ApiKeySection)), [LOAD_FAILED]);
    });
  }

  it("Try Again shows the saved key", async () => {
    const answers: { load: Answer } = { load: SERVER_ERROR };
    await open(answers);
    answers.load = WITH_KEY;
    await fire(retryIn(table.render(ApiKeySection)), "onRetry");

    const html = table.html(ApiKeySection);
    assert.deepEqual(alertsIn(html), []);
    assert.match(html, /Personal API key connected/);
  });

  it("saving a key after a failed check takes the message down", async () => {
    await open({ load: SERVER_ERROR });
    await fire(elementsIn(table.render(ApiKeySection)).find((el) => typeof el.props.onSaved === "function"), "onSaved", "...test");

    const html = table.html(ApiKeySection);
    assert.deepEqual(alertsIn(html), []);
    assert.match(html, /Personal API key connected/);
  });

  for (const remove of [SERVER_ERROR, "down"] as const) {
    it(`a remove that did not work says so and keeps the key on screen (${remove === "down" ? "no answer" : "refused"})`, async () => {
      await open({ load: WITH_KEY, remove });
      await fire(removeControl(), "onRemove");

      const html = table.html(ApiKeySection);
      assert.match(alertsIn(html).join(), /^Your key was not removed\./);
      assert.match(html, /Personal API key connected/);
    });
  }

  it("a remove that worked takes the key off the screen", async () => {
    const sent = await open({ load: WITH_KEY });
    await fire(removeControl(), "onRemove");
    assert.deepEqual(sent.at(-1), { method: "DELETE", url: "/api/settings/api-key", body: undefined });
    assert.doesNotMatch(table.html(ApiKeySection), /Personal API key connected/);
  });
});
