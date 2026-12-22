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
 * A tick the server refused was undone without a word. Worse, when the last
 * step saved but marking orientation finished failed, the instructor saw
 * "Orientation complete!" while the student stayed locked out.
 */

const table = createHookTable();
mock.module("react", { exports: table.react });
mock.module("@/components/progression/ProgressionProvider", {
  exports: { useProgression: () => ({ checkProgression: () => {} }) },
});

const FINISH_URL = "/api/orientation/complete";
const DONE = "Orientation complete!";

interface Step {
  id: string;
  completed: boolean;
}

function item({ id, completed }: Step) {
  return {
    id, label: `Step ${id}`, description: null, section: "First week", required: true, completed,
    completedAt: completed ? "2026-10-01T00:00:00.000Z" : null, verificationStatus: null,
  };
}

let OrientationChecklist: typeof import("./OrientationChecklist").default;

before(async () => {
  ({ default: OrientationChecklist } = await import("./OrientationChecklist"));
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

const checklist = () => OrientationChecklist({ targetStudentId: "student-1" });

/** Opens the checklist with these steps. `writes` answers every tick and the finish call. */
async function open(steps: Step[], writes: (request: SentRequest) => Answer | Promise<Answer>): Promise<SentRequest[]> {
  const sent = serve((request) => {
    if (request.method !== "GET") return writes(request);
    return { status: 200, body: { items: steps.map(item), submissions: [] } };
  });
  await table.mount(checklist);
  return sent;
}

function boxes() {
  return elementsIn(table.render(checklist)).filter((el) => el.props.type === "checkbox");
}

function finishCalls(sent: SentRequest[]): number {
  return sent.filter(({ url }) => url === FINISH_URL).length;
}

const LAST_STEP_OPEN: Step[] = [{ id: "1", completed: true }, { id: "2", completed: false }];

describe("OrientationChecklist failures", () => {
  it("a refused tick names the step and unticks the box", async () => {
    const sent = await open(LAST_STEP_OPEN, () => SERVER_ERROR);
    await fire(boxes()[1], "onChange");

    assert.match(alertsIn(table.html(checklist)).join(), /^"Step 2" was not checked off\./);
    assert.equal(boxes()[1].props.checked, false);
    assert.equal(finishCalls(sent), 0);
  });

  it("a refused untick names the step and keeps the box ticked", async () => {
    await open(LAST_STEP_OPEN, () => SERVER_ERROR);
    await fire(boxes()[0], "onChange");

    assert.match(alertsIn(table.html(checklist)).join(), /^"Step 1" was not unchecked\./);
    assert.equal(boxes()[0].props.checked, true);
  });

  it("does not say orientation is complete when marking it finished failed, and can retry", async () => {
    let finish: Answer = SERVER_ERROR;
    const sent = await open(LAST_STEP_OPEN, ({ url }) => (url === FINISH_URL ? finish : { status: 200 }));
    await fire(boxes()[1], "onChange");
    const failed = table.html(checklist);
    assert.match(alertsIn(failed).join(), /^Every step is checked, but orientation was not marked finished\./);
    assert.ok(!failed.includes(DONE));

    finish = { status: 200 };
    await fire(buttonIn(table.render(checklist), "Mark it finished"), "onClick");
    const finished = table.html(checklist);
    assert.deepEqual(alertsIn(finished), []);
    assert.ok(finished.includes(DONE));
    assert.equal(finishCalls(sent), 2);
  });

  it("a step sent to an instructor to check does not finish orientation", async () => {
    const sent = await open(LAST_STEP_OPEN, () => ({ status: 200, body: { data: { pendingVerification: true } } }));
    await fire(boxes()[1], "onChange");
    const html = table.html(checklist);

    assert.ok(html.includes("waiting on your instructor"));
    assert.ok(!html.includes(DONE));
    assert.equal(finishCalls(sent), 0);
  });

  it("two quick ticks finish once, after both are saved", async () => {
    const release: Array<() => void> = [];
    const sent = await open([{ id: "1", completed: false }, { id: "2", completed: false }], ({ url }) =>
      url === FINISH_URL
        ? { status: 200 }
        : new Promise((resolve) => { release.push(() => resolve({ status: 200 })); }),
    );
    void fire(boxes()[0], "onChange");
    void fire(boxes()[1], "onChange");
    await settle();

    release[1]();
    await settle();
    assert.equal(finishCalls(sent), 0, "the server would refuse: step 1 is not saved yet");

    release[0]();
    await settle();
    assert.equal(finishCalls(sent), 1);
    assert.deepEqual(alertsIn(table.html(checklist)), []);
  });
});
