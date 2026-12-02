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

interface RenderOptions {
  justSaved?: boolean;
  waiting?: boolean;
  /** The server clock for the saved notice's recency check; defaults to just after the fixtures' createdAt. */
  now?: number;
}

/** A minute after the fixtures' createdAt: the first save has just happened. */
const JUST_AFTER_FIXTURE = Date.parse("2026-09-01T12:01:00.000Z");

function render(goals: TestGoal[], actionLink = "/goals", options: RenderOptions = {}) {
  const steps = options.waiting
    ? STEPS.map((step) => (step.key === "goal" ? { ...step, waitingOnInstructor: true as const } : step))
    : STEPS;
  return renderToString(
    <GoalsPageView
      goals={goals.map((g) => ({ ...g, pathwayId: null, pathway: null }))}
      goalPlans={[]}
      justSaved={options.justSaved ?? false}
      now={options.now ?? JUST_AFTER_FIXTURE}
      nextStep={{
        currentStepKey: "goal",
        title: options.waiting ? "Your instructor will check your goal" : "Set and confirm your goals",
        description: "Set your long-term career direction.",
        whyItMatters: "A clear goal connects your work to a job.",
        actionLabel: "Set My Goals",
        actionLink,
        steps,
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

describe("The empty Goals page's words and help (FS8 review A3, A4, B1)", () => {
  const html = () => render([]);

  it("says how to start, with a visible hint tied to the field and no placeholder", () => {
    const page = html();
    assert.ok(page.includes("Start with the job you want. You can change it later."));
    const field = textFields(page)[0];
    assert.ok(!field.includes("placeholder="), `no placeholder: ${field}`);
    assert.match(field, /class="[^"]*\bfield\b/, "the shared .field style");
    assert.ok(!/focus:outline-none|focus:ring/.test(field), "the global focus ring applies");
    assert.match(field, /maxLength="500"/, "the route's limit");
    const hintId = field.match(/aria-describedby="([^"]+)"/)?.[1];
    assert.ok(hintId, "the hint is tied to the field");
    assert.match(page, new RegExp(`id="${hintId}"[^>]*>For example: welder, nurse aide, or truck driver\\.<`));
    assert.ok(!field.includes("aria-invalid"), "not invalid before any save");
  });

  it("keeps an empty alert line mounted for save errors", () => {
    assert.match(html(), /<p[^>]*role="alert"[^>]*><\/p>/);
  });

  it("offers Sage to a student who is not sure, as a quiet link that only fills the chat box", () => {
    const page = html();
    const link = page.match(/<a\b[^>]*href="\/chat\?prompt=[^"]*"[^>]*>/)?.[0] ?? "";
    assert.ok(link, "an Ask Sage link");
    assert.ok(!link.includes("primary-button"), "still one primary button");
    assert.ok(link.includes(encodeURIComponent("Help me figure out what job I want.")));
    assert.ok(page.includes("Not sure yet? Ask Sage"));
  });
});

describe("The board after the first save (FS8 review A5)", () => {
  it("says the goal was saved, in the student's words, and takes focus", () => {
    const page = render([goal("b1", "bhag", "welder")], "/learning", { justSaved: true });
    const notice = page.match(/<[a-z]+\b[^>]*role="status"[^>]*tabindex="-1"[^>]*>/)?.[0];
    assert.ok(notice, "a focusable status line");
    assert.ok(page.includes("Saved. “welder” is your Big Vision: the job you want most."));
    assert.ok(page.includes("Sage can help you plan the steps."));
    assert.ok(page.includes("Plan my steps with Sage"));
    assert.ok(!page.includes("Next, Sage"), "Next belongs to the next-step card below");
    assert.ok(page.indexOf("Saved. “welder”") < page.indexOf("Mountain Climb Progress"), "at the top");
  });

  it("escapes the student's words", () => {
    const page = render([goal("b1", "bhag", "<b>welder</b>")], "/learning", { justSaved: true });
    assert.ok(page.includes("Saved. “&lt;b&gt;welder&lt;/b&gt;” is your Big Vision"));
  });

  it("does not show on a visit without the saved flag", () => {
    const page = render([goal("b1", "bhag", "welder")], "/learning");
    assert.ok(!page.includes("is your Big Vision: the job you want most"));
  });

  // FS8 final pass, item 2: the database clock may run a little ahead of the app server.
  it("shows when the Big Vision's time is up to a minute ahead of the server's clock", () => {
    const page = render([goal("b1", "bhag", "welder")], "/learning", {
      justSaved: true,
      now: Date.parse("2026-09-01T11:59:01.000Z"),
    });
    assert.ok(page.includes("is your Big Vision: the job you want most"));
  });

  it("does not show when the Big Vision's time is more than a minute ahead", () => {
    const page = render([goal("b1", "bhag", "welder")], "/learning", {
      justSaved: true,
      now: Date.parse("2026-09-01T11:58:59.000Z"),
    });
    assert.ok(!page.includes("is your Big Vision: the job you want most"));
  });

  it("does not show for an old Big Vision, so a bookmarked saved address says nothing (FS8 round 3, item 1)", () => {
    const page = render([goal("b1", "bhag", "welder")], "/learning", {
      justSaved: true,
      now: Date.parse("2026-09-02T12:00:00.000Z"),
    });
    assert.ok(!page.includes("is your Big Vision: the job you want most"));
  });
});

describe("The next-step card when it is not a link (FS8 review B4)", () => {
  it("looks quiet, names the step's title, and says nothing is needed while waiting", () => {
    const page = render([goal("m1", "monthly", "Get my GED", { status: "proposed" })], "/goals#goal-roadmap", {
      waiting: true,
    });
    const card = page.match(/<div\b[^>]*data-testid="current-target-cta"[^>]*>/)?.[0] ?? "";
    assert.ok(card, "the card is a div here");
    assert.ok(!/\bborder\b|shadow|surface-section/.test(card), `quiet chrome: ${card}`);
    assert.ok(!page.includes("Your instructor will check your goal"), "waiting: the badge line says it once");
    const waitingAt = page.indexOf("You don&#x27;t need to do anything now.");
    assert.ok(waitingAt >= 0 && waitingAt < page.indexOf("My Goal Roadmap"), "said on the card, above the board");
  });
});

describe("The next-step card in place, not waiting (FS8 round 3, item 10)", () => {
  it("names the step's title", () => {
    const page = render([goal("b1", "bhag", "welder")], "/goals");
    assert.ok(page.includes("Set and confirm your goals"));
    assert.ok(!page.includes("You don&#x27;t need to do anything now."));
  });
});
