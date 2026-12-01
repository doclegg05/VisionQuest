import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SAGE_PROFILE_LOCKED_DESCRIPTION,
  SAGE_PROFILE_SEEDED_DESCRIPTION,
  studentStepDescription,
} from "./orientation-step-resources";

// FS10: "Set up your Sage profile" asks for Sage and goals, which a locked
// student cannot open. Honest words while locked; nothing stored changes.
describe("studentStepDescription", () => {
  const LABEL = "Set up your Sage profile";

  it("matches the seeded words, so the rule fires on the seeded item", () => {
    assert.equal(SAGE_PROFILE_SEEDED_DESCRIPTION, "Introduce yourself to Sage, your AI career coach, and set your initial goals.");
  });

  it("shows the honest words to a locked student for the seeded or empty description", () => {
    for (const description of [SAGE_PROFILE_SEEDED_DESCRIPTION, null, ""]) {
      assert.equal(studentStepDescription(LABEL, description, true), SAGE_PROFILE_LOCKED_DESCRIPTION);
    }
    assert.equal(
      SAGE_PROFILE_LOCKED_DESCRIPTION,
      "You will meet Sage, your AI coach, after your instructor approves your orientation. Tap Mark done to say you read this.",
    );
  });

  it("gives an instructor's own words back", () => {
    const own = "Meet me at the front desk to set this up together.";
    assert.equal(studentStepDescription(LABEL, own, true), own);
  });

  it("leaves an approved student, and every other step, as stored", () => {
    assert.equal(studentStepDescription(LABEL, SAGE_PROFILE_SEEDED_DESCRIPTION, false), SAGE_PROFILE_SEEDED_DESCRIPTION);
    assert.equal(studentStepDescription("Dress code", "Read and sign.", true), "Read and sign.");
  });
});
