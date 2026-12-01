import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToString } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { TOUR_STOPS } from "@/lib/tour-stops";
import { TOUR_AGAIN_RETURN } from "./tour-again";
import WelcomeFlow, {
  TOUR_COMPLETION_PATH,
  TOUR_DESTINATION,
  TourStopPanel,
  createTourEnd,
  createTourFinisher,
  postWelcomeCompletion,
  tourReducer,
  type TourMode,
  type TourState,
  type TourStatus,
} from "./WelcomeFlow";

/**
 * The welcome tour (FS2). No DOM library is installed, so, as elsewhere in
 * this repo, the screen is rendered to a string and the behaviour lives in
 * pure functions (the reducer and the finisher) that are tested directly.
 */

function withAppRouter(node: React.ReactNode) {
  const router = {
    push: () => {},
    replace: () => {},
    refresh: () => {},
    back: () => {},
    forward: () => {},
    prefetch: () => {},
  };
  return (
    <AppRouterContext.Provider value={router as unknown as AppRouterInstance}>
      {node}
    </AppRouterContext.Provider>
  );
}

function fetchStub(
  impl: () => Promise<Response> | never,
): typeof fetch & { calls: { input: RequestInfo | URL; init?: RequestInit }[] } {
  const calls: { input: RequestInfo | URL; init?: RequestInit }[] = [];
  const stub = (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ input, init });
    return impl();
  };
  return Object.assign(stub as typeof fetch, { calls });
}

const noop = () => {};

function renderPanel(index: number, status: TourStatus = "idle", mode: TourMode = "first"): string {
  return renderToString(
    <TourStopPanel
      stops={TOUR_STOPS}
      index={index}
      status={status}
      mode={mode}
      onNext={noop}
      onBack={noop}
      onFinish={noop}
    />,
  );
}

