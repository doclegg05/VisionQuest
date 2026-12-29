import { test, expect, type Page } from "@playwright/test";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * E2E: chat on a phone opens on the message box (task SH3 of the 2026-12-01 review findings plan).
 *
 * On a 375px phone the chat page showed about 630px of headings before the conversation, so a
 * student scrolled to find where to type. This spec renders the real NavBar, ChatPageFrame and
 * ChatWindow inside each role's own <main> classes (e2e/harness/chat-phone-first.tsx says which
 * parts are stand-ins) with the real stylesheet, no app server, and measures painted boxes.
 *
 * The rule. When chat opens, the message box, Send, the AI line and the newest content are on
 * screen, at every size. When the screen cannot hold everything, things give way from the top:
 * the header scrolls off first, then older lines; the first row of starter chips and the box
 * never do. A page that scrolls is fine; it must fit without scrolling only at 100% text. Nothing
 * in the chat is ever cut off by its frame. The open scroll jumps (log-scroll.ts), so no check
 * here waits on an animation.
 *
 * Fonts and text size work as in e2e/nav-shell-fit.spec.ts: stand-in fonts the Playwright Linux
 * dependencies install, and a raised text size stood in for by a larger root font size. Media
 * queries in rem read the browser's initial font size, not the root's, so these runs keep the
 * phone layout at every width below 768px. That matches the app: the chat's phone layout and the
 * shell's tab bar read the same `md`, so they switch together at any text size. Sizes the app
 * sets in rem are bounded here in rem (times the root font size), and px ones in px.
 */

const ORIGIN = "https://chat-phone-harness.test";
let bundle = "";
let styles = "";

test.beforeAll(async () => {
  const root = process.cwd();
  const stubs = join(root, "e2e/harness/next-stubs");
  const result = await build({
    entryPoints: [join(root, "e2e/harness/chat-phone-first.tsx")],
    bundle: true,
    write: false,
    format: "iife",
    jsx: "automatic",
    alias: {
      "@": join(root, "src"),
      "next/link": join(stubs, "link.tsx"),
      "next/image": join(stubs, "image.tsx"),
      "next/navigation": join(stubs, "navigation.ts"),
    },
    define: { "process.env.NODE_ENV": '"production"' },
    banner: { js: 'var process = { env: { NODE_ENV: "production" } };' },
    logLevel: "silent",
  });
  bundle = result.outputFiles[0].text;
  const cssPath = join(root, "src/app/globals.css");
  styles = (await postcss([tailwind({ base: root })]).process(readFileSync(cssPath, "utf8"), { from: cssPath })).css;
  styles += readFileSync(join(root, "src/app/mountain-pass.css"), "utf8");
});

type Role = "student" | "teacher" | "admin" | "coordinator";
type Theme = "light" | "dark";

interface Options {
  width: number;
  height: number;
  role?: Role;
  theme?: Theme;
  /** Root font size in percent, standing in for a raised browser text size. */
  textScale?: number;
  demo?: "student" | "instructor";
  /** How many messages the open conversation already has. */
  messages?: number;
}

const PATHS: Record<Role, string> = {
  student: "/chat",
  teacher: "/teacher/chat",
  admin: "/admin/chat",
  coordinator: "/coordinator/chat",
};

function shell(theme: Theme, textScale: number): string {
  return `<!doctype html><html lang="en" data-theme="${theme}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css">
<style>:root{--font-display:"Liberation Serif","Times New Roman";--font-body:"DejaVu Sans",Verdana}html{font-size:${textScale}%}</style></head>
<body><div id="root"></div><script src="/app.js"></script></body></html>`;
}

