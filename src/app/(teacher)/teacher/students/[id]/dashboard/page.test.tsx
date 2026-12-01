import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { renderToString } from "react-dom/server";

const STAFF_ID = "cl0staffaaaaaaaaaaaaaaaaa";
const STUDENT_ID = "cl0studentaaaaaaaaaaaaaaa";

// Which reader the current test makes fail; null = every region loads.
let failingReader: "activity" | "tasks" | null = null;
const ORDINARY_STEP = { currentStepKey: "orientation", title: "Finish orientation", description: "", whyItMatters: "", waitingOnInstructor: false };
let nextStepResult: Record<string, unknown> = ORDINARY_STEP;
const viewsRecorded: unknown[] = [];

mock.module("@/lib/auth", {
  namedExports: { getSession: async () => ({ id: STAFF_ID, role: "teacher", displayName: "Staff" }) },
});
mock.module("@/lib/classroom", {
  namedExports: { assertStaffCanManageStudent: async () => ({ id: STUDENT_ID, displayName: "Test Student" }) },
});
mock.module("@/lib/audit", {
  namedExports: { recordStudentView: async (input: unknown) => { viewsRecorded.push(input); } },
});
mock.module("@/lib/logger", {
  namedExports: { logger: { error: () => {}, warn: () => {}, info: () => {}, debug: () => {} } },
});
mock.module("@/lib/progression/student-next-step", {
  namedExports: {
    getStudentNextStep: async () => nextStepResult,
  },
});
mock.module("@/lib/dashboard/readers", { namedExports: {
  readOverview: async () => ({ outcomes: [{ label: "Certifications", value: "1", detail: "" }] }),
  readActivity: async () => {
    if (failingReader === "activity") throw new Error("activity read failed");
    return { statuses: [{ status: "in_progress", count: 2 }] };
  },
} });
mock.module("@/lib/dashboard/tasks", { namedExports: {
  readTasks: async () => {
    if (failingReader === "tasks") throw new Error("task read failed");
    return { tasks: [{ id: "t1", title: "Update resume", status: "not_started", personal: false }], total: 1, pageSize: 10 };
  },
} });

let Preview: typeof import("./page").default;

before(async () => {
  Preview = (await import("./page")).default;
});

beforeEach(() => {
  failingReader = null;
  nextStepResult = ORDINARY_STEP;
});

// React separates adjacent text nodes with <!-- --> markers; drop them so assertions read like the page.
const render = async () =>
  renderToString(await Preview({ params: Promise.resolve({ id: STUDENT_ID }) })).replaceAll("<!-- -->", "");

describe("Staff dashboard preview", () => {
  it("renders every region and records the staff view", async () => {
    const html = await render();
    assert.match(html, /Finish orientation/);
    assert.match(html, /Update resume/);
    assert.match(html, /in progress: 2/);
    assert.match(html, /UTC/);
    assert.ok(viewsRecorded.length > 0);
  });

  it("tells the instructor a goal Sage wrote down is waiting for them, not the student's words", async () => {
    nextStepResult = {
      currentStepKey: "goal",
      title: "Your instructor will check your goal",
      description: "Sage wrote down your goal. Your instructor will look at it and talk with you about it. You don't need to do anything else now.",
      whyItMatters: "Your instructor helps make sure your goal fits the job you want.",
      waitingOnInstructor: true,
    };
    const html = await render();
    assert.match(html, /This student’s goal plan is waiting for you/);
    assert.doesNotMatch(html, /orientation-review/);
    assert.match(html, /Sage wrote down what this student wants to work toward\. Look it over with them and confirm the goals that fit on Student Detail\./);
    assert.doesNotMatch(html, /Your instructor will check/);
    assert.doesNotMatch(html, /You don(?:'|&#x27;)t need to do anything/);
  });

  // FS7: the student has done every orientation step they can; the rest wait on the instructor.
  it("tells the instructor a student's orientation is waiting for them, not the student's words", async () => {
    nextStepResult = {
      currentStepKey: "orientation",
      title: "Your instructor will check your orientation",
      description: "You did your part, and your work is saved. Your instructor will check your orientation and approve it. You don't need to do anything else now.",
      whyItMatters: "When your instructor is done, the rest of your path opens.",
      actionLink: "/orientation",
      waitingOnInstructor: true,
    };
    const html = await render();
    assert.match(html, /This student’s orientation is waiting for you/);
    assert.match(html, /They finished their part\. Open Orientation on their Progress tab and confirm or send back each step they marked done\./);
    // useAnchorTabSwitch maps #orientation-review to the Progress tab.
    assert.match(html, new RegExp(`href="/teacher/students/${STUDENT_ID}#orientation-review"[^>]*>Check their steps<`));
    assert.doesNotMatch(html, /goal plan/);
    assert.doesNotMatch(html, /Your instructor will check/);
    assert.doesNotMatch(html, /You did your part/);
    assert.doesNotMatch(html, /href="\/orientation"/);
  });

  it("shows no link to the student's own orientation page while the student still has steps", async () => {
    nextStepResult = { ...ORDINARY_STEP, actionLabel: "Go to Orientation", actionLink: "/orientation" };
    const html = await render();
    assert.match(html, /Finish orientation/);
    assert.doesNotMatch(html, /href="\/orientation"/);
    assert.doesNotMatch(html, /Go to Orientation/);
  });

  it("keeps the other regions when task activity fails to load", async () => {
    failingReader = "activity";
    const html = await render();
    assert.match(html, /Task activity could not load/);
    assert.match(html, /Update resume/);
    assert.match(html, /Certifications/);
  });

  it("keeps the other regions when tasks fail to load", async () => {
    failingReader = "tasks";
    const html = await render();
    assert.match(html, /Tasks could not load/);
    assert.match(html, /in progress/);
  });
});
