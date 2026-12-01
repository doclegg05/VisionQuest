import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToString } from "react-dom/server";
import type { PathStep } from "@/lib/progression/student-next-step";
import {
  PathToEmployment,
  stepStatusPhrase,
  type PathToEmploymentProps,
} from "./PathToEmployment";

/**
 * The strip's two jobs, per the 2026-08-20 UX review of the mobile student
 * pages: (1) at phone widths the eight-circle row must collapse to a
 * one-step summary instead of wrapping into rows of locked circles, and
 * (2) step state must be real text (visually hidden), never title-attribute
 * tooltips that touch and keyboard users can't reach.
 */

function count(html: string, needle: string): number {
  return html.split(needle).length - 1;
}

function buildSteps(): PathStep[] {
  return [
    { key: "orientation", label: "Orientation", status: "complete", description: "Finish program basics" },
    { key: "discover", label: "Discover", status: "active", description: "Explore career paths" },
    { key: "goal", label: "Goal", status: "locked", description: "Set career focus" },
    { key: "learn", label: "Learn", status: "locked", description: "Build skills" },
    { key: "prove", label: "Prove", status: "locked", description: "Collect proof" },
    { key: "prepare", label: "Prepare", status: "locked", description: "Ready your resume" },
    { key: "apply", label: "Apply", status: "locked", description: "Track opportunities" },
    { key: "followUp", label: "Follow Up", status: "locked", description: "Handle next steps" },
  ];
}

function baseProps(): PathToEmploymentProps {
  return {
    currentStepKey: "discover",
    title: "Talk to Sage about your career interests",
    description: "Chat with Sage to explore your strengths, interests, and matching career paths.",
    whyItMatters: "Knowing your target career field helps you focus your study on jobs that fit you.",
    actionLabel: "Chat with Sage",
    actionLink: "/chat",
    steps: buildSteps(),
  };
}

function blockedProps(): PathToEmploymentProps {
  const steps = buildSteps().map((step) =>
    step.key === "followUp" ? { ...step, status: "blocked" as const } : { ...step, status: "complete" as const },
  );
  return {
    ...baseProps(),
    currentStepKey: "followUp",
    actionLabel: "View Advising",
    actionLink: "/appointments",
    steps,
  };
}

describe("stepStatusPhrase", () => {
  it("names the current step once, in plain words, whatever its raw status", () => {
    const step = buildSteps()[1];
    assert.equal(stepStatusPhrase(step, true), "This is your next step.");
  });

  it("maps every status to a plain phrase — no raw enum ever reaches a screen reader", () => {
    const [complete, , locked] = buildSteps();
    assert.equal(stepStatusPhrase(complete, false), "Done.");
    assert.equal(stepStatusPhrase(locked, false), "Locked. Finish the earlier steps first.");
    assert.equal(stepStatusPhrase({ ...locked, status: "available" }, false), "Ready to start.");
    assert.equal(stepStatusPhrase({ ...locked, status: "blocked" }, false), "Needs attention.");
  });
});

