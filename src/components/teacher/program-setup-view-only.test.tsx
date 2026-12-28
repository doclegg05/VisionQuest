import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";
import type { ReactNode } from "react";

import { buttonIn, createHookTable, elementsIn, stubServer } from "../hook-table.test-support";

/**
 * Only an admin may change the lists every class shares (Britt, 2026-12-22).
 * Program Setup used to give instructors the same controls, and every use of
 * them failed on the server.
 */

const table = createHookTable();
mock.module("react", { exports: table.react });
mock.module("@/components/ui/useConfirm", {
  exports: { useConfirm: () => ({ confirm: async () => true, alert: async () => {}, prompt: async () => null, confirmDialog: null }) },
});

const ROW = { id: "row-1", label: "Shared row", description: null, required: true, active: true, sortOrder: 0 };
const ANSWERS: Record<string, unknown> = {
  "/api/teacher/orientation": { items: [ROW] },
  "/api/teacher/certifications": { templates: [{ ...ROW, url: null, needsFile: false, needsVerify: true }] },
  "/api/teacher/spokes/config": {
    checklistTemplates: [{ ...ROW, category: "orientation" }],
    moduleTemplates: [{ ...ROW, id: "row-2" }],
  },
  "/api/teacher/spokes/referrals": { referrals: [], canCreateReferrals: false },
};

type Manager = (props: { canEdit: boolean }) => ReactNode;
const managers: Record<string, Manager> = {};
/** The buttons that change a shared list, in each manager. */
const CONTROLS: Record<string, string[]> = {
  OrientationManager: ["Edit", "Delete", "+ Add Orientation Item"],
  CertManager: ["Edit", "Delete", "+ Add Certification Requirement"],
  SpokesManager: ["Edit", "Delete", "Add Item", "Add Module"],
};

before(async () => {
  managers.OrientationManager = (await import("./OrientationManager")).default;
  managers.CertManager = (await import("./CertManager")).default;
  managers.SpokesManager = (await import("./SpokesManager")).default;
});

beforeEach(() => {
  table.reset();
  mock.method(globalThis, "fetch", stubServer(({ url }) => ({ status: 200, body: ANSWERS[url] })).fetch);
});

afterEach(() => {
  mock.restoreAll();
});

describe("Program Setup lists every class shares", () => {
  for (const [name, controls] of Object.entries(CONTROLS)) {
    it(`${name}: an instructor sees the list and who can change it, with no edit controls`, async () => {
      const view = () => managers[name]({ canEdit: false });
      await table.mount(view);
      const html = table.html(view);

      assert.ok(html.includes("Shared row"));
      assert.match(html, /Ask an admin to change them\./);
      const tree = table.render(view);
      for (const label of controls) assert.equal(buttonIn(tree, label), undefined, `"${label}" is offered`);
      assert.ok(!elementsIn(tree).some((el) => el.props.draggable), "a row can be dragged");
    });

    it(`${name}: an admin gets every edit control`, async () => {
      const view = () => managers[name]({ canEdit: true });
      await table.mount(view);
      const tree = table.render(view);

      for (const label of controls) assert.ok(buttonIn(tree, label), `"${label}" is missing`);
      assert.ok(!table.html(view).includes("Ask an admin to change them."));
    });
  }
});
