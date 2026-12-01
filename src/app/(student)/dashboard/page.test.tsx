import assert from "node:assert/strict";
import { before, describe, it, mock } from "node:test";
import { renderToString } from "react-dom/server";
import type { ReactNode } from "react";
import { createStudentAlertStore, STUDENT_ID } from "@/lib/student-alerts.test-support";

// Node does not process CSS modules; the browser harness verifies their real styles.
mock.module("@/components/dashboard/dashboard.module.css", { defaultExport: { workspace: "workspace" } });


// Module mocks, registered before the page is imported. Every read not under
// test returns the quietest value that keeps the page off the welcome redirect
// (one goal, orientation complete). The page reads through
// loadStudentDashboard, which runs most reads in transactions, so the same
// fake answers both the client and a transaction.
const zero = async () => 0;
const none = async () => null;
const prismaMock = {
  goal: {
    count: async () => 1,
    findFirst: none,
    // The next step's grouped goal read, answering the same 1 planning goal.
    groupBy: async () => [{ level: "monthly", status: "active", _count: { _all: 1 } }],
  },
  progression: { findUnique: none },
  orientationProgress: {
    count: async () => 1,
    // The shell's grouped orientation read (FS7), answering the same 1 completed item.
    groupBy: async () => [{ completed: true, verificationStatus: null, _count: { _all: 1 } }],
  },
  orientationItem: { count: async () => 1, findMany: async () => [] },
  certification: { count: zero, findMany: async () => [] },
  certTemplate: { findMany: async () => [] },
  portfolioItem: { count: zero },
  resumeData: { findUnique: none },
  publicCredentialPage: { findUnique: none },
  careerDiscovery: { findUnique: none },
  message: { count: zero },
  studentClassEnrollment: { findFirst: none },
  studentSavedJob: { count: zero },
  application: { count: zero },
  appointment: { findFirst: none },
  studentTask: { findMany: async () => [], count: zero },
  studentAlert: createStudentAlertStore(),
  // R5: the dashboard reads no intake form submissions. A read here fails the
  // render. (The education plan's findFirst is the overview's, not intake.)
  formSubmission: {
    count: async () => { throw new Error("the dashboard must not read intake form submissions"); },
    findFirst: none,
  },
  // The SMS re-consent notice reads the student's own preference row.
  // Null = never set one up, which is the case for this fixture and for
  // most students; the notice renders for nobody here.
  notificationPreference: { findUnique: none },
};
mock.module("@/lib/db", {
  namedExports: {
    prisma: prismaMock,
    withAppTransaction: async <T,>(work: (tx: typeof prismaMock) => Promise<T>) => work(prismaMock),
    withAppReadTransaction: async <T,>(work: (tx: typeof prismaMock) => Promise<T>) => work(prismaMock),
  },
});

mock.module("@/lib/auth", {
  namedExports: {
    getSession: async () => ({
      id: STUDENT_ID,
      studentId: STUDENT_ID,
      displayName: "Test Student",
      role: "student",
      orientationApproved: true,
    }),
  },
});

mock.module("@/lib/sage/panel-data", {
  namedExports: { getLatestPanelSpec: async () => null },
});

// Renders only the intro slot: the header and signature banner the page passes in.
interface ClientProps { initialSupport?: { alertCount: number }; initialOverview?: unknown; initialActivity?: unknown; intro?: ReactNode }
mock.module("./DashboardClient", { defaultExport: (props: ClientProps) => {
  if (props.initialSupport) ambientRenders.push(props.initialSupport);
  clientRenders.push(props);
  return props.intro ?? null;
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
const clientRenders: ClientProps[] = [];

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

describe("DashboardPage signed-form banner (R5)", () => {
  // No page a student can open is able to sign the Student Profile form, so a
  // banner asking for it could never be cleared. The instructor roster carries
  // the "Missing intake" signal instead.
  it("shows no signed-form banner to any student", async () => {
    const html = renderToString(await DashboardPage());

    assert.doesNotMatch(html, /Sign Your Student Profile Form/);
    assert.doesNotMatch(html, /class hours only count/i);
    assert.doesNotMatch(html, /Student profile signature/);
  });

  it("never sends a signed-in student to the anonymous intake form", async () => {
    const html = renderToString(await DashboardPage());

    // /intake is the public QR-code enrollment form. It collects the identity
    // the student already has, and it is the surface that used to hand out sessions.
    assert.doesNotMatch(html, /href="\/intake"/);
  });
});

// W2: one region's failed read shows that region's "could not load" fallback
// (DashboardClient, given no initial data); it never fails the whole page.
describe("DashboardPage when one region's read fails", () => {
  async function renderWith<K extends keyof typeof prismaMock>(model: K, failing: typeof prismaMock[K]) {
    const original = prismaMock[model];
    prismaMock[model] = failing;
    try {
      renderToString(await DashboardPage());
    } finally {
      prismaMock[model] = original;
    }
    const props = clientRenders.at(-1);
    assert.ok(props, "DashboardClient was not rendered");
    return props;
  }
  const fail = async () => { throw new Error("read failed"); };

  it("a rejected overview read still renders the page with the other regions", async () => {
    const props = await renderWith("certTemplate", { findMany: fail });
    assert.equal(props.initialOverview, undefined);
    assert.notEqual(props.initialActivity, undefined);
    assert.notEqual(props.initialSupport, undefined);
  });

  it("rejected alert counts leave the advising region to its fallback and keep the others", async () => {
    const store = createStudentAlertStore();
    const count = mock.fn(async (_args: Parameters<typeof store.count>[0]): Promise<number> => fail());
    const props = await renderWith("studentAlert", { findMany: store.findMany, count });
    assert.equal(props.initialSupport, undefined);
    assert.notEqual(props.initialOverview, undefined);
    assert.notEqual(props.initialActivity, undefined);
  });

  it("a rejected live read still renders the page, every region on its fallback", async () => {
    const props = await renderWith("studentSavedJob", { count: fail });
    assert.equal(props.initialSupport, undefined);
    assert.equal(props.initialOverview, undefined);
    assert.equal(props.initialActivity, undefined);
  });
});
