import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToString } from "react-dom/server";

import { SettingsView, smsToggleDisabled } from "./SettingsView";

// SettingsView backs both /settings (students) and /teacher/settings (staff).
// These renders assert the role split on first paint: staff get the MFA panel
// immediately (no flash of student-only sections), students never see it.

describe("SettingsView role split", () => {
  it("mounts StaffMfaPanel on first paint for teachers", () => {
    const html = renderToString(<SettingsView initialRole="teacher" />);
    // StaffMfaPanel renders its loading state until /api/auth/mfa/status resolves.
    assert.ok(html.includes("Loading MFA settings"));
    assert.ok(html.includes("Manage staff account security"));
  });

  it("mounts StaffMfaPanel on first paint for admins", () => {
    const html = renderToString(<SettingsView initialRole="admin" />);
    assert.ok(html.includes("Loading MFA settings"));
  });

  it("hides student-only sections from staff", () => {
    const html = renderToString(<SettingsView initialRole="teacher" />);
    assert.ok(!html.includes("Recovery Questions"));
    assert.ok(!html.includes("Personal Info"));
  });

  it("shows student sections and no MFA panel for students", () => {
    const html = renderToString(<SettingsView initialRole="student" />);
    assert.ok(html.includes("Recovery Questions"));
    assert.ok(html.includes("Personal Info"));
    assert.ok(!html.includes("Loading MFA settings"));
  });

  it("hides the cloud-file-processing consent toggle from staff", () => {
    // api/chat/upload gates the cloud path on role === "student", so the
    // control cannot deliver what its copy promises for staff.
    const staff = renderToString(<SettingsView initialRole="teacher" />);
    assert.ok(!staff.includes("files you hand to Sage in chat"));

    const student = renderToString(<SettingsView initialRole="student" />);
    assert.ok(student.includes("files you hand to Sage in chat"));
  });

  it("shows the Change Your Password section to students only", () => {
    // POST /api/settings/password refuses every role but student, so the
    // form would promise staff a save that answers 403.
    const student = renderToString(<SettingsView initialRole="student" />);
    assert.ok(student.includes("Change Your Password"));
    assert.ok(student.includes('id="settings-password-new"'));

    for (const role of ["teacher", "admin", "coordinator"]) {
      const staff = renderToString(<SettingsView initialRole={role} />);
      assert.ok(!staff.includes("Change Your Password"), role);
    }
  });

  it("shows the Work availability form to students only", () => {
    // Staff have no work profile of their own — /api/work-profile refuses
    // them — so rendering the form for staff would promise a save that 403s.
    const student = renderToString(<SettingsView initialRole="student" />);
    assert.ok(student.includes("Work Availability"));
    // The questions wait for the stored answers: WorkAvailabilitySection.failures.test.tsx.
    assert.ok(student.includes("Loading your answers"));

    const staff = renderToString(<SettingsView initialRole="teacher" />);
    assert.ok(!staff.includes("Work Availability"));

    // Coordinators too: /api/work-profile refuses every non-student, so a
    // rendered form here would promise a save that 403s.
    const coordinator = renderToString(<SettingsView initialRole="coordinator" />);
    assert.ok(!coordinator.includes("Work Availability"));
  });

  it("defaults to the student-safe render when no role is supplied", () => {
    // The (student) route renders <SettingsView /> with no prop — the session
    // fetch resolves the role after mount, exactly as before the extraction.
    const html = renderToString(<SettingsView />);
    assert.ok(!html.includes("Loading MFA settings"));
  });
});

describe("the Text Messages switch", () => {
  // Consent is a code that came back from the handset. The gate is
  // `smsConsented` alone; ticking the box only reveals "Text me a code".
  const student = { isStudentSurface: true };

  it("stays disabled for a student who has ticked the box but not confirmed", () => {
    assert.equal(
      smsToggleDisabled({ ...student, smsEnabled: false, smsConsented: false }),
      true,
      "a tick is not consent, and the API refuses the flip",
    );
  });

  it("opens once the code has come back", () => {
    assert.equal(smsToggleDisabled({ ...student, smsEnabled: false, smsConsented: true }), false);
  });

  it("never blocks turning texts OFF", () => {
    // Stopping messages must not depend on the state of consent.
    assert.equal(smsToggleDisabled({ ...student, smsEnabled: true, smsConsented: false }), false);
  });

  it("does not gate the staff surface, which has no consent flow", () => {
    assert.equal(
      smsToggleDisabled({ isStudentSurface: false, smsEnabled: false, smsConsented: false }),
      false,
    );
  });
});

describe("SettingsView personal AI key section (owner decision R9)", () => {
  const KEY_TEXT = /API Key|API key|Gemini|aistudio|AIza/;

  it("never shows a student how to add or manage an AI key", () => {
    // `null` is the student route before the session fetch resolves.
    for (const role of ["student", null]) {
      const html = renderToString(<SettingsView initialRole={role} />);
      assert.doesNotMatch(html, KEY_TEXT, String(role));
      assert.ok(!html.includes('id="api-key"'), String(role));
    }
  });

  it("keeps the key section for staff and admins", () => {
    for (const role of ["teacher", "admin", "coordinator"]) {
      const html = renderToString(<SettingsView initialRole={role} />);
      assert.ok(html.includes("How to Get Your API Key"), role);
      assert.ok(html.includes('id="api-key"'), role);
    }
  });
});
