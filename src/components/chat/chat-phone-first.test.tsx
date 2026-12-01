import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";

import ChatInput from "./ChatInput";

// SH3: on a phone the chat opens on the message box. Below Tailwind's md
// breakpoint, the same one at which the app shell swaps its sidebar for the
// phone tab bar, the page intro is kept for screen readers only, the chat
// fills the space between the top bar and the tab bar, and the Commands
// button and the "Enter to send" hint go. A browser measures the result in
// e2e/chat-phone-first.spec.ts; these tests pin the rules that need no browser.

const ROOT = process.cwd();
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

const CHAT_PAGES = [
  { page: "src/app/(student)/chat/page.tsx", layout: "src/app/(student)/layout.tsx" },
  { page: "src/app/(teacher)/teacher/chat/page.tsx", layout: "src/app/(teacher)/layout.tsx" },
  { page: "src/app/(admin)/admin/chat/page.tsx", layout: "src/app/(admin)/layout.tsx" },
  { page: "src/app/(coordinator)/coordinator/chat/page.tsx", layout: "src/app/(coordinator)/layout.tsx" },
];

/** Tailwind spacing steps are a quarter rem. */
const remOf = (step: string) => Number(step) / 4;

/** The phone padding of a layout's <main>: the room it keeps for the top bar and the tab bar. */
function mainPadding(layoutSource: string): { top: number; bottom: number } {
  const main = /<main[\s\S]*?className="([^"]*app-main[^"]*)"/.exec(layoutSource)?.[1];
  assert.ok(main, "layout has an app-main <main>");
  const top = /(?:^|\s)pt-(\d+)(?:\s|$)/.exec(main)?.[1];
  const bottom = /(?:^|\s)pb-(\d+)(?:\s|$)/.exec(main)?.[1];
  assert.ok(top && bottom, `phone padding in "${main}"`);
  return { top: remOf(top), bottom: remOf(bottom) };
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
    assert.match(html, /<div class="max-md:sr-only"><section class="page-hero">/);
    assert.match(html, /<h1 class="page-title">Talk through the next step<\/h1>/);
  });

  it("sizes the chat to the room every role's shell leaves on a phone", async () => {
    const { PHONE_CHAT_FRAME, PHONE_CHAT_HEIGHT } = await import("./ChatPageFrame");
    const reserve = Number(/^max-md:h-\[max\(calc\(100dvh_-_([\d.]+)rem_-_env\(safe-area-inset-bottom\)\),\d+px\)\]$/.exec(PHONE_CHAT_HEIGHT)?.[1]);
    assert.ok(reserve > 0, PHONE_CHAT_HEIGHT);
    const shellTop = remOf(/\bmax-md:pt-(\d+)!/.exec(PHONE_CHAT_FRAME)?.[1] ?? "NaN");
    assert.match(PHONE_CHAT_FRAME, /\bmax-md:pb-0!/, "no page padding under the chat on a phone");
    for (const { layout } of CHAT_PAGES) {
      const { top, bottom } = mainPadding(read(layout));
      // The chat starts below the top bar's room and ends above the tab bar's room.
      assert.ok(reserve >= top + shellTop + bottom, `${layout}: ${reserve}rem covers ${top} + ${shellTop} + ${bottom}`);
    }
    const student = mainPadding(read("src/app/(student)/layout.tsx"));
    assert.equal(reserve, student.top + shellTop + student.bottom, "no more than the student shell needs");
  });

  it("is measured in a browser with the student layout's own <main>", () => {
    const harness = "e2e/harness/chat-phone-first.tsx";
    assert.ok(existsSync(join(ROOT, harness)), harness);
    const layoutMain = /<main[\s\S]*?className="([^"]*app-main[^"]*)"/.exec(read("src/app/(student)/layout.tsx"))?.[1];
    assert.ok(read(harness).includes(`className="${layoutMain}"`), "the harness uses the layout's main classes");
    assert.ok(existsSync(join(ROOT, "e2e/chat-phone-first.spec.ts")), "the spec that measures it");
  });
});
