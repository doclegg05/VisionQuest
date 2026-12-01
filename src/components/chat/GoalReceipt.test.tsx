import { afterEach, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";

import { composite, contrastRatio, cssTokenValue, parseColor } from "@/lib/wcag-contrast";
import { INSTRUCTOR_GOAL_REVIEW } from "@/lib/progression/goal-review";

import { startGoalPolling } from "./goal-polling";
import { GoalReceipt, GOAL_RECEIPT_TEXT, receiptsFromGoals, withLiveReceipt } from "./GoalReceipt";

// FS4: a goal Sage writes down during a chat leaves a card in the conversation
// that stays, in plain words, instead of a toast that clears itself.

const RECEIPT = "Sage wrote down your goal. Your instructor will check it.";
const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

describe("the goal receipt card", () => {
  it("reads in plain words, built from FS1's one verb", () => {
    assert.equal(GOAL_RECEIPT_TEXT, RECEIPT);
    assert.ok(GOAL_RECEIPT_TEXT.includes(`${INSTRUCTOR_GOAL_REVIEW} it.`), "the verb comes from the shared constant");
    const html = renderToString(<GoalReceipt section="roadmap" />);
    assert.ok(html.includes(RECEIPT), html);
  });

  it("links See My Goal to the goal list, or to the Big Vision block for a Big Vision", () => {
    const roadmap = renderToString(<GoalReceipt section="roadmap" />);
    assert.match(roadmap, /<a[^>]*href="\/goals#goal-roadmap"[^>]*>.*See My Goal/);
    const vision = renderToString(<GoalReceipt section="bigVision" />);
    assert.match(vision, /<a[^>]*href="\/goals#big-vision"[^>]*>.*See My Goal/);
  });

  it("is a record, not the main action: an outlined link with a 44px target, nothing filled or pulsing", () => {
    const html = renderToString(<GoalReceipt section="roadmap" />);
    assert.doesNotMatch(html, /primary-button|animate-|<button/);
    const anchor = html.match(/<a[^>]*>/)?.[0] ?? "";
    assert.match(anchor, /min-h-\[48px\]/);
    assert.match(anchor, /bg-transparent/);
    assert.match(anchor, /border-\[var\(--ink-strong\)\]/);
  });

  it("speaks only through the conversation log, so a screen reader hears it once", () => {
    const html = renderToString(<GoalReceipt section="roadmap" />);
    assert.doesNotMatch(html, /role="(alert|status)"|aria-live/);
  });

  for (const theme of ["light", "dark"] as const) {
    it(`keeps its text and link border readable in ${theme}`, () => {
      const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
      const area = cssTokenValue(css, "--chat-area-bg", theme);
      const tint = cssTokenValue(css, "--chat-sage-mark-bg", theme);
      const ink = cssTokenValue(css, "--ink-strong", theme);
      assert.ok(area && tint && ink, "tokens are defined");
      assert.match(renderToString(<GoalReceipt section="roadmap" />), /bg-\[var\(--chat-sage-mark-bg\)\]/);
      // The card's tint over the chat background, so it reads as a card in both themes.
      const card = composite(parseColor(tint!), parseColor(area!));
      const text = contrastRatio(composite(parseColor(ink!), parseColor(card)), card);
      assert.ok(text >= 4.5, `${theme} text and link border: ${text.toFixed(2)}:1`);
      assert.ok(contrastRatio(card, area!) > 1, `${theme}: the card differs from the chat background`);
    });
  }
});

describe("receipts from the goal poll, live in the chat", () => {
  beforeEach(() => { mock.timers.enable({ apis: ["setTimeout"] }); });
  afterEach(() => { mock.restoreAll(); mock.timers.reset(); });

  it("shows the card after the goal event, and it is still there after the old toast timer", async () => {
    mock.method(globalThis, "fetch", async () =>
      Response.json({ goals: [{ id: "g1", level: "monthly", status: "proposed" }] }));
    let receipts = {};
    const cancel = startGoalPolling(0, (levels) => { receipts = withLiveReceipt(receipts, "msg-1", levels); });
    mock.timers.tick(3000);
    await flush();
    cancel();

    const rendered = () => renderToString(<>{receipts["msg-1" as keyof typeof receipts] && <GoalReceipt section={receipts["msg-1" as keyof typeof receipts]} />}</>);
    assert.ok(rendered().includes(RECEIPT), "the card follows the goal event");
    mock.timers.tick(60_000);
    await flush();
    assert.ok(rendered().includes(RECEIPT), "no timer takes the card away");
  });

  it("links a captured Big Vision to its block, and anything else to the goal list", () => {
    assert.deepEqual(withLiveReceipt({}, "a", ["bhag"]), { a: "bigVision" });
    assert.deepEqual(withLiveReceipt({}, "a", ["weekly"]), { a: "roadmap" });
    assert.deepEqual(withLiveReceipt({}, "a", []), { a: "roadmap" }, "an event that does not say links to the list");
  });

  it("lets a Big Vision win among the goals one reply wrote, in any order", () => {
    assert.deepEqual(withLiveReceipt({}, "a", ["bhag", "monthly"]), { a: "bigVision" });
    assert.deepEqual(withLiveReceipt({}, "a", ["monthly", "bhag"]), { a: "bigVision" });
    assert.deepEqual(withLiveReceipt({ a: "bigVision" }, "a", ["monthly"]), { a: "bigVision" });
  });

  it("gives the live card the same link a reload gives, for a reply that saved a Big Vision then a monthly goal", async () => {
    const saved = [
      { level: "bhag", status: "proposed", sourceMessageId: "m7" },
      { level: "monthly", status: "proposed", sourceMessageId: "m7" },
    ];
    mock.method(globalThis, "fetch", async () => Response.json({ goals: saved }));
    let live = {};
    const cancel = startGoalPolling(0, (levels) => { live = withLiveReceipt(live, "m7", levels); });
    mock.timers.tick(3000);
    await flush();
    cancel();
    assert.deepEqual(live, receiptsFromGoals(saved, ["m7"]));
    assert.deepEqual(live, { m7: "bigVision" });
  });
});

describe("receipts restored with a saved conversation", () => {
  const goals = [
    { level: "bhag", status: "proposed", sourceMessageId: "m2" },
    { level: "monthly", status: "proposed", sourceMessageId: "m2" },
    { level: "weekly", status: "proposed", sourceMessageId: "m4" },
    { level: "daily", status: "proposed", sourceMessageId: "elsewhere" },
    { level: "task", status: "confirmed", sourceMessageId: "m3" },
    { level: "monthly", status: "active", sourceMessageId: null },
  ];

  it("puts a card after each saved reply that wrote down a goal still waiting on the instructor", () => {
    assert.deepEqual(receiptsFromGoals(goals, ["m1", "m2", "m3", "m4"]), { m2: "bigVision", m4: "roadmap" });
  });

  it("ignores a goal list that is not an array", () => {
    assert.deepEqual(receiptsFromGoals(undefined, ["m1"]), {});
  });
});

describe("ChatWindow and the old toast", () => {
  const source = readFileSync(join(process.cwd(), "src/components/chat/ChatWindow.tsx"), "utf8");

  it("draws the receipt after its message and has no timer that clears it", () => {
    assert.match(source, /<GoalReceipt section=\{goalReceipts\[msg\.id\]\} \/>/);
    assert.doesNotMatch(source, /goalToast/);
  });

  it("feeds the goal poll into the receipt for the reply that was just shown", () => {
    assert.match(source, /startGoalPolling\(prevGoalCount, \(levels\) => noteGoalReceipt\(replyId, levels\)\)/);
  });
});

describe("one verb for the home page, the Goals page and the chat", () => {
  it("the next step reads the verb and links from the shared module, with no copy of its own", () => {
    const nextStep = readFileSync(join(process.cwd(), "src/lib/progression/student-next-step.ts"), "utf8");
    assert.match(nextStep, /from "\.\/goal-review"/);
    assert.doesNotMatch(nextStep, /"Your instructor will check"|"\/goals#/);
  });
});
