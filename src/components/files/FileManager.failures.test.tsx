import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";

import {
  SERVER_ERROR,
  alertsIn,
  buttonIn,
  createHookTable,
  fire,
  stubServer,
  type Answer,
  type SentRequest,
} from "../hook-table.test-support";

/**
 * A list that failed to load looked like an empty one ("Upload One Useful
 * File"), and a delete the server refused looked like nothing had happened.
 */

const table = createHookTable();
mock.module("react", { exports: table.react });
mock.module("@/components/ui/useConfirm", {
  exports: { useConfirm: () => ({ confirm: async () => true, alert: async () => {}, prompt: async () => null, confirmDialog: null }) },
});
mock.module("@/components/sage/AskSageLink", { exports: { default: () => null } });

const FILE = {
  id: "file-1",
  filename: "resume.pdf",
  mimeType: "application/pdf",
  sizeBytes: 2048,
  category: "resume",
  uploadedAt: "2026-10-01T12:00:00.000Z",
};
const DELETE_FAILED = "We couldn't delete this file. Please try again.";

let FileManager: typeof import("./FileManager").default;

before(async () => {
  ({ default: FileManager } = await import("./FileManager"));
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

/** Loads one file, then presses Delete and gets `answer`. */
async function deleteWith(answer: Answer): Promise<{ html: string; sent: SentRequest[] }> {
  const sent = serve(({ method }) => (method === "DELETE" ? answer : { status: 200, body: { files: [FILE] } }));
  await table.mount(FileManager);
  await fire(buttonIn(table.render(FileManager), "Delete"), "onClick");
  return { html: table.html(FileManager), sent };
}

describe("FileManager failures", () => {
  it("a list the server could not load is an error, not an empty list", async () => {
    serve(() => SERVER_ERROR);
    await table.mount(FileManager);
    const html = table.html(FileManager);

    assert.deepEqual(alertsIn(html), ["Failed to load. Please try again."]);
    assert.ok(!html.includes("Upload One Useful File"), "the empty state says the student has no files");
  });

  for (const [name, answer] of [["refused", SERVER_ERROR], ["unanswered", "down"]] as const) {
    it(`a delete that was ${name} says so and keeps the file listed`, async () => {
      const { html, sent } = await deleteWith(answer);

      assert.deepEqual(alertsIn(html), [DELETE_FAILED]);
      assert.ok(html.includes(FILE.filename));
      assert.deepEqual(sent.map(({ method }) => method), ["GET", "DELETE"], "nothing changed, so no reload");
    });
  }

  it("a file already deleted elsewhere is not an error: the list reloads", async () => {
    const { html, sent } = await deleteWith({ status: 404, body: { error: "File not found." } });

    assert.deepEqual(alertsIn(html), []);
    assert.deepEqual(sent.map(({ method }) => method), ["GET", "DELETE", "GET"]);
  });
});
