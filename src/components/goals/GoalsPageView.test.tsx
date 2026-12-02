import { before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { renderToString } from "react-dom/server";
import type { PathStep } from "@/lib/progression/student-next-step";
import type { ReadinessBreakdown } from "@/lib/progression/readiness-score";
import MountainProgress from "@/components/ui/MountainProgress";
import { goal, type TestGoal } from "./__tests__/fixtures";

// The empty state saves through the router; a render needs only a stand-in.
mock.module("next/navigation", {
  exports: { useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }) },
});

let GoalsPageView: typeof import("./GoalsPageView").GoalsPageView;
before(async () => {
  ({ GoalsPageView } = await import("./GoalsPageView"));
});

const STEPS: PathStep[] = [
  { key: "orientation", label: "Orientation", status: "complete", description: "Finish program basics" },
  { key: "discover", label: "Discover", status: "complete", description: "Explore career paths" },
  { key: "goal", label: "Goal", status: "active", description: "Set career focus" },
  { key: "learn", label: "Learn", status: "locked", description: "Build skills" },
];

const dim = (label: string) => ({ score: 0, max: 10, label });
const BREAKDOWN: ReadinessBreakdown = {
  orientation: dim("Orientation"),
  goalPlanning: dim("Goal planning"),
  bhagAchieved: dim("Big Vision"),
  certifications: dim("Certifications"),
  portfolio: dim("Portfolio"),
  consistency: dim("Consistency"),
};

function render(goals: TestGoal[], actionLink = "/goals") {
  return renderToString(
    <GoalsPageView
      goals={goals.map((g) => ({ ...g, pathwayId: null, pathway: null }))}
      goalPlans={[]}
      nextStep={{
        currentStepKey: "goal",
        title: "Set and confirm your goals",
        description: "Set your long-term career direction.",
        whyItMatters: "A clear goal connects your work to a job.",
        actionLabel: "Set My Goals",
        actionLink,
        steps: STEPS,
      }}
      mountain={<MountainProgress readinessScore={10} readinessBreakdown={BREAKDOWN} level={1} />}
    />,
  );
}

const textFields = (html: string) =>
  (html.match(/<input\b[^>]*>/g) ?? []).filter((tag) => !/type="(?!text")[a-z]+"/.test(tag));
const primaryButtons = (html: string) =>
  (html.match(/<(?:button|a)\b[^>]*class="[^"]*\bprimary-button\b[^"]*"[^>]*>/g) ?? []);

describe("Goals page with no goals yet (FS8)", () => {
  let html = "";
  before(() => {
    html = render([]);
  });

  it("shows one labelled text field and one primary button, Save my goal", () => {
    const fields = textFields(html);
    assert.equal(fields.length, 1, `one text field: ${fields.join(" | ")}`);
    const id = fields[0].match(/id="([^"]+)"/)?.[1];
    assert.ok(id, "the field has an id for its label");
    assert.match(html, new RegExp(`<label[^>]*for="${id}"[^>]*>What job do you want most\\?</label>`));
    const buttons = primaryButtons(html);
    assert.equal(buttons.length, 1, `one primary button: ${buttons.join(" | ")}`);
    assert.match(html, /<button[^>]*primary-button[^>]*>Save my goal<\/button>/);
  });

  it("shows no mountain, roadmap, ladder, levels or points", () => {
    for (const word of ["Mountain Climb Progress", "Roadmap", "ladder", "Big Vision", "points", "pts", "Level"]) {
      assert.ok(!html.includes(word), `the empty page shows "${word}"`);
    }
  });

  it("counts a removed goal as no goal", () => {
    const removed = render([goal("b1", "bhag", "Become a welder", { status: "abandoned" })]);
    assert.ok(removed.includes("Save my goal"));
    assert.ok(!removed.includes("Mountain Climb Progress"));
  });
});

describe("Goals page once a goal exists (FS8)", () => {
  it("shows the mountain and the roadmap", () => {
    const html = render([goal("b1", "bhag", "Become a certified welder")]);
    assert.ok(html.includes("Mountain Climb Progress"), "the mountain is back");
    assert.ok(html.includes("My Goal Roadmap"), "the roadmap is back");
    assert.ok(!html.includes("Save my goal"), "the first-goal form is gone");
  });
});

describe("Goals page when the only goal is one Sage wrote down (FS1 review, finding 1)", () => {
  it("does not invite the student to start a goal they already have", () => {
    const html = render([goal("m1", "monthly", "Get my GED", { status: "proposed" })], "/goals#goal-roadmap");
    assert.ok(html.includes("Get my GED"));
    assert.ok(!html.includes("Define your Big Vision"), "no + Define your Big Vision above the goal");
    assert.ok(!html.includes("Build your goal ladder here"), "no ladder invitation above the goal");
  });
});

describe("The next-step card on the Goals page (FS1 review, finding 3)", () => {
  it("does not link to the page it sits on", () => {
    for (const link of ["/goals", "/goals#goal-roadmap", "/goals#big-vision"]) {
      const html = render([goal("m1", "monthly", "Get my GED", { status: "proposed" })], link);
      assert.ok(html.includes('data-testid="current-target-cta"'), "the card still shows");
      assert.ok(!/<a\b[^>]*href="\/goals/.test(html), `a link to ${link} on /goals`);
    }
  });

  it("still links when the next step is on another page", () => {
    const html = render([goal("b1", "bhag", "Become a certified welder")], "/learning");
    const card = html.match(/<a\b[^>]*data-testid="current-target-cta"[^>]*>/)?.[0] ?? "";
    assert.ok(card.includes('href="/learning"'), `the card links on: ${card}`);
  });
});