async function open(page: Page, opts: Options): Promise<void> {
  const role = opts.role ?? "student";
  await page.setViewportSize({ width: opts.width, height: opts.height });
  await page.route(`${ORIGIN}/**`, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith(".js")) return route.fulfill({ contentType: "text/javascript", body: bundle });
    if (url.pathname.endsWith(".css")) return route.fulfill({ contentType: "text/css", body: styles });
    if (url.pathname === "/brand/Color.svg" || url.pathname === "/brand/Reverse.svg") {
      return route.fulfill({ contentType: "image/svg+xml", body: readFileSync(join(process.cwd(), "public", url.pathname)) });
    }
    if (url.pathname.endsWith(".png")) {
      return route.fulfill({ contentType: "image/png", body: readFileSync(join(process.cwd(), "public", url.pathname)) });
    }
    return route.fulfill({ contentType: "text/html", body: shell(opts.theme ?? "light", opts.textScale ?? 100) });
  });
  const query = new URLSearchParams({ role, path: PATHS[role], messages: String(opts.messages ?? 0) });
  if (opts.demo) query.set("demo", opts.demo);
  await page.goto(`${ORIGIN}/?${query}`);
  if (opts.messages) {
    await expect(page.locator("[role='log']").getByText("Start with the resume draft.").first()).toBeVisible();
  } else {
    await page.getByRole("group", { name: "Conversation starters" }).waitFor({ state: "attached" });
  }
  await page.waitForFunction(() => [...document.images].every((img) => img.complete && img.naturalWidth > 0));
  await page.evaluate(() => document.fonts.ready);
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface PhoneMeasure {
  viewport: { width: number; height: number };
  rootFont: number;
  scrollY: number;
  main: { scrollTop: number; overflow: number };
  frame: Box;
  composer: Box;
  send: Box;
  topBar: Box;
  tabBar: Box;
  /** The raised Sage button in the middle of the tab bar, which pokes above it. */
  sageButton: Box;
  header: Box;
  log: Box;
  aiLine: Box;
  demoNotice: Box | null;
  firstChip: Box | null;
  title: Box;
  text: string;
}

async function measurePhone(page: Page): Promise<PhoneMeasure> {
  return page.evaluate(() => {
    const toBox = (el: Element): Box => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    };
    const textarea = document.querySelector("textarea[aria-label='Message to Sage']") as HTMLElement;
    const log = document.querySelector("[role='log']") as HTMLElement;
    const main = document.getElementById("main-content") as HTMLElement;
    const aiLine = [...document.querySelectorAll("p")].find((p) => p.textContent?.trim().startsWith("Sage is an AI"));
    if (!aiLine) throw new Error("no AI line");
    const send = document.querySelector("button[aria-label='Send message'], button[aria-label^='Stop']") as HTMLElement;
    const demoNotice = document.querySelector("[role='note']");
    const firstChip = document.querySelector("[role='group'][aria-label='Conversation starters'] button");
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      rootFont: parseFloat(getComputedStyle(document.documentElement).fontSize),
      scrollY: window.scrollY,
      main: { scrollTop: main.scrollTop, overflow: main.scrollHeight - main.clientHeight },
      frame: toBox(document.querySelector("[data-chat-page] > .surface-section") as HTMLElement),
      // The message box: the bordered composer that holds the textarea and the Send button.
      composer: toBox(textarea.parentElement as HTMLElement),
      send: toBox(send),
      topBar: toBox(document.querySelector(".app-mobile-topbar") as HTMLElement),
      tabBar: toBox(document.querySelector("nav.app-mobile-nav") as HTMLElement),
      sageButton: toBox(document.querySelector("nav.app-mobile-nav a[aria-label='Open Sage chat'] > div") as HTMLElement),
      header: toBox(log.previousElementSibling as HTMLElement),
      log: toBox(log),
      aiLine: toBox(aiLine),
      demoNotice: demoNotice ? toBox(demoNotice) : null,
      firstChip: firstChip ? toBox(firstChip) : null,
      title: toBox(document.querySelector("h1") as HTMLElement),
      text: document.body.innerText,
    };
  });
}

function expectInside(inner: Box, outer: Box, what: string): void {
  expect(inner.top, `${what}: top`).toBeGreaterThanOrEqual(outer.top - 0.5);
  expect(inner.bottom, `${what}: bottom`).toBeLessThanOrEqual(outer.bottom + 0.5);
  expect(inner.left, `${what}: left`).toBeGreaterThanOrEqual(outer.left - 0.5);
  expect(inner.right, `${what}: right`).toBeLessThanOrEqual(outer.right + 0.5);
}

