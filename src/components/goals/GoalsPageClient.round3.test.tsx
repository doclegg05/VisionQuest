import { afterEach, before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { isValidElement, type ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { goal, type TestGoal } from "./__tests__/fixtures";
import type { ReadinessBreakdown } from "@/lib/progression/readiness-score";

// FS8 round 3: wiring a reviewer could break with every other test still green.

const routerCalls: string[] = [];
mock.module("next/navigation", {
  exports: {
    useRouter: () => ({
      refresh: () => routerCalls.push("refresh"),
      replace: (href: string) => routerCalls.push(`replace:${href}`),
      push: (href: string) => routerCalls.push(`push:${href}`),
    }),
  },
});

let GoalsPageClient: typeof import("./GoalsPageClient").default;
let GoalsBoard: typeof import("./GoalsBoard").GoalsBoard;
let ProposedGoalNote: typeof import("./ProposedGoalNote").ProposedGoalNote;
let GoalBoardMessage: typeof import("./GoalBoardMessage").GoalBoardMessage;
let createGoalWithPlan: typeof import("./create-goal").createGoalWithPlan;
let saveFirstGoalAndOpenBoard: typeof import("./create-goal").saveFirstGoalAndOpenBoard;
let FIRST_GOAL_SAVED_PATH: string;
let withoutSavedFlag: typeof import("./saved-flag").withoutSavedFlag;
let MountainProgress: typeof import("@/components/ui/MountainProgress").default;

// Each block imports what it tests, so a missing module fails only its own block.
before(async () => {
  ({ default: GoalsPageClient } = await import("./GoalsPageClient"));
});

afterEach(() => {
  mock.restoreAll();
  routerCalls.length = 0;
});

function render(goals: TestGoal[]) {
  return renderToString(<GoalsPageClient initialGoals={goals} initialGoalPlans={[]} />);
}

const SAVED = { id: "g1", level: "monthly", content: "GED", status: "active", parentId: null, createdAt: "2026-12-01T12:00:00.000Z" };

describe("GoalsBoard hands the board a page refresh (item 3)", () => {
  before(async () => {
    ({ GoalsBoard } = await import("./GoalsBoard"));
  });

  it("passes a callback that refreshes the router once", () => {
    const element = GoalsBoard({ goals: [], goalPlans: [] }) as ReactElement<{ onRemovalCommitted?: () => void }>;
    assert.ok(isValidElement(element));
    assert.equal(typeof element.props.onRemovalCommitted, "function");
    element.props.onRemovalCommitted?.();
    assert.deepEqual(routerCalls, ["refresh"]);
  });
});

describe("ProposedGoalNote's Remove (items 3 and 7)", () => {
  before(async () => {
    ({ ProposedGoalNote } = await import("./ProposedGoalNote"));
  });

  function findButton(node: unknown): ReactElement<{ onClick?: () => void; "aria-label"?: string }> | null {
    if (!isValidElement(node)) return null;
    if (node.type === "button") return node as ReactElement<{ onClick?: () => void; "aria-label"?: string }>;
    const children = (node.props as { children?: unknown }).children;
    for (const child of Array.isArray(children) ? children : [children]) {
      const found = findButton(child);
      if (found) return found;
    }
    return null;
  }

  it("calls onRemove when tapped, and names the goal after the visible words", () => {
    let removed = 0;
    const button = findButton(ProposedGoalNote({ goalId: "m1", goalContent: "Get my GED", onRemove: () => void (removed += 1) }));
    assert.ok(button, "a Remove button");
    button.props.onClick?.();
    assert.equal(removed, 1);
    assert.equal(button.props["aria-label"], "Remove this goal: Get my GED");
  });

  it("gives two proposed goals two different names", () => {
    const html = render([
      goal("m1", "monthly", "Get my GED", { status: "proposed" }),
      goal("m2", "monthly", "Earn my forklift card", { status: "proposed" }),
    ]);
    const names = [...html.matchAll(/aria-label="(Remove this goal[^"]*)"/g)].map((m) => m[1]);
    assert.deepEqual(names, ["Remove this goal: Get my GED", "Remove this goal: Earn my forklift card"]);
  });
});

describe("The board's error line (item 2)", () => {
  before(async () => {
    ({ GoalBoardMessage } = await import("./GoalBoardMessage"));
  });

  it("shows an error in ink-strong with a warning icon, not the critical colours", () => {
    const html = renderToString(<GoalBoardMessage message={{ tone: "error", text: "We couldn't remove your goal." }} />);
    assert.match(html, /role="alert"/);
    assert.match(html, /<svg/);
    assert.match(html, /text-\[var\(--ink-strong\)\]/);
    assert.ok(!html.includes("urgency-critical"), html);
  });

  it("keeps the success look for a success", () => {
    const html = renderToString(<GoalBoardMessage message={{ tone: "success", text: "Goal added." }} />);
    assert.match(html, /role="status"/);
  });
});

describe("Adding a goal on the board (item 2)", () => {
  before(async () => {
    ({ createGoalWithPlan } = await import("./create-goal"));
  });

  it("reports a saved goal as saved when only the follow-up plan read fails", async () => {
    const calls: string[] = [];
    mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if (init?.method === "POST") return new Response(JSON.stringify({ goal: SAVED }), { status: 201 });
      return new Response("{}", { status: 500 });
    });
    const logged = mock.method(console, "error", () => {});
    const result = await createGoalWithPlan("monthly", "GED", null, async () => {
      const response = await fetch("/api/goals/g1/resources");
      if (!response.ok) throw new Error("Internal server error for GED");
    });
    assert.equal(result.goal.id, "g1");
    assert.equal(result.planLoaded, false);
    assert.deepEqual(calls, ["POST /api/goals", "GET /api/goals/g1/resources"]);
    // FS8 final pass, item 1: recorded, with the error's name only, never its text or the goal's.
    assert.equal(logged.mock.callCount(), 1);
    const args = logged.mock.calls[0].arguments.map(String);
    assert.deepEqual(args, ["Goal plan read failed after save:", "Error"]);
  });
});

