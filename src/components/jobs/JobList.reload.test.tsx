import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";

import { createHookTable, elementsIn, fire } from "../hook-table.test-support";
import type { ListJob } from "./JobList";
import { createJobDrafts } from "./job-drafts";

/**
 * Every search and every save loads the jobs again and hands the list a new
 * array. That used to close "Show more jobs", so a card past the first 20 left
 * the screen while the student was working on it.
 */

const table = createHookTable();
mock.module("react", { exports: table.react });

let JobList: typeof import("./JobList").JobList;
before(async () => {
  ({ JobList } = await import("./JobList"));
});
beforeEach(() => table.reset());

const loaded = (count: number): ListJob[] =>
  Array.from({ length: count }, (_, n) => ({
    id: `job-${n}`, title: `Job ${n}`, company: "Example Inn", location: "Summersville, WV", workMode: "onsite",
    salary: null, matchScore: 0, matchLabel: null, clusters: [], savedStatus: null, url: "https://example.com",
  }));

/** The list as it renders with a fresh answer from the server. */
const list = (count: number) => () => JobList({ jobs: loaded(count), drafts: createJobDrafts(), onSave: () => {} });
const cards = (count: number) =>
  elementsIn(table.render(list(count))).filter((el) => typeof el.type === "function" && el.type.name === "JobCard");
const showMore = (count: number) => elementsIn(table.render(list(count))).find((el) => el.type === "button");

describe("JobList when the jobs load again", () => {
  it("stays open once the student has pressed Show more", async () => {
    assert.equal(cards(25).length, 20);
    await fire(showMore(25), "onClick");
    assert.equal(cards(25).length, 25);

    assert.equal(cards(25).length, 25, "the same jobs again");
    assert.equal(cards(24).length, 24, "one job fewer");
    assert.equal(showMore(24), undefined);
  });

  it("starts with 20 cards, and a reload alone does not open it", () => {
    assert.equal(cards(25).length, 20);
    assert.equal(cards(30).length, 20);
    assert.ok(showMore(30));
  });
});
