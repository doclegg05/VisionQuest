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

/** Delete and Activate swallowed every failure ("Silently fail — user can retry"). */

const table = createHookTable();
mock.module("react", { exports: table.react });
mock.module("@/components/ui/useConfirm", {
  exports: { useConfirm: () => ({ confirm: async () => true, alert: async () => {}, prompt: async () => null, confirmDialog: null }) },
});

const PATHWAY = {
  id: "path-1", label: "Office Administration", description: null, certifications: [], platforms: [],
  estimatedWeeks: 0, active: true, goalCount: 0,
};
const URL = "/api/teacher/pathways/path-1";

let PathwayManager: typeof import("./PathwayManager").default;

before(async () => {
  ({ default: PathwayManager } = await import("./PathwayManager"));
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

/** Opens the list with one pathway, presses a button, and returns the message and what was sent. */
async function press(
  text: string,
  pathway: Partial<typeof PATHWAY>,
  answer: Answer,
): Promise<{ alert: string; sent: SentRequest[] }> {
  const sent = serve(({ method }) =>
    method === "GET" ? { status: 200, body: { pathways: [{ ...PATHWAY, ...pathway }] } } : answer,
  );
  await table.mount(PathwayManager);
  await fire(buttonIn(table.render(PathwayManager), text), "onClick");
  return { alert: alertsIn(table.html(PathwayManager)).join(), sent };
}

describe("PathwayManager failures", () => {
  it("a refused delete says so", async () => {
    const { alert, sent } = await press("Delete", {}, SERVER_ERROR);
    assert.match(alert, /^That pathway was not deleted\./);
    assert.deepEqual(sent[1], { method: "DELETE", url: URL, body: undefined });
  });

  it("a pathway with goals is only deactivated by Delete, and the message says that", async () => {
    const { alert } = await press("Delete", { goalCount: 2 }, SERVER_ERROR);
    assert.match(alert, /^That pathway was not deactivated\./);
  });

  it("a refused deactivate says so", async () => {
    const { alert, sent } = await press("Deactivate", {}, SERVER_ERROR);
    assert.match(alert, /^That pathway was not deactivated\./);
    assert.deepEqual(sent[1], { method: "PATCH", url: URL, body: { active: false } });
  });

  it("an unanswered activate says so", async () => {
    const { alert } = await press("Activate", { active: false }, "down");
    assert.match(alert, /^That pathway was not activated\./);
  });

  it("a change that worked reloads the list, with no message", async () => {
    const { alert, sent } = await press("Deactivate", {}, { status: 200 });
    assert.equal(alert, "");
    assert.deepEqual(sent.map(({ method }) => method), ["GET", "PATCH", "GET"]);
  });
});
