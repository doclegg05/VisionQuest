import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";

import {
  SERVER_ERROR,
  alertsIn,
  buttonIn,
  createHookTable,
  fire,
  retryIn,
  stubServer,
  type Answer,
  type SentRequest,
} from "../hook-table.test-support";

/**
 * A class list that did not load said "No classes found." Job settings that
 * did not load left the default form up with a working Save, which would
 * replace the class's real settings with the defaults.
 */

const table = createHookTable();
mock.module("react", { exports: table.react });
mock.module("./TeacherJobResultsPanel", { exports: { TeacherJobResultsPanel: () => null } });

const CLASSES = "/api/teacher/classes";
const CONFIG = "/api/teacher/jobs/config";
const SAVE = "Update Config";
const CLASSES_OK: Answer = { status: 200, body: { classes: [{ id: "class-1", name: "Morning class", code: "AM1" }] } };
const CONFIG_OK: Answer = {
  status: 200,
  body: {
    config: { id: "c1", classId: "class-1", region: "Parkersburg", radius: 50, sources: [], autoRefresh: false, localJobPriority: "balanced", lastScrapedAt: null },
    activeJobCount: 3,
  },
};

let JobConfigSection: typeof import("./JobConfigSection").JobConfigSection;

before(async () => {
  ({ JobConfigSection } = await import("./JobConfigSection"));
});

beforeEach(() => {
  table.reset();
  mock.method(console, "error", () => {});
});

afterEach(() => {
  mock.restoreAll();
});

interface Answers {
  classes: Answer;
  config: Answer;
  save?: Answer;
}

/** Opens the section and lets it pick the first class. `answers` is read at each request. */
async function open(answers: Answers): Promise<SentRequest[]> {
  const stub = stubServer(({ method, url }) => {
    if (url === CLASSES) return answers.classes;
    if (method === "PUT") return answers.save ?? { status: 200 };
    return url.startsWith(CONFIG) ? answers.config : { status: 200, body: {} };
  });
  mock.method(globalThis, "fetch", stub.fetch);
  await table.mount(JobConfigSection);
  // The class it picked is state, so the effects that read it run on the next pass.
  await table.mount(JobConfigSection);
  return stub.sent;
}

describe("JobConfigSection failures", () => {
  for (const classes of [SERVER_ERROR, "down"] as const) {
    it(`says the classes did not load, not that there are none (${classes === "down" ? "no answer" : "refused"})`, async () => {
      await open({ classes, config: CONFIG_OK });
      const html = table.html(JobConfigSection);
      assert.deepEqual(alertsIn(html), ["We could not load your classes."]);
      assert.doesNotMatch(html, /No classes found/);
    });
  }

  it("does not say there are no classes before they load", () => {
    assert.doesNotMatch(table.html(JobConfigSection), /No classes found/);
  });

  it("still says there are no classes when there are none", async () => {
    await open({ classes: { status: 200, body: { classes: [] } }, config: CONFIG_OK });
    assert.match(table.html(JobConfigSection), /No classes found/);
  });

  it("Try Again loads the classes", async () => {
    const answers: Answers = { classes: SERVER_ERROR, config: CONFIG_OK };
    await open(answers);
    answers.classes = CLASSES_OK;
    await fire(retryIn(table.render(JobConfigSection)), "onRetry");
    assert.match(table.html(JobConfigSection), /Morning class/);
  });

  for (const config of [SERVER_ERROR, "down"] as const) {
    it(`offers no form to save over settings that did not load (${config === "down" ? "no answer" : "refused"})`, async () => {
      await open({ classes: CLASSES_OK, config });
      assert.deepEqual(alertsIn(table.html(JobConfigSection)), ["We could not load the job settings for this class."]);
      for (const save of [SAVE, "Enable Job Board"]) {
        assert.equal(buttonIn(table.render(JobConfigSection), save), undefined, save);
      }
    });

    it(`a save that fails says so and lets the button be used again (${config === "down" ? "no answer" : "refused"})`, async () => {
      await open({ classes: CLASSES_OK, config: CONFIG_OK, save: config });
      await fire(buttonIn(table.render(JobConfigSection), SAVE), "onClick");
      assert.match(alertsIn(table.html(JobConfigSection)).join(), /^The job settings were not saved\./);
      assert.notEqual(buttonIn(table.render(JobConfigSection), SAVE)?.props.disabled, true);
    });
  }

  it("names the missing part when no job source is picked, and sends nothing", async () => {
    const sent = await open({ classes: CLASSES_OK, config: CONFIG_OK });
    const before = sent.length;
    await fire(buttonIn(table.render(JobConfigSection), SAVE), "onClick");
    assert.deepEqual(alertsIn(table.html(JobConfigSection)), ["The job settings were not saved. Pick at least one job source."]);
    assert.equal(sent.length, before);
  });

  it("a refresh with no answer says so and lets the button be used again", async () => {
    await open({ classes: CLASSES_OK, config: CONFIG_OK });
    mock.method(globalThis, "fetch", stubServer(() => "down").fetch);
    const refresh = () => buttonIn(table.render(JobConfigSection), "Refresh Now");
    await fire(refresh(), "onClick");
    assert.match(alertsIn(table.html(JobConfigSection)).join(), /^The job refresh did not start\./);
    assert.equal(refresh()?.props.disabled, false);
  });

  it("shows the saved settings when they load", async () => {
    await open({ classes: CLASSES_OK, config: CONFIG_OK });
    const html = table.html(JobConfigSection);
    assert.deepEqual(alertsIn(html), []);
    assert.match(html, /value="Parkersburg"/);
  });
});

describe("JobConfigSection actions", () => {
  for (const label of ["Refresh Now", SAVE]) {
    it(`pairs the ${label} fill with its theme's foreground`, async () => {
      await open({ classes: CLASSES_OK, config: CONFIG_OK });
      const button = buttonIn(table.render(JobConfigSection), label);
      assert.ok(button);
      const classes = String(button.props.className).split(/\s+/);
      for (const token of ["bg-info", "text-on-info", "min-h-11"]) {
        assert.ok(classes.includes(token), `${label} is missing ${token}`);
      }
    });
  }
});
