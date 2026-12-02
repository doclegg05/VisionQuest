import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isLoopbackTestDatabase } from "./rls-probes";

describe("the database test's guard", () => {
  it("accepts a loopback host with a database named *_ci or *_local", () => {
    assert.equal(isLoopbackTestDatabase("postgresql://postgres:pw@localhost:5432/visionquest_ci"), true);
    assert.equal(isLoopbackTestDatabase("postgresql://postgres:pw@127.0.0.1:5432/visionquest_local"), true);
    assert.equal(isLoopbackTestDatabase("postgresql://postgres:pw@[::1]:5432/visionquest_ci"), true);
  });

  it("refuses a remote host even when the name ends in _ci", () => {
    assert.equal(isLoopbackTestDatabase("postgresql://postgres:pw@db.example.supabase.co:5432/visionquest_ci"), false);
  });

  it("refuses a loopback host whose database name does not say it is for tests", () => {
    assert.equal(isLoopbackTestDatabase("postgresql://postgres:pw@localhost:5432/postgres"), false);
  });

  it("refuses a host or hostaddr query parameter, which libpq lets override the host", () => {
    assert.equal(isLoopbackTestDatabase("postgresql://postgres:pw@localhost:5432/visionquest_ci?host=db.example.com"), false);
    assert.equal(isLoopbackTestDatabase("postgresql://postgres:pw@localhost:5432/visionquest_ci?hostaddr=10.0.0.1"), false);
    assert.equal(isLoopbackTestDatabase("postgresql://postgres:pw@localhost:5432/visionquest_ci?HOST=db.example.com"), false);
    assert.equal(isLoopbackTestDatabase("postgresql://postgres:pw@localhost:5432/visionquest_ci?Hostaddr=10.0.0.1"), false);
  });

  it("refuses a string that is not a URL", () => {
    assert.equal(isLoopbackTestDatabase("not a url"), false);
  });
});

describe("reading which tables have row-level security on", () => {
  it("accepts the quoted, half-quoted and unquoted forms", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const path = await import("node:path");
    const { readRlsEnabledTables } = await import("./rls-policy-text");
    const root = mkdtempSync(path.join(tmpdir(), "rls-switch-"));
    mkdirSync(path.join(root, "prisma", "migrations", "1_a"), { recursive: true });
    writeFileSync(
      path.join(root, "prisma", "migrations", "1_a", "migration.sql"),
      [
        'ALTER TABLE "visionquest"."A" ENABLE ROW LEVEL SECURITY;',
        'ALTER TABLE visionquest."B" ENABLE ROW LEVEL SECURITY;',
        "alter table visionquest.C enable row level security;",
        'ALTER TABLE visionquest."D" ENABLE ROW LEVEL SECURITY;',
        'ALTER TABLE visionquest."D" DISABLE ROW LEVEL SECURITY;',
      ].join("\n"),
    );
    try {
      assert.deepEqual([...readRlsEnabledTables(root)].sort(), ["A", "B", "C"]);
    } finally {
      (await import("node:fs")).rmSync(root, { recursive: true, force: true });
    }
  });
});