/** The visible band of a phone screen: under the top bar, above the tab bar and its raised Sage button. */
function expectOnScreen(box: Box, m: PhoneMeasure, what: string): void {
  expect(box.top, `${what}: below the top bar`).toBeGreaterThanOrEqual(m.topBar.bottom - 0.5);
  expect(box.bottom, `${what}: above the tab bar and its Sage button`).toBeLessThanOrEqual(Math.min(m.tabBar.top, m.sageButton.top) + 0.5);
  expect(box.left, `${what}: inside the screen`).toBeGreaterThanOrEqual(0);
  expect(box.right, `${what}: inside the screen`).toBeLessThanOrEqual(m.viewport.width);
}

/** Nothing of the chat is cut off by its frame, wherever the page is scrolled. */
function expectNothingClipped(m: PhoneMeasure, where: string): void {
  expectInside(m.composer, m.frame, `${where}: the message box inside the chat frame`);
  expectInside(m.send, m.frame, `${where}: Send inside the chat frame`);
  expectInside(m.aiLine, m.frame, `${where}: the AI line inside the chat frame`);
  if (m.demoNotice) expectInside(m.demoNotice, m.frame, `${where}: the demo notice inside the chat frame`);
  expect(m.aiLine.bottom - m.aiLine.top, `${where}: the AI line shows`).toBeGreaterThan(1);
  expect(m.aiLine.top, `${where}: the AI line is under the box`).toBeGreaterThanOrEqual(m.composer.bottom - 0.5);
  expect(m.aiLine.top - m.composer.bottom, `${where}: the AI line is next to the box`).toBeLessThanOrEqual(m.rootFont);
}

/** What holds the moment chat opens, at any size: the box, Send and the AI line on screen, nothing cut. */
function expectOpensOnBox(m: PhoneMeasure, where: string): void {
  expect(m.scrollY, `${where}: the document itself never scrolls`).toBe(0);
  expectNothingClipped(m, where);
  expectOnScreen(m.composer, m, `${where}: the message box`);
  expectOnScreen(m.send, m, `${where}: Send`);
  expectOnScreen(m.aiLine, m, `${where}: the AI line`);
}

async function expectCommands(page: Page, role: Role, where: string): Promise<void> {
  const commands = page.getByRole("button", { name: "Open Sage commands" });
  if (role === "student") {
    await expect(commands, `${where}: a student has no Commands button`).toHaveCount(0);
    return;
  }
  await expect(commands, `${where}: staff keep the Commands button`).toBeVisible();
  const box = await commands.boundingBox();
  expect(box!.width, `${where}: Commands width`).toBeGreaterThanOrEqual(44);
  expect(box!.height, `${where}: Commands height`).toBeGreaterThanOrEqual(44);
}

/**
 * A new conversation on a phone, read the moment it opens (the open scroll jumps, so nothing here
 * waits on an animation). `mustFit` is the 100% text cases, where the page has no scroll at all.
 */
