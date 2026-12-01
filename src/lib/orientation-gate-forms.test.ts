import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FORMS } from "./spokes/forms";
import { ORIENTATION_STEP_FORM_IDS } from "./orientation-step-resources";
import { assertFormOpenDuringOrientation } from "./orientation-gate-forms";
import { mockLockedStudentSession, mockStudentSession, mockTeacherSession } from "./test-helpers";

describe("FS10: which forms the form routes serve while orientation is locked", () => {
  const notOrientation = FORMS.filter((form) => !ORIENTATION_STEP_FORM_IDS.has(form.id));

  it("names real forms, and leaves some forms out", () => {
    for (const id of ORIENTATION_STEP_FORM_IDS) assert.ok(FORMS.some((form) => form.id === id), id);
    assert.ok(notOrientation.length > 0, "every form is an orientation form; the rule would close nothing");
  });

  it("lets a locked student reach every orientation form", () => {
    for (const id of ORIENTATION_STEP_FORM_IDS) assert.doesNotThrow(() => assertFormOpenDuringOrientation(mockLockedStudentSession(), id), id);
  });

  it("refuses a locked student any other form, with the gate's code", () => {
    for (const form of notOrientation) {
      assert.throws(
        () => assertFormOpenDuringOrientation(mockLockedStudentSession(), form.id),
        (error: unknown) => (error as { code?: string }).code === "ORIENTATION_APPROVAL_REQUIRED",
        form.id,
      );
    }
  });

  it("does not limit an approved student or staff", () => {
    for (const form of notOrientation) {
      assert.doesNotThrow(() => assertFormOpenDuringOrientation(mockStudentSession(), form.id));
      assert.doesNotThrow(() => assertFormOpenDuringOrientation(mockTeacherSession(), form.id));
    }
  });
});
