import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { TOUR_STOPS } from "@/lib/tour-stops";
import { TOUR_AGAIN_RETURN } from "./tour-again";
import WelcomeFlow, {
  TOUR_COMPLETION_PATH,
  TOUR_DESTINATION,
  TourControls,
  TourHeader,
  TourStopPanel,
  createTourEnd,
  createTourFinisher,
  postWelcomeCompletion,
  tourReducer,
  type TourEndSource,
  type TourMode,
  type TourState,
  type TourStatus,
} from "./WelcomeFlow";

/**
 * The welcome tour (FS2). No DOM library is installed, so, as elsewhere in
 * this repo, the screen is rendered to a string and the behaviour lives in
 * pure functions (the reducer and the finisher) that are tested directly.
 * TourHeader and TourControls use no hooks, so they are also called as plain
 * functions and their real buttons' onClick handlers fired.
 */

function withAppRouter(node: ReactNode) {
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

interface PanelOptions {
  status?: TourStatus;
  mode?: TourMode;
  source?: TourEndSource | null;
}

function renderPanel(index: number, { status = "idle", mode = "first", source = null }: PanelOptions = {}): string {
  return renderToString(
    <TourStopPanel
      stops={TOUR_STOPS}
      index={index}
      status={status}
      source={source}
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
    text: (match[2] ?? "").replace(/<[^>]+>/g, "").trim(),
  }));
}

function buttonNamed(html: string, name: string) {
  return buttons(html).find((button) => button.text === name);
}

/** Every element in a React tree, depth first. */
function elements(node: ReactNode): ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const element = node as ReactElement<Record<string, unknown>>;
  return [element, ...elements(element.props.children as ReactNode)];
}

function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement(node)) return textOf((node.props as { children?: ReactNode }).children);
  return "";
}

/** The button in a hook-free component's output whose text is `label`. */
function buttonElement(tree: ReactNode, label: string) {
  const found = elements(tree).find((element) => element.type === "button" && textOf(element).trim() === label);
  assert.ok(found, `no button labelled "${label}"`);
  return found as ReactElement<{ onClick: () => void }>;
}

const LAST = TOUR_STOPS.length - 1;
const COUNT = TOUR_STOPS.length;

describe("the tour on screen", () => {
  it("opens on the first stop, orientation, with its count", () => {
    const html = renderToString(withAppRouter(<WelcomeFlow studentName="Ana" />));

    assert.ok(html.includes(TOUR_STOPS[0].heading), "the first stop's heading is shown");
    assert.ok(html.includes(`>Step 1 of ${COUNT}<`), "the visible count reads Step 1 of N");
    assert.ok(buttonNamed(html, "Next"), "Next is offered");
    assert.ok(buttonNamed(html, "Skip the tour"), "Skip the tour is offered");
    assert.equal(buttonNamed(html, "Back"), undefined, "there is nothing to go back to");
    assert.equal(buttonNamed(html, "Start orientation"), undefined);
  });

  it("says on every stop of a first run where to find the tour again", () => {
    for (let index = 0; index < COUNT; index += 1) {
      assert.ok(renderPanel(index).includes("You can see this tour again on the Help page."), `stop ${index + 1}`);
    }
  });

  it("leaves the Help line out of a replay, which the student just opened from Help", () => {
    for (let index = 0; index < COUNT; index += 1) {
      assert.ok(!renderPanel(index, { mode: "again" }).includes("on the Help page"), `stop ${index + 1}`);
    }
  });

  it("hides the visible count from screen readers, since the heading carries it", () => {
    assert.match(renderPanel(0), new RegExp(`<p aria-hidden="true"[^>]*>Step 1 of ${COUNT}</p>`));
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
      assert.ok(html.includes(`>Step ${index + 1} of ${COUNT}<`), `stop ${index + 1} count`);
      assert.equal(html.match(/<h1\b/g)?.length, 1, `stop ${index + 1} has one heading`);
    });
  });

  it("puts the step count inside the heading for screen readers, since focus moves there", () => {
    const html = renderPanel(2);
    const heading = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? "";
    assert.match(heading, /<span class="sr-only">Step 3 of 6: <\/span>/);
    assert.ok(heading.includes(TOUR_STOPS[2].heading));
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

  it("shows no alert while nothing has failed", () => {
    assert.doesNotMatch(renderPanel(0), /role="alert"/);
    assert.doesNotMatch(renderPanel(LAST), /role="alert"/);
  });

  it("gives every button a 44px touch target", () => {
    for (const index of [0, 1, LAST]) {
      for (const button of buttons(renderPanel(index))) {
        assert.match(button.attrs, /min-h-11/, `"${button.text}" on stop ${index + 1} is under 44px`);
      }
    }
  });

  it("uses no emoji", () => {
    for (let index = 0; index < COUNT; index += 1) {
      assert.doesNotMatch(renderPanel(index), /\p{Extended_Pictographic}/u);
    }
  });
});

