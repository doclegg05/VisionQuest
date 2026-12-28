import assert from "node:assert/strict";
import { before, describe, it, mock } from "node:test";

// "server-only" throws at import time outside a Next.js server build.
// The functions exercised here are pure, so we stub the module before
// the dynamic import below resolves staff-student-context.ts.
mock.module("server-only", { namedExports: {} });

// ── Prisma + classroom + readiness mocks for the context-building tests ──────
// The mocks return FULL rows regardless of `select`, so a builder that ever
// starts reading a field it did not use to read cannot hide behind the
// projection — the sentinel shows up in the rendered text and the test reds.

/** The login username. FERPA review W7: it is an identifier and must not reach a prompt. */
const LOGIN_ID = "zqx.login.sentinel";
const LOGIN_ID_ONE = "zqx.login.one";
const LOGIN_ID_TWO = "zqx.login.two";

function studentRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "stu1",
    studentId: LOGIN_ID,
    displayName: "Karissa Johnson",
    email: "karissa.zqx@example.org",
    isActive: true,
    createdAt: new Date("2026-03-14T12:00:00.000Z"),
    classEnrollments: [
      {
        status: "active",
        enrolledAt: new Date("2026-03-15T12:00:00.000Z"),
        class: { name: "Morning Cohort", code: "MC-01", programType: "spokes" },
      },
    ],
    progression: null,
    goals: [],
    formSubmissions: [],
    certifications: [],
    portfolioItems: [],
    resumeData: null,
    publicCredentialPage: null,
    assignedTasks: [],
    caseNotes: [],
    alerts: [],
    appointments: [],
    applications: [],
    careerDiscovery: null,
    ...overrides,
  };
}

interface AuditRow {
  action: string;
  actorId: string | null;
  targetId: string | null;
}
const auditRows: AuditRow[] = [];

const state = {
  student: studentRow() as Record<string, unknown> | null,
  candidates: [] as Array<Record<string, unknown>>,
  openAlerts: [] as Array<Record<string, unknown>>,
};

const alertLookups: string[] = [];
mock.module("@/lib/db", {
  namedExports: {
    prisma: {
      $queryRaw: async (_query: TemplateStringsArray, studentId: string) => {
        alertLookups.push(studentId);
        return state.openAlerts;
      },
      student: {
        findUnique: async () => state.student,
        findMany: async () => state.candidates,
      },
      orientationItem: { findMany: async () => [] },
      orientationProgress: { findMany: async () => [] },
    },
    // The real recordStudentView writes through the admin client.
    prismaAdmin: {
      auditLog: {
        findFirst: async (args: { where: { actorId: string; action: string; targetId: string } }) =>
          auditRows.find(
            (row) => row.actorId === args.where.actorId && row.action === args.where.action && row.targetId === args.where.targetId,
          ) ?? null,
        create: async (args: { data: AuditRow }) => {
          auditRows.push(args.data);
          return { id: `audit-${auditRows.length}` };
        },
      },
    },
  },
});

mock.module("@/lib/classroom", {
  namedExports: {
    assertStaffCanManageStudent: async (_session: unknown, id: string) => ({ id }),
    buildManagedStudentWhere: () => ({}),
  },
});

mock.module("@/lib/progression/fetch-readiness-data", {
  namedExports: {
    fetchStudentReadinessData: async () => ({
      readiness: {
        score: 40,
        breakdown: { orientation: { label: "Orientation", score: 4, max: 10 } },
      },
      orientationProgress: { completed: 1, total: 5 },
    }),
  },
});

type StaffStudentCandidate = import("./staff-student-context").StaffStudentCandidate;
let resolveStudentMention: typeof import("./staff-student-context").resolveStudentMention;
let shouldAttemptStaffStudentContext: typeof import("./staff-student-context").shouldAttemptStaffStudentContext;
let buildStaffStudentContext: typeof import("./staff-student-context").buildStaffStudentContext;

before(async () => {
  const mod = await import("./staff-student-context");
  resolveStudentMention = mod.resolveStudentMention;
  shouldAttemptStaffStudentContext = mod.shouldAttemptStaffStudentContext;
  buildStaffStudentContext = mod.buildStaffStudentContext;
});

const teacherSession = { id: "t1", studentId: "teacher.login", displayName: "Ms. Legg", role: "teacher" };

const candidates: StaffStudentCandidate[] = [
  { id: "stu1", displayName: "Karissa Johnson", studentId: "karissa.j" },
  { id: "stu2", displayName: "Marcus Lee", studentId: "mlee" },
  { id: "stu3", displayName: "Karissa Smith", studentId: "ksmith" },
];

