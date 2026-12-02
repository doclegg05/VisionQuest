import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToString } from "react-dom/server";
import { readFileSync } from "node:fs";
import GoalsPageClient from "./GoalsPageClient";
import { GOAL_RECEIPT_TEXT } from "@/components/chat/GoalReceipt";
import { WAITING_ON_INSTRUCTOR } from "@/lib/progression/goal-review";
import { PROPOSED_TOGGLE_HINT } from "./goal-locks";
import { buttonTags, goal, isDisabled, type TestGoal } from "./__tests__/fixtures";

function render(goals: TestGoal[]) {
  return renderToString(<GoalsPageClient initialGoals={goals} initialGoalPlans={[]} />);
}

function completeToggles(html: string) {
  return buttonTags(html).filter((tag) => tag.includes('aria-label="Mark complete"'));
}

describe("GoalsPageClient proposed-goal toggles (F23 client)", () => {
  it("disables weekly and task toggles under a Sage-proposed monthly goal and shows a hint", () => {
    const html = render([
      goal("m1", "monthly", "Get my GED", { status: "proposed" }),
      goal("w1", "weekly", "Study three nights", { parentId: "m1" }),
      goal("t1", "task", "Read chapter one", { parentId: "w1" }),
    ]);
    const toggles = completeToggles(html);
    assert.equal(toggles.length, 2, `expected a weekly and a task toggle, got ${toggles.length}`);
    for (const tag of toggles) {
      assert.ok(isDisabled(tag), `toggle should be disabled under a proposed goal: ${tag}`);
    }
    assert.ok(html.includes(PROPOSED_TOGGLE_HINT), "expected the plain-language hint next to the locked toggles");
  });

  it("keeps weekly and task toggles enabled under a confirmed monthly goal", () => {
    const html = render([
      goal("m1", "monthly", "Get my GED", { status: "confirmed" }),
      goal("w1", "weekly", "Study three nights", { parentId: "m1" }),
      goal("t1", "task", "Read chapter one", { parentId: "w1" }),
    ]);
    const toggles = completeToggles(html);
    assert.equal(toggles.length, 2);
    for (const tag of toggles) {
      assert.ok(!isDisabled(tag), `toggle should be enabled under a confirmed goal: ${tag}`);
    }
    assert.ok(!html.includes(PROPOSED_TOGGLE_HINT), "hint must not show when nothing is locked");
  });

  it("disables the toggle of a proposed weekly goal that has no monthly parent", () => {
    const html = render([goal("w1", "weekly", "Call the clinic", { status: "proposed" })]);
    const toggles = completeToggles(html);
    assert.equal(toggles.length, 1);
    assert.ok(isDisabled(toggles[0]), toggles[0]);
    assert.ok(html.includes(PROPOSED_TOGGLE_HINT));
  });
});

describe("GoalsPageClient while a goal waits on the instructor (FS1)", () => {
  it("says the instructor acts next on a proposed monthly goal", () => {
    const html = render([goal("m1", "monthly", "Get my GED", { status: "proposed" })]);
    // FS1 review finding 2: the chat receipt's words (FS4), not a third wording.
    assert.ok(html.includes(GOAL_RECEIPT_TEXT), `expected "${GOAL_RECEIPT_TEXT}"`);
    assert.ok(!html.includes("look it over"), "one verb for what the instructor does");
    assert.ok(!html.includes("ask your instructor to confirm it"), "the student is not told it is their move");
  });

  it("gives the goal list a stable anchor below the phone's fixed top bar", () => {
    const html = render([goal("m1", "monthly", "Get my GED", { status: "proposed" })]);
    const tag = html.match(/<[a-z]+[^>]*id="goal-roadmap"[^>]*>/)?.[0];
    assert.ok(tag, "the next-step card links to /goals#goal-roadmap");
    assert.ok(tag.includes("scroll-mt-28"), `the anchor clears the fixed top bar: ${tag}`);
    assert.ok(html.indexOf('id="goal-roadmap"') < html.indexOf("Get my GED"), "the anchor sits above the goal list");
  });

  it("gives the Big Vision block an anchor, and shows a proposed Big Vision's waiting status and text, not the define prompt", () => {
    const html = render([goal("b1", "bhag", "Become a certified welder", { status: "proposed" })]);
    const tag = html.match(/<[a-z]+[^>]*id="big-vision"[^>]*>/)?.[0];
    assert.ok(tag, "the next-step card links to /goals#big-vision");
    assert.ok(tag.includes("scroll-mt-28"), `the anchor clears the fixed top bar: ${tag}`);
    const anchorAt = html.indexOf('id="big-vision"');
    const statusAt = html.indexOf("Waiting on your instructor");
    const textAt = html.indexOf("Become a certified welder");
    assert.ok(anchorAt >= 0 && anchorAt < statusAt && statusAt < textAt, "anchor, then the status, then the goal");
    assert.ok(!html.includes("Define your Big Vision"), "no prompt to define a Big Vision the student already has");
  });

  it("uses the next-step card's words and clock for both waiting badges", () => {
    const html = render([
      goal("b1", "bhag", "Become a certified welder", { status: "proposed" }),
      goal("m1", "monthly", "Get my GED", { status: "proposed" }),
    ]);
    assert.ok(!html.includes("Waiting for instructor confirmation"));
    assert.ok(!html.includes("Awaiting instructor confirmation"));
    const badges = html.match(/<span[^>]*>(?:(?!<\/span>).)*?<svg(?:(?!<\/span>).)*?Waiting on your instructor<\/span>/g) ?? [];
    assert.equal(badges.length, 2, `two badges, each with a clock before the words: ${badges.join(" | ")}`);
  });
});

describe("GoalsPageClient's waiting words come from one place (FS1 review, finding 2)", () => {
  it("reads the badge words from WAITING_ON_INSTRUCTOR, never a copy", () => {
    const source = readFileSync(new URL("./GoalsPageClient.tsx", import.meta.url), "utf8");
    assert.ok(!source.includes(WAITING_ON_INSTRUCTOR), "the badge text is typed out in GoalsPageClient");
    assert.ok(!source.includes("Sage wrote this goal down"), "the callout keeps its own wording");
    assert.ok(source.includes("{WAITING_ON_INSTRUCTOR}"));
    assert.ok(source.includes("{GOAL_RECEIPT_TEXT}"));
  });
});
