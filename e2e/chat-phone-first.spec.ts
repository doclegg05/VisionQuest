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
 * ChatWindow (e2e/harness/chat-phone-first.tsx says which parts are stand-ins) with the real
 * stylesheet, no app server, and measures painted boxes.
 *
 * Fonts and text size work as in e2e/nav-shell-fit.spec.ts: stand-in fonts the Playwright Linux
 * dependencies install, and a raised text size stood in for by a larger root font size. Media
 * queries in rem read the browser's initial font size, not the root's, so these runs keep the
 * phone layout at every width below 768px. That matches the app: the chat's phone layout and the
 * shell's tab bar read the same `md`, so they switch together at any text size.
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

type Theme = "light" | "dark";

interface Options {
  width: number;
  height: number;
  role?: "student" | "teacher";
  theme?: Theme;
  /** Root font size in percent, standing in for a raised browser text size. */
  textScale?: number;
}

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
  const path = role === "teacher" ? "/teacher/chat" : "/chat";
  await page.goto(`${ORIGIN}/?${new URLSearchParams({ role, path })}`);
  await page.getByRole("group", { name: "Conversation starters" }).waitFor({ state: "attached" });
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
  pageOverflow: number;
  composer: Box;
  tabBar: Box;
  topBar: Box;
  header: Box;
  /** Where the page's content starts: the top of <main> plus its padding (the top bar's room). */
  mainContentTop: number;
  log: Box;
  aiLine: Box;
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
    const aiLine = [...document.querySelectorAll("p")].find((p) => p.textContent?.trim().startsWith("Sage is an AI"));
    if (!aiLine) throw new Error("no AI line");
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      rootFont: parseFloat(getComputedStyle(document.documentElement).fontSize),
      scrollY: window.scrollY,
      pageOverflow: document.documentElement.scrollHeight - window.innerHeight,
      // The message box: the bordered composer that holds the textarea and the Send button.
      composer: toBox(textarea.parentElement as HTMLElement),
      tabBar: toBox(document.querySelector("nav.app-mobile-nav") as HTMLElement),
      topBar: toBox(document.querySelector(".app-mobile-topbar") as HTMLElement),
      header: toBox(log.previousElementSibling as HTMLElement),
      mainContentTop: (() => {
        const main = document.getElementById("main-content") as HTMLElement;
        return main.getBoundingClientRect().top + parseFloat(getComputedStyle(main).paddingTop);
      })(),
      log: toBox(log),
      aiLine: toBox(aiLine),
      title: toBox(document.querySelector("h1") as HTMLElement),
      text: document.body.innerText,
    };
  });
}

/** What holds on a phone at any width and text size, before anything is touched. */
async function expectPhoneFirst(page: Page, where: string): Promise<void> {
  const m = await measurePhone(page);
  expect(m.scrollY, `${where}: opens unscrolled`).toBe(0);
  expect(m.pageOverflow, `${where}: the page itself does not scroll`).toBeLessThanOrEqual(1);
  // The message box, whole, between the top bar and the tab bar.
  expect(m.composer.top, `${where}: box top below the top bar`).toBeGreaterThanOrEqual(m.topBar.bottom - 0.5);
  expect(m.composer.bottom, `${where}: box bottom above the tab bar`).toBeLessThanOrEqual(m.tabBar.top - 0.5);
  expect(m.composer.left, `${where}: box inside the screen`).toBeGreaterThanOrEqual(0);
  expect(m.composer.right, `${where}: box inside the screen`).toBeLessThanOrEqual(m.viewport.width);
  // One short line above the conversation: the chat header, one 44px row plus its padding.
  expect(m.title.right - m.title.left, `${where}: the page title is for screen readers only`).toBeLessThanOrEqual(1);
  expect(m.header.bottom - m.header.top, `${where}: the header is one row`).toBeLessThanOrEqual(44 + 2);
  // Above the header only the 0.5rem gap and two 1px borders.
  expect(m.log.top - m.mainContentTop, `${where}: the conversation starts under that one row`).toBeLessThanOrEqual(
    m.header.bottom - m.header.top + m.rootFont * 0.5 + 3,
  );
  // Sage is an AI and can be wrong: shown, right under the box, above the tab bar.
  expect(m.aiLine.bottom - m.aiLine.top, `${where}: the AI line shows`).toBeGreaterThan(1);
  expect(m.aiLine.top, `${where}: the AI line is under the box`).toBeGreaterThanOrEqual(m.composer.bottom - 0.5);
  expect(m.aiLine.top - m.composer.bottom, `${where}: the AI line is next to the box`).toBeLessThanOrEqual(m.rootFont);
  expect(m.aiLine.bottom, `${where}: the AI line is above the tab bar`).toBeLessThanOrEqual(m.tabBar.top - 0.5);
  // Desktop-only words are gone.
  expect(m.text, `${where}: no Commands`).not.toContain("Commands");
  expect(m.text, `${where}: no Enter hint`).not.toContain("Enter to send");
  await expect(page.getByRole("button", { name: "Open Sage commands" }), `${where}: no Commands button`).toHaveCount(0);

  // Every starter chip can be reached inside the conversation, never under the box. Where the
  // conversation is shorter than a chip (320x568 at 150%), the chip shows as much as it can.
  const chips = page.getByRole("group", { name: "Conversation starters" }).getByRole("button");
  const count = await chips.count();
  expect(count, `${where}: chips render`).toBeGreaterThan(0);
  for (const index of [0, count - 1]) {
    const chip = chips.nth(index);
    await chip.evaluate((el) => el.scrollIntoView({ block: "nearest" }));
    const box = await chip.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, height: r.height };
    });
    const after = await measurePhone(page);
    expect(after.scrollY, `${where}: reaching a chip scrolls the conversation, not the page`).toBe(0);
    expect(after.log.bottom, `${where}: the conversation ends above the box`).toBeLessThanOrEqual(after.composer.top + 0.5);
    const shown = Math.min(box.bottom, after.log.bottom) - Math.max(box.top, after.log.top);
    expect(shown, `${where}: chip ${index} shows inside the conversation`).toBeGreaterThanOrEqual(
      Math.min(box.height, after.log.bottom - after.log.top) - 1,
    );
    expect(box.height, `${where}: chip ${index} is a 44px target`).toBeGreaterThanOrEqual(44);
  }

  // The controls that stay are 44px targets.
  for (const name of ["Show conversations", "About Sage", "Upload file", "Send message"]) {
    const target = await page.getByRole(name === "About Sage" ? "link" : "button", { name }).first().boundingBox();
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
        await expectPhoneFirst(page, `${role} ${width}x${height} ${textScale}%`);
      });
    }
  }
}

test("student chat at 375x667 in dark: opens on the message box", async ({ page }) => {
  await open(page, { width: 375, height: 667, theme: "dark" });
  await expectPhoneFirst(page, "dark 375x667");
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

test("1280x800: the desktop chat keeps the intro, the Commands button and the Enter hint", async ({ page }) => {
  await open(page, { width: 1280, height: 800 });
  await expect(page.getByRole("button", { name: "Open Sage commands" })).toBeVisible();
  await expect(page.getByText("Commands", { exact: true })).toBeVisible();
  await expect(page.getByText("Enter to send · Shift+Enter for a new line")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Talk through the next step" })).toBeVisible();
  await expect(page.getByText("Your SPOKES coach")).toBeVisible();
  // The chat keeps its desktop height: max(72vh, 42rem) = 672px at 800px tall.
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
