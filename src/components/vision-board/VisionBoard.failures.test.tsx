import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";

import {
  SERVER_ERROR,
  alertsIn,
  buttonIn,
  createHookTable,
  elementsIn,
  fire,
  settle,
  stubServer,
  type Answer,
  type SentRequest,
} from "../hook-table.test-support";

/**
 * Two bugs. Every resize saved the pin at the left edge (posX 0), so it jumped
 * there on the next visit, and every move or resize saved zIndex 1. And a
 * layout that failed to save was dropped without a word.
 */

const table = createHookTable();
mock.module("react", { exports: table.react });
mock.module("@/components/progression/ProgressionProvider", {
  exports: { useProgression: () => ({ checkProgression: () => {} }) },
});
mock.module("@/components/ui/useUndo", {
  exports: { useUndo: () => ({ scheduleRemoval: () => {}, undoToast: null }) },
});

const SAVE_DELAY_MS = 350;
const NOT_SAVED = /^Your last change to the board was not saved\./;

function pin(id: string, posX: number, zIndex: number) {
  return {
    id, type: "note", content: `Note ${id}`, fileId: null, goalId: null,
    posX, posY: 10, width: 20, rotation: 0, color: "yellow", pinColor: "red", zIndex,
  };
}

let VisionBoard: typeof import("./VisionBoard").default;

before(async () => {
  ({ default: VisionBoard } = await import("./VisionBoard"));
});

beforeEach(() => {
  table.reset();
  mock.method(console, "error", () => {});
  mock.timers.enable({ apis: ["setTimeout"] });
});

afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});

/** The board loads two pins; every save gets the answer `saves` returns at that moment. */
async function openBoard(saves: () => Answer | Promise<Answer>): Promise<SentRequest[]> {
  const stub = stubServer(({ method }) =>
    method === "GET" ? { status: 200, body: { items: [pin("a", 50, 1), pin("b", 30, 4)] } } : saves(),
  );
  mock.method(globalThis, "fetch", stub.fetch);
  await table.mount(VisionBoard);
  return stub.sent;
}

async function change(prop: "onMove" | "onResize" | "onItemAdded", ...args: unknown[]): Promise<void> {
  await fire(elementsIn(table.render(VisionBoard)).find((el) => prop in el.props), prop, ...args);
}

async function waitForSave(): Promise<void> {
  mock.timers.tick(SAVE_DELAY_MS);
  await settle();
}

function saved(sent: SentRequest[]): unknown[] {
  return sent.filter(({ method }) => method === "PUT").map(({ body }) => body);
}

describe("VisionBoard layout saves", () => {
  it("a resize saves the pin where it is, in front of the others", async () => {
    const sent = await openBoard(() => ({ status: 200 }));
    await change("onResize", "a", 25);
    await waitForSave();

    assert.deepEqual(saved(sent), [{ id: "a", posX: 50, posY: 10, width: 25, zIndex: 5 }]);
  });

  it("a resize that would pass the right edge moves the pin back inside", async () => {
    const sent = await openBoard(() => ({ status: 200 }));
    await change("onMove", "a", 80, 10);
    await change("onResize", "a", 30);
    await waitForSave();

    assert.deepEqual(saved(sent), [{ id: "a", posX: 70, posY: 10, width: 30, zIndex: 6 }]);
  });

  it("a move right before a resize is not lost: one save carries both", async () => {
    const sent = await openBoard(() => ({ status: 200 }));
    await change("onMove", "a", 12, 34);
    await change("onResize", "a", 25);
    await waitForSave();

    assert.deepEqual(saved(sent), [{ id: "a", posX: 12, posY: 34, width: 25, zIndex: 6 }]);
  });
});

describe("VisionBoard failures", () => {
  it("a board the server could not load is an error, not an empty board", async () => {
    mock.method(globalThis, "fetch", stubServer(() => SERVER_ERROR).fetch);
    await table.mount(VisionBoard);
    const html = table.html(VisionBoard);

    assert.deepEqual(alertsIn(html), ["Failed to load vision board."]);
    assert.ok(!html.includes("Your vision board is empty"));
  });

  for (const [name, answer] of [["refused", SERVER_ERROR], ["unanswered", "down"]] as const) {
    it(`a layout save that was ${name} says so, and Save again sends it again`, async () => {
      let next: Answer = answer;
      const sent = await openBoard(() => next);
      await change("onMove", "a", 12, 34);
      await waitForSave();
      assert.match(alertsIn(table.html(VisionBoard)).join(), NOT_SAVED);

      next = { status: 200 };
      await fire(buttonIn(table.render(VisionBoard), "Save again"), "onClick");
      await waitForSave();

      const layout = { id: "a", posX: 12, posY: 34, width: 20, zIndex: 5 };
      assert.deepEqual(saved(sent), [layout, layout]);
      assert.deepEqual(alertsIn(table.html(VisionBoard)), []);
    });
  }

  it("a new pin does not undo a move that failed to save", async () => {
    let next: Answer = SERVER_ERROR;
    const sent = await openBoard(() => next);
    await change("onMove", "a", 12, 34);
    await waitForSave();

    await change("onItemAdded");
    assert.match(alertsIn(table.html(VisionBoard)).join(), NOT_SAVED);

    next = { status: 200 };
    await fire(buttonIn(table.render(VisionBoard), "Save again"), "onClick");
    await waitForSave();

    const layout = { id: "a", posX: 12, posY: 34, width: 20, zIndex: 5 };
    assert.deepEqual(saved(sent), [layout, layout]);
    assert.deepEqual(alertsIn(table.html(VisionBoard)), []);
  });

  it("an old save that fails after a newer one worked is not reported", async () => {
    const answers: Array<(answer: Answer) => void> = [];
    await openBoard(() => new Promise<Answer>((resolve) => { answers.push(resolve); }));
    await change("onMove", "a", 12, 34);
    await waitForSave();
    await change("onMove", "a", 60, 34);
    await waitForSave();

    answers[1]({ status: 200 });
    await settle();
    answers[0](SERVER_ERROR);
    await settle();
    assert.deepEqual(alertsIn(table.html(VisionBoard)), []);
  });
});
