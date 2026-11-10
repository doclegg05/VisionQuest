import assert from "node:assert/strict";
import { afterEach, before, describe, it, mock } from "node:test";
import { renderToString } from "react-dom/server";
import type { ReactNode } from "react";
import type { StudentNextStepResult } from "@/lib/progression/student-next-step";
import {
  createStudentAlertStore,
  makePreloadedReadiness,
  STUDENT_ID,
} from "@/lib/student-alerts.test-support";

// Node does not process CSS modules; the browser harness verifies their real styles.
mock.module("@/components/dashboard/dashboard.module.css", { defaultExport: { workspace: "workspace" } });

// The two facts the signed-form banner reads. Mutable so a test can drive each
// R5 case; the default is a teacher-created student with no intake packet.
const account = { madeByIntake: false, signedPacketCount: 0 };
// How many times the page read those facts.
let bannerFactReads = 0;

// Module mocks, registered before the page is imported. Every read not under
// test returns the quietest value that keeps the page off the welcome redirect
// (one goal, orientation complete).
mock.module("@/lib/db", {
  namedExports: {
    prisma: {
      goal: { count: async () => 1 },
      appointment: { findFirst: async () => null },
      studentTask: { findMany: async () => [] },
      studentAlert: createStudentAlertStore(),
      orientationItem: { findMany: async () => [] },
      // One read answers both banner facts: who made the account, and how
      // many signed intake packets are on file. There is no formSubmission
      // mock on purpose, so a second read for the banner throws.
      student: {
        findUnique: async () => {
          bannerFactReads += 1;
          return {
            mustChangePassword: account.madeByIntake,
            _count: { formSubmissions: account.signedPacketCount },
          };
        },
      },
      // The SMS re-consent notice reads the student's own preference row.
      // Null = never set one up, which is the case for this fixture and for
      // most students; the notice renders for nobody here.
      notificationPreference: { findUnique: async () => null },
    },
  },
});

mock.module("@/lib/auth", {
  namedExports: {
    getSession: async () => ({
      id: STUDENT_ID,
      studentId: STUDENT_ID,
      displayName: "Test Student",
      role: "student",
    }),
  },
});

mock.module("@/lib/progression/fetch-readiness-data", {
  namedExports: { fetchStudentReadinessData: async () => makePreloadedReadiness() },
});

mock.module("@/lib/sage/panel-data", {
  namedExports: { getLatestPanelSpec: async () => null },
});

const nextStep: StudentNextStepResult = {
  currentStepKey: "followUp",
  title: "Keep your applications moving",
  description: "",
  whyItMatters: "",
  actionLabel: "View Career Hub",
  actionLink: "/career",
  steps: [],
};

mock.module("@/lib/progression/student-next-step", {
  namedExports: {
    getStudentNextStep: async () => nextStep,
    nextStepShortLabel: () => null,
  },
});

// Renders only the intro slot: the header and signature banner the page passes in.
mock.module("./DashboardClient", { defaultExport: (props: { initialSupport?: { alertCount: number }; intro?: ReactNode }) => {
  if (props.initialSupport) ambientRenders.push(props.initialSupport);
  return props.intro ?? null;
} });
mock.module("@/lib/dashboard/readers", { namedExports: {
  readOverview: async () => ({ outcomes: [], fetchedAt: new Date().toISOString() }),
  readActivity: async () => ({ statuses: [], completions: [], unknownCompletionDates: 0, fetchedAt: new Date().toISOString() }),
} });
mock.module("@/lib/dashboard/tasks", { namedExports: {
  readTasks: async () => ({ tasks: [], total: 0, page: 1, pageSize: 10, fetchedAt: new Date().toISOString() }),
} });
mock.module("@/components/dashboard/sage/SagePanels", {
  namedExports: { SagePanels: () => null },
});
mock.module("@/components/progression/PathToEmployment", {
  namedExports: { PathToEmployment: () => null },
});

const ambientRenders: Array<{ alertCount: number }> = [];

let DashboardPage: typeof import("./page").default;

before(async () => {
  DashboardPage = (await import("./page")).default;
});

describe("DashboardPage alert count", () => {
  it("counts only the student's follow-up alerts; the staff wellbeing card and inactivity row do not light the red card", async () => {
    renderToString(await DashboardPage());

    const ambient = ambientRenders.at(-1);
    assert.ok(ambient, "Dashboard support was not provided");
    assert.equal(ambient.alertCount, 1);
  });
});

// The mocked DashboardClient renders only the intro, and the banner is the
// intro's one <section>.
function bannerHtml(html: string): string | null {
  return html.match(/<section[\s\S]*?<\/section>/)?.[0] ?? null;
}

async function renderFor(facts: typeof account): Promise<string> {
  Object.assign(account, facts);
  bannerFactReads = 0;
  return renderToString(await DashboardPage());
}

describe("DashboardPage signed-form banner (R5)", () => {
  afterEach(() => {
    Object.assign(account, { madeByIntake: false, signedPacketCount: 0 });
  });

  it("shows no banner to a teacher-created student with no intake packet", async () => {
    const html = await renderFor({ madeByIntake: false, signedPacketCount: 0 });

    assert.equal(bannerHtml(html), null);
  });

  it("shows the banner to an intake-made student with no signed packet", async () => {
    const banner = bannerHtml(await renderFor({ madeByIntake: true, signedPacketCount: 0 }));

    assert.ok(banner, "the banner did not render");
    assert.match(banner, /We need your signed form/);
    assert.match(banner, /Ask your instructor to help you sign it\./);
  });

  it("clears the banner once the intake student's signed packet is on file", async () => {
    const html = await renderFor({ madeByIntake: true, signedPacketCount: 1 });

    assert.equal(bannerHtml(html), null);
  });

  it("gives the intake student no link, because no page a student can open clears the banner", async () => {
    const html = await renderFor({ madeByIntake: true, signedPacketCount: 0 });
    const banner = bannerHtml(html);

    assert.ok(banner, "the banner did not render");
    assert.doesNotMatch(banner, /<a\b/);
    // /intake is the public QR-code enrollment form. An authenticated student
    // must never be routed to it: it collects the identity they already have,
    // and it is the surface that used to hand out sessions.
    assert.doesNotMatch(html, /href="\/intake"/);
  });

  it("reads both banner facts in one query", async () => {
    await renderFor({ madeByIntake: true, signedPacketCount: 0 });

    assert.equal(bannerFactReads, 1);
  });
});
