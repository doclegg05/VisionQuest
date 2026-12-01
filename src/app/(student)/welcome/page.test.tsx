import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { renderToString } from "react-dom/server";
import { DEMO_PRIVACY_NOTICE } from "@/lib/demo/copy";

// The welcome page is the first screen a demo student sees, before any chat
// box exists, so it carries the privacy notice itself, read from the server
// session. The flow underneath is not under test.

class RedirectSignal extends Error {}

let session: { id: string; displayName: string; role: string; demoAccount?: "student" | "instructor"; orientationApproved?: boolean } | null;

mock.module("@/lib/auth", { exports: { getSession: async () => session } });

mock.module("next/navigation", {
  exports: {
    redirect: (to: string) => {
      throw new RedirectSignal(to);
    },
  },
});

// The tour reads nothing from orientation. A query here would be the old
// "quick win" step coming back, so any database call fails the test.
let dbCalls = 0;
mock.module("@/lib/db", {
  exports: {
    prisma: new Proxy(
      {},
      {
        get: () => {
          dbCalls += 1;
          throw new Error("the welcome page must not query the database directly");
        },
      },
    ),
  },
});

let welcomeCompletedAt: Date | null = null;
mock.module("@/lib/progression/welcome-completion", {
  exports: {
    fetchWelcomeRoutingFacts: async () => ({
      welcomeCompletedAt,
      goalCount: 0,
      conversationCount: 0,
      orientationCompletedCount: 0,
    }),
  },
});

const FLOW_MARKER = "welcome-flow-marker";
mock.module("./WelcomeFlow", {
  exports: {
    default: ({ tourAgain }: { tourAgain?: boolean }) => (
      <div>
        {FLOW_MARKER}
        {tourAgain ? " replay" : " first-run"}
      </div>
    ),
  },
});

let WelcomePage: typeof import("./page").default;

before(async () => {
  WelcomePage = (await import("./page")).default;
});

async function renderPage(tour?: string | string[]): Promise<string> {
  return renderToString(
    await WelcomePage({ searchParams: Promise.resolve(tour === undefined ? {} : { tour }) }),
  );
}

describe("welcome page demo privacy notice", () => {
  beforeEach(() => {
    session = { id: "stu-1", displayName: "Test Student", role: "student", orientationApproved: true };
    welcomeCompletedAt = null;
    dbCalls = 0;
  });

  it("warns a demo student, above the welcome flow", async () => {
    session = { ...session!, demoAccount: "student" };

    const html = await renderPage();

    const notice = html.indexOf(DEMO_PRIVACY_NOTICE);
    const flow = html.indexOf(FLOW_MARKER);
    assert.ok(notice !== -1, "the notice should render for a demo student");
    assert.ok(flow !== -1, "the welcome flow should still render");
    assert.ok(notice < flow, "the notice should sit above the flow");
  });

  it("shows a real student no notice and still shows the flow", async () => {
    const html = await renderPage();

    assert.ok(!html.includes(DEMO_PRIVACY_NOTICE));
    assert.ok(html.includes(FLOW_MARKER));
  });
});

describe("taking the tour again", () => {
  beforeEach(() => {
    session = { id: "stu-1", displayName: "Test Student", role: "student", orientationApproved: true };
    dbCalls = 0;
  });

  it("still sends a student who finished the tour home when they did not ask for it", async () => {
    welcomeCompletedAt = new Date("2026-11-01T00:00:00Z");

    await assert.rejects(renderPage(), (error: unknown) => {
      assert.ok(error instanceof RedirectSignal);
      assert.equal(error.message, "/dashboard");
      return true;
    });
  });

  it("shows the tour to a student who finished it and asked to see it again", async () => {
    welcomeCompletedAt = new Date("2026-11-01T00:00:00Z");

    const html = await renderPage("again");

    assert.ok(html.includes(FLOW_MARKER));
    assert.ok(html.includes("replay"), "the flow is told this is a replay");
  });

  it("tells the flow a new student's tour is the first run", async () => {
    welcomeCompletedAt = null;

    const html = await renderPage();

    assert.ok(html.includes("first-run"));
  });

  it("reads no orientation items for the tour", async () => {
    welcomeCompletedAt = null;

    await renderPage();

    assert.equal(dbCalls, 0);
  });
});

describe("FS10: a student whose orientation is not approved", () => {
  beforeEach(() => {
    session = { id: "stu-1", displayName: "Test Student", role: "student", orientationApproved: false };
    dbCalls = 0;
  });

  it("goes to Orientation, never home, once the tour is done", async () => {
    welcomeCompletedAt = new Date("2026-11-01T00:00:00Z");
    await assert.rejects(renderPage(), (error: unknown) => {
      assert.ok(error instanceof RedirectSignal);
      assert.equal(error.message, "/orientation");
      return true;
    });
  });

  it("still sees the tour before it is done", async () => {
    welcomeCompletedAt = null;
    const html = await renderPage();
    assert.ok(html.includes("first-run"));
  });

  it("is locked when the session does not say approved at all", async () => {
    session = { id: "stu-1", displayName: "Test Student", role: "student" };
    welcomeCompletedAt = new Date("2026-11-01T00:00:00Z");
    await assert.rejects(renderPage(), (error: unknown) => error instanceof RedirectSignal && error.message === "/orientation");
  });
});

describe("only an exact ?tour=again is a replay", () => {
  beforeEach(() => {
    session = { id: "stu-1", displayName: "Test Student", role: "student", orientationApproved: true };
    dbCalls = 0;
  });

  for (const [label, value] of [
    ["a different case", "Again"],
    ["a repeated value", ["again", "again"]],
    ["an empty value", ""],
  ] as const) {
    it(`treats ${label} as a first run: a finished student still goes home`, async () => {
      welcomeCompletedAt = new Date("2026-11-01T00:00:00Z");
      await assert.rejects(renderPage(value as string | string[]), (error: unknown) => {
        assert.ok(error instanceof RedirectSignal);
        assert.equal(error.message, "/dashboard");
        return true;
      });
    });

    it(`treats ${label} as a first run for a new student`, async () => {
      welcomeCompletedAt = null;
      const html = await renderPage(value as string | string[]);
      assert.ok(html.includes("first-run"));
    });
  }
});

describe("the flow is keyed on its mode", () => {
  it("remounts when a first run becomes a replay, so it cannot keep the first run's ending", async () => {
    session = { id: "stu-1", displayName: "Test Student", role: "student", orientationApproved: true };
    welcomeCompletedAt = null;
    const firstRun = await WelcomePage({ searchParams: Promise.resolve({}) });
    const replay = await WelcomePage({ searchParams: Promise.resolve({ tour: "again" }) });
    const keyOf = (tree: unknown) => {
      const children = (tree as { props: { children: unknown[] } }).props.children;
      const flow = children.find((child) => (child as { key?: string } | null)?.key != null) as { key: string } | undefined;
      return flow?.key;
    };
    assert.equal(keyOf(firstRun), "first");
    assert.equal(keyOf(replay), "again");
  });
});
