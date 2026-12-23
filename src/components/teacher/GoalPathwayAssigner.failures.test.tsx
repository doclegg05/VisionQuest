import assert from "node:assert/strict";
import { afterEach, before, beforeEach, describe, it, mock } from "node:test";

import type { GoalData } from "./student-detail/types";
import {
  SERVER_ERROR,
  alertsIn,
  createHookTable,
  elementsIn,
  fire,
  retryIn,
  stubServer,
  type Answer,
} from "../hook-table.test-support";

/**
 * Suggestions that did not load had no way to try again. Worse, after a second
 * goal was opened and its suggestions failed, the first goal's were shown
 * under it, with a working Assign button.
 */

const table = createHookTable();
mock.module("react", { exports: table.react });

const LOAD_FAILED = "We could not load the pathway suggestions.";
const goal = (id: string): GoalData => ({
  id, level: "monthly", content: `Goal ${id}`, status: "active", parentId: null, pathwayId: null,
  createdAt: "2026-12-01T00:00:00.000Z", pathway: null,
});
const urlFor = (id: string) => `/api/teacher/students/student-1/goals/${id}/pathway-suggestions`;
const suggestionsFor = (id: string): Answer => ({
  status: 200,
  body: {
    goalId: id, currentPathwayId: null, allPathways: [],
    suggestions: [{ pathwayId: `path-${id}`, label: `Pathway for ${id}`, score: 0.9, reason: "Matches the goal" }],
  },
});

let GoalPathwayAssigner: typeof import("./GoalPathwayAssigner").default;

before(async () => {
  ({ default: GoalPathwayAssigner } = await import("./GoalPathwayAssigner"));
});

beforeEach(() => {
  table.reset();
  mock.method(console, "error", () => {});
});

afterEach(() => {
  mock.restoreAll();
});

const view = () => GoalPathwayAssigner({ studentId: "student-1", goals: [goal("a"), goal("b")], onGoalAction: async () => {} });

function serve(answers: Record<string, Answer>): void {
  mock.method(globalThis, "fetch", stubServer(({ url }) => answers[url] ?? { status: 404 }).fetch);
}

/** Presses Assign on a goal, then lets the effect that loads its suggestions run. */
async function openGoal(index: number): Promise<void> {
  const buttons = elementsIn(table.render(view)).filter(
    (el) => el.type === "button" && ["Assign", "Close"].includes(String(el.props.children)),
  );
  await fire(buttons[index], "onClick");
  await table.mount(view);
}

describe("GoalPathwayAssigner suggestions", () => {
  for (const answer of [SERVER_ERROR, "down"] as const) {
    it(`say they did not load (${answer === "down" ? "no answer" : "refused"})`, async () => {
      serve({ [urlFor("a")]: answer });
      await openGoal(0);
      assert.deepEqual(alertsIn(table.html(view)), [LOAD_FAILED]);
    });
  }

  it("Try Again loads them", async () => {
    const answers: Record<string, Answer> = { [urlFor("a")]: SERVER_ERROR };
    serve(answers);
    await openGoal(0);
    answers[urlFor("a")] = suggestionsFor("a");
    await fire(retryIn(table.render(view)), "onRetry");
    const html = table.html(view);
    assert.deepEqual(alertsIn(html), []);
    assert.match(html, /Pathway for a/);
  });

  it("one goal's suggestions never show under another goal", async () => {
    serve({ [urlFor("a")]: suggestionsFor("a"), [urlFor("b")]: SERVER_ERROR });
    await openGoal(0);
    assert.match(table.html(view), /Pathway for a/);
    await openGoal(1);
    const html = table.html(view);
    assert.doesNotMatch(html, /Pathway for a/);
    assert.deepEqual(alertsIn(html), [LOAD_FAILED]);
  });
});
