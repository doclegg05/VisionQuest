import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";

import {
  SERVER_ERROR,
  alertsIn,
  buttonIn,
  childIn,
  createHookTable,
  elementsIn,
  fire,
  retryIn,
  stubServer,
  type Answer,
  type SentRequest,
} from "../hook-table.test-support";

/** The orientation editor showed nothing when a load, save, delete or reorder failed. */

const table = createHookTable();
mock.module("react", { exports: table.react });
mock.module("@/components/ui/useConfirm", {
  exports: { useConfirm: () => ({ confirm: async () => true, alert: async () => {}, prompt: async () => null, confirmDialog: null }) },
});

const LIST_URL = "/api/teacher/orientation";
const ITEMS = ["a", "b", "c"].map((id, sortOrder) => ({
  id, label: `Step ${id}`, description: null, required: true, sortOrder,
}));
const EDITED = { label: "New label", description: "", required: true };

let Manager: typeof import("./OrientationManager").default;
/** The editor as an admin gets it. */
const OrientationManager = () => Manager({ canEdit: true });

before(async () => {
  ({ default: Manager } = await import("./OrientationManager"));
});

beforeEach(() => {
  table.reset();
  mock.method(console, "error", () => {});
});

afterEach(() => {
  mock.restoreAll();
});

function serve(server: (request: SentRequest) => Answer | Promise<Answer>): SentRequest[] {
  const stub = stubServer(server);
  mock.method(globalThis, "fetch", stub.fetch);
  return stub.sent;
}

/** Opens the editor with three items. `writes` answers every write. */
async function open(writes: (request: SentRequest) => Answer): Promise<SentRequest[]> {
  const sent = serve((request) => (request.method === "GET" ? { status: 200, body: { items: ITEMS } } : writes(request)));
  await table.mount(OrientationManager);
  return sent;
}

function row(id: string) {
  return elementsIn(table.render(OrientationManager)).find((el) => el.key === id);
}

function editForm() {
  return elementsIn(table.render(OrientationManager)).find((el) => "onSave" in el.props);
}

/** The welcome letter card on its own, opened against this server. */
async function openLetter(server: (request: SentRequest) => Answer): Promise<() => React.ReactNode> {
  await open(() => SERVER_ERROR);
  const letter = childIn(table.render(OrientationManager), "WelcomeLetterSlot");
  serve(server);
  table.reset();
  await table.mount(letter);
  return letter;
}

describe("OrientationManager failures", () => {
  it("a list the server could not load is an error, not an empty list", async () => {
    serve(() => SERVER_ERROR);
    await table.mount(OrientationManager);
    const html = table.html(OrientationManager);

    assert.deepEqual(alertsIn(html), ["Failed to load. Please try again."]);
    assert.ok(!html.includes("No orientation items yet"));
  });

  it("a refused save says so and keeps the form open", async () => {
    await open(() => SERVER_ERROR);
    await fire(buttonIn(row("a"), "Edit"), "onClick");
    await fire(editForm(), "onSave", EDITED);

    assert.match(alertsIn(table.html(OrientationManager)).join(), /^That orientation item was not saved\./);
    assert.ok(editForm(), "closing the form would lose what was typed");
  });

  it("a saved edit closes the form", async () => {
    const sent = await open(() => ({ status: 200 }));
    await fire(buttonIn(row("a"), "Edit"), "onClick");
    await fire(editForm(), "onSave", EDITED);

    assert.deepEqual(sent[1], { method: "PUT", url: LIST_URL, body: { id: "a", ...EDITED } });
    assert.deepEqual(alertsIn(table.html(OrientationManager)), []);
    assert.equal(editForm(), undefined);
  });

  it("a refused delete says so", async () => {
    const sent = await open(() => SERVER_ERROR);
    await fire(buttonIn(row("b"), "Delete"), "onClick");

    assert.deepEqual(sent[1], { method: "DELETE", url: LIST_URL, body: { id: "b" } });
    assert.match(alertsIn(table.html(OrientationManager)).join(), /^That orientation item was not deleted\./);
  });

  it("a reorder stops at the first refusal, says so, and reloads the saved order", async () => {
    const sent = await open(({ body }) =>
      JSON.stringify(body) === JSON.stringify({ id: "a", sortOrder: 1 }) ? SERVER_ERROR : { status: 200 },
    );
    await fire(row("c"), "onDragStart");
    await fire(row("a"), "onDrop");

    assert.deepEqual(sent.slice(1).map(({ method, body }) => ({ method, body })), [
      { method: "PUT", body: { id: "c", sortOrder: 0 } },
      { method: "PUT", body: { id: "a", sortOrder: 1 } },
      { method: "GET", body: undefined },
    ]);
    assert.match(alertsIn(table.html(OrientationManager)).join(), /^The new order was not fully saved\./);
  });

  it("a welcome letter that was not deleted says so and stays listed", async () => {
    const letter = await openLetter(({ method }) => (method === "GET" ? { status: 200, body: { exists: true } } : SERVER_ERROR));
    await fire(buttonIn(table.render(letter), "Delete"), "onClick");
    const html = table.html(letter);

    assert.deepEqual(alertsIn(html), ["Delete failed"]);
    assert.ok(html.includes("View current letter"));
  });

  for (const answer of [SERVER_ERROR, "down"] as const) {
    it(`a welcome letter it could not check for is not a missing one (${answer === "down" ? "no answer" : "refused"})`, async () => {
      const html = table.html(await openLetter(() => answer));
      assert.deepEqual(alertsIn(html), ["We could not check for a welcome letter."]);
      assert.ok(!html.includes("Upload Welcome Letter"));
    });
  }

  it("Try Again finds the welcome letter", async () => {
    let answer: Answer = SERVER_ERROR;
    const letter = await openLetter(() => answer);
    answer = { status: 200, body: { exists: true } };
    await fire(retryIn(table.render(letter)), "onRetry");
    const html = table.html(letter);
    assert.deepEqual(alertsIn(html), []);
    assert.ok(html.includes("View current letter"));
  });

  it("still offers the first upload when there is no letter", async () => {
    const html = table.html(await openLetter(() => ({ status: 200, body: { exists: false } })));
    assert.deepEqual(alertsIn(html), []);
    assert.ok(html.includes("Upload Welcome Letter"));
  });
});