describe("resolveStudentMention", () => {
  it("resolves a managed student by full display name", () => {
    const result = resolveStudentMention(
      candidates,
      "Can you give me a progress report for Karissa Johnson?",
    );

    assert.equal(result.status, "resolved");
    assert.equal(result.student?.id, "stu1");
  });

  it("resolves a managed student by student username", () => {
    const result = resolveStudentMention(
      candidates,
      "What should I do next for mlee?",
    );

    assert.equal(result.status, "resolved");
    assert.equal(result.student?.id, "stu2");
  });

  it("uses recent prior instructor messages for pronoun follow-up", () => {
    const result = resolveStudentMention(
      candidates,
      "She is in my class. Do you have access to her record?",
      ["Tell me about Marcus Lee."],
    );

    assert.equal(result.status, "resolved");
    assert.equal(result.student?.id, "stu2");
  });

  it("marks first-name-only matches ambiguous when multiple managed students match", () => {
    const result = resolveStudentMention(
      candidates,
      "Can you check Karissa's progress?",
    );

    assert.equal(result.status, "ambiguous");
    assert.equal(result.matches?.length, 2);
  });
});

describe("shouldAttemptStaffStudentContext", () => {
  it("resolves a student lookup at the start of a sentence regardless of case", () => {
    for (const lead of ["Look up", "LOOK UP", "look up"]) {
      assert.equal(shouldAttemptStaffStudentContext(`${lead} the fictional demo student Maya Torres and briefly summarize her orientation progress. Do not change anything.`), true);
    }
  });
  it("skips general teacher planning messages", () => {
    assert.equal(
      shouldAttemptStaffStudentContext("Help me plan tomorrow's lesson about goal setting."),
      false,
    );
  });

  it("skips program lookup questions without a student reference", () => {
    assert.equal(
      shouldAttemptStaffStudentContext("Which orientation forms are required this week?"),
      false,
    );
  });

  it("loads context for explicit student slash commands", () => {
    assert.equal(shouldAttemptStaffStudentContext("/student Marcus Lee"), true);
  });

  it("loads context for student-specific progress requests", () => {
    assert.equal(
      shouldAttemptStaffStudentContext("Can you give me a progress report for Marcus Lee?"),
      true,
    );
  });

  it("loads context for pronoun follow-ups after a student-specific turn", () => {
    assert.equal(
      shouldAttemptStaffStudentContext(
        "What should I do next for her?",
        ["Can you give me a progress report for Karissa Johnson?"],
      ),
      true,
    );
  });
});

describe("staff alert context", () => {
  it("uses the resolved student and preserves the priority order returned by Postgres", async () => {
    state.student = studentRow();
    alertLookups.length = 0;
    state.openAlerts = [
      { type: "wellbeing", title: "Older urgent alert", severity: "critical", summary: "Review first.", detectedAt: new Date("2026-01-01") },
      { type: "task", title: "Newer reminder", severity: "low", summary: "Check later.", detectedAt: new Date("2026-12-01") },
    ];
    try {
      const result = await buildStaffStudentContext(teacherSession, { userMessage: "Show alerts", targetStudentId: "stu1" });
      assert.deepEqual(alertLookups, ["stu1"]);
      assert.match(result.context ?? "", /critical wellbeing: Older urgent alert[\s\S]*low task: Newer reminder/);
      assert.doesNotMatch(result.context ?? "", /No open alerts/);
    } finally {
      state.openAlerts = [];
    }
  });

  it("does not read any alerts for an unresolved student", async () => {
    state.candidates = [];
    alertLookups.length = 0;
    const result = await buildStaffStudentContext(teacherSession, { userMessage: "Show the student's alerts" });
    assert.equal(result.context, null);
    assert.deepEqual(alertLookups, []);
  });
});

// ── FERPA review W7 (2026-09-06): the login username leaves every prompt ────

describe("buildStaffStudentContext: no login id in the verified record", () => {
  it("renders the student's name but never Student.studentId", async () => {
    state.student = studentRow();
    const result = await buildStaffStudentContext(teacherSession, {
      userMessage: "/student Karissa Johnson",
      targetStudentId: "stu1",
    });

    assert.equal(result.resolution, "resolved");
    assert.ok(result.context, "expected a rendered context");
    assert.ok(result.context.includes("Karissa Johnson"));
    assert.ok(
      !result.context.includes(LOGIN_ID),
      `the login username reached the staff prompt:\n${result.context}`,
    );
  });

  it("does not render the student's email either", async () => {
    state.student = studentRow();
    const result = await buildStaffStudentContext(teacherSession, {
      userMessage: "/student Karissa Johnson",
      targetStudentId: "stu1",
    });
    assert.ok(!result.context?.includes("karissa.zqx@example.org"));
  });
});

