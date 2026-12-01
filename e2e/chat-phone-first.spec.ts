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
 * Two rules. Nothing of the chat is ever cut off: the message box, the AI line and the demo
 * notice sit inside the chat frame's own box, and when the screen cannot hold the header, the
 * conversation's minimum and the box, the page scrolls instead. And on a new conversation, where
 * the conversation may shrink to nothing, the box is on screen without scrolling.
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
  tabBar: Box;
  /** The raised Sage button in the middle of the tab bar, which pokes above it. */
  sageButton: Box;
  header: Box;
  mainContentTop: number;
  log: Box;
  aiLine: Box;
  demoNotice: Box | null;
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
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      rootFont: parseFloat(getComputedStyle(document.documentElement).fontSize),
      scrollY: window.scrollY,
      main: { scrollTop: main.scrollTop, overflow: main.scrollHeight - main.clientHeight },
      frame: toBox(document.querySelector("[data-chat-page] > .surface-section") as HTMLElement),
      // The message box: the bordered composer that holds the textarea and the Send button.
      composer: toBox(textarea.parentElement as HTMLElement),
      send: toBox(send),
      tabBar: toBox(document.querySelector("nav.app-mobile-nav") as HTMLElement),
      sageButton: toBox(document.querySelector("nav.app-mobile-nav a[aria-label='Open Sage chat'] > div") as HTMLElement),
      header: toBox(log.previousElementSibling as HTMLElement),
      mainContentTop: main.getBoundingClientRect().top + parseFloat(getComputedStyle(main).paddingTop),
      log: toBox(log),
      aiLine: toBox(aiLine),
      demoNotice: demoNotice ? toBox(demoNotice) : null,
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

/** Nothing of the chat is cut off, whatever the page's scroll position. */
function expectNothingClipped(m: PhoneMeasure, where: string): void {
  expectInside(m.composer, m.frame, `${where}: the message box inside the chat frame`);
  expectInside(m.send, m.frame, `${where}: Send inside the chat frame`);
  expectInside(m.aiLine, m.frame, `${where}: the AI line inside the chat frame`);
  if (m.demoNotice) expectInside(m.demoNotice, m.frame, `${where}: the demo notice inside the chat frame`);
  expect(m.aiLine.bottom - m.aiLine.top, `${where}: the AI line shows`).toBeGreaterThan(1);
  expect(m.aiLine.top, `${where}: the AI line is under the box`).toBeGreaterThanOrEqual(m.composer.bottom - 0.5);
  expect(m.aiLine.top - m.composer.bottom, `${where}: the AI line is next to the box`).toBeLessThanOrEqual(m.rootFont);
}

/** The box and the AI line are on screen, between the top bar's room and the tab bar. */
function expectBoxOnScreen(m: PhoneMeasure, where: string): void {
  expect(m.composer.top, `${where}: box top below the top bar's room`).toBeGreaterThanOrEqual(m.mainContentTop - 0.5);
  const floor = Math.min(m.tabBar.top, m.sageButton.top);
  expect(m.composer.bottom, `${where}: box bottom above the tab bar and its Sage button`).toBeLessThanOrEqual(floor - 0.5);
  expect(m.aiLine.bottom, `${where}: the AI line above the tab bar and its Sage button`).toBeLessThanOrEqual(floor - 0.5);
  expect(m.composer.left, `${where}: box inside the screen`).toBeGreaterThanOrEqual(0);
  expect(m.composer.right, `${where}: box inside the screen`).toBeLessThanOrEqual(m.viewport.width);
}