async function expectNewChat(page: Page, role: Role, where: string, mustFit: boolean): Promise<void> {
  const m = await measurePhone(page);
  expectOpensOnBox(m, where);
  if (mustFit) expect(m.main.overflow, `${where}: the page does not scroll`).toBeLessThanOrEqual(1);

  // The first row of starter chips is in the conversation and on screen.
  expect(m.firstChip, `${where}: chips render`).not.toBeNull();
  expectInside(m.firstChip!, m.log, `${where}: the first chip inside the conversation`);
  expectOnScreen(m.firstChip!, m, `${where}: the first chip`);

  // One short row above the conversation: the chat header, one 2.75rem row and a 1px border.
  expect(m.title.right - m.title.left, `${where}: the page title is for screen readers only`).toBeLessThanOrEqual(1);
  expect(m.header.bottom - m.header.top, `${where}: the header is one row`).toBeLessThanOrEqual(2.75 * m.rootFont + 2);
  expect(m.text, `${where}: no Commands word`).not.toContain("Commands");
  expect(m.text, `${where}: no Enter hint`).not.toContain("Enter to send");
  await expectCommands(page, role, where);

  // The buttons sit together: all beside the box, or all under it, never split across rows.
  const rowTops = await Promise.all(
    [...(role === "coordinator" ? [] : ["Upload file"]), "Send message", ...(role === "student" ? [] : ["Open Sage commands"])].map(async (name) => (await page.getByRole("button", { name }).boundingBox())!.y),
  );
  expect(Math.max(...rowTops) - Math.min(...rowTops), `${where}: the buttons share one row`).toBeLessThanOrEqual(1);

  for (const [kind, name] of [["button", "Show conversations"], ["link", "About Sage"], ["button", "Send message"]] as const) {
    const target = await page.getByRole(kind, { name }).first().boundingBox();
    expect(target, `${where}: ${name} shows`).not.toBeNull();
    expect(target!.height, `${where}: ${name} height`).toBeGreaterThanOrEqual(44);
    expect(target!.width, `${where}: ${name} width`).toBeGreaterThanOrEqual(44);
  }
}

const PHONES = [
  { width: 375, height: 667 },
  { width: 320, height: 568 },
];

// Expected (see the SH3 round 3 and 4 arithmetic): every 100% case fits; at 150% the student and
// teacher at 320x568 pass by scrolling to the box, both at 375x667 fit at open. An empty
// conversation is never scrolled, so its first chip row sits at the top of the conversation.
// A reply streaming in cannot be staged here (the harness has no reply to stream), so "a reader
// who scrolled up is not moved by a chunk" is proven by log-scroll.test.ts only.
for (const { width, height } of PHONES) {
  for (const textScale of [100, 150]) {
    for (const role of ["student", "teacher"] as const) {
      test(`${role} chat at ${width}x${height}, text ${textScale}%: opens on the message box`, async ({ page }) => {
        await open(page, { width, height, role, textScale });
        await expectNewChat(page, role, `${role} ${width}x${height} ${textScale}%`, textScale === 100);
      });
    }
  }
}

for (const role of ["admin", "coordinator"] as const) {
  test(`${role} chat at 375x667: opens on the message box`, async ({ page }) => {
    await open(page, { width: 375, height: 667, role });
    await expectNewChat(page, role, `${role} 375x667`, true);
  });
}

test("student chat at 375x667 in dark: opens on the message box", async ({ page }) => {
  await open(page, { width: 375, height: 667, theme: "dark" });
  await expectNewChat(page, "student", "dark 375x667", true);
});

test("coordinator chat at 375x667: the scope line shows above the chat", async ({ page }) => {
  await open(page, { width: 375, height: 667, role: "coordinator" });
  const note = page.getByText("Sage cannot make changes from this account.", { exact: true });
  await expect(note).toBeVisible();
  const m = await measurePhone(page);
  const box = (await note.boundingBox())!;
  expect(box.y + box.height, "the line sits above the chat").toBeLessThanOrEqual(m.frame.top + 0.5);
  expect(box.height, "one short line").toBeLessThanOrEqual((13 / 16) * m.rootFont * 1.34 + 1);
});

// Expected: 100% fits at both sizes; 150% passes by scrolling.
for (const { width, height } of PHONES) {
  for (const textScale of [100, 150]) {
    test(`seeded conversation at ${width}x${height}, text ${textScale}%: opens on the box and the newest message`, async ({ page }) => {
      await open(page, { width, height, textScale, messages: 6 });
      const m = await measurePhone(page);
      expectOpensOnBox(m, `${width}x${height} ${textScale}%`);
      if (textScale === 100) expect(m.main.overflow, "the page does not scroll").toBeLessThanOrEqual(1);
      // Four lines of message text (leading-7, 1.75rem) plus 1rem of padding.
      expect(m.log.bottom - m.log.top, "the conversation keeps its 8rem minimum").toBeGreaterThanOrEqual(8 * m.rootFont - 1);
      // The newest message ends inside the visible part of the conversation.
      const newest = (await page.locator("[role='log']").getByText("Start with the resume draft.").last().boundingBox())!;
      expect(newest.y + newest.height, "the newest message ends above the box").toBeLessThanOrEqual(m.log.bottom + 0.5);
      expect(newest.y + newest.height, "the newest message ends below the top bar").toBeGreaterThanOrEqual(m.topBar.bottom);
    });
  }
}