describe("buildStaffStudentContext: no login id in the ambiguous-name branch", () => {
  it("disambiguates two matches by enrollment month, not by login username", async () => {
    state.candidates = [
      { id: "s1", displayName: "Karissa Johnson", studentId: LOGIN_ID_ONE, createdAt: new Date("2026-03-14T12:00:00.000Z") },
      { id: "s2", displayName: "Karissa Smith", studentId: LOGIN_ID_TWO, createdAt: new Date("2026-08-02T12:00:00.000Z") },
    ];
    const result = await buildStaffStudentContext(teacherSession, {
      userMessage: "Can you check Karissa's progress?",
    });

    assert.equal(result.resolution, "ambiguous");
    assert.ok(result.context);
    assert.ok(result.context.includes("Karissa Johnson"));
    assert.ok(result.context.includes("Karissa Smith"));
    assert.ok(!result.context.includes(LOGIN_ID_ONE), `login id leaked: ${result.context}`);
    assert.ok(!result.context.includes(LOGIN_ID_TWO), `login id leaked: ${result.context}`);
    // The teacher still gets SOMETHING to tell the two apart.
    assert.ok(result.context.includes("enrolled Mar 2026"), result.context);
    assert.ok(result.context.includes("enrolled Aug 2026"), result.context);
  });

  it("still resolves a student the instructor names by login username", async () => {
    // Matching on the username as INPUT is unchanged — the teacher may type
    // it; it just never comes back out in the prompt.
    state.candidates = [
      { id: "stu1", displayName: "Karissa Johnson", studentId: LOGIN_ID, createdAt: new Date("2026-03-14T12:00:00.000Z") },
      { id: "s2", displayName: "Marcus Lee", studentId: "mlee", createdAt: new Date("2026-03-14T12:00:00.000Z") },
    ];
    state.student = studentRow();
    const result = await buildStaffStudentContext(teacherSession, {
      userMessage: `What should I do next for ${LOGIN_ID}?`,
    });
    assert.equal(result.resolution, "resolved");
    assert.equal(result.targetStudentId, "stu1");
    assert.ok(!result.context?.includes(LOGIN_ID));
  });
});

// ── Staff Sage chat reads are audited (H15b item 3) ─────────────────────────

describe("buildStaffStudentContext records a sage_chat view", () => {
  const sageChatRows = () => auditRows.filter((row) => row.action === "teacher.student.view.sage_chat");

  it("for a student picked by id", async () => {
    auditRows.length = 0;
    state.student = studentRow();
    await buildStaffStudentContext(teacherSession, { userMessage: "/student Karissa Johnson", targetStudentId: "stu1" });

    assert.deepEqual(sageChatRows(), [
      { actorId: "t1", actorRole: "teacher", action: "teacher.student.view.sage_chat", targetType: "student", targetId: "stu1", summary: "Viewed student data (sage_chat).", metadata: JSON.stringify({ surface: "sage_chat" }) },
    ]);
  });

  it("for a student named in the message", async () => {
    auditRows.length = 0;
    state.candidates = [{ id: "stu1", displayName: "Karissa Johnson", studentId: LOGIN_ID, createdAt: new Date("2026-03-14T12:00:00.000Z") }];
    state.student = studentRow();
    const result = await buildStaffStudentContext(teacherSession, { userMessage: "How is Karissa Johnson doing?" });

    assert.equal(result.resolution, "resolved");
    assert.deepEqual(sageChatRows().map((row) => row.targetId), ["stu1"]);
  });

  it("not when the name is ambiguous", async () => {
    auditRows.length = 0;
    state.candidates = [
      { id: "s1", displayName: "Karissa Johnson", studentId: LOGIN_ID_ONE, createdAt: new Date("2026-03-14T12:00:00.000Z") },
      { id: "s2", displayName: "Karissa Smith", studentId: LOGIN_ID_TWO, createdAt: new Date("2026-08-02T12:00:00.000Z") },
    ];
    await buildStaffStudentContext(teacherSession, { userMessage: "Can you check Karissa's progress?" });
    assert.equal(sageChatRows().length, 0);
  });

  it("not when the record is not found", async () => {
    auditRows.length = 0;
    state.student = null;
    const result = await buildStaffStudentContext(teacherSession, { userMessage: "x", targetStudentId: "stu1" });
    assert.equal(result.resolution, "not_found");
    assert.equal(sageChatRows().length, 0);
  });
});
