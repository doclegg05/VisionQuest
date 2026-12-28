import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";
import type { ReactNode } from "react";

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
 * Certification requirements and course links, in Program Setup. A refused
 * load showed an empty list, and a refused save or delete said nothing.
 */

const table = createHookTable();
mock.module("react", { exports: table.react });
mock.module("@/components/ui/useConfirm", {
  exports: { useConfirm: () => ({ confirm: async () => true, alert: async () => {}, prompt: async () => null, confirmDialog: null }) },
});

interface SharedList {
  view: () => ReactNode;
  url: string;
  list: unknown;
  empty: string;
  add: string;
  save: string;
  thing: string;
}

const lists: Record<string, SharedList> = {};

before(async () => {
  const { default: CertManager } = await import("./CertManager");
  const { default: LmsManager } = await import("./LmsManager");
  lists.CertManager = {
    view: () => CertManager({ canEdit: true }),
    url: "/api/teacher/certifications",
    list: {
      templates: [{ id: "row-1", label: "Mock interview", description: null, url: null, required: true, needsFile: false, needsVerify: true, sortOrder: 0 }],
    },
    empty: "No certification requirements yet",
    add: "+ Add Certification Requirement",
    save: "Save Changes",
    thing: "That requirement",
  };
  lists.LmsManager = {
    view: () => LmsManager(),
    url: "/api/teacher/lms",
    list: { links: [{ id: "row-1", title: "Typing practice", description: null, url: "https://example.org", category: "Digital Skills", icon: null }] },
    empty: "No course links yet",
    add: "+ Add Course Link",
    save: "Save Changes",
    thing: "That course link",
  };
});

beforeEach(() => {
  table.reset();
  mock.method(console, "error", () => {});
});

afterEach(() => {
  mock.restoreAll();
});

async function open(list: SharedList, answers: { load?: Answer; write?: Answer }): Promise<SentRequest[]> {
  const stub = stubServer(({ method }) =>
    method === "GET" ? answers.load ?? { status: 200, body: list.list } : answers.write ?? { status: 200 },
  );
  mock.method(globalThis, "fetch", stub.fetch);
  await table.mount(list.view);
  return stub.sent;
}

const press = (list: SharedList, text: string) => fire(buttonIn(table.render(list.view), text), "onClick");

for (const name of ["CertManager", "LmsManager"]) {
  describe(`${name} failures`, () => {
    for (const load of [SERVER_ERROR, "down"] as const) {
      it(`a load that fails is not an empty list (${load === "down" ? "no answer" : "refused"})`, async () => {
        const list = lists[name];
        await open(list, { load });
        const html = table.html(list.view);
        assert.deepEqual(alertsIn(html), ["Failed to load. Please try again."]);
        assert.match(html, /Try Again/);
        assert.ok(!html.includes(list.empty));
      });
    }

    for (const write of [SERVER_ERROR, "down"] as const) {
      it(`a save that fails says so and keeps the form open (${write === "down" ? "no answer" : "refused"})`, async () => {
        const list = lists[name];
        await open(list, { write });
        await press(list, "Edit");
        await press(list, list.save);
        assert.ok(alertsIn(table.html(list.view)).join().startsWith(`${list.thing} was not saved.`));
        assert.ok(buttonIn(table.render(list.view), list.save), "the form is still open");
      });

      it(`a delete that fails says so (${write === "down" ? "no answer" : "refused"})`, async () => {
        const list = lists[name];
        await open(list, { write });
        await press(list, "Delete");
        assert.ok(alertsIn(table.html(list.view)).join().startsWith(`${list.thing} was not deleted.`));
      });
    }

    it("a save that worked closes the form and reloads the list, with no message", async () => {
      const list = lists[name];
      const sent = await open(list, {});
      await press(list, "Edit");
      await press(list, list.save);
      assert.deepEqual(alertsIn(table.html(list.view)), []);
      assert.ok(buttonIn(table.render(list.view), list.add), "the form is closed");
      assert.deepEqual(sent.map(({ method }) => method), ["GET", "PUT", "GET"]);
      assert.equal((sent[1].body as { id: string }).id, "row-1");
    });

    it("a delete that worked reloads the list, with no message", async () => {
      const list = lists[name];
      const sent = await open(list, {});
      await press(list, "Delete");
      assert.deepEqual(alertsIn(table.html(list.view)), []);
      assert.deepEqual(sent.map(({ method, url }) => `${method} ${url}`), [`GET ${list.url}`, `DELETE ${list.url}`, `GET ${list.url}`]);
    });
  });
}
