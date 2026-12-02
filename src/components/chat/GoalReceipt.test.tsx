import { afterEach, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";

import { composite, contrastRatio, cssTokenValue, parseColor } from "@/lib/wcag-contrast";
import { PLAIN_LANGUAGE_IDEAL_GRADE, fleschKincaidGrade } from "@/lib/sage/readability";
import {
  INSTRUCTOR_CONFIRMED_GOAL,
  INSTRUCTOR_GOAL_REVIEW,
  WAITING_ON_INSTRUCTOR,
} from "@/lib/progression/goal-review";

import { startGoalChecks } from "./goal-polling";
import {
  GOALS_HEAD_START_MS,
  GoalReceipt,
  GOAL_RECEIPT_TEXT,
  createReceiptReadGuard,
  isNearBottom,
  loadGoalsForReceipts,
  nextReceipts,
  receiptForMessage,
  receiptsFromGoals,
  showsGoalReceipts,
  startReceiptRead,
  withGoalsHeadStart,
  type GoalReceiptEntry,
  type GoalReceipts,
} from "./GoalReceipt";

// FS4: a goal Sage writes down during a chat leaves a card under the reply that
// wrote it. One rule draws the card live and after a reload.

const RECEIPT = "Sage wrote down your goal. Your instructor will check it.";
const CONFIRMED = "Your instructor said yes to this goal.";
/** WCAG 1.4.3 for normal-size text (the card is text-sm, the badge text-xs bold). */
const AA_NORMAL_TEXT = 4.5;
/** WCAG 1.4.11 for a control's boundary (the link's border). */
const AA_NON_TEXT = 3;
const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

const goal = (fields: Record<string, unknown>) => ({ level: "monthly", status: "proposed", content: "Get my CDL by June", ...fields });
const waiting: GoalReceiptEntry = { kind: "waiting", section: "roadmap", content: "Get my CDL by June" };
const confirmed: GoalReceiptEntry = { kind: "confirmed", section: "roadmap", content: "Get my CDL by June" };
const render = (receipt: GoalReceiptEntry | null) => renderToString(<GoalReceipt receipt={receipt} />);
const source = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

/** A promise the test settles by hand. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

describe("the goal receipt card while the goal waits", () => {
  it("reads in plain words, built from FS1's one verb", () => {
    assert.equal(GOAL_RECEIPT_TEXT, RECEIPT);
    assert.ok(GOAL_RECEIPT_TEXT.includes(`${INSTRUCTOR_GOAL_REVIEW} it.`), "the verb comes from the shared constant");
    assert.ok(render(waiting).includes(RECEIPT));
  });

  it("shows the goal's own words in quotes, two lines at most", () => {
    assert.match(render(waiting), /<p id="[^"]+" class="[^"]*\bline-clamp-2\b[^"]*">“Get my CDL by June”<\/p>/);
  });

  it("renders the goal as text, never as HTML", () => {
    const html = render({ ...waiting, content: '<img src=x onerror="alert(1)">' });
    assert.doesNotMatch(html, /<img/);
    assert.match(html, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
  });

  it("says it is waiting on the instructor, with the home page's clock badge", () => {
    const html = render(waiting);
    assert.equal(WAITING_ON_INSTRUCTOR, "Waiting on your instructor");
    const badge = html.match(/<span class="([^"]*)"><svg[^>]*>[\s\S]*?<\/svg>Waiting on your instructor<\/span>/);
    assert.ok(badge, html);
    const homeBadge = source("src/components/progression/PathToEmployment.tsx")
      .match(/data-testid="next-step-badge"\s+className="([^"]*border-\[var\(--border-strong\)\][^"]*)"/)?.[1];
    assert.equal(badge[1], homeBadge, "the same muted badge as the home page");
  });

  it("names the link by its visible words and describes it with the quoted goal, so the goal is read once", () => {
    const html = render(waiting);
    const anchor = html.match(/<a [^>]*>[\s\S]*?<\/a>/)?.[0] ?? "";
    assert.match(anchor, /href="\/goals#goal-roadmap"/);
    assert.match(anchor, /<span>See My Goal<\/span>/);
    assert.doesNotMatch(anchor, /aria-label=/);
    const describedBy = anchor.match(/aria-describedby="([^"]+)"/)?.[1];
    assert.ok(describedBy, anchor);
    assert.match(html, new RegExp(`<p id="${describedBy}"[^>]*>“Get my CDL by June”</p>`));
    assert.match(render({ ...waiting, section: "bigVision" }), /<a[^>]*href="\/goals#big-vision"/);
  });

  it("gives each card its own description id", () => {
    const html = renderToString(<><GoalReceipt receipt={waiting} /><GoalReceipt receipt={confirmed} /></>);
    const ids = [...html.matchAll(/aria-describedby="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(ids.length, 2);
    assert.notEqual(ids[0], ids[1]);
  });

  it("is a record, not the main action: an outlined link with a 44px target, nothing filled or pulsing", () => {
    const html = render(waiting);
    assert.doesNotMatch(html, /primary-button|animate-|<button/);
    const anchor = html.match(/<a[^>]*>/)?.[0] ?? "";
    assert.match(anchor, /min-h-\[48px\]/);
    assert.match(anchor, /bg-transparent/);
    assert.match(anchor, /border-\[var\(--ink-strong\)\]/);
  });

  it("speaks only through the conversation log, so a screen reader hears it once", () => {
    assert.doesNotMatch(render(waiting), /role="(alert|status)"|aria-live/);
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
      assert.match(render(waiting), /bg-\[var\(--chat-sage-mark-bg\)\]/);
      const area = token("--chat-area-bg");
      const card = composite(parseColor(token("--chat-sage-mark-bg")), parseColor(area));
      const text = contrastRatio(composite(parseColor(token("--ink-strong")), parseColor(card)), card);
      assert.ok(text >= AA_NORMAL_TEXT, `${theme} text ${text.toFixed(2)}:1`);
      assert.ok(text >= AA_NON_TEXT, `${theme} link border ${text.toFixed(2)}:1`);
      const badge = composite(parseColor(token("--surface-muted")), parseColor(card));
      const badgeText = contrastRatio(composite(parseColor(token("--ink-strong")), parseColor(badge)), badge);
      assert.ok(badgeText >= AA_NORMAL_TEXT, `${theme} badge ${badgeText.toFixed(2)}:1`);
      assert.ok(contrastRatio(card, area) > 1, `${theme}: the card differs from the chat background`);
    });
  }
});

describe("the quieter card once the instructor has confirmed the goal", () => {
  it("says the instructor confirmed it, in plain words, with a check and no waiting badge", () => {
    assert.equal(INSTRUCTOR_CONFIRMED_GOAL, CONFIRMED);
    assert.ok(fleschKincaidGrade(CONFIRMED) <= PLAIN_LANGUAGE_IDEAL_GRADE, `grade ${fleschKincaidGrade(CONFIRMED).toFixed(1)}`);
    const html = render(confirmed);
    assert.ok(html.includes(CONFIRMED), html);
    assert.doesNotMatch(html, /Waiting on your instructor|Sage wrote down/);
    assert.match(html, /“Get my CDL by June”/);
    assert.match(html, /<span>See My Goal<\/span>/);
  });

  it("is quieter than the waiting card: no tint, the same place under the reply", () => {
    const html = render(confirmed);
    assert.doesNotMatch(html, /--chat-sage-mark-bg/);
    assert.match(html, /^<div class="ml-11 mt-3 /);
  });

  for (const theme of ["light", "dark"] as const) {
    it(`meets AA in ${theme} on the chat background`, () => {
      const css = source("src/app/globals.css");
      const area = cssTokenValue(css, "--chat-area-bg", theme)!;
      for (const ink of ["--ink-strong", "--ink-muted"]) {
        const value = cssTokenValue(css, ink, theme)!;
        const ratio = contrastRatio(composite(parseColor(value), parseColor(area)), area);
        assert.ok(ratio >= AA_NORMAL_TEXT, `${theme} ${ink} ${ratio.toFixed(2)}:1`);
      }
    });
  }
});

describe("one rule for a reload and for every check after a reply", () => {
  it("draws a waiting card for a proposed goal and a confirmed card for one in the plan; nothing for an abandoned one", () => {
    const goals = [
      goal({ level: "weekly", sourceMessageId: "m4", content: "Apply to 3 jobs" }),
      goal({ level: "task", status: "confirmed", confirmedAt: "2026-12-01T15:00:00.000Z", sourceMessageId: "m3", content: "Call the clinic" }),
      goal({ level: "daily", status: "abandoned", sourceMessageId: "m5" }),
      goal({ level: "monthly", status: "active", sourceMessageId: null }),
    ];
    assert.deepEqual(receiptsFromGoals(goals), {
      m4: { kind: "waiting", section: "roadmap", content: "Apply to 3 jobs" },
      m3: { kind: "confirmed", section: "roadmap", content: "Call the clinic" },
    });
  });

  it("shows the confirmed card for any status in the plan once an instructor confirmed the goal", () => {
    for (const status of ["active", "in_progress", "confirmed", "blocked", "completed"]) {
      assert.equal(receiptsFromGoals([goal({ status, confirmedAt: "2026-12-01T15:00:00.000Z", sourceMessageId: "m1" })]).m1?.kind, "confirmed", status);
    }
  });

  // FS4: "Your instructor said yes" must be true. confirmedAt is set only when
  // staff confirm a goal Sage wrote down (students are refused), so it is the test.
  it("shows no card for a goal the student dismissed and then revived, which no instructor confirmed", () => {
    assert.deepEqual(receiptsFromGoals([goal({ status: "active", confirmedAt: null, sourceMessageId: "m1" })]), {});
  });

  it("shows no card when staff moved the goal from proposed to active or blocked without confirming it (no confirmedAt)", () => {
    for (const status of ["active", "blocked"]) {
      assert.deepEqual(receiptsFromGoals([goal({ status, confirmedAt: null, confirmedBy: null, sourceMessageId: "m1" })]), {}, status);
    }
  });

  it("shows no card for an abandoned goal, even one an instructor had confirmed", () => {
    assert.deepEqual(receiptsFromGoals([goal({ status: "abandoned", confirmedAt: "2026-12-01T15:00:00.000Z", sourceMessageId: "m1" })]), {});
  });

  it("handles a row without confirmedAt, or with a value that is not a date string, without throwing", () => {
    const rows = [goal({ status: "confirmed", sourceMessageId: "m1" }), goal({ status: "confirmed", confirmedAt: 5, sourceMessageId: "m2" }),
      goal({ status: "confirmed", confirmedAt: "", sourceMessageId: "m3" })];
    assert.deepEqual(receiptsFromGoals(rows), {});
  });

  it("leads with a Big Vision among the goals one reply wrote, in either order", () => {
    const vision = goal({ level: "bhag", sourceMessageId: "m2", content: "Run my own shop" });
    const monthly = goal({ level: "monthly", sourceMessageId: "m2", content: "Finish the welding course" });
    const expected = { m2: { kind: "waiting", section: "bigVision", content: "Run my own shop" } };
    assert.deepEqual(receiptsFromGoals([vision, monthly]), expected);
    assert.deepEqual(receiptsFromGoals([monthly, vision]), expected);
  });

  it("keeps the first goal a reply wrote when none is a Big Vision", () => {
    const goals = [goal({ sourceMessageId: "m2", content: "First" }), goal({ level: "weekly", sourceMessageId: "m2", content: "Second" })];
    assert.deepEqual(receiptsFromGoals(goals), { m2: { kind: "waiting", section: "roadmap", content: "First" } });
  });

  it("skips one bad item without losing the others", () => {
    const goals = [null, "x", 7, { status: "proposed" }, goal({ sourceMessageId: 9 }), goal({ content: 3, sourceMessageId: "m1" }),
      goal({ sourceMessageId: "m8", content: "  Keep this one  " })];
    assert.deepEqual(receiptsFromGoals(goals), { m8: { kind: "waiting", section: "roadmap", content: "Keep this one" } });
    assert.deepEqual(receiptsFromGoals(undefined), {});
  });

  it("puts a card only under Sage's reply in the conversation on screen", () => {
    const receipts: GoalReceipts = { m2: waiting };
    assert.equal(receiptForMessage(receipts, { id: "m2", role: "assistant" }), waiting);
    assert.equal(receiptForMessage(receipts, { id: "m2", role: "user" }), null);
    assert.equal(receiptForMessage(receipts, { id: "m9", role: "assistant" }), null, "a goal from another conversation draws nothing here");
  });

  it("is a student's: staff chat never reads goals for it", () => {
    assert.equal(showsGoalReceipts("student"), true);
    for (const role of ["teacher", "admin", "coordinator"]) assert.equal(showsGoalReceipts(role), false, role);
  });
});

describe("a check that changes nothing changes nothing", () => {
  it("keeps the same receipts object when the goals read the same, so React skips the render", () => {
    const goals = [goal({ sourceMessageId: "m1" })];
    const before = nextReceipts(goals)({});
    assert.equal(nextReceipts([...goals.map((item) => ({ ...item }))])(before), before);
  });

  it("hands back new receipts when a goal goes from proposed to confirmed between two checks", () => {
    const first = nextReceipts([goal({ sourceMessageId: "m1" })])({});
    assert.equal(first.m1?.kind, "waiting");
    const second = nextReceipts([goal({ sourceMessageId: "m1", status: "confirmed", confirmedAt: "2026-12-01T15:00:00.000Z" })])(first);
    assert.notEqual(second, first);
    assert.equal(second.m1?.kind, "confirmed");
    assert.ok(render(second.m1 ?? null).includes(CONFIRMED));
  });

  it("drops the card when the goal is abandoned between two checks", () => {
    const first = nextReceipts([goal({ sourceMessageId: "m1" })])({});
    assert.deepEqual(nextReceipts([goal({ sourceMessageId: "m1", status: "abandoned" })])(first), {});
  });
});

describe("after a reply: the real checks, the one rule and the card, on a ticking clock", () => {
  beforeEach(() => { mock.timers.enable({ apis: ["setTimeout"] }); });
  afterEach(() => { mock.restoreAll(); mock.timers.reset(); });

  // What this proves: the check loop ChatWindow starts, fed through the same
  // updater ChatWindow passes (pinned below), yields the card, and nothing on
  // the clock changes it afterwards. What it does not: React keeping that
  // state between renders, which needs a DOM this repo does not install.
  it("shows the card after the goal lands, and it is still there long after the old toast's 4 seconds", async () => {
    let saved: unknown[] = [];
    const fetch = mock.method(globalThis, "fetch", async () => Response.json({ goals: saved }));
    let receipts: GoalReceipts = {};
    const updates = mock.fn((goals: readonly unknown[]) => { receipts = nextReceipts(goals)(receipts); });
    const cancel = startGoalChecks("reply-1", () => updates);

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

  it("puts a late goal from an earlier reply under that reply, and shows a goal confirmed in the meantime as confirmed", async () => {
    mock.method(globalThis, "fetch", async () => Response.json({ goals: [
      goal({ sourceMessageId: "reply-1", content: "Late goal" }),
      goal({ sourceMessageId: "reply-0", status: "confirmed", confirmedAt: "2026-12-01T15:00:00.000Z" }),
      goal({ sourceMessageId: "reply-2", content: "New goal" }),
    ] }));
    let receipts: GoalReceipts = { "reply-0": waiting };
    const cancel = startGoalChecks("reply-2", () => (goals) => { receipts = nextReceipts(goals)(receipts); });
    mock.timers.tick(3000);
    await flush();
    cancel();
    assert.deepEqual(Object.keys(receipts).sort(), ["reply-0", "reply-1", "reply-2"]);
    assert.equal(receipts["reply-0"]?.kind, "confirmed");
    assert.equal(receipts["reply-1"]?.content, "Late goal");
  });
});

describe("loading a saved conversation", () => {
  afterEach(() => { mock.restoreAll(); mock.timers.reset(); });

  it("hands over the goals the chat reads beside the history", async () => {
    mock.method(globalThis, "fetch", async () => Response.json({ goals: [goal({ sourceMessageId: "m1" })] }));
    assert.deepEqual(receiptsFromGoals(await loadGoalsForReceipts()), { m1: waiting });
  });

  it("gives no receipts and throws nothing when the goals cannot be read", async () => {
    const logged = mock.method(console, "error", () => undefined);
    mock.method(globalThis, "fetch", async () => new Response(null, { status: 500 }));
    assert.deepEqual(await loadGoalsForReceipts(), []);
    mock.method(globalThis, "fetch", async () => { throw new TypeError("offline"); });
    assert.deepEqual(await loadGoalsForReceipts(), []);
    assert.deepEqual(logged.mock.calls.map((call) => call.arguments), [["Failed to load goal receipts:", "TypeError"]]);
  });

  it("gives the goals a short head start, budgeted for one render", () => {
    assert.equal(GOALS_HEAD_START_MS, 300);
  });

  it("goals first: the history and the cards come back together", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    const history = deferred<string>();
    const late = mock.fn();
    const loading = withGoalsHeadStart(history.promise, Promise.resolve(["g"]), late);
    history.resolve("h");
    await flush();
    assert.deepEqual(await loading, { history: "h", late: false, goals: ["g"] });
    assert.equal(late.mock.callCount(), 0);
  });

  it("goals within the budget: the history waits for them and both come back together", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    const goals = deferred<unknown>();
    const late = mock.fn();
    let settled: Awaited<ReturnType<typeof withGoalsHeadStart<string>>> | null = null;
    void withGoalsHeadStart(Promise.resolve("h"), goals.promise, late).then((value) => { settled = value; });
    await flush();
    mock.timers.tick(GOALS_HEAD_START_MS - 100);
    goals.resolve(["g"]);
    await flush();
    assert.deepEqual(settled, { history: "h", late: false, goals: ["g"] });
    assert.equal(late.mock.callCount(), 0);
  });

  it("goals in time with no list still count as in time, so they are never lost to a late callback that will not run", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    const late = mock.fn();
    const loading = withGoalsHeadStart(Promise.resolve("h"), Promise.resolve(undefined), late);
    await flush();
    assert.deepEqual(await loading, { history: "h", late: false, goals: undefined });
    assert.equal(late.mock.callCount(), 0);
  });

  it("goals late: the history comes back at the budget, and the cards follow when the goals arrive", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    const goals = deferred<unknown>();
    const late = mock.fn();
    let settled: Awaited<ReturnType<typeof withGoalsHeadStart<string>>> | null = null;
    void withGoalsHeadStart(Promise.resolve("h"), goals.promise, late).then((value) => { settled = value; });
    await flush();
    mock.timers.tick(GOALS_HEAD_START_MS - 1);
    await flush();
    assert.equal(settled, null, "the history waits out the budget, no longer");
    mock.timers.tick(1);
    await flush();
    assert.deepEqual(settled, { history: "h", late: true });
    assert.equal(late.mock.callCount(), 0);
    goals.resolve(["g"]);
    await flush();
    assert.deepEqual(late.mock.calls.map((call) => call.arguments), [[["g"]]]);
  });
});

describe("a card that lands while the student reads further up", () => {
  it("counts as at the bottom only within a small slack", () => {
    assert.equal(isNearBottom({ scrollHeight: 1000, scrollTop: 600, clientHeight: 400 }), true);
    assert.equal(isNearBottom({ scrollHeight: 1000, scrollTop: 560, clientHeight: 400 }), true);
    assert.equal(isNearBottom({ scrollHeight: 1000, scrollTop: 300, clientHeight: 400 }), false);
  });
});

describe("the newest goals read wins", () => {
  /** A stand-in for React's state: holds the cards and applies updaters. */
  function cardState() {
    let cards: GoalReceipts = {};
    const set = mock.fn((update: (previous: GoalReceipts) => GoalReceipts) => { cards = update(cards); });
    return { set, cards: () => cards };
  }
  const older = [goal({ sourceMessageId: "m1", content: "Old words" })];
  const newer = [goal({ sourceMessageId: "m1", status: "confirmed", confirmedAt: "2026-12-01T15:00:00.000Z", content: "Old words" })];

  it("applies reads in the order they began", () => {
    const guard = createReceiptReadGuard();
    const state = cardState();
    const first = startReceiptRead(guard, state.set);
    first(older);
    const second = startReceiptRead(guard, state.set);
    second(newer);
    assert.equal(state.cards().m1?.kind, "confirmed");
  });

  it("a slow load read that resolves after a check changes nothing", () => {
    const guard = createReceiptReadGuard();
    const state = cardState();
    const loadRead = startReceiptRead(guard, state.set);
    const checkRead = startReceiptRead(guard, state.set);
    checkRead(newer);
    const after = state.cards();
    loadRead(older);
    assert.equal(state.cards(), after);
    assert.equal(state.set.mock.callCount(), 1);
  });

  it("a load read that resolves after the student switched conversations changes nothing", () => {
    const guard = createReceiptReadGuard();
    const state = cardState();
    const loadRead = startReceiptRead(guard, state.set);
    guard.changeView();
    loadRead(older);
    assert.deepEqual(state.cards(), {});
    assert.equal(state.set.mock.callCount(), 0);
  });

  it("the same read may land once, in time or late, through one applier", () => {
    const guard = createReceiptReadGuard();
    const state = cardState();
    const loadRead = startReceiptRead(guard, state.set);
    loadRead(older);
    assert.equal(state.cards().m1?.kind, "waiting");
  });
});