/** Every <button …>label</button> in rendered markup, as [attributes, text]. */
function buttons(html: string): { attrs: string; text: string }[] {
  return [...html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map((match) => ({
    attrs: match[1] ?? "",
    text: (match[2] ?? "").replace(/<[^>]+>/g, "").replace(/<!-- -->/g, "").trim(),
  }));
}

function buttonNamed(html: string, name: string) {
  return buttons(html).find((button) => button.text === name);
}

const LAST = TOUR_STOPS.length - 1;

describe("the tour on screen", () => {
  it("opens on the first stop, orientation, with its count", () => {
    const html = renderToString(withAppRouter(<WelcomeFlow studentName="Ana" />));

    assert.ok(html.includes(TOUR_STOPS[0].heading), "the first stop's heading is shown");
    assert.ok(html.includes(`1 of ${TOUR_STOPS.length}`));
    assert.ok(buttonNamed(html, "Next"), "Next is offered");
    assert.ok(buttonNamed(html, "Skip the tour"), "Skip the tour is offered");
    assert.equal(buttonNamed(html, "Back"), undefined, "there is nothing to go back to");
    assert.equal(buttonNamed(html, "Start orientation"), undefined);
  });

  it("greets the student by name", () => {
    const html = renderToString(withAppRouter(<WelcomeFlow studentName="Ana" />));
    assert.ok(html.includes("Ana"));
  });

  it("shows each stop's heading, both sentences and an icon, in order", () => {
    TOUR_STOPS.forEach((stop, index) => {
      const html = renderPanel(index);
      assert.ok(html.includes(stop.heading), `stop ${index + 1} heading`);
      assert.ok(html.includes(stop.body.replace(/'/g, "&#x27;")), `stop ${index + 1} body`);
      assert.ok(html.includes("<svg"), `stop ${index + 1} icon`);
      assert.ok(html.includes(`${index + 1} of ${TOUR_STOPS.length}`), `stop ${index + 1} count`);
      // One heading per stop.
      assert.equal(html.match(/<h1\b/g)?.length, 1, `stop ${index + 1} has one heading`);
    });
  });

  it("offers Back from the second stop on", () => {
    assert.ok(buttonNamed(renderPanel(1), "Back"));
    assert.ok(buttonNamed(renderPanel(LAST), "Back"));
  });

  it("ends on one button, Start orientation, with no Next and no Skip", () => {
    const html = renderPanel(LAST);
    assert.ok(buttonNamed(html, "Start orientation"));
    assert.equal(buttonNamed(html, "Next"), undefined);
    assert.equal(buttonNamed(html, "Skip the tour"), undefined);
  });

  it("shows an alert and keeps every control when the save failed", () => {
    const html = renderPanel(LAST, "failed");
    assert.match(html, /role="alert"/);
    assert.match(html, /did not save/i);
    const start = buttonNamed(html, "Start orientation");
    assert.ok(start, "the student can try again");
    assert.doesNotMatch(start.attrs, /\sdisabled=""/);
  });

  it("shows no alert while nothing has failed", () => {
    assert.doesNotMatch(renderPanel(0), /role="alert"/);
    assert.doesNotMatch(renderPanel(LAST), /role="alert"/);
  });

  it("disables the finish buttons while the save is in flight", () => {
    const last = renderPanel(LAST, "saving");
    const start = buttons(last).find((button) => /saving/i.test(button.text));
    assert.ok(start, "the closing button says it is saving");
    assert.match(start.attrs, /\sdisabled=""/);
    assert.match(start.attrs, /aria-busy="true"/);

    const skip = buttonNamed(renderPanel(0, "saving"), "Skip the tour");
    assert.ok(skip);
    assert.match(skip.attrs, /\sdisabled=""/);
  });

  it("gives every button a 44px touch target", () => {
    for (const index of [0, 1, LAST]) {
      for (const button of buttons(renderPanel(index))) {
        assert.match(button.attrs, /min-h-11/, `"${button.text}" on stop ${index + 1} is under 44px`);
      }
    }
  });

  it("uses no emoji", () => {
    for (let index = 0; index < TOUR_STOPS.length; index += 1) {
      assert.doesNotMatch(renderPanel(index), /\p{Extended_Pictographic}/u);
    }
  });
});

describe("the tour taken again from Help", () => {
  it("opens with Close the tour in place of Skip the tour", () => {
    const html = renderToString(withAppRouter(<WelcomeFlow studentName="Ana" tourAgain />));
    assert.ok(buttonNamed(html, "Close the tour"));
    assert.equal(buttonNamed(html, "Skip the tour"), undefined);
  });

  it("ends on one button, Done, and never says Start orientation", () => {
    const html = renderPanel(LAST, "idle", "again");
    assert.ok(buttonNamed(html, "Done"));
    assert.equal(buttonNamed(html, "Start orientation"), undefined);
    assert.equal(buttonNamed(html, "Next"), undefined);
    assert.equal(buttonNamed(html, "Close the tour"), undefined);
  });

  it("still offers Next and Back on the stops between", () => {
    const html = renderPanel(2, "idle", "again");
    assert.ok(buttonNamed(html, "Next"));
    assert.ok(buttonNamed(html, "Back"));
    assert.ok(buttonNamed(html, "Close the tour"));
  });

  it("keeps the first run's words when the tour is not a replay", () => {
    const html = renderToString(withAppRouter(<WelcomeFlow studentName="Ana" />));
    assert.ok(buttonNamed(html, "Skip the tour"));
    assert.equal(buttonNamed(html, "Close the tour"), undefined);
  });
});

describe("createTourEnd", () => {
  function recorder() {
    const events: string[] = [];
    let saves = 0;
    return {
      events,
      saves: () => saves,
      deps: {
        save: async () => {
          saves += 1;
          return true;
        },
        navigate: (href: string) => events.push(`go ${href}`),
        onSaving: () => events.push("saving"),
        onFailed: () => events.push("failed"),
      },
    };
  }

  it("on the first run, saves the completion once and goes to orientation", async () => {
    const r = recorder();
    const end = createTourEnd("first", r.deps);

    await end();

    assert.equal(r.saves(), 1);
    assert.deepEqual(r.events, ["saving", `go ${TOUR_DESTINATION}`]);
  });

  it("on a replay, writes nothing and returns to Help", async () => {
    const r = recorder();
    const end = createTourEnd("again", r.deps);

    await end();

    assert.equal(r.saves(), 0, "a replay writes no completion");
    assert.deepEqual(r.events, [`go ${TOUR_AGAIN_RETURN}`]);
  });

  it("sends a replay back to the Help page", () => {
    assert.equal(TOUR_AGAIN_RETURN, "/help");
  });
});

describe("tourReducer", () => {
  const start: TourState = { index: 0, status: "idle" };
  const count = TOUR_STOPS.length;

  it("Next moves forward one stop and stops at the last", () => {
    let state = start;
    for (let step = 0; step < count + 2; step += 1) state = tourReducer(state, { type: "next" }, count);
    assert.equal(state.index, count - 1);
  });

  it("Back moves back one stop and stops at the first", () => {
    const later = tourReducer(tourReducer(start, { type: "next" }, count), { type: "next" }, count);
    assert.equal(tourReducer(later, { type: "back" }, count).index, 1);
    assert.equal(tourReducer(start, { type: "back" }, count).index, 0);
  });

  it("does not move while the save is in flight", () => {
    const saving = tourReducer({ index: 2, status: "idle" }, { type: "finish-start" }, count);
    assert.deepEqual(saving, { index: 2, status: "saving" });
    assert.deepEqual(tourReducer(saving, { type: "next" }, count), saving);
    assert.deepEqual(tourReducer(saving, { type: "back" }, count), saving);
  });

  it("a failed save keeps the student on the same stop", () => {
    const saving: TourState = { index: count - 1, status: "saving" };
    assert.deepEqual(tourReducer(saving, { type: "finish-failed" }, count), {
      index: count - 1,
      status: "failed",
    });
  });

  it("moving on after a failure clears the alert", () => {
    const failed: TourState = { index: 1, status: "failed" };
    assert.deepEqual(tourReducer(failed, { type: "back" }, count), { index: 0, status: "idle" });
  });

  it("returns a new object and never changes the one it was given", () => {
    const frozen = Object.freeze({ ...start });
    const next = tourReducer(frozen, { type: "next" }, count);
    assert.notEqual(next, frozen);
    assert.equal(frozen.index, 0);
  });
});

describe("createTourFinisher", () => {
  function deferred() {
    let resolve: (value: boolean) => void = () => {};
    const promise = new Promise<boolean>((done) => {
      resolve = done;
    });
    return { promise, resolve };
  }

  it("saves once even when tapped twice before the first save answers", async () => {
    const pending = deferred();
    const events: string[] = [];
    let saves = 0;
    const finish = createTourFinisher({
      save: () => {
        saves += 1;
        return pending.promise;
      },
      onSaving: () => events.push("saving"),
      onFailed: () => events.push("failed"),
      onSaved: () => events.push("saved"),
    });

    const first = finish();
    const second = finish();
    pending.resolve(true);
    await Promise.all([first, second]);

    assert.equal(saves, 1);
    assert.deepEqual(events, ["saving", "saved"]);
  });

  it("reports a failure and does not leave the tour", async () => {
    const events: string[] = [];
    const finish = createTourFinisher({
      save: async () => false,
      onSaving: () => events.push("saving"),
      onFailed: () => events.push("failed"),
      onSaved: () => events.push("saved"),
    });

    await finish();

    assert.deepEqual(events, ["saving", "failed"]);
  });

  it("lets the student try again after a failure", async () => {
    const answers = [false, true];
    const events: string[] = [];
    const finish = createTourFinisher({
      save: async () => answers.shift() ?? false,
      onSaving: () => events.push("saving"),
      onFailed: () => events.push("failed"),
      onSaved: () => events.push("saved"),
    });

    await finish();
    await finish();

    assert.deepEqual(events, ["saving", "failed", "saving", "saved"]);
  });

  it("treats a save that throws as a failure", async () => {
    const events: string[] = [];
    const finish = createTourFinisher({
      save: async () => {
        throw new Error("boom");
      },
      onSaving: () => events.push("saving"),
      onFailed: () => events.push("failed"),
      onSaved: () => events.push("saved"),
    });

    await finish();

    assert.deepEqual(events, ["saving", "failed"]);
  });
});

describe("where the tour ends", () => {
  it("records the orientation path and goes to orientation", () => {
    assert.equal(TOUR_COMPLETION_PATH, "orientation");
    assert.equal(TOUR_DESTINATION, "/orientation");
    assert.equal(TOUR_STOPS[0].route, TOUR_DESTINATION);
  });

  it("sends Skip the tour and Start orientation through the same finish", () => {
    const source = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "WelcomeFlow.tsx"),
      "utf8",
    );
    const finishButtons = [...source.matchAll(/onClick=\{onFinish\}/g)];
    assert.equal(finishButtons.length, 2, "both Skip and the closing button call onFinish");
    assert.doesNotMatch(source, /Recommended/);
    assert.doesNotMatch(source, /QuickWin/);
  });
});

describe("postWelcomeCompletion", () => {
  it("posts the chosen path to /api/welcome/complete and returns true on a 2xx response", async () => {
    const fetchFn = fetchStub(() =>
      Promise.resolve(new Response(JSON.stringify({ success: true }), { status: 200 })),
    );

    const saved = await postWelcomeCompletion("orientation", fetchFn);

    assert.equal(saved, true);
    assert.equal(fetchFn.calls.length, 1);
    assert.equal(fetchFn.calls[0].input, "/api/welcome/complete");
    assert.equal(fetchFn.calls[0].init?.method, "POST");
    assert.deepEqual(JSON.parse(String(fetchFn.calls[0].init?.body)), { path: "orientation" });
  });

  it("returns false (never throws) on a non-2xx response", async () => {
    const fetchFn = fetchStub(() =>
      Promise.resolve(new Response(JSON.stringify({ error: "nope" }), { status: 500 })),
    );

    assert.equal(await postWelcomeCompletion("orientation", fetchFn), false);
  });

  it("returns false (never throws) when fetch rejects outright", async () => {
    const fetchFn = fetchStub(() => Promise.reject(new Error("network down")));

    assert.equal(await postWelcomeCompletion("orientation", fetchFn), false);
  });
});
