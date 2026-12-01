import assert from "node:assert/strict";
import { test } from "node:test";
import {
  APPROVAL_TABLE_PRESENT_SQL,
  MARKED_COMPLETE_NOTE,
  NOT_MIGRATED,
  OWNER_CHECK_NOTE,
  OWNER_CHECK_SQL,
  PREFLIGHT_COUNTS,
  REQUIRED_ITEMS_SQL,
  formatCounts,
  formatOwnerCheck,
  formatOwnerCheckSkipped,
  instructorItemIds,
  connectionsFromEnvText,
  isSelectOnly,
} from "./lib/fs10-preflight.mjs";

test("every preflight statement is a single SELECT", () => {
  assert.equal(PREFLIGHT_COUNTS.length, 12);
  for (const sql of [APPROVAL_TABLE_PRESENT_SQL, REQUIRED_ITEMS_SQL, OWNER_CHECK_SQL, ...PREFLIGHT_COUNTS.map((c) => c.sql)]) {
    assert.ok(isSelectOnly(sql), sql);
  }
});

test("counts select only a count, and never a name, an email or a login", () => {
  for (const { sql } of PREFLIGHT_COUNTS) {
    assert.match(sql, /^SELECT count\(\*\)::int AS n FROM /);
    assert.doesNotMatch(sql, /"(displayName|email|studentId)"\s*(,|FROM|AS)/);
  }
});

test("counts approval rows whose student is not marked complete, which must be 0 after the migrations", () => {
  const count = PREFLIGHT_COUNTS.find((c) => c.label === "approval rows whose student is not marked complete (must be 0 after the migrations)");
  assert.ok(count);
  assert.ok(count.needsApprovalTable);
  assert.match(count.sql, /FROM "visionquest"\."OrientationApproval" a JOIN "visionquest"\."Student" s ON s\."id" = a\."studentId" WHERE NOT EXISTS/);
});

test("only the counts that name the FS10 table or column need it", () => {
  for (const { sql, needsApprovalTable } of PREFLIGHT_COUNTS) {
    const namesNewSchema = /OrientationApproval"|orientationApprovedAt/.test(sql);
    assert.equal(Boolean(needsApprovalTable), namesNewSchema, sql);
  }
});

test("only a count that takes the item ids uses a parameter", () => {
  for (const { sql, usesInstructorItems } of PREFLIGHT_COUNTS) {
    assert.equal(Boolean(usesInstructorItems), sql.includes("$1"), sql);
  }
});

test("instructorItemIds keeps the items the rule says need an instructor", () => {
  const items = [
    { id: "a", label: "TABE reading" },
    { id: "b", label: "Sign the handbook" },
    { id: "c", label: "Private interview" },
  ];
  const needsInstructor = (label) => label !== "Sign the handbook";
  assert.deepEqual(instructorItemIds(items, needsInstructor), ["a", "c"]);
  assert.deepEqual(instructorItemIds([], needsInstructor), []);
});

test("formatCounts prints integers, or says plainly that the migration has not run", () => {
  assert.equal(formatCounts([{ label: "a", n: 3 }, { label: "b", n: 0 }]), "a: 3\nb: 0");
  assert.equal(formatCounts([{ label: "mirror", n: null }]), `mirror: ${NOT_MIGRATED}`);
  assert.throws(() => formatCounts([{ label: "a", n: "Jane" }]));
  assert.throws(() => formatCounts([{ label: "a", n: -1 }]));
  assert.throws(() => formatCounts([{ label: "a", n: 1.5 }]));
  assert.throws(() => formatCounts([{ label: "a", n: undefined }]));
});

test("the expected backfill rows leave out demo students, who get a demo row instead", () => {
  const [backfill, verified, demo] = PREFLIGHT_COUNTS;
  assert.match(backfill.label, /^expected backfill rows/);
  assert.match(backfill.sql, /"demoAccount" IS DISTINCT FROM 'student'/);
  assert.match(verified.sql, /"demoAccount" IS DISTINCT FROM 'student'/);
  assert.match(demo.label, /^expected demo rows/);
  assert.match(demo.sql, /"demoAccount" = 'student'/);
});