describe("ChatWindow wiring", () => {
  const chat = source("src/components/chat/ChatWindow.tsx");

  it("draws the receipt the one rule gives each message, and has no timer that clears it", () => {
    assert.match(chat, /<GoalReceipt receipt=\{receiptForMessage\(goalReceipts, msg\)\} \/>/);
    assert.doesNotMatch(chat, /goalToast/);
  });

  it("sets receipts only through a guarded read", () => {
    assert.deepEqual(chat.match(/setGoalReceipts\b[^;]*/g), ["setGoalReceipts] = useState<GoalReceipts>({})", "setGoalReceipts), [])"]);
    assert.match(chat, /startReceiptRead\(receiptGuardRef\.current, setGoalReceipts\)/);
  });

  it("checks after a reply by the id finishedTurn gives, for students only, each check its own read", () => {
    assert.match(chat, /startGoalChecks\(replyId, beginGoalsRead\)/);
    assert.match(chat, /if \(!mountedRef\.current \|\| !replyId \|\| !showsGoalReceipts\(role\)\) return;/);
    assert.match(chat, /checkGoalsAfterReply\(finished\.goalCheckFor\)/);
  });

  it("reads the goals beside the history, gated the same way, after marking the new view", () => {
    const load = chat.slice(chat.indexOf("const loadConversationById"), chat.indexOf("setShowSidebar(false);\n  }, ["));
    const order = ["receiptGuardRef.current.changeView()", "const applyGoals = beginGoalsRead()", "withGoalsHeadStart("];
    for (const step of order) assert.ok(load.includes(step), step);
    assert.ok(order.every((step, i) => i === 0 || load.indexOf(order[i - 1]!) < load.indexOf(step)), "in this order");
    assert.match(load, /showsGoalReceipts\(role\) \? loadGoalsForReceipts\(\) : Promise\.resolve\(\[\]\)/);
    assert.match(load, /if \(!loaded\.late\) applyGoals\(loaded\.goals\)/);
  });

  it("marks a new view when the student starts a new chat", () => {
    const start = chat.slice(chat.indexOf("const startNewChat"), chat.indexOf("const checkGoalsAfterReply"));
    assert.match(start, /receiptGuardRef\.current\.changeView\(\)/);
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