describe("a failed save names the control that started it", () => {
  it("after Skip the tour, the alert says to tap Skip the tour again", () => {
    const html = renderPanel(1, { status: "failed", source: "leave" });
    assert.match(html, /role="alert"/);
    assert.ok(html.includes("That did not save. Check your internet, then tap &#x27;Skip the tour&#x27; again."));
    const skip = buttonNamed(html, "Skip the tour");
    assert.ok(skip, "Skip is offered again");
    assert.doesNotMatch(skip.attrs, /\sdisabled=""/);
    assert.doesNotMatch(skip.attrs, /aria-disabled="true"/);
  });

  it("after Start orientation, the alert says to tap Start orientation again", () => {
    const html = renderPanel(LAST, { status: "failed", source: "finish" });
    assert.ok(html.includes("That did not save. Check your internet, then tap &#x27;Start orientation&#x27; again."));
    const start = buttonNamed(html, "Start orientation");
    assert.ok(start, "the student can try again");
    assert.doesNotMatch(start.attrs, /\sdisabled=""/);
    assert.doesNotMatch(start.attrs, /aria-disabled="true"/);
  });
});

describe("while the save is in flight", () => {
  it("Skip the tour itself reads Saving... and keeps focus, and Next waits", () => {
    const html = renderPanel(0, { status: "saving", source: "leave" });
    const skip = buttonNamed(html, "Saving...");
    assert.ok(skip, "the control that started the save says so");
    // aria-disabled, not disabled: a disabled button drops keyboard focus to
    // the page body, so after a failure a keyboard user would start again
    // from the top.
    assert.match(skip.attrs, /aria-disabled="true"/);
    assert.doesNotMatch(skip.attrs, /\sdisabled=""/);
    assert.match(skip.attrs, /aria-busy="true"/);
    assert.match(buttonNamed(html, "Next")?.attrs ?? "", /\sdisabled=""/);
  });

  it("the closing button reads Saving... and keeps focus", () => {
    const html = renderPanel(LAST, { status: "saving", source: "finish" });
    const start = buttonNamed(html, "Saving...");
    assert.ok(start);
    assert.match(start.attrs, /aria-disabled="true"/);
    assert.doesNotMatch(start.attrs, /\sdisabled=""/);
    assert.match(start.attrs, /aria-busy="true"/);
  });

  it("a replay's ways out are never disabled, since a replay saves nothing", () => {
    for (const html of [renderPanel(0, { mode: "again" }), renderPanel(LAST, { mode: "again" })]) {
      for (const name of ["Close the tour", "Done"]) {
        const button = buttonNamed(html, name);
        if (!button) continue;
        assert.doesNotMatch(button.attrs, /\sdisabled=""|aria-disabled="true"/);
      }
    }
  });

  it("once saved, the control that started it reads Opening orientation...", () => {
    assert.ok(buttonNamed(renderPanel(LAST, { status: "saved", source: "finish" }), "Opening orientation..."));
    const fromSkip = renderPanel(1, { status: "saved", source: "leave" });
    assert.ok(buttonNamed(fromSkip, "Opening orientation..."));
    assert.equal(buttonNamed(fromSkip, "Saving..."), undefined);
  });

  it("keeps the main button at full colour, so Saving... stays readable", () => {
    for (const html of [renderPanel(LAST, { status: "saving", source: "finish" }), renderPanel(0)]) {
      for (const button of buttons(html).filter((b) => b.attrs.includes("primary-button"))) {
        assert.doesNotMatch(button.attrs, /opacity/, `"${button.text}" fades while busy`);
        assert.match(button.attrs, /cursor-wait/);
      }
    }
  });

  it("still fades Back while saving", () => {
    const back = buttonNamed(renderPanel(LAST, { status: "saving", source: "finish" }), "Back");
    assert.ok(back);
    assert.match(back.attrs, /\sdisabled=""/);
    assert.match(back.attrs, /disabled:opacity-60/);
  });
});

describe("one voice for the save", () => {
  it("has no live region: the focused control's own label says Saving... and Opening orientation...", () => {
    for (const status of ["idle", "saving", "saved", "failed"] as const) {
      for (const html of [renderPanel(0, { status, source: "leave" }), renderPanel(LAST, { status, source: "finish" })]) {
        assert.doesNotMatch(html, /aria-live=/, `a live region is rendered while ${status}`);
      }
    }
    assert.ok(buttonNamed(renderPanel(LAST, { status: "saved", source: "finish" }), "Opening orientation..."));
  });

  it("still reads a failure through the alert alone", () => {
    const html = renderPanel(LAST, { status: "failed", source: "finish" });
    assert.equal(html.match(/role="alert"/g)?.length, 1);
  });
});

