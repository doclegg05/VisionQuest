import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";

import type { SavedJobStatus } from "@/lib/job-board/types";
import { buttonIn, createHookTable, elementsIn, fire } from "../hook-table.test-support";
import { createJobDrafts } from "./job-drafts";

/**
 * On a tracked job the Save button shows the status instead: "Applied",
 * "Interviewing". Pressing it still sent "saved", so one tap undid the
 * student's progress.
 */

const table = createHookTable();
mock.module("react", { exports: table.react });

let JobCard: typeof import("./JobCard").JobCard;

before(async () => {
  ({ JobCard } = await import("./JobCard"));
});
beforeEach(() => table.reset());

/** Presses the button with this text. Returns what was saved and how often the status menu got focus. */
async function press(text: string, savedStatus: SavedJobStatus | null) {
  const sent: unknown[] = [];
  let focused = 0;
  const card = () =>
    JobCard({
      id: "job-1", title: "Cashier", company: "Example Store", location: "Charleston, WV", workMode: "onsite", salary: null,
      matchScore: 0, matchLabel: null, clusters: [], savedStatus, url: "https://example.com/a", drafts: createJobDrafts(),
      onSave: async (_id, update) => { sent.push(update); },
    });
  const tree = table.render(card);
  const menu = elementsIn(tree).find((el) => el.props["aria-label"] === "Application status");
  const ref = menu?.props.ref as { current: unknown } | undefined;
  if (ref) ref.current = { focus: () => { focused += 1; } };
  await fire(buttonIn(tree, text), "onClick");
  return { sent, focused };
}

describe("JobCard status button", () => {
  it("saves a job that is not tracked yet", async () => {
    assert.deepEqual(await press("Save", null), { sent: [{ status: "saved" }], focused: 0 });
  });

  for (const [status, label] of [
    ["saved", "Saved"],
    ["applied", "Applied"],
    ["interviewing", "Interviewing"],
    ["offered", "Offered"],
    ["withdrawn", "Withdrawn"],
  ] as const) {
    it(`"${label}" goes to the status menu and saves nothing`, async () => {
      assert.deepEqual(await press(label, status), { sent: [], focused: 1 });
    });
  }
});