for (const readingHistory of [false, true]) {
  test(`late read-aloud controls keep the reader at the ${readingHistory ? "top" : "end"} of the conversation`, async ({ page }) => {
    // Chrome can discover on-device voices after the conversation has opened.
    await page.addInitScript(() => {
      const synth = Object.assign(new EventTarget(), { getVoices: () => [], cancel() {} });
      Object.defineProperty(window, "speechSynthesis", { value: synth });
    });
    await open(page, { width: 320, height: 568, textScale: 150, messages: 6 });
    const log = page.getByRole("log");
    const endGap = () => log.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop);
    expect(await endGap()).toBeLessThanOrEqual(1);
    if (readingHistory) {
      await log.evaluate((el) => new Promise<void>((resolve) => {
        el.addEventListener("scroll", () => resolve(), { once: true });
        el.scrollTop = 0;
      }));
    }
    await page.evaluate(() => {
      Object.assign(window.speechSynthesis, {
        getVoices: () => [{ name: "Local", lang: "en-US", localService: true }],
      });
      window.speechSynthesis.dispatchEvent(new Event("voiceschanged"));
    });
    await expect(log.getByRole("button", { name: "Read out loud" })).toHaveCount(3);
    if (readingHistory) {
      expect(await log.evaluate((el) => el.scrollTop)).toBe(0);
    } else {
      await expect.poll(endGap).toBeLessThanOrEqual(1);
      const m = await measurePhone(page);
      const lastLine = await log.getByText("Start with the resume draft.").last().evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const rect = Array.from(range.getClientRects()).at(-1)!;
        return { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right };
      });
      expectInside(lastLine, m.log, "the newest line is in the conversation");
      expectOnScreen(lastLine, m, "the newest line");
      const button = (await log.getByRole("button", { name: "Read out loud" }).last().boundingBox())!;
      expect(button.height).toBeGreaterThanOrEqual(44);
      expect(button.y + button.height).toBeLessThanOrEqual(m.log.bottom + 0.5);
    }
  });
}

test("seeded conversation at 375x667, text 150%: New chat opens on the starter chips", async ({ page }) => {
  await open(page, { width: 375, height: 667, textScale: 150, messages: 6 });
  await page.getByRole("button", { name: "Show conversations" }).click();
  await page.getByRole("button", { name: "New chat" }).click();
  await page.getByRole("group", { name: "Conversation starters" }).waitFor();
  const m = await measurePhone(page);
  expect(m.firstChip, "chips render").not.toBeNull();
  expectInside(m.firstChip!, m.log, "the first chip inside the conversation");
  expectOnScreen(m.firstChip!, m, "the first chip");
  expectOpensOnBox(m, "new chat 150%");
});

for (const textScale of [100, 150]) {
  test(`320x568, text ${textScale}%: five typed lines keep Send inside the frame and reachable`, async ({ page }) => {
    await open(page, { width: 320, height: 568, textScale });
    const box = page.getByRole("combobox", { name: "Message to Sage" });
    await box.fill("First line\nSecond line\nThird line\nFourth line\nFifth line");
    const send = page.getByRole("button", { name: "Send message" });
    await send.scrollIntoViewIfNeeded();
    const m = await measurePhone(page);
    expectNothingClipped(m, `typed ${textScale}%`);
    expectOnScreen(m.send, m, `typed ${textScale}%: Send`);
    const height = await box.evaluate((el) => el.getBoundingClientRect().height);
    expect(height, "the box stops growing at 6rem on a phone").toBeLessThanOrEqual(6 * m.rootFont + 0.5);
  });
}