describe("PathToEmployment — full variant", () => {
  it("renders the Do-this-next card with exactly one CTA and no old badge copy", () => {
    const html = renderToString(<PathToEmployment {...baseProps()} />);

    assert.equal(count(html, 'data-testid="current-target-cta"'), 1);
    assert.equal(count(html, "Do this next"), 1);
    assert.ok(!html.includes("Current Target"), "the uppercase jargon badge must be gone");
  });

  it("carries no title-attribute tooltips — step descriptions are real (hidden) text", () => {
    const html = renderToString(<PathToEmployment {...baseProps()} />);

    assert.ok(!/ title="/.test(html), "title attributes are invisible to touch and keyboard users");
    assert.ok(html.includes("Explore career paths"), "the description text must still be present");
  });

  it("describes each step's state in plain words for screen readers", () => {
    const html = renderToString(<PathToEmployment {...baseProps()} />);

    assert.ok(html.includes("This is your next step."));
    assert.ok(html.includes("Done."));
    assert.ok(html.includes("Locked. Finish the earlier steps first."));
    assert.ok(!html.includes("(locked)"), "raw status enums must not be announced");
    assert.ok(!html.includes("(active)"));
  });

  it("collapses to a one-step summary on mobile and keeps the full strip from md: up", () => {
    const html = renderToString(<PathToEmployment {...baseProps()} />);

    assert.ok(html.includes("Step 2 of 8"), "the summary names the student's place on the path");

    const summaryTag = html.match(/<div[^>]*data-testid="journey-step-summary"[^>]*>/)?.[0];
    assert.ok(summaryTag, "mobile summary block must exist");
    assert.ok(summaryTag.includes("md:hidden"), "the summary is mobile-only");

    const stripTag = html.match(/<ol[^>]*>/)?.[0];
    assert.ok(stripTag, "the full strip must exist");
    assert.ok(stripTag.includes('data-testid="journey-steps"'));
    assert.ok(stripTag.includes("hidden") && stripTag.includes("md:flex"), "the strip is desktop-only");
    assert.ok(!html.includes("min-w-[120px]"), "the per-step min width caused the 4-row wrap at 375px");
  });

  it("shows the Needs-attention chip when the current step is blocked", () => {
    const html = renderToString(<PathToEmployment {...blockedProps()} />);

    assert.ok(html.includes("Needs attention"));
  });
});

describe("PathToEmployment — compact variant", () => {
  it("renders one link naming the next step, not the full card", () => {
    const html = renderToString(<PathToEmployment {...baseProps()} variant="compact" />);

    assert.equal(count(html, 'data-testid="current-target-cta"'), 1);
    assert.ok(html.includes("Next:"));
    assert.ok(html.includes("Discover"));
    assert.ok(html.includes("Step 2 of 8"));
    assert.match(html, /href="\/chat"/);
  });

  it("keeps the page light: no badge, no why-it-matters, no tooltips", () => {
    const props = baseProps();
    const html = renderToString(<PathToEmployment {...props} variant="compact" />);

    assert.ok(!html.includes("Do this next"));
    assert.ok(!html.includes(props.whyItMatters));
    assert.ok(!/ title="/.test(html));
  });

  it("flags a blocked step so the one-liner never hides a problem", () => {
    const html = renderToString(<PathToEmployment {...blockedProps()} variant="compact" />);

    assert.ok(html.includes("Needs attention."));
    assert.match(html, /href="\/appointments"/);
  });
});

/** The Goal step after Sage wrote a goal down: the student waits on the instructor. */
function waitingProps(): PathToEmploymentProps {
  const steps = buildSteps().map((step): PathStep => {
    if (step.key === "orientation" || step.key === "discover") return { ...step, status: "complete" };
    if (step.key === "goal") {
      return { ...step, status: "active", description: "Your instructor will check your goal", waitingOnInstructor: true };
    }
    return step;
  });
  return {
    currentStepKey: "goal",
    title: "Your instructor will check your goal",
    description: "Sage wrote down your goal. Your instructor will look at it and talk with you about it. You don't need to do anything else now.",
    whyItMatters: "Your instructor helps make sure your goal fits the job you want.",
    actionLabel: "See My Goal",
    actionLink: "/goals#goal-roadmap",
    steps,
    waitingOnInstructor: true,
  };
}

/** The opening tag of the element carrying `testId`. */
function tagWithTestId(html: string, testId: string): string {
  const tag = html.match(new RegExp(`<[a-z]+[^>]*data-testid="${testId}"[^>]*>`))?.[0];
  assert.ok(tag, `no element with data-testid="${testId}"`);
  return tag;
}

describe("PathToEmployment — waiting on the instructor", () => {
  it("reads the current step as waiting, not as a step to do", () => {
    const step = waitingProps().steps[2];
    assert.equal(stepStatusPhrase(step, true), "Waiting on your instructor. You don't need to do anything now.");
    // The phrase follows the step's flag, not the step key.
    assert.equal(stepStatusPhrase({ ...step, waitingOnInstructor: undefined }, true), "This is your next step.");
  });

  it("shows a muted Waiting badge in place of Do this next", () => {
    const html = renderToString(<PathToEmployment {...waitingProps()} />);

    assert.equal(count(html, "Do this next"), 0);
    assert.equal(count(html, "Waiting on your instructor"), 2, "the badge and the step's hidden status");
    const badge = tagWithTestId(html, "next-step-badge");
    assert.ok(badge.includes("bg-[var(--surface-muted)]"), `the badge sits on the muted surface: ${badge}`);
    assert.ok(!badge.includes("badge-info"), "the badge leaves the action colour");
  });

  it("makes See My Goal an outlined secondary link at least 44 px tall", () => {
    const html = renderToString(<PathToEmployment {...waitingProps()} />);
    const cta = tagWithTestId(html, "current-target-cta");

    assert.ok(!cta.includes("primary-button"), `the waiting link is not the filled primary: ${cta}`);
    assert.ok(cta.includes("border-[var(--ink-strong)]") && cta.includes("bg-transparent"), cta);
    assert.ok(cta.includes("min-h-[48px]"), "48 px clears the 44 px touch target");
    assert.match(html, /href="\/goals#goal-roadmap"/);
    assert.ok(html.includes("See My Goal"));
  });

  it("stills the Goal circle and shows a clock, not a sparkle", () => {
    const html = renderToString(<PathToEmployment {...waitingProps()} />);
    const circle = tagWithTestId(html, "step-circle-goal");

    assert.ok(!circle.includes("animate-glow-pulse"), `the waiting step does not pulse: ${circle}`);
    assert.ok(circle.includes('data-icon="clock"'), circle);
  });

  it("keeps the pulse and the sparkle on an ordinary current step", () => {
    const html = renderToString(<PathToEmployment {...baseProps()} />);
    const circle = tagWithTestId(html, "step-circle-discover");

    assert.ok(circle.includes("animate-glow-pulse"));
    assert.ok(circle.includes('data-icon="sparkle"'));
    assert.ok(tagWithTestId(html, "current-target-cta").includes("primary-button"));
  });

  it("reads the waiting step once to a screen reader, not its title and then its status", () => {
    const html = renderToString(<PathToEmployment {...waitingProps()} />);
    // The heading carries the title once; the step's hidden text carries only the status.
    assert.equal(count(html, "Your instructor will check your goal"), 1);
    assert.ok(html.includes("Waiting on your instructor. You don&#x27;t need to do anything now."));
  });

  it("gives the compact card's arrow the ink colour, not the go colour, while waiting", () => {
    const html = renderToString(<PathToEmployment {...waitingProps()} variant="compact" />);
    assert.ok(!html.includes("text-success"), "nothing in the waiting state reads as go");
    assert.ok(renderToString(<PathToEmployment {...baseProps()} variant="compact" />).includes("text-success"));
  });

  it("says the waiting words on the compact card, from the step alone", () => {
    // The compact callers pass props one by one and no result-level flag.
    const props = { ...waitingProps(), waitingOnInstructor: undefined };
    const html = renderToString(<PathToEmployment {...props} variant="compact" />);

    assert.ok(html.includes("Goal: Waiting on your instructor"), html);
    assert.ok(!html.includes("Next: Goal"));
    assert.match(html, /href="\/goals#goal-roadmap"/);
  });
});