describe("the progress bar and layout", () => {
  it("draws 8px segments in tokens that show on the card in both themes", () => {
    const html = renderPanel(2);
    const segments = [...html.matchAll(/<li class="([^"]*)"/g)].map((match) => match[1] ?? "");
    assert.equal(segments.length, COUNT);
    for (const segment of segments) assert.match(segment, /\bh-2\b/);
    const filled = segments.slice(0, 3);
    const empty = segments.slice(3);
    for (const segment of filled) {
      assert.match(segment, /bg-\[var\(--accent-strong\)\]/);
      assert.match(segment, /dark:bg-\[var\(--accent\)\]/);
    }
    for (const segment of empty) assert.match(segment, /bg-\[var\(--border\)\]/);
  });

  it("steps the heading down on phones and lets long words break", () => {
    const heading = renderPanel(0).match(/<h1\b[^>]*class="([^"]*)"/)?.[1] ?? "";
    assert.match(heading, /\btext-2xl\b/);
    assert.match(heading, /\bsm:text-3xl\b/);
    assert.match(heading, /\bbreak-words\b/);
    assert.doesNotMatch(heading, /outline-none/);
  });

  it("centres the tour in a tall box only from the sm breakpoint up", () => {
    const html = renderToString(withAppRouter(<WelcomeFlow studentName="Ana" />));
    const root = html.match(/^<div class="([^"]*)"/)?.[1] ?? "";
    assert.doesNotMatch(root, /(^|\s)min-h-\[80vh\]/);
    assert.match(root, /sm:min-h-\[80vh\]/);
  });

  it("holds the text block's height with a spacing-scale step on phones", () => {
    assert.match(renderPanel(0), /class="min-h-74 sm:min-h-0"/);
  });

  it("keeps Back beside the main button on a phone, and lets the main button wrap above it", () => {
    const html = renderPanel(1);
    const row = html.match(/<div class="([^"]*)"><button type="button"[^>]*>(?:(?!<\/button>)[\s\S])*Back/)?.[1] ?? "";
    assert.match(row, /\bflex-wrap-reverse\b/);
    assert.doesNotMatch(row, /flex-col/);
    assert.match(buttonNamed(html, "Back")?.attrs ?? "", /\bshrink-0\b/);
    // flex-auto, not flex-1: with a zero basis the button would never wrap off
    // Back's line; it would squeeze its own label instead.
    assert.match(buttonNamed(html, "Next")?.attrs ?? "", /\bflex-auto\b/);
    assert.doesNotMatch(buttonNamed(html, "Next")?.attrs ?? "", /\bflex-1\b/);
  });

  it("gives Back the main button's corner, not a pill", () => {
    const back = buttonNamed(renderPanel(1), "Back");
    assert.ok(back);
    assert.match(back.attrs, /rounded-\[var\(--radius-md\)\]/);
    assert.doesNotMatch(back.attrs, /rounded-full/);
  });
});

describe("the rendered buttons reach the finisher", () => {
  it("the closing button sends finish", () => {
    const calls: TourEndSource[] = [];
    const tree = TourControls({
      index: LAST,
      isLast: true,
      busy: false,
      finishLabel: "Start orientation",
      onNext: noop,
      onBack: noop,
      onFinish: (source) => calls.push(source),
    });
    buttonElement(tree, "Start orientation").props.onClick();
    assert.deepEqual(calls, ["finish"]);
  });

  it("the closing button ignores a tap while the save is in flight", () => {
    const calls: TourEndSource[] = [];
    const tree = TourControls({
      index: LAST,
      isLast: true,
      busy: true,
      finishLabel: "Saving...",
      onNext: noop,
      onBack: noop,
      onFinish: (source) => calls.push(source),
    });
    buttonElement(tree, "Saving...").props.onClick();
    assert.deepEqual(calls, []);
  });

  it("Skip the tour ignores a tap while the save is in flight", () => {
    const calls: TourEndSource[] = [];
    const tree = TourHeader({
      stops: TOUR_STOPS,
      index: 0,
      busy: true,
      leaveLabel: "Saving...",
      onFinish: (source) => calls.push(source),
    });
    buttonElement(tree, "Saving...").props.onClick();
    assert.deepEqual(calls, []);
  });

  it("TourStopPanel hands the same onFinish to the header and the controls", () => {
    const onFinish = (_source: TourEndSource) => {};
    const tree = TourStopPanel({
      stops: TOUR_STOPS,
      index: 1,
      status: "idle",
      onNext: noop,
      onBack: noop,
      onFinish,
    });
    const header = elements(tree).find((element) => element.type === TourHeader);
    const controls = elements(tree).find((element) => element.type === TourControls);
    assert.ok(header && controls);
    assert.equal(header.props.onFinish, onFinish);
    assert.equal(controls.props.onFinish, onFinish);
  });

  it("Skip the tour sends leave", () => {
    const calls: TourEndSource[] = [];
    const tree = TourHeader({
      stops: TOUR_STOPS,
      index: 0,
      busy: false,
      leaveLabel: "Skip the tour",
      onFinish: (source) => calls.push(source),
    });
    buttonElement(tree, "Skip the tour").props.onClick();
    assert.deepEqual(calls, ["leave"]);
  });

  it("Next and Back never finish the tour", () => {
    const calls: string[] = [];
    const tree = TourControls({
      index: 2,
      isLast: false,
      busy: false,
      finishLabel: "Start orientation",
      onNext: () => calls.push("next"),
      onBack: () => calls.push("back"),
      onFinish: () => calls.push("finish"),
    });
    buttonElement(tree, "Next").props.onClick();
    buttonElement(tree, "Back").props.onClick();
    assert.deepEqual(calls, ["next", "back"]);
  });
});

