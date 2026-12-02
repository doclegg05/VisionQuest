import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { FINDINGS } from "./findings";
import { RECORD_LABELS, ROLE_COLUMNS } from "./labels";
import { renderWhoCanDoWhat } from "./render-doc";
import { RLS_DIVERGENCES, rlsScopeFor } from "./rls-divergence";
import { PERMISSION_TABLE, scopeFor } from "./table";
import { ACTIONS, RECORD_TYPES, ROLES, SCOPES } from "./vocabulary";

describe("permission table", () => {
  it("has a known scope for every role, record type and action", () => {
    for (const type of RECORD_TYPES) {
      assert.deepEqual(Object.keys(PERMISSION_TABLE[type]).sort(), [...ROLES].sort(), type);
      for (const role of ROLES) {
        assert.deepEqual(Object.keys(PERMISSION_TABLE[type][role]).sort(), [...ACTIONS].sort(), `${type} ${role}`);
        for (const action of ACTIONS) {
          assert.ok(SCOPES.includes(scopeFor(role, type, action)), `${type} ${role} ${action}`);
        }
      }
    }
  });

  it("has no extra record types beyond the vocabulary", () => {
    assert.deepEqual(Object.keys(PERMISSION_TABLE).sort(), [...RECORD_TYPES].sort());
  });

  it("answers the instructor-reads-chat question: previews of their classes, never the whole chat", () => {
    assert.equal(scopeFor("teacher", "chatList", "read"), "my-classes");
    assert.equal(scopeFor("teacher", "chatTranscript", "read"), "own");
  });

  it("gives the audit log and AI settings to admins only", () => {
    for (const role of ROLES) {
      const expected = role === "admin" ? "all" : "none";
      assert.equal(scopeFor(role, "auditLog", "read"), expected, role);
      assert.equal(scopeFor(role, "aiSettings", "read"), expected, role);
    }
  });
});

describe("RLS divergences", () => {
  it("each names a finding that exists", () => {
    const ids = new Set(FINDINGS.map((finding) => finding.id));
    for (const entry of RLS_DIVERGENCES) assert.ok(ids.has(entry.findingId), entry.findingId);
  });

  it("each differs from the table, so none is stale", () => {
    for (const entry of RLS_DIVERGENCES) {
      assert.notEqual(entry.rlsScope, scopeFor(entry.role, entry.recordType, entry.action), JSON.stringify(entry));
      assert.equal(rlsScopeFor(entry.role, entry.recordType, entry.action), entry.rlsScope);
    }
  });

  it("is listed at most once per cell", () => {
    const keys = RLS_DIVERGENCES.map((entry) => `${entry.role}/${entry.recordType}/${entry.action}`);
    assert.equal(new Set(keys).size, keys.length);
  });
});

describe("findings", () => {
  it("have unique ids", () => {
    const ids = FINDINGS.map((finding) => finding.id);
    assert.equal(new Set(ids).size, ids.length);
  });
});

describe("docs/permissions/who-can-do-what.md", () => {
  const page = readFileSync(path.join(process.cwd(), "docs", "permissions", "who-can-do-what.md"), "utf8");

  it("matches the typed table (regenerate with scripts/permissions/write-who-can-do-what.ts)", () => {
    assert.equal(page, renderWhoCanDoWhat());
  });

  it("names every record type and every role column", () => {
    for (const type of RECORD_TYPES) assert.ok(page.includes(RECORD_LABELS[type]), type);
    assert.equal(ROLE_COLUMNS.length, ROLES.length);
  });

  it("uses no em dashes and no code names", () => {
    assert.equal(page.includes("—"), false);
    for (const type of RECORD_TYPES) assert.equal(page.includes(type), false, type);
    assert.equal(/program_coordinator|my-classes|my-region|`/.test(page), false);
  });
});
