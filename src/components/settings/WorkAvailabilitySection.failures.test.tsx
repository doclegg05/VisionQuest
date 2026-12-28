import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";

import {
  SERVER_ERROR,
  alertsIn,
  buttonIn,
  childIn,
  createHookTable,
  fire,
  retryIn,
  stubServer,
  type Answer,
} from "../hook-table.test-support";

/**
 * A failed load used to leave a blank form with a working Save button. Save
 * sends every field, so a student who pressed it erased the answers they had
 * stored.
 */

const table = createHookTable();
mock.module("react", { exports: table.react });

const LOAD_FAILED = "We could not load your answers.";
const SAVED = {
  availability: Object.fromEntries(
    ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map((day) => [
      day,
      { morning: day === "monday", afternoon: false, evening: false, overnight: false },
    ]),
  ),
  transport: "bus",
  payFloorHourly: 15,
  earliestStart: "2027-01-04",
  childcareHours: { note: "Kids are at school 8 to 3." },
  homeZip: "25301",
};

let Section: typeof import("./WorkAvailabilitySection").WorkAvailabilitySection;

before(async () => {
  ({ WorkAvailabilitySection: Section } = await import("./WorkAvailabilitySection"));
});

beforeEach(() => {
  table.reset();
  mock.method(console, "error", () => {});
});

afterEach(() => {
  mock.restoreAll();
});

const answersWith = (workProfile: unknown): Answer => ({ status: 200, body: { success: true, data: { workProfile } } });

async function openWith(answer: Answer): Promise<string> {
  mock.method(globalThis, "fetch", stubServer(() => answer).fetch);
  await table.mount(Section);
  return table.html(Section);
}

describe("WorkAvailabilitySection load", () => {
  for (const [name, answer] of [
    ["a refused load", SERVER_ERROR],
    ["no answer at all", "down"],
    ["an answer with no data in it", { status: 200, body: {} }],
  ] as const) {
    it(`${name} says so and offers no form to save over the stored answers`, async () => {
      const html = await openWith(answer);
      assert.deepEqual(alertsIn(html), [LOAD_FAILED]);
      assert.doesNotMatch(html, />Save</);
      assert.doesNotMatch(html, /How do you get to work/);
    });
  }

  it("offers no form while the answers are still on their way", () => {
    const html = table.html(Section);
    assert.match(html, /Loading your answers/);
    assert.doesNotMatch(html, />Save</);
  });

  it("Try Again brings the form back with the stored answers", async () => {
    let answer: Answer = SERVER_ERROR;
    mock.method(globalThis, "fetch", stubServer(() => answer).fetch);
    await table.mount(Section);

    answer = answersWith(SAVED);
    await fire(retryIn(table.render(Section)), "onRetry");
    const html = table.html(Section);

    assert.deepEqual(alertsIn(html), []);
    assert.match(html, /value="25301"/);
    assert.match(html, /Kids are at school 8 to 3\./);
    assert.equal(html.match(/aria-pressed="true"/g)?.length, 1);
  });

  it("a student with nothing stored gets the blank form", async () => {
    const html = await openWith(answersWith(null));
    assert.deepEqual(alertsIn(html), []);
    assert.match(html, />Save</);
    assert.doesNotMatch(html, /aria-pressed="true"/);
  });
});

describe("WorkAvailabilitySection save", () => {
  it("sends the stored answers back unchanged when nothing was edited", async () => {
    const stub = stubServer(({ method }) => (method === "GET" ? answersWith(SAVED) : { status: 200 }));
    mock.method(globalThis, "fetch", stub.fetch);
    await table.mount(Section);
    const form = childIn(table.render(Section), "WorkAvailabilityForm");
    table.reset();

    await fire(buttonIn(table.render(form), "Save"), "onClick");
    assert.deepEqual(stub.sent.at(-1), { method: "PUT", url: "/api/work-profile", body: SAVED });
  });

  it("a refused save is an alert", async () => {
    mock.method(globalThis, "fetch", stubServer(({ method }) => (method === "GET" ? answersWith(null) : { status: 503 })).fetch);
    await table.mount(Section);
    const form = childIn(table.render(Section), "WorkAvailabilityForm");
    table.reset();

    await fire(buttonIn(table.render(form), "Save"), "onClick");
    assert.deepEqual(alertsIn(table.html(form)), ["We could not save your answers."]);
  });
});
