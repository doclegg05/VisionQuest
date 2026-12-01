import { afterEach, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";

import { composite, contrastRatio, cssTokenValue, parseColor } from "@/lib/wcag-contrast";
import { INSTRUCTOR_GOAL_REVIEW, WAITING_ON_INSTRUCTOR } from "@/lib/progression/goal-review";

import { startGoalChecks } from "./goal-polling";
import {
  GoalReceipt,
  GOAL_RECEIPT_TEXT,
  isNearBottom,
  loadGoalsForReceipts,
  receiptForMessage,
  receiptsFromGoals,
  showsGoalReceipts,
  type GoalReceiptEntry,
  type GoalReceipts,
} from "./GoalReceipt";

// FS4: a goal Sage writes down during a chat leaves a card under the reply that
// wrote it. One rule draws the card live and after a reload.

const RECEIPT = "Sage wrote down your goal. Your instructor will check it.";
/** WCAG 1.4.3 for normal-size text (the card is text-sm, the badge text-xs bold). */
const AA_NORMAL_TEXT = 4.5;
/** WCAG 1.4.11 for a control's boundary (the link's border). */
const AA_NON_TEXT = 3;
const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

const goal = (fields: Record<string, unknown>) => ({ level: "monthly", status: "proposed", content: "Get my CDL by June", ...fields });
const roadmapReceipt: GoalReceiptEntry = { section: "roadmap", content: "Get my CDL by June" };
const render = (receipt: GoalReceiptEntry | null) => renderToString(<GoalReceipt receipt={receipt} />);
const source = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("the goal receipt card", () => {
  it("reads in plain words, built from FS1's one verb", () => {
    assert.equal(GOAL_RECEIPT_TEXT, RECEIPT);
    assert.ok(GOAL_RECEIPT_TEXT.includes(`${INSTRUCTOR_GOAL_REVIEW} it.`), "the verb comes from the shared constant");
    assert.ok(render(roadmapReceipt).includes(RECEIPT));
  });

  it("shows the goal's own words in quotes, two lines at most", () => {
    const html = render(roadmapReceipt);
    assert.match(html, /<p class="[^"]*\bline-clamp-2\b[^"]*">“Get my CDL by June”<\/p>/);
  });

  it("renders the goal as text, never as HTML", () => {
    const html = render({ section: "roadmap", content: '<img src=x onerror="alert(1)">' });
    assert.doesNotMatch(html, /<img/);
    assert.match(html, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
  });

  it("says it is waiting on the instructor, with the home page's clock badge", () => {
    const html = render(roadmapReceipt);
    assert.equal(WAITING_ON_INSTRUCTOR, "Waiting on your instructor");
    const badge = html.match(/<span class="([^"]*)"><svg[^>]*>[\s\S]*?<\/svg>Waiting on your instructor<\/span>/);
    assert.ok(badge, html);
    const homeBadge = source("src/components/progression/PathToEmployment.tsx")
      .match(/data-testid="next-step-badge"\s+className="([^"]*border-\[var\(--border-strong\)\][^"]*)"/)?.[1];
    assert.equal(badge[1], homeBadge, "the same muted badge as the home page");
  });

  it("links See My Goal to the goal list, or to the Big Vision block, and names the goal in the link", () => {
    const anchor = render(roadmapReceipt).match(/<a [^>]*>[\s\S]*?<\/a>/)?.[0] ?? "";
    assert.match(anchor, /href="\/goals#goal-roadmap"/);
    assert.match(anchor, /aria-label="See my goal: Get my CDL by June"/);
    assert.match(anchor, /<span>See My Goal<\/span>/);
    assert.match(render({ section: "bigVision", content: "Own a trucking company" }), /<a[^>]*href="\/goals#big-vision"/);
  });

  it("is a record, not the main action: an outlined link with a 44px target, nothing filled or pulsing", () => {
    const html = render(roadmapReceipt);
    assert.doesNotMatch(html, /primary-button|animate-|<button/);
    const anchor = html.match(/<a[^>]*>/)?.[0] ?? "";
    assert.match(anchor, /min-h-\[48px\]/);
    assert.match(anchor, /bg-transparent/);
    assert.match(anchor, /border-\[var\(--ink-strong\)\]/);
  });

  it("speaks only through the conversation log, so a screen reader hears it once", () => {
    assert.doesNotMatch(render(roadmapReceipt), /role="(alert|status)"|aria-live/);
  });

  it("draws nothing without a receipt", () => {
    assert.equal(render(null), "");
  });

  for (const theme of ["light", "dark"] as const) {
    it(`meets AA in ${theme}: text, badge and link border on the tinted card`, () => {
      const css = source("src/app/globals.css");
      const token = (name: string) => {
        const value = cssTokenValue(css, name, theme);
        assert.ok(value, `${name} is defined in ${theme}`);
        return value;
      };
      assert.match(render(roadmapReceipt), /bg-\[var\(--chat-sage-mark-bg\)\]/);
      const area = token("--chat-area-bg");
      const card = composite(parseColor(token("--chat-sage-mark-bg")), parseColor(area));
      const ink = composite(parseColor(token("--ink-strong")), parseColor(card));
      const text = contrastRatio(ink, card);
      assert.ok(text >= AA_NORMAL_TEXT, `${theme} text ${text.toFixed(2)}:1`);
      assert.ok(text >= AA_NON_TEXT, `${theme} link border ${text.toFixed(2)}:1`);
      const badge = composite(parseColor(token("--surface-muted")), parseColor(card));
      const badgeText = contrastRatio(composite(parseColor(token("--ink-strong")), parseColor(badge)), badge);
      assert.ok(badgeText >= AA_NORMAL_TEXT, `${theme} badge ${badgeText.toFixed(2)}:1`);
      assert.ok(contrastRatio(card, area) > 1, `${theme}: the card differs from the chat background`);
    });
  }
});

describe("one rule for a reload and for every check after a reply", () => {
  it("draws a card for each reply a still-proposed goal names, with that goal's words", () => {
    const goals = [
      goal({ level: "weekly", sourceMessageId: "m4", content: "Apply to 3 jobs" }),
      goal({ level: "task", status: "confirmed", sourceMessageId: "m3" }),
      goal({ level: "daily", status: "abandoned", sourceMessageId: "m5" }),
      goal({ level: "monthly", status: "active", sourceMessageId: null }),
    ];
    assert.deepEqual(receiptsFromGoals(goals), { m4: { section: "roadmap", content: "Apply to 3 jobs" } });
  });

  it("leads with a Big Vision among the goals one reply wrote, in either order", () => {
    const vision = goal({ level: "bhag", sourceMessageId: "m2", content: "Run my own shop" });
    const monthly = goal({ level: "monthly", sourceMessageId: "m2", content: "Finish the welding course" });
    const expected = { m2: { section: "bigVision", content: "Run my own shop" } };
    assert.deepEqual(receiptsFromGoals([vision, monthly]), expected);
    assert.deepEqual(receiptsFromGoals([monthly, vision]), expected);
  });

  it("keeps the first goal a reply wrote when none is a Big Vision", () => {
    const goals = [goal({ sourceMessageId: "m2", content: "First" }), goal({ level: "weekly", sourceMessageId: "m2", content: "Second" })];
    assert.deepEqual(receiptsFromGoals(goals), { m2: { section: "roadmap", content: "First" } });
  });

  it("skips one bad item without losing the others", () => {
    const goals = [null, "x", 7, { status: "proposed" }, goal({ sourceMessageId: 9 }), goal({ content: 3, sourceMessageId: "m1" }),
      goal({ sourceMessageId: "m8", content: "  Keep this one  " })];
    assert.deepEqual(receiptsFromGoals(goals), { m8: { section: "roadmap", content: "Keep this one" } });
    assert.deepEqual(receiptsFromGoals(undefined), {});
  });

  it("puts a card only under Sage's reply in the conversation on screen", () => {
    const receipts: GoalReceipts = { m2: roadmapReceipt };
    assert.equal(receiptForMessage(receipts, { id: "m2", role: "assistant" }), roadmapReceipt);
    assert.equal(receiptForMessage(receipts, { id: "m2", role: "user" }), null);
    assert.equal(receiptForMessage(receipts, { id: "m9", role: "assistant" }), null, "a goal from another conversation draws nothing here");
  });

  it("is a student's: staff chat never reads goals for it", () => {
    assert.equal(showsGoalReceipts("student"), true);
    for (const role of ["teacher", "admin", "coordinator"]) assert.equal(showsGoalReceipts(role), false, role);
  });
});

describe("after a reply: the real checks, the one rule and the card, on a ticking clock", () => {
  beforeEach(() => { mock.timers.enable({ apis: ["setTimeout"] }); });
  afterEach(() => { mock.restoreAll(); mock.timers.reset(); });

  // What this proves: the check loop ChatWindow starts, fed through the same
  // callback ChatWindow passes (pinned below), yields the card, and nothing on
  // the clock changes it afterwards. What it does not: React keeping that
  // state between renders, which needs a DOM this repo does not install.
  it("shows the card after the goal lands, and it is still there long after the old toast's 4 seconds", async () => {
    let saved: unknown[] = [];
    const fetch = mock.method(globalThis, "fetch", async () => Response.json({ goals: saved }));
    let receipts: GoalReceipts = {};
    const updates = mock.fn((goals: readonly unknown[]) => { receipts = receiptsFromGoals(goals); });
    const cancel = startGoalChecks("reply-1", updates);

    mock.timers.tick(3000);
    await flush();
    assert.equal(render(receiptForMessage(receipts, { id: "reply-1", role: "assistant" })), "", "no card before the goal is written");

    saved = [goal({ sourceMessageId: "reply-1" })];
    mock.timers.tick(3000);
    await flush();
    const card = render(receiptForMessage(receipts, { id: "reply-1", role: "assistant" }));
    assert.ok(card.includes(RECEIPT), "the card follows the goal");

    mock.timers.tick(60_000);
    await flush();
    assert.equal(fetch.mock.callCount(), 2, "the checks stop once a goal names the reply");
    assert.equal(updates.mock.callCount(), 2);
    assert.equal(render(receiptForMessage(receipts, { id: "reply-1", role: "assistant" })), card, "nothing on the clock takes it away");
    cancel();
  });

  it("puts a late goal from an earlier reply under that reply, and drops a goal confirmed in the meantime", async () => {
    mock.method(globalThis, "fetch", async () => Response.json({ goals: [
      goal({ sourceMessageId: "reply-1", content: "Late goal" }),
      goal({ sourceMessageId: "reply-0", status: "confirmed" }),
      goal({ sourceMessageId: "reply-2", content: "New goal" }),
    ] }));
    let receipts: GoalReceipts = { "reply-0": roadmapReceipt };
    const cancel = startGoalChecks("reply-2", (goals) => { receipts = receiptsFromGoals(goals); });
    mock.timers.tick(3000);
    await flush();
    cancel();
    assert.deepEqual(Object.keys(receipts).sort(), ["reply-1", "reply-2"]);
    assert.equal(receipts["reply-1"]?.content, "Late goal");
  });
});

describe("loading a saved conversation", () => {
  afterEach(() => { mock.restoreAll(); });

  it("hands over the goals the chat reads beside the history", async () => {
    mock.method(globalThis, "fetch", async () => Response.json({ goals: [goal({ sourceMessageId: "m1" })] }));
    assert.deepEqual(receiptsFromGoals(await loadGoalsForReceipts()), { m1: roadmapReceipt });
  });

  it("gives no receipts and throws nothing when the goals cannot be read", async () => {
    const logged = mock.method(console, "error", () => undefined);
    mock.method(globalThis, "fetch", async () => new Response(null, { status: 500 }));
    assert.deepEqual(await loadGoalsForReceipts(), []);
    mock.method(globalThis, "fetch", async () => { throw new TypeError("offline"); });
    assert.deepEqual(await loadGoalsForReceipts(), []);
    assert.deepEqual(logged.mock.calls.map((call) => call.arguments), [["Failed to load goal receipts:", "TypeError"]]);
  });
});

describe("a card that lands while the student reads further up", () => {
  it("counts as at the bottom only within a small slack", () => {
    assert.equal(isNearBottom({ scrollHeight: 1000, scrollTop: 600, clientHeight: 400 }), true);
    assert.equal(isNearBottom({ scrollHeight: 1000, scrollTop: 560, clientHeight: 400 }), true);
    assert.equal(isNearBottom({ scrollHeight: 1000, scrollTop: 300, clientHeight: 400 }), false);
  });
});

describe("ChatWindow wiring", () => {
  const chat = source("src/components/chat/ChatWindow.tsx");

  it("draws the receipt the one rule gives each message, and has no timer that clears it", () => {
    assert.match(chat, /<GoalReceipt receipt=\{receiptForMessage\(goalReceipts, msg\)\} \/>/);
    assert.doesNotMatch(chat, /goalToast/);
  });

  it("sets receipts in two places only, both through the one rule", () => {
    const writes = chat.match(/setGoalReceipts\([^;]*/g) ?? [];
    assert.deepEqual(writes, [
      "setGoalReceipts(receiptsFromGoals(goals))",
      "setGoalReceipts(receiptsFromGoals(goals)))",
    ]);
  });

  it("checks after a reply by the reply's saved id, for students only", () => {
    assert.match(chat, /startGoalChecks\(replyId, \(goals\) => setGoalReceipts\(receiptsFromGoals\(goals\)\)\)/);
    assert.match(chat, /if \(!mountedRef\.current \|\| !replyId \|\| !showsGoalReceipts\(role\)\) return;/);
    assert.match(chat, /checkGoalsAfterReply\(result\.assistantMessageId\)/);
    assert.match(chat, /id: result\.assistantMessageId \?\? `msg-\$\{Date\.now\(\)\}`/);
  });

  it("reads the goals beside the history, gated the same way, and sets both in one render", () => {
    assert.match(chat, /showsGoalReceipts\(role\) \? loadGoalsForReceipts\(\) : Promise\.resolve\(\[\]\)/);
    const load = chat.slice(chat.indexOf("const loadConversationById"), chat.indexOf("setShowSidebar(false);\n  }, ["));
    assert.ok(load.indexOf("setMessages(") < load.indexOf("setGoalReceipts("), "receipts are set right after the messages");
    assert.doesNotMatch(load.slice(load.indexOf("setMessages("), load.indexOf("setGoalReceipts(")), /await /);
  });

  it("follows a new card down only when the student was already at the bottom", () => {
    assert.match(chat, /useScrollToNewReceipts\(logRef, goalReceipts, scrollToBottom\)/);
    assert.match(chat, /\}, \[messages, streamingContent, streamingEvents, scrollToBottom\]\);/);
  });
});

describe("one verb for the home page, the Goals page and the chat", () => {
  it("the next step reads the verb and links from the shared module, with no copy of its own", () => {
    const nextStep = source("src/lib/progression/student-next-step.ts");
    assert.match(nextStep, /from "\.\/goal-review"/);
    assert.doesNotMatch(nextStep, /"Your instructor will check"|"\/goals#/);
  });

  it("the home page reads the waiting words from the shared module", () => {
    const home = source("src/components/progression/PathToEmployment.tsx");
    assert.match(home, /WAITING_ON_INSTRUCTOR[^;]*from "@\/lib\/progression\/goal-review"/);
    assert.doesNotMatch(home, /"Waiting on your instructor"/);
  });
});
