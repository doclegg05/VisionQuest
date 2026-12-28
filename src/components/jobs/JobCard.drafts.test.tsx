import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";

import type { SavedJobStatus } from "@/lib/job-board/types";
import { buttonIn, createHookTable, elementsIn, fire, settle } from "../hook-table.test-support";
import type { JobTrackingUpdate } from "./JobCard";
import { createJobDrafts, type JobDrafts } from "./job-drafts";

/**
 * A save can change match scores, so a card can move to another group or below
 * the first 20. A card that moves starts over, and it used to take the status
 * and notes the student had not saved with it.
 */

const table = createHookTable();
mock.module("react", { exports: table.react });

let JobCard: typeof import("./JobCard").JobCard;
let drafts: JobDrafts;
let saved: { savedStatus: SavedJobStatus; savedNotes: string | null };
let save: (update?: JobTrackingUpdate) => Promise<void>;

before(async () => {
  ({ JobCard } = await import("./JobCard"));
});
beforeEach(() => {
  table.reset();
  drafts = createJobDrafts();
  saved = { savedStatus: "saved", savedNotes: "Call Monday" };
  save = async (update) => {
    saved = { savedStatus: update?.status ?? saved.savedStatus, savedNotes: update?.notes ?? saved.savedNotes };
  };
});

const tree = (id = "job-1") =>
  table.render(() =>
    JobCard({
      id, title: "Cashier", company: "Example Store", location: "Charleston, WV", workMode: "onsite", salary: null,
      matchScore: 0, matchLabel: null, clusters: [], url: "https://example.com/a", ...saved, drafts,
      onSave: (_id, update) => save(update),
    }),
  );
const field = (label: string, id?: string) => elementsIn(tree(id)).find((el) => el.props["aria-label"] === label);
const shown = (id?: string) => [field("Application status", id)?.props.value, field("Application notes", id)?.props.value];
const choose = (value: SavedJobStatus) => fire(field("Application status"), "onChange", { target: { value } });
const type = (value: string) => fire(field("Application notes"), "onChange", { target: { value } });
const update = () => fire(buttonIn(tree(), "Update"), "onClick");

describe("JobCard with changes that are not saved", () => {
  it("still shows them after the card moves", async () => {
    await choose("applied");
    await type("Ask about nights");
    table.reset(); // A card in a new place is a new card.
    assert.deepEqual(shown(), ["applied", "Ask about nights"]);
    assert.deepEqual(shown("job-2"), ["saved", "Call Monday"], "and not on another job");
  });

  it("can hold an emptied note", async () => {
    await type("");
    table.reset();
    assert.deepEqual(shown(), ["saved", ""]);
  });

  it("goes back to what is saved once Update works", async () => {
    await choose("applied");
    await type("Ask about nights");
    await update();
    assert.equal(drafts.get("job-1"), undefined);
    assert.deepEqual(shown(), ["applied", "Ask about nights"]);

    saved = { savedStatus: "interviewing", savedNotes: "From my phone" };
    assert.deepEqual(shown(), ["interviewing", "From my phone"]);
  });

  it("keeps them when Update fails", async () => {
    save = async () => { throw new Error("down"); };
    await choose("applied");
    await type("Ask about nights");
    await update();
    table.reset();
    assert.deepEqual(shown(), ["applied", "Ask about nights"]);
  });

  it("keeps words typed while a save is on its way, and only those", async () => {
    let finish = () => {};
    const store = save;
    save = async (sent) => {
      await new Promise<void>((resolve) => { finish = resolve; });
      await store(sent);
    };
    await choose("applied");
    await type("Ask about nights");
    await update();
    await type("Ask about nights and pay");
    finish();
    await settle();

    assert.deepEqual(saved, { savedStatus: "applied", savedNotes: "Ask about nights" });
    assert.deepEqual(drafts.get("job-1"), { notes: "Ask about nights and pay" });
    assert.deepEqual(shown(), ["applied", "Ask about nights and pay"]);
  });

  it("tells every card on the page, until the card is gone", () => {
    let told = 0;
    const stop = drafts.subscribe(() => { told += 1; });
    drafts.edit("job-1", { notes: "a" });
    drafts.saved("job-1", { notes: "a" });
    stop();
    drafts.edit("job-1", { notes: "b" });
    assert.equal(told, 2);
  });
});
