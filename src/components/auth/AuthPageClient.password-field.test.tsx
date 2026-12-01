import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToString } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";

import AuthPageClient from "./AuthPageClient";

// FS6. Staff hand a student a dashed temporary password, and the account locks
// after five wrong tries. On a phone the sign-in field capitalised the first
// letter and gave no way to see what was typed. The field is now the shared
// StudentPasswordField, so the app has one password field, not two.

function withAppRouter(node: React.ReactNode) {
  const router = {
    push: () => {},
    replace: () => {},
    refresh: () => {},
    back: () => {},
    forward: () => {},
    prefetch: () => {},
  };
  return (
    <AppRouterContext.Provider value={router as unknown as AppRouterInstance}>
      {node}
    </AppRouterContext.Provider>
  );
}

/** The sign-in form's markup, from its opening tag to its close. */
function signInForm(): string {
  const html = renderToString(withAppRouter(<AuthPageClient googleAuthEnabled={false} demoEnabled={false} />));
  const start = html.indexOf('aria-label="Sign in"');
  assert.ok(start >= 0, "no sign-in form in the markup");
  const formStart = html.lastIndexOf("<form", start);
  return html.slice(formStart, html.indexOf("</form>", start) + "</form>".length);
}

/** The opening tag of the element with this id. */
function tagWithId(html: string, name: string, id: string): string {
  const match = html.match(new RegExp(`<${name}\\b[^>]*\\bid="${id}"[^>]*>`, "u"));
  assert.ok(match, `no <${name} id="${id}"> in the markup`);
  return match[0];
}

/** Every button in the markup, opening tag and words. */
function buttons(html: string): { tag: string; words: string }[] {
  return [...html.matchAll(/(<button\b[^>]*>)(.*?)<\/button>/gu)].map((m) => ({ tag: m[1], words: m[2] }));
}

describe("the sign-in password field", () => {
  const form = signInForm();
  const input = tagWithId(form, "input", "password");

  it("is a password input a password manager fills as the current password", () => {
    assert.match(input, /type="password"/u);
    assert.match(input, /autoComplete="current-password"/iu);
    assert.match(input, /\brequired\b/u);
    assert.match(form, /<label[^>]*for="password"[^>]*>Password<\/label>/u);
  });

  it("is typed exactly: the phone keyboard does not capitalise, correct or spell check it", () => {
    assert.match(input, /autoCapitalize="none"/iu);
    assert.match(input, /autoCorrect="off"/iu);
    assert.match(input, /spellCheck="false"/iu);
  });

  it("has a Show button that does not send the form", () => {
    const show = buttons(form).find((b) => b.words === "Show");
    assert.ok(show, "no Show button in the sign-in form");
    assert.match(show.tag, /type="button"/u);
    assert.match(show.tag, /aria-controls="password"/u);
    assert.match(show.tag, /aria-label="Show what you typed"/u);
    assert.match(show.tag, /\bmin-h-11\b/u, "the Show button is at least 44px tall");
    assert.match(show.tag, /\bw-20\b/u, "the Show button is 80px wide");
  });

  it("is the only control a label containing 'password' finds, so the e2e locators stay unambiguous", () => {
    // Playwright's getByLabel(/password/i) matches <label> text and aria-label.
    // Seven specs fill sign-in that way; two matches would fail them in strict mode.
    const ariaLabels = [...form.matchAll(/aria-label="([^"]*)"/gu)].map((m) => m[1]);
    assert.deepEqual(ariaLabels.filter((l) => /password/iu.test(l)), []);
    const labels = [...form.matchAll(/<label[^>]*>(.*?)<\/label>/gu)].map((m) => m[1]);
    assert.deepEqual(labels.filter((l) => /password/iu.test(l)), ["Password"]);
  });

  it("starts hidden", () => {
    assert.match(input, /type="password"/u);
    assert.ok(buttons(form).some((b) => b.words === "Show"));
    assert.ok(!buttons(form).some((b) => b.words === "Hide"));
  });

  it("is the shared StudentPasswordField, not a second password input", () => {
    const source = readFileSync(path.join(process.cwd(), "src/components/auth/AuthPageClient.tsx"), "utf8");
    assert.match(source, /<StudentPasswordField\b[\s\S]*?\bid="password"/u);
    assert.doesNotMatch(source, /type="password"/u);
  });
});