for (const textScale of [100, 150]) {
  test(`demo student at 375x667, text ${textScale}%: the privacy notice is inside the frame`, async ({ page }) => {
    await open(page, { width: 375, height: 667, textScale, demo: "student" });
    const m = await measurePhone(page);
    expect(m.demoNotice, "the demo notice renders").not.toBeNull();
    expectOpensOnBox(m, `demo ${textScale}%`);
  });
}

test("demo instructor at 375x667: one line replaces the demo guide, and the box is on screen", async ({ page }) => {
  await open(page, { width: 375, height: 667, role: "teacher", demo: "instructor" });
  await expect(page.getByRole("complementary", { name: "Demo guide" })).toBeHidden();
  await expect(page.getByText("Demo: other visitors can see these chats. Use made-up details only. A reply can take over a minute, so send once and wait.")).toBeVisible();
  await expectNewChat(page, "teacher", "demo instructor 375x667", true);
});

// Expected: 375x667 at 150% and 320x568 at 150% pass by scrolling, 320x568 at 100% fits until opened.
for (const [width, height, textScale] of [[375, 667, 150], [320, 568, 100], [320, 568, 150]] as const) {
  test(`staff command list at ${width}x${height}, text ${textScale}%: every command is reachable and nothing is cut`, async ({ page }) => {
    await open(page, { width, height, role: "teacher", textScale });
    await page.getByRole("button", { name: "Open Sage commands" }).click();
    const palette = page.getByRole("dialog", { name: "Sage command palette" });
    await expect(palette).toBeVisible();
    const options = palette.getByRole("option");
    const count = await options.count();
    expect(count, "the list has commands").toBeGreaterThan(1);
    const frame = (await measurePhone(page)).frame;
    expectInside((await palette.boundingBox().then((b) => ({ left: b!.x, top: b!.y, right: b!.x + b!.width, bottom: b!.y + b!.height }))), frame, "the list inside the chat frame");
    for (const index of [0, count - 1]) {
      const option = options.nth(index);
      // The element's own scroll, so <main>'s scroll padding (clear of both bars) is what places it.
      await option.evaluate((el) => el.scrollIntoView({ block: "center" }));
      const b = (await option.boundingBox())!;
      const m = await measurePhone(page);
      expectOnScreen({ left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height }, m, `command ${index}`);
    }
    // Keyboard: Up from the first command highlights the last, and it is shown.
    await options.first().evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.keyboard.press("ArrowUp");
    await expect(options.last()).toHaveAttribute("aria-selected", "true");
    const last = (await options.last().boundingBox())!;
    const m = await measurePhone(page);
    expectOnScreen({ left: last.x, top: last.y, right: last.x + last.width, bottom: last.y + last.height }, m, "the highlighted command");
    for (const index of [0, count - 1]) {
      expect((await options.nth(index).boundingBox())!.height, `command ${index} is a 44px row`).toBeGreaterThanOrEqual(44);
    }

    // A phone has no Escape key: Close shuts the list and puts focus back in the box.
    await palette.getByRole("button", { name: "Close" }).click();
    await expect(palette).toBeHidden();
    const box = page.getByRole("combobox", { name: "Message to Sage" });
    await expect(box).toBeFocused();
    // The Commands button put a "/" in the box; closing without a choice takes it away.
    await expect(box).toHaveValue("");
  });
}

// FS5's unit test proved the chip handler asks the box to fill and sends nothing; this taps a
// real chip and reads the real textarea.
test("375x667: a starter chip fills the message box, focuses it, and sends nothing", async ({ page }) => {
  await open(page, { width: 375, height: 667 });
  const chip = await page.evaluate(() => window.__chips[0]);
  const box = page.getByRole("combobox", { name: "Message to Sage" });

  await page.getByRole("group", { name: "Conversation starters" }).getByRole("button", { name: chip.label }).click();

  await expect(box).toHaveValue(chip.prefill);
  await expect(box).toBeFocused();
  const caret = await box.evaluate((el) => {
    const area = el as HTMLTextAreaElement;
    return { start: area.selectionStart, end: area.selectionEnd, length: area.value.length };
  });
  expect(caret, "the caret is at the end").toEqual({ start: caret.length, end: caret.length, length: chip.prefill.length });
  // Give a send every chance to start before checking none did.
  await page.waitForTimeout(500);
  const requests = await page.evaluate(() => window.__requests);
  expect(requests.filter((url) => url.startsWith("/api/chat/send")), "no message was sent").toEqual([]);
});

