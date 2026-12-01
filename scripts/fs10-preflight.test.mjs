import assert from "node:assert/strict";
import { test } from "node:test";
import {
  APPROVAL_TABLE_PRESENT_SQL,
  NOT_MIGRATED,
  PREFLIGHT_COUNTS,
  REQUIRED_ITEMS_SQL,
  formatCounts,
  instructorItemIds,
  isSelectOnly,
} from "./lib/fs10-preflight.mjs";

test("every preflight statement is a single SELECT", () => {
  assert.equal(PREFLIGHT_COUNTS.length, 6);
  for (const sql of [APPROVAL_TABLE_PRESENT_SQL, REQUIRED_ITEMS_SQL, ...PREFLIGHT_COUNTS.map((c) => c.sql)]) {
    assert.ok(isSelectOnly(sql), sql);
  }
});

test("counts select only a count, and never a name, an email or a login", () => {
  for (const { sql } of PREFLIGHT_COUNTS) {
    assert.match(sql, /^SELECT count\(\*\)::int AS n FROM /);
    assert.doesNotMatch(sql, /"(displayName|email|studentId)"\s*(,|FROM|AS)/);
  }
});

test("only the mirror count needs the FS10 table, and it is the only one that names it", () => {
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
