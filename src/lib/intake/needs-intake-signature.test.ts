import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, it } from "node:test";
import {
  INTAKE_PACKET_FORM_IDS,
  INTAKE_SIGNATURE_SELECT,
  intakeSignatureFacts,
  needsIntakeSignature,
} from "./needs-intake-signature";

describe("needsIntakeSignature (R5)", () => {
  it("shows no banner to a teacher-created student with no intake packet", () => {
    assert.equal(needsIntakeSignature({ origin: "other", signedPacketCount: 0 }), false);
  });

  it("shows the banner to an intake-made student with no signed packet", () => {
    assert.equal(needsIntakeSignature({ origin: "intake", signedPacketCount: 0 }), true);
  });

  it("clears the banner once the intake student's signed packet is on file", () => {
    assert.equal(needsIntakeSignature({ origin: "intake", signedPacketCount: 1 }), false);
  });

  it("shows no banner to a teacher-created student whose packet staff filed later", () => {
    assert.equal(needsIntakeSignature({ origin: "other", signedPacketCount: 1 }), false);
  });
});

describe("intakeSignatureFacts", () => {
  it("reads an account that intake made", () => {
    const facts = intakeSignatureFacts({ mustChangePassword: true, _count: { formSubmissions: 0 } });
    assert.deepEqual(facts, { origin: "intake", signedPacketCount: 0 });
  });

  it("reads an account a teacher made", () => {
    const facts = intakeSignatureFacts({ mustChangePassword: false, _count: { formSubmissions: 0 } });
    assert.deepEqual(facts, { origin: "other", signedPacketCount: 0 });
  });

  it("carries the number of signed packets on file", () => {
    const facts = intakeSignatureFacts({ mustChangePassword: true, _count: { formSubmissions: 2 } });
    assert.equal(facts.signedPacketCount, 2);
  });

  it("shows no banner when the account row is gone", () => {
    assert.equal(needsIntakeSignature(intakeSignatureFacts(null)), false);
  });
});

describe("INTAKE_SIGNATURE_SELECT", () => {
  it("counts only the two intake packet forms", () => {
    assert.deepEqual(
      INTAKE_SIGNATURE_SELECT._count.select.formSubmissions.where.formId.in,
      [...INTAKE_PACKET_FORM_IDS],
    );
    assert.deepEqual([...INTAKE_PACKET_FORM_IDS], ["orientation-intake", "student-intake"]);
  });
});

/**
 * The banner borrows `Student.mustChangePassword` as its "intake made this
 * account" mark, because no field records where an account came from. That
 * holds only while intake provisioning is the one place that sets the flag
 * and nothing clears it. This test fails when that stops being true, so the
 * banner cannot start showing to teacher-created students without anyone
 * noticing.
 */
describe("the intake mark the banner borrows", () => {
  const SRC = join(process.cwd(), "src");
  const OWN_MODULE = "src/lib/intake/needs-intake-signature.ts";
  // Lines that mention the flag, per file. `grep -c mustChangePassword <file>`
  // prints the same number.
  const KNOWN_LINES: Record<string, number> = {
    // The one write: a new account made by intake (either door).
    "src/lib/intake/provision.ts": 1,
    // Response body for staff. Not a database write.
    "src/app/api/intake/webhook/route.ts": 1,
    // Reads only: the sign-in responses carry the flag.
    "src/app/api/auth/login/route.ts": 1,
    "src/app/api/auth/mfa/challenge/route.ts": 2,
  };

  function isProductionSource(path: string): boolean {
    if (!/\.tsx?$/.test(path)) return false;
    return !/\.test\.tsx?$/.test(path) && !path.includes("__tests__");
  }

  function flagLinesByFile(): Record<string, number> {
    const found: Record<string, number> = {};
    for (const entry of readdirSync(SRC, { recursive: true, encoding: "utf8" })) {
      const path = relative(process.cwd(), join(SRC, entry)).split(sep).join("/");
      if (!isProductionSource(path) || path === OWN_MODULE) continue;
      const lines = readFileSync(join(process.cwd(), path), "utf8").split("\n");
      const count = lines.filter((line) => line.includes("mustChangePassword")).length;
      if (count > 0) found[path] = count;
    }
    return found;
  }

  it("is still set only by intake provisioning and cleared nowhere", () => {
    assert.deepEqual(
      flagLinesByFile(),
      KNOWN_LINES,
      "Code that reads or writes Student.mustChangePassword changed. The signed-form banner " +
        "treats that flag as 'intake made this account'. Check that only intake provisioning " +
        "sets it and nothing clears it, then update KNOWN_LINES. If that is no longer true, " +
        "give the banner a real account-origin field instead.",
    );
  });
});
