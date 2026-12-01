import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PLAIN_LANGUAGE_IDEAL_GRADE, assessReadability } from "@/lib/sage/readability";
import { WIZARD_LOAD_ERROR, WIZARD_SAVE_ERROR } from "./wizard-messages";

describe("the orientation wizard's error lines", () => {
  it("say what went wrong and what to do, in the words the review set", () => {
    assert.equal(WIZARD_LOAD_ERROR, "We couldn't load your orientation. Check your internet, then tap Try again.");
    assert.equal(WIZARD_SAVE_ERROR, "We couldn't save that step. Please try again.");
  });

  it("read at or below a sixth-grade level where they can be scored", () => {
    for (const line of [WIZARD_LOAD_ERROR, WIZARD_SAVE_ERROR]) {
      const result = assessReadability(line, { maxGrade: PLAIN_LANGUAGE_IDEAL_GRADE });
      if (result.scorable) assert.ok(result.grade <= PLAIN_LANGUAGE_IDEAL_GRADE, line);
    }
  });
});