test("after the migrations the rows are counted by source, one line per source", () => {
  const bySource = PREFLIGHT_COUNTS.filter((c) => /^approval rows (from|for) /.test(c.label));
  assert.deepEqual(
    bySource.map((c) => c.sql.match(/"source" = '(\w+)'/)?.[1]),
    ["backfill", "demo", "instructor", "seed"],
  );
  for (const count of bySource) assert.equal(count.needsApprovalTable, true);
});

test("the owner check reads two booleans from pg_class and nothing else", () => {
  assert.ok(isSelectOnly(OWNER_CHECK_SQL));
  assert.match(OWNER_CHECK_SQL, /AS owner_is_runner, pg_has_role\(current_user, relowner, 'MEMBER'\) AS runner_can_assign FROM pg_class/);
  assert.equal(
    OWNER_CHECK_NOTE,
    "The DIRECT_URL lines are the ones that matter: Render migrates with DIRECT_URL. The ADMIN_DATABASE_URL lines describe the connection the counts used.",
  );
});

test("formatOwnerCheck prints yes or no under the connection's name, and refuses anything else", () => {
  assert.equal(
    formatOwnerCheck({ owner_is_runner: true, runner_can_assign: false }, "DIRECT_URL"),
    "migration owner, through DIRECT_URL: this connection owns Student: yes\n" +
      "migration owner, through DIRECT_URL: this connection may act as the owner of Student: no",
  );
  assert.throws(() => formatOwnerCheck({ owner_is_runner: "t", runner_can_assign: true }, "DIRECT_URL"));
  assert.throws(() => formatOwnerCheck(undefined, "DIRECT_URL"));
});

test("formatOwnerCheckSkipped says why a connection was not checked, without its value", () => {
  assert.equal(
    formatOwnerCheckSkipped("DIRECT_URL", "missing"),
    "migration owner, through DIRECT_URL: not checked, .env.local has no DIRECT_URL line",
  );
  assert.equal(
    formatOwnerCheckSkipped("DIRECT_URL", "failed", "PrismaClientInitializationError"),
    "migration owner, through DIRECT_URL: the check failed (PrismaClientInitializationError)",
  );
});

test("connectionsFromEnvText reads the two lines from the file's text only", () => {
  const text = [
    "# comment",
    "ADMIN_DATABASE_URL=\"postgresql://admin@db.example/x\"",
    "DIRECT_URL='postgresql://direct@db.example/x'",
    "DATABASE_URL=postgresql://app@db.example/x",
  ].join("\n");
  assert.deepEqual(connectionsFromEnvText(text), {
    ADMIN_DATABASE_URL: "postgresql://admin@db.example/x",
    DIRECT_URL: "postgresql://direct@db.example/x",
  });
  assert.deepEqual(connectionsFromEnvText("ADMIN_DATABASE_URL=\nDIRECT_URL=x"), { ADMIN_DATABASE_URL: null, DIRECT_URL: "x" });
  assert.deepEqual(connectionsFromEnvText(""), { ADMIN_DATABASE_URL: null, DIRECT_URL: null });
});

test("counts the not-complete students who will be ready for approval on the first morning", () => {
  const ready = PREFLIGHT_COUNTS.find((c) => /ready for approval on the first morning/.test(c.label));
  assert.ok(ready);
  assert.match(ready.sql, /NOT EXISTS \(SELECT 1 FROM "visionquest"\."OrientationItem" i WHERE i\."required" = true AND NOT EXISTS/);
  assert.equal(Boolean(ready.needsApprovalTable), false);
});

test("the output says the marked-complete counts can run slightly high", () => {
  assert.match(MARKED_COMPLETE_NOTE, /slightly high/);
});
