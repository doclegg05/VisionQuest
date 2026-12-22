import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";

import {
  SERVER_ERROR,
  alertsIn,
  buttonIn,
  createHookTable,
  elementsIn,
  fire,
  retryIn,
  stubServer,
  type Answer,
  type SentRequest,
} from "../hook-table.test-support";

/**
 * A tracker that failed to load told the student that no requirements had been
 * set up. And one refused tick, or a file that was too big, replaced the whole
 * page with the error.
 */

const table = createHookTable();
mock.module("react", { exports: table.react });

const EMPTY = "No certification requirements have been set up yet.";
const requirement = (id: string, change: object = {}) => ({
  id, templateId: `template-${id}`, label: `Requirement ${id}`, description: null, url: null, required: true,
  needsFile: false, needsVerify: false, completed: false, completedAt: null, verifiedBy: null, verifiedAt: null,
  fileId: null, notes: null, ...change,
});
const LOADED: Answer = {
  status: 200,
  body: {
    certification: null, total: 2, done: 0, studentName: "Student",
    requirements: [requirement("a"), requirement("b", { needsFile: true })],
  },
};

let CertTracker: typeof import("./CertTracker").default;

before(async () => {
  ({ default: CertTracker } = await import("./CertTracker"));
});

beforeEach(() => {
  table.reset();
  mock.method(console, "error", () => {});
});

afterEach(() => {
  mock.restoreAll();
});

/** Opens the tracker with two requirements. `writes` answers everything after the first load. */
async function open(writes: (request: SentRequest) => Answer): Promise<SentRequest[]> {
  let loaded = false;
  const stub = stubServer((request) => {
    if (loaded) return writes(request);
    loaded = true;
    return LOADED;
  });
  mock.method(globalThis, "fetch", stub.fetch);
  await table.mount(CertTracker);
  return stub.sent;
}

const requirementRow = (id: string) =>
  elementsIn(table.render(CertTracker)).find((el) => el.key === `template-${id}`);
/** The alert on one requirement, and proof that the page around it is still there. */
function alertOn(id: string): string {
  const html = table.html(CertTracker);
  assert.ok(html.includes("Requirement a") && html.includes("Requirement b"), "the list is still on screen");
  assert.equal(alertsIn(html).length, 1);
  const alerts = elementsIn(requirementRow(id)).filter((el) => el.props.role === "alert");
  assert.equal(alerts.length, 1, `the alert is on requirement ${id}`);
  return String(alerts[0].props.children);
}

async function tick(id: string): Promise<void> {
  await fire(elementsIn(requirementRow(id)).find((el) => el.props.type === "checkbox"), "onChange");
}

async function attach(id: string, file: File): Promise<{ value: string }> {
  await fire(buttonIn(requirementRow(id), "Attach file"), "onClick");
  const input = elementsIn(table.render(CertTracker)).find((el) => el.props.type === "file");
  const box = { value: file.name };
  const ref = (input?.props as { ref: { current: unknown } }).ref;
  ref.current = box;
  await fire(input, "onChange", { target: { files: [file] } });
  return box;
}

const FILE = new File(["%PDF"], "award.pdf", { type: "application/pdf" });

describe("CertTracker load failure", () => {
  it("is an error with a way to retry, not an empty tracker", async () => {
    mock.method(globalThis, "fetch", stubServer(() => SERVER_ERROR).fetch);
    await table.mount(CertTracker);
    const html = table.html(CertTracker);

    assert.deepEqual(alertsIn(html), ["Failed to load. Please try again."]);
    assert.match(html, /Try Again/);
    assert.ok(!html.includes(EMPTY));
  });
});

describe("CertTracker change failures", () => {
  for (const answer of [SERVER_ERROR, "down"] as const) {
    it(`a tick that was not saved says so on that requirement (${answer === "down" ? "no answer" : "refused"})`, async () => {
      await open(() => answer);
      await tick("a");
      assert.match(alertOn("a"), /^"Requirement a" was not checked off\./);
    });

    it(`a file that was not uploaded says so on that requirement (${answer === "down" ? "no answer" : "refused"})`, async () => {
      await open(() => answer);
      await attach("b", FILE);
      assert.equal(alertOn("b"), "Your file was not uploaded. Please try again.");
    });
  }

  it("gives the server's reason when it refuses a file", async () => {
    await open(() => ({ status: 400, body: { error: "File type not allowed (PDF, JPG, PNG, GIF only)" } }));
    await attach("b", FILE);
    assert.equal(alertOn("b"), "File type not allowed (PDF, JPG, PNG, GIF only)");
  });

  it("a file that uploaded but was not attached says so", async () => {
    await open(({ url }) => (url === "/api/files" ? { status: 200, body: { file: { id: "file-1" } } } : SERVER_ERROR));
    await attach("b", FILE);
    assert.match(alertOn("b"), /^Your file was not attached to "Requirement b"\./);
  });

  it("a file that is too big says so on that requirement, and can be picked again", async () => {
    const sent = await open(() => SERVER_ERROR);
    const box = await attach("b", new File([new Uint8Array(10 * 1024 * 1024 + 1)], "big.pdf"));
    assert.equal(alertOn("b"), "File is too large. Maximum size is 10MB.");
    assert.equal(sent.length, 1, "nothing was uploaded");
    assert.equal(box.value, "", "the same file picked again must count as a change");
  });

  it("trying again clears the message", async () => {
    let answer: Answer = SERVER_ERROR;
    await open(({ method }) => (method === "GET" ? LOADED : answer));
    await tick("a");
    answer = { status: 200 };
    await tick("a");
    assert.deepEqual(alertsIn(table.html(CertTracker)), []);
  });

  it("a saved tick stays on the page when the list does not reload, with a way to retry", async () => {
    let reload: Answer = SERVER_ERROR;
    await open(({ method }) => (method === "GET" ? reload : { status: 200 }));
    await tick("a");
    const html = table.html(CertTracker);
    assert.ok(html.includes("Requirement a"));
    assert.deepEqual(alertsIn(html), ["Your change was saved, but we could not load the new list."]);

    reload = LOADED;
    await fire(retryIn(table.render(CertTracker)), "onRetry");
    assert.deepEqual(alertsIn(table.html(CertTracker)), []);
  });
});
