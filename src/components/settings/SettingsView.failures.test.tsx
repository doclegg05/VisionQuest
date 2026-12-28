import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";

import {
  SERVER_ERROR,
  alertsIn,
  createHookTable,
  elementsIn,
  fire,
  retryIn,
  stubServer,
  type Answer,
  type SentRequest,
} from "../hook-table.test-support";

/**
 * One failed request used to blank the whole page in silence. The worst part
 * was the notification switches: they read "off" after a failed load, and
 * turning on email then sent texts as off, which ends the student's consent to
 * texts.
 */

const table = createHookTable();
mock.module("react", { exports: table.react });

const SESSION = "/api/auth/session";
const NOTIFICATIONS = "/api/notifications/preferences";
const RECOVERY = "/api/settings/security-questions";
const PROFILE = "/api/settings/profile";

const NOTIFICATIONS_FAILED = "We could not load your notification choices.";
const RECOVERY_FAILED = "We could not check if your recovery questions are set up.";
const PROFILE_FAILED = "We could not check if we have your birthdate.";

const HEALTHY: Record<string, Answer> = {
  [SESSION]: { status: 200, body: { student: { role: "student" } } },
  [NOTIFICATIONS]: {
    status: 200,
    body: {
      email: { enabled: true, destination: null },
      sms: { enabled: true, destination: "+13045550123", consented: true },
    },
  },
  [RECOVERY]: { status: 200, body: { configured: true } },
  [PROFILE]: { status: 200, body: { birthDate: "1990-05-01" } },
};

let SettingsView: typeof import("./SettingsView").SettingsView;

before(async () => {
  ({ SettingsView } = await import("./SettingsView"));
});

beforeEach(() => {
  table.reset();
  mock.method(console, "error", () => {});
});

afterEach(() => {
  mock.restoreAll();
});

const page = () => SettingsView();

/** Opens the page. `answers` is read at each request, so a test can change it before Try Again. */
async function open(answers: Record<string, Answer>): Promise<SentRequest[]> {
  const stub = stubServer(({ url }) => answers[url] ?? { status: 404 });
  mock.method(globalThis, "fetch", stub.fetch);
  await table.mount(page);
  return stub.sent;
}

/** True when a person can see and use a switch for this setting. */
function offersNotificationSwitches(): boolean {
  const offered = (nodes: ReturnType<typeof elementsIn>) => nodes.filter((el) => el.props.role === "switch").length;
  const tree = elementsIn(table.render(page));
  const hidden = tree.filter((el) => el.props.hidden === true).flatMap((el) => elementsIn(el.props.children));
  return offered(tree) - offered(hidden) > 0;
}

describe("SettingsView when a part does not load", () => {
  it("shows no alert, and the saved choices, when everything loads", async () => {
    await open(HEALTHY);
    assert.deepEqual(alertsIn(table.html(page)), []);
    assert.equal(offersNotificationSwitches(), true);
    const switches = elementsIn(table.render(page)).filter((el) => el.props.role === "switch");
    assert.deepEqual(switches.map((el) => el.props["aria-checked"]), [true, true]);
  });

  for (const answer of [SERVER_ERROR, "down"] as const) {
    it(`offers no notification switches when the choices did not load (${answer === "down" ? "no answer" : "refused"})`, async () => {
      await open({ ...HEALTHY, [NOTIFICATIONS]: answer });
      assert.deepEqual(alertsIn(table.html(page)), [NOTIFICATIONS_FAILED]);
      assert.equal(offersNotificationSwitches(), false);
    });
  }

  it("offers no notification switches before the choices load", () => {
    assert.equal(offersNotificationSwitches(), false);
    assert.match(table.html(page), /Loading your choices/);
  });

  it("Try Again brings the notification switches back", async () => {
    const answers = { ...HEALTHY, [NOTIFICATIONS]: SERVER_ERROR };
    await open(answers);
    answers[NOTIFICATIONS] = HEALTHY[NOTIFICATIONS];
    await fire(retryIn(table.render(page)), "onRetry");

    assert.deepEqual(alertsIn(table.html(page)), []);
    assert.equal(offersNotificationSwitches(), true);
  });

  it("does not call the recovery questions unset when it could not check", async () => {
    await open({ ...HEALTHY, [RECOVERY]: SERVER_ERROR });
    const html = table.html(page);
    assert.deepEqual(alertsIn(html), [RECOVERY_FAILED]);
    assert.doesNotMatch(html, /Not set up yet/);
  });

  it("still says the recovery questions are unset when they are", async () => {
    await open({ ...HEALTHY, [RECOVERY]: { status: 200, body: { configured: false } } });
    assert.match(table.html(page), /Not set up yet/);
  });

  it("says when it could not check for a birthdate", async () => {
    await open({ ...HEALTHY, [PROFILE]: SERVER_ERROR });
    assert.deepEqual(alertsIn(table.html(page)), [PROFILE_FAILED]);
  });

  it("keeps the student's own sections when the sign-in check fails", async () => {
    await open({ ...HEALTHY, [SESSION]: "down" });
    const html = table.html(page);
    assert.match(html, /Work Availability/);
    assert.match(html, /Change Your Password/);
    assert.deepEqual(alertsIn(html), []);
  });

  it("one failed part leaves the others loaded", async () => {
    await open({ ...HEALTHY, [NOTIFICATIONS]: SERVER_ERROR });
    assert.match(table.html(page), /value="1990-05-01"/);
  });
});
