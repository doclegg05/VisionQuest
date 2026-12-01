import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";

import ChatInput from "./ChatInput";

// SH3: on a phone the chat opens on the message box. Below Tailwind's md
// breakpoint, the same one at which the app shell swaps its sidebar for the
// phone tab bar, the page intro is kept for screen readers only, the chat
// fills the room left between the top bar and the tab bar, and a student sees
// no Commands button and no "Enter to send" hint. A browser measures all of
// it in e2e/chat-phone-first.spec.ts. Of the tests here, the harness tie and
// the slash rule pin behavior; the rest only pin class names and markup.

const ROOT = process.cwd();
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

const CHAT_PAGES = [
  { page: "src/app/(student)/chat/page.tsx", layout: "src/app/(student)/layout.tsx" },
  { page: "src/app/(teacher)/teacher/chat/page.tsx", layout: "src/app/(teacher)/layout.tsx" },
  { page: "src/app/(admin)/admin/chat/page.tsx", layout: "src/app/(admin)/layout.tsx" },
  { page: "src/app/(coordinator)/coordinator/chat/page.tsx", layout: "src/app/(coordinator)/layout.tsx" },
];

/** The class list of a layout's <main>, where the shell keeps room for the top bar and the tab bar. */
function mainClasses(layoutSource: string): string {
  const main = /<main[\s\S]*?className="([^"]*app-main[^"]*)"/.exec(layoutSource)?.[1];
  assert.ok(main, "layout has an app-main <main>");
  return main;
}

/** Elements in server HTML whose class list holds `max-md:hidden`, with their text. */
function phoneHiddenTexts(html: string): string[] {
  const texts: string[] = [];
  const open = /<(\w+)[^>]*class="[^"]*\bmax-md:hidden\b[^"]*"[^>]*>/g;
  for (let match = open.exec(html); match; match = open.exec(html)) {
    const close = html.indexOf(`</${match[1]}>`, match.index);
    texts.push(html.slice(match.index, close).replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'"));
  }
  return texts;
}

describe("the message box on a phone (SH3)", () => {
  it("hides the Commands button and the Enter hint below md, and nothing else", () => {
    const html = renderToString(<ChatInput onSend={() => undefined} role="student" />);
    const commands = /<button[^>]*aria-label="Open Sage commands"[^>]*>/.exec(html)?.[0] ?? "";
    assert.match(commands, /\bmax-md:hidden\b/, "the Commands button is hidden on a phone");
    const hidden = phoneHiddenTexts(html);
    assert.ok(hidden.some((text) => text.includes("Enter to send")), "the Enter hint is hidden on a phone");
    for (const kept of ["Sage is an AI and can be wrong.", "Upload file", "Send message"]) {
      assert.ok(!hidden.some((text) => text.includes(kept)), `${kept} stays on a phone`);
    }
    assert.match(html, /aria-label="Upload file"/);
    assert.match(html, /aria-label="Send message"/);
  });

  it("still opens the command list when the student types a slash", () => {
    // The palette opens from the typed text, not the button (ChatInput handleChange).
    const source = read("src/components/chat/ChatInput.tsx");
    assert.match(source, /setPaletteOpen\(next\.startsWith\("\/"\) && !next\.includes\(" "\)\)/);
  });
});

describe("the chat page frame (SH3)", () => {
  it("is shared by all four chat pages", () => {
    for (const { page } of CHAT_PAGES) {
      const source = read(page);
      assert.match(source, /<ChatPageFrame\b/, `${page} uses ChatPageFrame`);
      assert.doesNotMatch(source, /<PageIntro\b/, `${page} leaves the intro to the frame`);
    }
  });

  it("keeps the intro for screen readers only on a phone, and shows it on a desktop", async () => {
    const { ChatPageFrame } = await import("./ChatPageFrame");
    const html = renderToString(
      <ChatPageFrame eyebrow="Sage coaching" title="Talk through the next step" description="Plan for today.">
        <p>chat</p>
      </ChatPageFrame>,
    );
    assert.match(html, /<div class="max-md:sr-only [^"]*"><section class="page-hero">/);
    assert.match(html, /<h1 class="page-title">Talk through the next step<\/h1>/);
  });

  it("is measured in a browser inside each role's own <main>", () => {
    const harness = read("e2e/harness/chat-phone-first.tsx");
    assert.ok(existsSync(join(ROOT, "e2e/chat-phone-first.spec.ts")), "the spec that measures it");
    for (const { layout } of CHAT_PAGES) {
      const main = mainClasses(read(layout));
      assert.ok(harness.includes(`"${main}"`), `the harness carries ${layout}'s main classes: ${main}`);
    }
    const note = /<p data-demo-note=""[^>]*>\s*([^<]+?)\s*<\/p>/.exec(read("src/app/(teacher)/layout.tsx"))?.[1];
    assert.ok(note && harness.includes(note), `the harness repeats the demo note: ${note}`);
  });
});