for (const [width, height] of [[375, 667], [1280, 800]]) {
  test(`${width}x${height}: removing an attachment by keyboard returns focus to the draft`, async ({ page }) => {
    await open(page, { width, height });
    const box = page.getByRole("combobox", { name: "Message to Sage" });
    await box.fill("Please check this draft");
    const input = page.locator('input[type="file"][aria-label="Upload file"]');
    for (const name of ["first.pdf", "second.pdf"]) {
      await page.getByRole("button", { name: "Upload file" }).focus();
      await input.setInputFiles({ name, mimeType: "application/pdf", buffer: Buffer.from("fixture") });
      await expect(page.getByRole("button", { name: `Remove attachment ${name}` })).toBeVisible();
      // Wait for the upload's own focus restoration before testing removal.
      await expect(box).toBeFocused();
    }
    for (const [name, key] of [["second.pdf", "Enter"], ["first.pdf", "Space"]]) {
      await box.press("Shift+Tab");
      const remove = page.getByRole("button", { name: `Remove attachment ${name}` });
      await expect(remove).toBeFocused();
      await remove.press(key);
      await expect(remove).toHaveCount(0);
      await expect(box).toBeFocused();
      await expect(box).toHaveValue("Please check this draft");
      await expect(page.getByRole("status").filter({ hasText: `${name} was removed.` })).toBeVisible();
    }
    // An error clears the removal status. The desktop keyboard hint is not another announcement.
    await input.setInputFiles({ name: "empty.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(0) });
    await expect(page.getByRole("alert").filter({ hasText: "This file is empty." })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: /Enter to send|was removed/ })).toHaveCount(0);
    if (width >= 768) await expect(page.getByText("Enter to send · Shift+Enter for a new line")).toBeVisible();
    expect(await page.evaluate(() => window.__requests.includes("/api/chat/send"))).toBe(false);
  });
}

test("375x667: the closed conversation list is out of the tab order and the reading order", async ({ page }) => {
  await open(page, { width: 375, height: 667 });
  const list = page.locator("#sage-conversations");
  await expect(list).toBeHidden();
  await page.getByRole("button", { name: "Show conversations" }).click();
  await expect(list).toBeVisible();
});

// A phone on its side is still below md. Expected: passes with the box on screen at open; the
// page has about 13px to scroll.
test("667x375 landscape phone: opens on the message box and a row of chips", async ({ page }) => {
  await open(page, { width: 667, height: 375 });
  await expectNewChat(page, "student", "landscape 667x375", false);
});

test("1280x800: the desktop chat keeps the intro, the Commands button and the Enter hint", async ({ page }) => {
  await open(page, { width: 1280, height: 800 });
  await expect(page.getByRole("button", { name: "Open Sage commands" })).toBeVisible();
  await expect(page.getByText("Commands", { exact: true })).toBeVisible();
  await expect(page.getByText("Enter to send · Shift+Enter for a new line")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Talk through the next step" })).toBeVisible();
  await expect(page.getByText("Your SPOKES coach")).toBeVisible();
  await expect(page.getByText("Chat with Sage", { exact: true })).toBeVisible();
  // The chat keeps its desktop height: max(72vh, min(42rem, 100dvh - 3rem)) = 672px at 800px tall.
  const height = await page.locator("[role='log']").evaluate((log) => {
    const root = log.closest(".relative.flex.overflow-hidden") as HTMLElement;
    return root.getBoundingClientRect().height;
  });
  expect(height).toBeCloseTo(672, 0);
});

declare global {
  interface Window {
    __requests: string[];
    __chips: { label: string; prefill: string }[];
  }
}
