import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { showsPersonalKeySection } from "./ApiKeySection";

// R9 and FS10: no student sees the personal AI key section. Its route is
// closed while orientation waits on an instructor, and R9 hides it from every
// student anyway, locked or approved. Staff are never locked.
describe("showsPersonalKeySection", () => {
  it("never shows the section to a student", () => {
    assert.equal(showsPersonalKeySection("student"), false);
  });

  it("does not show it before the role is known", () => {
    assert.equal(showsPersonalKeySection(null), false);
  });

  it("shows it to staff", () => {
    for (const role of ["teacher", "admin", "coordinator"]) assert.equal(showsPersonalKeySection(role), true, role);
  });
});
