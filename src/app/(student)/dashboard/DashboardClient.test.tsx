import assert from "node:assert/strict";
import { before, describe, it, mock } from "node:test";
import { renderToString } from "react-dom/server";
import type { DashboardSupport } from "@/lib/dashboard/support";

// Node does not process CSS modules; the browser harness verifies their real styles.
mock.module("@/components/dashboard/dashboard.module.css", { defaultExport: { workspace: "workspace" } });
mock.module("next/navigation", { namedExports: { useRouter: () => ({ refresh: () => {} }) } });
mock.module("@/components/progression/PathToEmployment", {
  namedExports: { PathToEmployment: () => <a data-testid="current-target-cta" href="/career">Next step</a> },
});

const support: DashboardSupport = {
  nextStep: {
    currentStepKey: "followUp",
    title: "Keep your applications moving",
    description: "",
    whyItMatters: "",
    actionLabel: "View Career Hub",
    actionLink: "/career",
    steps: [],
    waitingOnInstructor: false,
    waitingGoalSection: null,
  },
  alertCount: 0,
  appointment: null,
  orientationItems: [],
  fetchedAt: "2026-10-28T00:00:00.000Z",
};

let DashboardClient: typeof import("./DashboardClient").default;
before(async () => { DashboardClient = (await import("./DashboardClient")).default; });

describe("DashboardClient layout", () => {
  // The 2026-08-20 mobile review: at 375px a student must see their next step
  // without scrolling, so nothing the page adds may sit above it.
  it("renders the next-step card before the page intro", (t) => {
    // React Query schedules a 5-minute cache timer on the server; fake it so the run can exit.
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const html = renderToString(
      <DashboardClient sessionId="s1" initialSupport={support} intro={<h1>Your dashboard</h1>} />,
    );
    const cta = html.indexOf('data-testid="current-target-cta"');
    const intro = html.indexOf("<h1>Your dashboard</h1>");
    assert.ok(cta >= 0, "next-step card not rendered");
    assert.ok(intro >= 0, "intro not rendered");
    assert.ok(cta < intro, "the next-step card must come before the intro");
  });

  it("says how often the advising region checks for changes", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    // Fresh data, so the region shows its status line rather than "Refreshing".
    const html = renderToString(<DashboardClient sessionId="s1" initialSupport={{ ...support, fetchedAt: new Date().toISOString() }} />);
    assert.match(html, /checks every 2 minutes while visible/);
    assert.doesNotMatch(html, /every 30 seconds/);
  });
});

// FS7: when orientation waits on the instructor, every orientation item the
// home page lists is one the student already sent, so the list says so
// instead of presenting them as to-dos. It uses the next step's flag; no new read.
describe("DashboardClient orientation list", () => {
  const items = [{ id: "i1", label: "Sign the attendance policy" }, { id: "i2", label: "Tour the classroom" }];

  it("lists the steps as sent to the instructor while orientation waits on them", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const waiting: DashboardSupport = {
      ...support,
      nextStep: { ...support.nextStep, currentStepKey: "orientation", waitingOnInstructor: true },
      orientationItems: items,
      fetchedAt: new Date().toISOString(),
    };
    const html = renderToString(<DashboardClient sessionId="s1" initialSupport={waiting} />);
    assert.match(html, /<h3[^>]*>Waiting on your instructor<\/h3>/);
    assert.equal(html.match(/Sent to your instructor/g)?.length, 2);
    assert.match(html, /href="\/orientation"[^>]*>See your orientation</);
    assert.doesNotMatch(html, /Next Orientation Items/);
    assert.doesNotMatch(html, /Continue orientation/);
  });

  it("keeps the to-do list while the student still has orientation steps", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const todo: DashboardSupport = {
      ...support,
      nextStep: { ...support.nextStep, currentStepKey: "orientation", waitingOnInstructor: false },
      orientationItems: items,
      fetchedAt: new Date().toISOString(),
    };
    const html = renderToString(<DashboardClient sessionId="s1" initialSupport={todo} />);
    assert.match(html, /Next Orientation Items/);
    assert.match(html, /Continue orientation/);
    assert.doesNotMatch(html, /Sent to your instructor/);
  });
});
