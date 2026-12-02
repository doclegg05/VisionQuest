import { afterEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { renderToString } from "react-dom/server";
import GoalsPageClient, { commitGoalRemoval, showsBigVisionBlock } from "./GoalsPageClient";
import { PROPOSED_TOGGLE_HINT } from "./goal-locks";
import { GOAL_RECEIPT_TEXT } from "@/lib/progression/goal-review";
import { ariaLabelOf, buttonTags, goal, type TestGoal } from "./__tests__/fixtures";

function render(goals: TestGoal[]) {
  return renderToString(<GoalsPageClient initialGoals={goals} initialGoalPlans={[]} />);
}

const NOTHING_TO_DO = "You don&#x27;t need to do anything now.";

describe("When the Big Vision block shows (FS8 review A6, A7b)", () => {
  it("shows Define your Big Vision beside an active monthly goal with no Big Vision", () => {
    const html = render([goal("m1", "monthly", "Get my GED")]);
    assert.ok(html.includes("Define your Big Vision"));
  });

  it("hides the block while every goal waits on the instructor", () => {
    assert.equal(showsBigVisionBlock([goal("m1", "monthly", "Get my GED", { status: "proposed" })]), false);
  });

  it("hides the block once the last goal is removed, so the old prompt does not come back", () => {
    assert.equal(showsBigVisionBlock([]), false);
  });

  it("keeps the block for a Big Vision or any goal the student is working on", () => {
    assert.equal(showsBigVisionBlock([goal("b1", "bhag", "Welder", { status: "proposed" })]), true);
    assert.equal(showsBigVisionBlock([goal("m1", "monthly", "Get my GED")]), true);
  });
});

describe("commitGoalRemoval (FS8 review A6)", () => {
  afterEach(() => mock.restoreAll());

  it("sends the removal, then reports the saved goal and asks the page to reload its data", async () => {
    const order: string[] = [];
    mock.method(globalThis, "fetch", async () => {
      order.push("patch");
      return new Response(JSON.stringify({ goal: { ...goal("m1", "monthly", "x"), status: "abandoned" } }), { status: 200 });
    });
    await commitGoalRemoval("m1", {
      onRemoved: (updated) => order.push(`removed:${updated.status}`),
      onCommitted: async () => {
        order.push("committed");
      },
    });
    assert.deepEqual(order, ["patch", "removed:abandoned", "committed"]);
  });

  it("does not reload the page when the removal fails", async () => {
    mock.method(globalThis, "fetch", async () => new Response("{}", { status: 500 }));
    let committed = false;
    await assert.rejects(
      commitGoalRemoval("m1", { onRemoved: () => {}, onCommitted: () => void (committed = true) }),
    );
    assert.equal(committed, false);
  });
});

describe("A goal Sage wrote down (FS8 review B2, B3, B7)", () => {
  it("says what happens next on a proposed monthly goal and offers Remove once, as a quiet link", () => {
    const html = render([goal("m1", "monthly", "Get my GED", { status: "proposed" })]);
    assert.ok(html.includes(GOAL_RECEIPT_TEXT));
    assert.ok(html.includes(NOTHING_TO_DO));
    const labels = buttonTags(html).map(ariaLabelOf);
    assert.ok(!labels.includes("Remove Monthly"), `no trash icon: ${labels.join(", ")}`);
    const removes = buttonTags(html).filter((tag) => /Remove this goal/.test(tag) || /Remove/.test(ariaLabelOf(tag) ?? ""));
    assert.equal(removes.length, 1, `one Remove: ${removes.join(" | ")}`);
    assert.match(html, /Not the right goal\?/);
    assert.match(removes[0], /min-h-11/);
    assert.match(removes[0], /underline/);
    assert.ok(!/\bborder\b/.test(removes[0]), `not an outlined button: ${removes[0]}`);
  });

  it("gives a proposed Big Vision the same note and one Remove", () => {
    const html = render([goal("b1", "bhag", "Become a welder", { status: "proposed" })]);
    assert.ok(html.includes(GOAL_RECEIPT_TEXT));
    assert.ok(html.includes(NOTHING_TO_DO));
    const labels = buttonTags(html).map(ariaLabelOf);
    assert.ok(!labels.includes("Remove Big Vision"), `no trash icon: ${labels.join(", ")}`);
    assert.match(html, /Remove this goal/);
  });

  it("keeps the trash icon on goals the student wrote", () => {
    const labels = buttonTags(render([goal("b1", "bhag", "Welder"), goal("m1", "monthly", "GED")])).map(ariaLabelOf);
    assert.ok(labels.includes("Remove Big Vision"));
    assert.ok(labels.includes("Remove Monthly"));
  });

  it("labels Sage's goal From Sage in normal case, in a row that wraps", () => {
    const html = render([goal("m1", "monthly", "Get my GED", { status: "proposed" })]);
    assert.ok(html.includes(">From Sage<"));
    assert.ok(!html.includes("SAGE SUGGESTION"));
    const row = html.match(/<div class="([^"]*)"><span[^>]*>Monthly Plan<\/span>/)?.[1] ?? "";
    assert.match(row, /flex-wrap/, `badge row: ${row}`);
  });
});

describe("The board's words (FS8 review B5, B6)", () => {
  it("says only that the instructor can see the steps the student marks done", () => {
    const html = render([goal("b1", "bhag", "Welder")]);
    assert.ok(html.includes("Your instructor can see the steps you mark done."));
    assert.ok(!html.includes("Build your goals here"));
    assert.ok(!html.includes("match your dashboard"));
  });

  it("uses check, not confirm, for the locked steps hint", () => {
    assert.equal(PROPOSED_TOGGLE_HINT, "You can mark these steps done after your instructor checks this goal.");
  });
});
