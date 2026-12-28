import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";

import { SERVER_ERROR, buttonIn, createHookTable, elementsIn, fire, settle, stubServer, type Answer } from "../hook-table.test-support";
import type { BandedJob } from "../jobs/BandedJobList";
import type { JobTrackingUpdate } from "../jobs/JobCard";
import type { JobDrafts } from "../jobs/job-drafts";

/**
 * Every search and every save loads the jobs again. The page used to take the
 * list down while it waited, so a student who was typing lost their place and
 * their words, and Update then sent the old status.
 */

const table = createHookTable();
mock.module("react", { exports: table.react });

const job = (saved: Partial<BandedJob> = {}): BandedJob => ({
  id: "job-1", title: "Housekeeping Aide", company: "Example Inn", location: "Summersville, WV", workMode: "onsite",
  salary: null, matchScore: 0, matchLabel: null, clusters: [], savedStatus: null, savedNotes: null, savedAppliedAt: null,
  url: "https://example.com/job-1", ...saved,
});
const board = (saved?: Partial<BandedJob>): Answer => ({
  status: 200,
  body: { jobs: [job(saved)], hasDiscovery: true, totalActive: 1, totalLocal: 1, totalRemote: 0, proximity: "all", totalSaved: 0 },
});

let CareerHub: typeof import("./CareerHub").default;
let page: () => ReturnType<typeof CareerHub>;

before(async () => {
  ({ default: CareerHub } = await import("./CareerHub"));
  page = () => CareerHub({ opportunities: [], events: [] });
});

beforeEach(() => table.reset());
afterEach(() => mock.restoreAll());

/** Serves the page. The returned function answers the job search that is waiting. */
function serve(): (answer: Answer) => Promise<void> {
  const waiting: Array<(answer: Answer) => void> = [];
  const stub = stubServer(({ method, url }) => {
    if (url.startsWith("/api/jobs?")) return new Promise((resolve) => waiting.push(resolve));
    if (method === "POST") {
      return { status: 200, body: { savedJob: { status: "applied", notes: "Call Monday", appliedAt: "2026-12-22T12:00:00.000Z" } } };
    }
    return { status: 200, body: { hideEnabled: false, hiddenJobs: [] } };
  });
  mock.method(globalThis, "fetch", stub.fetch);
  return async (answer) => {
    for (const resolve of waiting.splice(0)) resolve(answer);
    await settle();
  };
}

interface ListProps {
  jobs: BandedJob[];
  drafts: JobDrafts;
  onSave: (id: string, update: JobTrackingUpdate) => Promise<void>;
}
const part = (name: string) =>
  elementsIn(table.render(page)).find((el) => typeof el.type === "function" && el.type.name === name)?.props as
    | ListProps
    | undefined;
const list = () => part("BandedJobList");
const says = (words: string) => elementsIn(table.render(page)).some((el) => el.props.children === words);

/** A loaded list, then a save, then the reload it starts, still waiting. */
async function saveAndReload(): Promise<(answer: Answer) => Promise<void>> {
  const answer = serve();
  await table.mount(page);
  await answer(board({ savedStatus: "saved" }));
  await list()?.onSave("job-1", { status: "applied", notes: "Call Monday" });
  await table.mount(page);
  return answer;
}

describe("CareerHub while the jobs load again", () => {
  it("says it is loading when there is no list yet", async () => {
    const answer = serve();
    await table.mount(page);
    assert.ok(says("Loading jobs..."));
    assert.equal(list(), undefined);
    await answer(board());
    assert.ok(!says("Loading jobs..."));
    assert.equal(list()?.jobs.length, 1);
  });

  it("keeps the list, so a student does not lose what they have not saved", async () => {
    const answer = await saveAndReload();
    const during = { list: list(), loading: says("Loading jobs..."), updating: says("Updating jobs...") };
    await answer(board({ savedStatus: "applied", savedNotes: "Call Monday" }));

    assert.equal(during.list?.jobs.length, 1, "the list stays on screen");
    assert.equal(during.loading, false);
    assert.equal(during.updating, true);
    assert.equal(says("Updating jobs..."), false, "and the notice goes when the answer arrives");
  });

  it("shows the saved status without waiting for the reload", async () => {
    const answer = await saveAndReload();
    const shown = list()?.jobs[0];
    await answer(board({ savedStatus: "applied", savedNotes: "Call Monday" }));

    assert.equal(shown?.savedStatus, "applied");
    assert.equal(shown?.savedNotes, "Call Monday");
    assert.equal(shown?.savedAppliedAt, "2026-12-22T12:00:00.000Z");
  });

  it("keeps what the student has not saved, even when a reload fails", async () => {
    const answer = await saveAndReload();
    assert.ok(list());
    assert.equal(part("JobRecommendations")?.drafts, list()?.drafts, "both lists show the same job with the same words");
    list()?.drafts.edit("job-1", { notes: "Ask about nights" });

    await answer(SERVER_ERROR);
    assert.equal(list(), undefined);
    await fire(buttonIn(table.render(page), "Retry job search"), "onClick");
    await table.mount(page);
    await answer(board({ savedStatus: "applied", savedNotes: "Call Monday" }));

    assert.deepEqual(list()?.drafts.get("job-1"), { notes: "Ask about nights" });
  });

  it("takes the old list down when the reload fails", async () => {
    const answer = await saveAndReload();
    await answer(SERVER_ERROR);

    assert.equal(list(), undefined);
    assert.ok(says("We could not load jobs. Please try again."));
    assert.ok(buttonIn(table.render(page), "Retry job search"));
  });
});
