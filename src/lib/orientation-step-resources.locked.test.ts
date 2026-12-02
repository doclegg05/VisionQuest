import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  SAGE_PROFILE_LOCKED_DESCRIPTION,
  SAGE_PROFILE_LOCKED_SENT_BACK_NOTE,
  SAGE_PROFILE_SEEDED_DESCRIPTION,
  STEP_SENT_BACK_NOTE,
  studentSentBackNote,
  studentStepDescription,
} from "./orientation-step-resources";

/** The description the seed gives "Set up your Sage profile", read from the seed itself. */
function seededSageProfileDescription(): string {
  const seed = readFileSync(join(process.cwd(), "scripts/seed-data.mjs"), "utf8");
  const match = seed.match(/label:\s*"Set up your Sage profile",\s*description:\s*"([^"]+)"/u);
  assert.ok(match, "scripts/seed-data.mjs no longer seeds the Sage profile step with a description");
  return match[1]!;
}

// FS10: "Set up your Sage profile" asks for Sage and goals, which a locked
// student cannot open. Honest words while locked; nothing stored changes.
describe("studentStepDescription", () => {
  const LABEL = "Set up your Sage profile";

  it("matches the words the seed writes, so the rule fires on the seeded item", () => {
    assert.equal(SAGE_PROFILE_SEEDED_DESCRIPTION, seededSageProfileDescription());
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

describe("studentSentBackNote", () => {
  it("tells a locked student who to ask when the Sage profile step comes back", () => {
    assert.equal(
      studentSentBackNote("Set up your Sage profile", true),
      "Your instructor sent this back. Ask them what they need. You can meet Sage after your orientation is approved.",
    );
    assert.equal(SAGE_PROFILE_LOCKED_SENT_BACK_NOTE, studentSentBackNote("Set up your Sage profile", true));
  });

  it("keeps the usual line for every other case", () => {
    assert.equal(studentSentBackNote("Set up your Sage profile", false), STEP_SENT_BACK_NOTE);
    assert.equal(studentSentBackNote("Dress code", true), STEP_SENT_BACK_NOTE);
    assert.equal(STEP_SENT_BACK_NOTE, "Your instructor asked you to redo this step.");
  });
});
