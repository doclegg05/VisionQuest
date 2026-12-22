import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";

import {
  SERVER_ERROR,
  alertsIn,
  buttonIn,
  createHookTable,
  elementsIn,
  fire,
  stubServer,
  type Answer,
  type SentRequest,
} from "../hook-table.test-support";

/**
 * A portfolio that failed to load looked like an empty one, a delete was
 * never checked, and a failed save replaced the page, taking what the student
 * had typed with it.
 */

const table = createHookTable();
mock.module("react", { exports: table.react });
mock.module("@/components/ui/useConfirm", {
  exports: { useConfirm: () => ({ confirm: async () => true, alert: async () => {}, prompt: async () => null, confirmDialog: null }) },
});
mock.module("@/components/sage/AskSageLink", { exports: { default: () => null } });

const ITEM = { id: "item-1", title: "Safety certificate", description: null, type: "project", fileId: null, url: null };
const DELETE_FAILED = "We couldn't remove this item. Please try again.";

let PortfolioGrid: typeof import("./PortfolioGrid").default;

before(async () => {
  ({ default: PortfolioGrid } = await import("./PortfolioGrid"));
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

/** The list loads one item; every write gets `answer`. */
function serveOneItem(answer: Answer): SentRequest[] {
  return serve(({ method }) => (method === "GET" ? { status: 200, body: { items: [ITEM] } } : answer));
}

describe("PortfolioGrid failures", () => {
  it("a portfolio the server could not load is an error, not an empty one", async () => {
    serve(() => SERVER_ERROR);
    await table.mount(PortfolioGrid);
    const html = table.html(PortfolioGrid);

    assert.deepEqual(alertsIn(html), ["Failed to load. Please try again."]);
    assert.ok(!html.includes("Add One Proof Item"), "the empty state says the student has saved nothing");
  });

  for (const [name, answer] of [["refused", SERVER_ERROR], ["unanswered", "down"]] as const) {
    it(`a delete that was ${name} says so and keeps the item listed`, async () => {
      const sent = serveOneItem(answer);
      await table.mount(PortfolioGrid);
      await fire(buttonIn(table.render(PortfolioGrid), "Del"), "onClick");
      const html = table.html(PortfolioGrid);

      assert.deepEqual(alertsIn(html), [DELETE_FAILED]);
      assert.ok(html.includes(ITEM.title));
      assert.deepEqual(sent.map(({ method }) => method), ["GET", "DELETE"], "nothing changed, so no reload");
    });
  }

  it("an item already removed elsewhere is not an error: the list reloads", async () => {
    const sent = serveOneItem({ status: 404, body: { error: "Item not found." } });
    await table.mount(PortfolioGrid);
    await fire(buttonIn(table.render(PortfolioGrid), "Del"), "onClick");

    assert.deepEqual(alertsIn(table.html(PortfolioGrid)), []);
    assert.deepEqual(sent.map(({ method }) => method), ["GET", "DELETE", "GET"]);
  });

  it("a refused save shows the reason in the form and keeps what was typed", async () => {
    serveOneItem({ status: 400, body: { error: "That link is not a web address." } });
    await table.mount(PortfolioGrid);
    await fire(buttonIn(table.render(PortfolioGrid), "Edit"), "onClick");
    const title = elementsIn(table.render(PortfolioGrid)).find((el) => el.props.id === "portfolio-title");
    await fire(title, "onChange", { target: { value: "Forklift certificate" } });
    await fire(buttonIn(table.render(PortfolioGrid), "Save Changes"), "onClick");
    const html = table.html(PortfolioGrid);

    assert.deepEqual(alertsIn(html), ["That link is not a web address."]);
    assert.match(html, /value="Forklift certificate"/);
  });
});