/** Scroll the page to its end, as a reader would, and measure again. */
async function scrolledToEnd(page: Page): Promise<PhoneMeasure> {
  await page.evaluate(() => {
    const main = document.getElementById("main-content") as HTMLElement;
    main.scrollTop = main.scrollHeight;
    window.scrollTo(0, document.documentElement.scrollHeight);
  });
  return measurePhone(page);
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

/** A new conversation on a phone: the box is on screen at once, and nothing else crowds it. */
async function expectPhoneFirst(page: Page, role: Role, where: string): Promise<void> {
  const m = await measurePhone(page);
  expect(m.scrollY, `${where}: the document never scrolls`).toBe(0);
  expect(m.main.scrollTop, `${where}: opens unscrolled`).toBe(0);
  expectNothingClipped(m, where);

  // The fallback, when the screen cannot hold the box: the page scrolls and shows all of it.
  const fits = m.main.overflow <= 1;
  expectBoxOnScreen(fits ? m : await scrolledToEnd(page), fits ? where : `${where} (scrolled)`);
  if (!fits) await page.evaluate(() => ((document.getElementById("main-content") as HTMLElement).scrollTop = 0));

  // One short row above the conversation: the chat header, one 2.75rem row and a 1px border.
  expect(m.title.right - m.title.left, `${where}: the page title is for screen readers only`).toBeLessThanOrEqual(1);
  expect(m.header.bottom - m.header.top, `${where}: the header is one row`).toBeLessThanOrEqual(2.75 * m.rootFont + 2);
  // Above the header: the 0.5rem gap, two 1px borders and, for a coordinator, the 1-line scope note.
  const note = role === "coordinator" ? 13 / 16 * m.rootFont * 1.34 + 0.5 * m.rootFont : 0;
  expect(m.log.top - m.mainContentTop, `${where}: the conversation starts under that one row`).toBeLessThanOrEqual(
    m.header.bottom - m.header.top + 0.5 * m.rootFont + note + 3,
  );
  // Words for a desktop keyboard are gone.
  expect(m.text, `${where}: no Commands word`).not.toContain("Commands");
  expect(m.text, `${where}: no Enter hint`).not.toContain("Enter to send");
  await expectCommands(page, role, where);

  // Every starter chip can be reached inside the conversation, never under the box.
  const chips = page.getByRole("group", { name: "Conversation starters" }).getByRole("button");
  const count = await chips.count();
  expect(count, `${where}: chips render`).toBeGreaterThan(0);
  for (const index of [0, count - 1]) {
    const chip = chips.nth(index);
    await chip.evaluate((el) => el.scrollIntoView({ block: "nearest" }));
    const box = await chip.boundingBox();
    const after = await measurePhone(page);
    expect(after.log.bottom, `${where}: the conversation ends above the box`).toBeLessThanOrEqual(after.composer.top + 0.5);
    if (fits) {
      expect(box!.y, `${where}: chip ${index} inside the conversation`).toBeGreaterThanOrEqual(after.log.top - 0.5);
      expect(box!.y + box!.height, `${where}: chip ${index} above the box`).toBeLessThanOrEqual(after.log.bottom + 0.5);
    }
    expect(box!.height, `${where}: chip ${index} is a 2.75rem target`).toBeGreaterThanOrEqual(2.75 * m.rootFont - 0.5);
  }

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

for (const { width, height } of PHONES) {
  for (const textScale of [100, 150]) {
    for (const role of ["student", "teacher"] as const) {
      test(`${role} chat at ${width}x${height}, text ${textScale}%: opens on the message box`, async ({ page }) => {
        await open(page, { width, height, role, textScale });
        await expectPhoneFirst(page, role, `${role} ${width}x${height} ${textScale}%`);
      });
    }
  }
}

// A new conversation must fit without scrolling for a student at every size tested. Staff have
// a third button, which wraps under the box at 320px with 150% text; there the page may scroll.
for (const { width, height } of PHONES) {
  for (const textScale of [100, 150]) {
    test(`student chat at ${width}x${height}, text ${textScale}%: the box is on screen without scrolling`, async ({ page }) => {
      await open(page, { width, height, textScale });
      const m = await measurePhone(page);
      expect(m.main.overflow, "nothing to scroll").toBeLessThanOrEqual(1);
      expectBoxOnScreen(m, `${width}x${height} ${textScale}%`);
    });
  }
}

for (const role of ["admin", "coordinator"] as const) {
  test(`${role} chat at 375x667: opens on the message box`, async ({ page }) => {
    await open(page, { width: 375, height: 667, role });
    await expectPhoneFirst(page, role, `${role} 375x667`);
  });
}

test("coordinator chat at 375x667: the scope line shows above the chat", async ({ page }) => {
  await open(page, { width: 375, height: 667, role: "coordinator" });
  const note = page.getByText("Sage cannot make changes from this account.", { exact: true });
  await expect(note).toBeVisible();
  const m = await measurePhone(page);
  const box = (await note.boundingBox())!;
  expect(box.y + box.height, "the line sits above the chat").toBeLessThanOrEqual(m.frame.top + 0.5);
  expect(box.height, "one short line").toBeLessThanOrEqual(13 / 16 * m.rootFont * 1.34 + 1);
});

test("student chat at 375x667 in dark: opens on the message box", async ({ page }) => {
  await open(page, { width: 375, height: 667, theme: "dark" });
  await expectPhoneFirst(page, "student", "dark 375x667");
});

for (const { width, height } of PHONES) {
  for (const textScale of [100, 150]) {
    test(`seeded conversation at ${width}x${height}, text ${textScale}%: the reader keeps four lines and nothing is cut`, async ({ page }) => {
      await open(page, { width, height, textScale, messages: 6 });
      const m = await measurePhone(page);
      expect(m.log.bottom - m.log.top, "the conversation keeps 7.5rem: four lines and its padding").toBeGreaterThanOrEqual(7.5 * m.rootFont - 1);
      expectNothingClipped(m, `${width}x${height} ${textScale}%`);
      const fits = m.main.overflow <= 1;
      expectBoxOnScreen(fits ? m : await scrolledToEnd(page), `${width}x${height} ${textScale}%`);
    });
  }
}

for (const textScale of [100, 150]) {
  test(`320x568, text ${textScale}%: four typed lines keep Send inside the frame and reachable`, async ({ page }) => {
    await open(page, { width: 320, height: 568, textScale });
    const box = page.getByRole("combobox", { name: "Message to Sage" });
    await box.fill("First line\nSecond line\nThird line\nFourth line\nFifth line");
    const send = page.getByRole("button", { name: "Send message" });
    await send.scrollIntoViewIfNeeded();
    const m = await measurePhone(page);
    expectNothingClipped(m, `typed ${textScale}%`);
    const floor = Math.min(m.tabBar.top, m.sageButton.top);
    expect(m.send.bottom, "Send above the tab bar once scrolled to").toBeLessThanOrEqual(floor - 0.5);
    expect(m.send.top, "Send below the top bar's room").toBeGreaterThanOrEqual(m.mainContentTop - 0.5);
    const height = await box.evaluate((el) => el.getBoundingClientRect().height);
    expect(height, "the box stops growing at 6rem on a phone").toBeLessThanOrEqual(6 * m.rootFont + 0.5);
  });
}

for (const textScale of [100, 150]) {
  test(`demo student at 375x667, text ${textScale}%: the privacy notice is inside the frame`, async ({ page }) => {
    await open(page, { width: 375, height: 667, textScale, demo: "student" });
    const m = await measurePhone(page);
    expect(m.demoNotice, "the demo notice renders").not.toBeNull();
    expectNothingClipped(m, `demo ${textScale}%`);
    const fits = m.main.overflow <= 1;
    expectBoxOnScreen(fits ? m : await scrolledToEnd(page), `demo ${textScale}%`);
  });
}

test("demo instructor at 375x667: the demo guide is not drawn over the chat, and the box is on screen", async ({ page }) => {
  await open(page, { width: 375, height: 667, role: "teacher", demo: "instructor" });
  await expect(page.getByRole("complementary", { name: "Demo guide" })).toBeHidden();
  await expectPhoneFirst(page, "teacher", "demo instructor 375x667");
});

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

test("375x667: the closed conversation list is out of the tab order and the reading order", async ({ page }) => {
  await open(page, { width: 375, height: 667 });
  const list = page.locator("#sage-conversations");
  await expect(list).toBeHidden();
  await page.getByRole("button", { name: "Show conversations" }).click();
  await expect(list).toBeVisible();
});

test("844x390 landscape: the box is on screen without scrolling", async ({ page }) => {
  await open(page, { width: 844, height: 390 });
  const m = await page.evaluate(() => {
    const r = (document.querySelector("textarea[aria-label='Message to Sage']") as HTMLElement).parentElement!.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, height: window.innerHeight, scrollY: window.scrollY };
  });
  expect(m.scrollY).toBe(0);
  expect(m.top).toBeGreaterThanOrEqual(0);
  expect(m.bottom).toBeLessThanOrEqual(m.height);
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
