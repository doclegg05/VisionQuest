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
  });

  it("refuses a string that is not a URL", () => {
    assert.equal(isLoopbackTestDatabase("not a url"), false);
  });
});
