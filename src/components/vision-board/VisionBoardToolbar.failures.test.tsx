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
 * Adding a picture, note or goal that failed left the toolbar as it was, and a
 * goal list that failed to load told the student that they had no goals.
 */

const table = createHookTable();
mock.module("react", { exports: table.react });

const GOAL = { id: "goal-1", level: "monthly", content: "Earn the IC3 certification" };

let VisionBoardToolbar: typeof import("./VisionBoardToolbar").default;
let added = 0;

before(async () => {
  ({ default: VisionBoardToolbar } = await import("./VisionBoardToolbar"));
});

beforeEach(() => {
  added = 0;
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

const toolbar = () => VisionBoardToolbar({ onItemAdded: () => { added += 1; } });

async function press(text: string): Promise<void> {
  await fire(buttonIn(table.render(toolbar), text), "onClick");
}

async function writeNote(text: string): Promise<void> {
  await press("📝 Add Note");
  await fire(elementsIn(table.render(toolbar)).find((el) => el.type === "textarea"), "onChange", { target: { value: text } });
}

async function pickImage(): Promise<void> {
  const input = elementsIn(table.render(toolbar)).find((el) => el.props.type === "file");
  await fire(input, "onChange", { target: { files: [new File(["x"], "beach.png", { type: "image/png" })] } });
}

describe("VisionBoardToolbar failures", () => {
  it("a note that was not pinned says so and keeps the words", async () => {
    serve(() => SERVER_ERROR);
    await writeNote("I can do this");
    await press("Pin it");
    const html = table.html(toolbar);

    assert.deepEqual(alertsIn(html), ["We couldn't pin that note. Your words are still here. Please try again."]);
    assert.match(html, /<textarea[^>]*>I can do this<\/textarea>/);
    assert.equal(added, 0);
  });

  it("a note that was pinned closes the form, with no message", async () => {
    serve(() => ({ status: 200 }));
    await writeNote("I can do this");
    await press("Pin it");
    const html = table.html(toolbar);

    assert.deepEqual(alertsIn(html), []);
    assert.ok(!html.includes("<textarea"));
    assert.equal(added, 1);
  });

  it("a goal list that did not load says so, and Try Again loads it", async () => {
    let answer: Answer = SERVER_ERROR;
    serve(() => answer);
    await press("🎯 Link Goal");
    const failed = table.html(toolbar);
    assert.deepEqual(alertsIn(failed), ["We couldn't load your goals. Please try again."]);
    assert.ok(!failed.includes("No goals in your plan yet"));

    answer = { status: 200, body: { goals: [GOAL] } };
    await press("Try Again");
    const loaded = table.html(toolbar);
    assert.deepEqual(alertsIn(loaded), []);
    assert.ok(loaded.includes(GOAL.content));
  });

  it("a goal that was not pinned says so and keeps the list open", async () => {
    serve(({ method }) => (method === "GET" ? { status: 200, body: { goals: [GOAL] } } : SERVER_ERROR));
    await press("🎯 Link Goal");
    const goal = elementsIn(table.render(toolbar)).find((el) => el.key === GOAL.id);
    await fire(goal, "onClick");
    const html = table.html(toolbar);

    assert.deepEqual(alertsIn(html), ["We couldn't pin that goal. Please try again."]);
    assert.ok(html.includes(GOAL.content));
    assert.equal(added, 0);
  });

  it("a picture the server refused shows the server's reason", async () => {
    const sent = serve(() => ({ status: 400, body: { error: "File is too large. Maximum size is 10MB." } }));
    await pickImage();

    assert.deepEqual(alertsIn(table.html(toolbar)), ["File is too large. Maximum size is 10MB."]);
    assert.deepEqual(sent.map(({ url }) => url), ["/api/files"], "a refused picture is not pinned");
  });

  it("a picture that uploaded but was not pinned says so", async () => {
    serve(({ url }) => (url === "/api/files" ? { status: 200, body: { file: { id: "file-1" } } } : SERVER_ERROR));
    await pickImage();

    assert.deepEqual(alertsIn(table.html(toolbar)), ["We couldn't add that picture. Please try again."]);
    assert.equal(added, 0);
  });
});