describe("the tour taken again from Help", () => {
  it("opens with Close the tour in place of Skip the tour", () => {
    const html = renderToString(withAppRouter(<WelcomeFlow studentName="Ana" tourAgain />));
    assert.ok(buttonNamed(html, "Close the tour"));
    assert.equal(buttonNamed(html, "Skip the tour"), undefined);
  });

  it("ends on one button, Done, and never says Start orientation", () => {
    const html = renderPanel(LAST, { mode: "again" });
    assert.ok(buttonNamed(html, "Done"));
    assert.equal(buttonNamed(html, "Start orientation"), undefined);
    assert.equal(buttonNamed(html, "Next"), undefined);
    assert.equal(buttonNamed(html, "Close the tour"), undefined);
  });

  it("still offers Next and Back on the stops between", () => {
    const html = renderPanel(2, { mode: "again" });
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
        onSaving: (source: TourEndSource) => events.push(`saving ${source}`),
        onSaved: () => events.push("saved"),
        onFailed: () => events.push("failed"),
      },
    };
  }

  it("on the first run, saves the completion once and goes to orientation", async () => {
    const r = recorder();
    const end = createTourEnd("first", r.deps);

    await end("finish");

    assert.equal(r.saves(), 1);
    assert.deepEqual(r.events, ["saving finish", "saved", `go ${TOUR_DESTINATION}`]);
  });

  it("on the first run, Skip saves too and says where it came from", async () => {
    const r = recorder();
    await createTourEnd("first", r.deps)("leave");
    assert.deepEqual(r.events, ["saving leave", "saved", `go ${TOUR_DESTINATION}`]);
  });

  it("on a replay, writes nothing and returns to Help", async () => {
    const r = recorder();
    const end = createTourEnd("again", r.deps);

    await end("finish");
    await end("leave");

    assert.equal(r.saves(), 0, "a replay writes no completion");
    assert.deepEqual(r.events, [`go ${TOUR_AGAIN_RETURN}`, `go ${TOUR_AGAIN_RETURN}`]);
  });

  it("sends a replay back to the Help page", () => {
    assert.equal(TOUR_AGAIN_RETURN, "/help");
  });
});

describe("tourReducer", () => {
  const start: TourState = { index: 0, status: "idle", source: null };
  const count = COUNT;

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

  it("remembers which control started the save, and does not move while saving", () => {
    const saving = tourReducer({ index: 2, status: "idle", source: null }, { type: "finish-start", source: "leave" }, count);
    assert.deepEqual(saving, { index: 2, status: "saving", source: "leave" });
    assert.deepEqual(tourReducer(saving, { type: "next" }, count), saving);
    assert.deepEqual(tourReducer(saving, { type: "back" }, count), saving);
  });

  it("a failed save keeps the student on the same stop", () => {
    const saving: TourState = { index: count - 1, status: "saving", source: "finish" };
    assert.deepEqual(tourReducer(saving, { type: "finish-failed" }, count), {
      index: count - 1,
      status: "failed",
      source: "finish",
    });
  });

  it("a saved tour stays put while the page changes", () => {
    const saving: TourState = { index: count - 1, status: "saving", source: "finish" };
    const saved = tourReducer(saving, { type: "finish-saved" }, count);
    assert.deepEqual(saved, { index: count - 1, status: "saved", source: "finish" });
    assert.deepEqual(tourReducer(saved, { type: "back" }, count), saved);
  });

  it("moving on after a failure clears the alert", () => {
    const failed: TourState = { index: 1, status: "failed", source: "leave" };
    assert.deepEqual(tourReducer(failed, { type: "back" }, count), { index: 0, status: "idle", source: null });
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