describe("The empty page's save, then the board (items 1 and 3)", () => {
  before(async () => {
    ({ saveFirstGoalAndOpenBoard, FIRST_GOAL_SAVED_PATH } = await import("./create-goal"));
  });

  function stubCreate() {
    const calls: string[] = [];
    mock.method(globalThis, "fetch", async (url: string) => {
      calls.push(url);
      return new Response(JSON.stringify({ goal: { ...SAVED, level: "bhag" } }), { status: 201 });
    });
    return calls;
  }

  it("calls navigate once, with the saved address", async () => {
    stubCreate();
    const navigations: string[] = [];
    const result = await saveFirstGoalAndOpenBoard({
      raw: "welder",
      inFlight: { current: false },
      checkProgression: async () => {},
      navigate: (href) => void navigations.push(href),
    });
    assert.equal(result, "saved");
    assert.deepEqual(navigations, [FIRST_GOAL_SAVED_PATH]);
    assert.equal(FIRST_GOAL_SAVED_PATH, "/goals?saved=1");
  });

  it("still opens the board when the progression check fails after a good save, and records it", async () => {
    stubCreate();
    const logged = mock.method(console, "error", () => {});
    const navigations: string[] = [];
    await saveFirstGoalAndOpenBoard({
      raw: "welder",
      inFlight: { current: false },
      checkProgression: async () => {
        throw new TypeError("progression down for welder");
      },
      navigate: (href) => void navigations.push(href),
    });
    assert.deepEqual(navigations, [FIRST_GOAL_SAVED_PATH]);
    // FS8 final pass, item 1: recorded, with the error's name only.
    assert.equal(logged.mock.callCount(), 1);
    assert.deepEqual(logged.mock.calls[0].arguments.map(String), ["Progression check failed after first goal save:", "TypeError"]);
  });

  it("resets the save guard when the navigation itself throws", async () => {
    stubCreate();
    const inFlight = { current: false };
    await assert.rejects(
      saveFirstGoalAndOpenBoard({
        raw: "welder",
        inFlight,
        checkProgression: async () => {},
        navigate: () => {
          throw new Error("router gone");
        },
      }),
      /router gone/,
    );
    assert.equal(inFlight.current, false);
  });
});

describe("withoutSavedFlag (item 1)", () => {
  before(async () => {
    ({ withoutSavedFlag } = await import("./saved-flag"));
  });

  it("drops the saved flag and keeps the rest of the address", () => {
    assert.equal(withoutSavedFlag("/goals?saved=1"), "/goals");
    assert.equal(withoutSavedFlag("/goals?saved=1&x=2#goal-roadmap"), "/goals?x=2#goal-roadmap");
  });

  it("returns null when there is nothing to clear, so no history entry is touched", () => {
    assert.equal(withoutSavedFlag("/goals"), null);
    assert.equal(withoutSavedFlag("/goals?x=2"), null);
  });
});

describe("The board's words (items 5 and 6)", () => {
  it("says the instructor can see the steps marked done", () => {
    assert.ok(render([goal("b1", "bhag", "Welder")]).includes("Your instructor can see the steps you mark done."));
  });

  it("replaces the roadmap and the new-month card with one line when no goal is left", () => {
    const html = render([goal("b1", "bhag", "Welder", { status: "abandoned" })]);
    assert.ok(html.includes("You removed your goal. Tap Undo to bring it back, or close the message to start over."));
    assert.ok(!html.includes("My Goal Roadmap"));
    assert.ok(!html.includes("Focus on a New Month"));
  });

  it("keeps the roadmap and the new-month card while a goal is on the board", () => {
    const html = render([goal("m1", "monthly", "GED")]);
    assert.ok(html.includes("My Goal Roadmap"));
    assert.ok(html.includes("Focus on a New Month"));
    assert.ok(!html.includes("You removed your goal."));
  });
});

describe("The mountain's hidden heading sits under the page's h1 (item 8)", () => {
  before(async () => {
    ({ default: MountainProgress } = await import("@/components/ui/MountainProgress"));
  });

  it("is an h2", () => {
    const dim = (label: string) => ({ score: 0, max: 10, label });
    const breakdown: ReadinessBreakdown = {
      orientation: dim("Orientation"),
      goalPlanning: dim("Goal planning"),
      bhagAchieved: dim("Big Vision"),
      certifications: dim("Certifications"),
      portfolio: dim("Portfolio"),
      consistency: dim("Consistency"),
    };
    const html = renderToString(<MountainProgress readinessScore={10} readinessBreakdown={breakdown} level={1} />);
    assert.match(html, /<h2>Mountain Climb Progress<\/h2>/);
  });
});
