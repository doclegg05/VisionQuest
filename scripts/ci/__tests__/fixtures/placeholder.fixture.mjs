// Shaped like src/lib/rls.test.ts when RLS_TEST_ENABLED is missing: one
// always-passing test under a describe whose name ends in SKIPPED.
import { describe, it } from "node:test";

describe("db suite (integration) — SKIPPED", () => {
  it("requires FIXTURE_DB_TEST_ENABLED=true", () => {});
});
