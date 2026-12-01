import { test, expect, type Page } from "@playwright/test";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * E2E: the app shell fits (task SH2 of the 2026-12-01 review findings plan).
 *
 * Two faults were seen on the live site. On a 375px phone the VisionQuest wordmark ran over
 * the notification bell: BrandLockup's smallest size needs about 240px, and the top bar left
 * it about 190 once the bell and the "Log out" pill were placed, so the one-word title
 * overflowed its shrunken column. On a 1280x800 laptop the staff sidebar's last item, Sage,
 * sat below the sidebar's visible area: the header and 68px rows left the nav about 450px for
 * 490px of links.
 *
 * This spec renders the real NavBar with the real stylesheet (no app server) and measures
 * boxes with getBoundingClientRect. For the wordmark it measures the painted text, a Range
 * over the text clipped by every overflow-hidden ancestor, so a title that spills out of its
 * box counts as where it is drawn, and a truncated title counts as only what is visible.
 */

const ORIGIN = "https://nav-shell-harness.test";
const LONG_NAME = "Maria-Guadalupe Hernandez-Castillo";
let bundle = "";
let styles = "";

test.beforeAll(async () => {
  const root = process.cwd();
  const stubs = join(root, "e2e/harness/next-stubs");
  const result = await build({
    entryPoints: [join(root, "e2e/harness/nav-shell.tsx")],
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
    // Some imported modules read other env vars; give them an empty environment.
    banner: { js: 'var process = { env: { NODE_ENV: "production" } };' },
    logLevel: "silent",
  });
  bundle = result.outputFiles[0].text;
  const cssPath = join(root, "src/app/globals.css");
  styles = (await postcss([tailwind({ base: root })]).process(readFileSync(cssPath, "utf8"), { from: cssPath })).css;
});

type Theme = "light" | "dark";

interface ShellOptions {
  width: number;
  height: number;
  role: string;
  path: string;
  theme?: Theme;
  /** Root font size in percent, standing in for a raised browser text size. */
  textScale?: number;
  name?: string;
  oriented?: boolean;
}

// The font variables next/font sets in the app, named the same way, so the stack is the app's.
function shell(theme: Theme, textScale: number): string {
  return `<!doctype html><html lang="en" data-theme="${theme}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css">
<style>:root{--font-display:"DM Serif Display";--font-body:"Outfit"}html{font-size:${textScale}%}</style></head>
<body><div id="root"></div><main class="app-main min-h-screen pb-28 pt-20 md:ml-[19rem] md:pb-10 md:pr-5 md:pt-5"></main>
<script src="/app.js"></script></body></html>`;
}

async function open(page: Page, opts: ShellOptions): Promise<void> {
  const theme = opts.theme ?? "light";
  const textScale = opts.textScale ?? 100;
  await page.setViewportSize({ width: opts.width, height: opts.height });
  await page.route(`${ORIGIN}/**`, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith(".js")) return route.fulfill({ contentType: "text/javascript", body: bundle });
    if (url.pathname.endsWith(".css")) return route.fulfill({ contentType: "text/css", body: styles });
    if (url.pathname.endsWith(".png")) {
      return route.fulfill({ contentType: "image/png", body: readFileSync(join(process.cwd(), "public", url.pathname)) });
    }
    return route.fulfill({ contentType: "text/html", body: shell(theme, textScale) });
  });
  const query = new URLSearchParams({
    role: opts.role,
    path: opts.path,
    name: opts.name ?? LONG_NAME,
    phase: "3",
    oriented: opts.oriented === false ? "0" : "1",
  });
  await page.goto(`${ORIGIN}/?${query}`);
  await page.waitForSelector("aside[aria-label='Main navigation']", { state: "attached" });
  // Logos must have their real size before anything is measured.
  await page.waitForFunction(() => [...document.images].every((img) => img.complete && img.naturalWidth > 0));
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface TopBarMeasure {
  bar: Box;
  wordmark: Box | null;
  wordmarkTruncated: boolean;
  bell: Box;
  controls: Array<{ name: string; box: Box }>;
}

async function measureTopBar(page: Page): Promise<TopBarMeasure> {
  return page.evaluate(() => {
    const toBox = (r: DOMRect | Box): Box => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    const bar = document.querySelector(".app-mobile-topbar") as HTMLElement;

    // The wordmark's painted text: a Range over the text node, clipped by each ancestor
    // whose overflow hides content, up to the bar.
    const walker = document.createTreeWalker(bar, NodeFilter.SHOW_TEXT);
    let textNode: Text | null = null;
    while (walker.nextNode()) {
      if (walker.currentNode.textContent?.trim() === "VisionQuest") {
        textNode = walker.currentNode as Text;
        break;
      }
    }
    if (!textNode) throw new Error("no VisionQuest wordmark in the top bar");
    const range = document.createRange();
    range.selectNodeContents(textNode);
    let painted: Box | null = toBox(range.getBoundingClientRect());
    let truncated = false;
    for (let el = textNode.parentElement; el && painted; el = el.parentElement) {
      const style = getComputedStyle(el);
      if (style.overflowX !== "visible") {
        if (el.scrollWidth > el.clientWidth + 0.5) truncated = true;
        const clip = el.getBoundingClientRect();
        const next: Box = {
          left: Math.max(painted.left, clip.left),
          top: Math.max(painted.top, clip.top),
          right: Math.min(painted.right, clip.right),
          bottom: Math.min(painted.bottom, clip.bottom),
        };
        painted = next.right > next.left && next.bottom > next.top ? next : null;
      }
      if (el === bar) break;
    }

    const bell = bar.querySelector("button[aria-label^='Notifications']") as HTMLElement;
    const controls = [...bar.querySelectorAll<HTMLElement>("a, button")]
      .filter((el) => getComputedStyle(el).display !== "none")
      .map((el) => ({ name: el.getAttribute("aria-label") ?? el.textContent?.trim() ?? el.tagName, box: toBox(el.getBoundingClientRect()) }));
    return { bar: toBox(bar.getBoundingClientRect()), wordmark: painted, wordmarkTruncated: truncated, bell: toBox(bell.getBoundingClientRect()), controls };
  });
}

function intersects(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

const PHONE_WIDTHS = [320, 360, 375, 390, 412, 430, 480, 640, 767];
const PHONE_ROLES = [
  { role: "student", path: "/chat" },
  { role: "teacher", path: "/teacher/chat" },
];

for (const theme of ["light", "dark"] as const) {
  for (const { role, path } of PHONE_ROLES) {
    for (const width of PHONE_WIDTHS) {
      test(`phone top bar, ${role}, ${theme}, ${width}px: the wordmark clears the bell and every control fits`, async ({ page }) => {
        await open(page, { width, height: 800, role, path, theme });
        const m = await measureTopBar(page);
        expect(m.wordmark, "the wordmark must be visible").not.toBeNull();
        expect(intersects(m.wordmark!, m.bell), `wordmark ${JSON.stringify(m.wordmark)} overlaps bell ${JSON.stringify(m.bell)}`).toBe(false);
        expect(m.wordmark!.right).toBeLessThanOrEqual(m.bell.left);
        for (const { name, box } of m.controls) {
          expect(box.right - box.left, `${name} width`).toBeGreaterThanOrEqual(44);
          expect(box.bottom - box.top, `${name} height`).toBeGreaterThanOrEqual(44);
          expect(box.left, `${name} inside the bar`).toBeGreaterThanOrEqual(m.bar.left);
          expect(box.right, `${name} inside the bar`).toBeLessThanOrEqual(m.bar.right);
        }
        const { controls } = m;
        for (let i = 0; i < controls.length; i++) {
          for (let j = i + 1; j < controls.length; j++) {
            expect(intersects(controls[i].box, controls[j].box), `${controls[i].name} overlaps ${controls[j].name}`).toBe(false);
          }
        }
      });
    }
  }
}

// At the two widths the task names, the whole word shows; it is not cut to an ellipsis.
for (const width of [320, 375]) {
  test(`phone top bar at ${width}px shows the whole wordmark`, async ({ page }) => {
    await open(page, { width, height: 800, role: "student", path: "/chat" });
    const m = await measureTopBar(page);
    expect(m.wordmarkTruncated).toBe(false);
  });
}

// Raised browser text: the row cannot hold everything, so the wordmark may truncate, but it
// must never be drawn over the bell, and the buttons keep their size.
for (const textScale of [125, 150]) {
  for (const width of [320, 375, 390]) {
    test(`phone top bar at ${width}px with text at ${textScale}%: the wordmark clears the bell`, async ({ page }) => {
      await open(page, { width, height: 800, role: "student", path: "/chat", textScale });
      const m = await measureTopBar(page);
      expect(m.wordmark, "some of the wordmark must stay visible").not.toBeNull();
      expect(intersects(m.wordmark!, m.bell)).toBe(false);
      expect(m.bell.right - m.bell.left).toBeGreaterThanOrEqual(44);
    });
  }
}

interface SidebarMeasure {
  aside: Box;
  nav: Box;
  last: Box;
  lastLabel: string;
  count: number;
}

async function measureSidebar(page: Page): Promise<SidebarMeasure> {
  return page.evaluate(() => {
    const toBox = (r: DOMRect): Box => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    const aside = document.querySelector("aside[aria-label='Main navigation']") as HTMLElement;
    const nav = aside.querySelector("nav") as HTMLElement;
    const links = [...nav.querySelectorAll("a")];
    const last = links[links.length - 1];
    return {
      aside: toBox(aside.getBoundingClientRect()),
      nav: toBox(nav.getBoundingClientRect()),
      last: toBox(last.getBoundingClientRect()),
      lastLabel: last.textContent?.trim() ?? "",
      count: links.length,
    };
  });
}

function expectInside(inner: Box, outer: Box, what: string): void {
  expect(inner.top, `${what}: top`).toBeGreaterThanOrEqual(outer.top - 0.5);
  expect(inner.bottom, `${what}: bottom`).toBeLessThanOrEqual(outer.bottom + 0.5);
}

test("sidebar at 1280x800: a teacher sees Sage, the last item, without scrolling", async ({ page }) => {
  await open(page, { width: 1280, height: 800, role: "teacher", path: "/teacher" });
  const m = await measureSidebar(page);
  expect(m.lastLabel).toBe("Sage");
  expectInside(m.nav, m.aside, "the nav sits inside the sidebar");
  expectInside(m.last, m.nav, "Sage sits inside the nav's visible area");
});

// The longest list each role can have. Admin's ten items and the student's eleven do not fit
// in 800px, so those must scroll; the check is that the last one can be reached.
const SIDEBAR_ROLES = [
  { role: "student", path: "/dashboard", last: "Orientation" },
  { role: "teacher", path: "/teacher", last: "Sage" },
  { role: "admin", path: "/admin", last: "AI Review" },
  { role: "coordinator", path: "/coordinator", last: "Sage" },
];

for (const textScale of [100, 150]) {
  for (const { role, path, last } of SIDEBAR_ROLES) {
    test(`sidebar at 1280x800, ${role}, text ${textScale}%: the last item is reachable by keyboard and by scrolling`, async ({ page }) => {
      await open(page, { width: 1280, height: 800, role, path, textScale });
      const before = await measureSidebar(page);
      expect(before.lastLabel).toContain(last);
      expectInside(before.nav, before.aside, "the nav sits inside the sidebar");
      expect(before.nav.bottom - before.nav.top, "the nav keeps room for at least one row").toBeGreaterThanOrEqual(44);

      // Keyboard: start on the first nav link and Tab through to the last.
      const nav = page.locator("aside[aria-label='Main navigation'] nav");
      await nav.locator("a").first().focus();
      for (let i = 1; i < before.count; i++) await page.keyboard.press("Tab");
      await expect(nav.locator("a").last()).toBeFocused();
      await expect.poll(async () => {
        const m = await measureSidebar(page);
        return m.last.bottom <= m.nav.bottom + 0.5 && m.last.top >= m.nav.top - 0.5;
      }).toBe(true);

      // Scrolling: back to the top, then the nav scrolled to its end.
      await nav.evaluate((el) => {
        el.scrollTop = 0;
        el.scrollTop = el.scrollHeight;
      });
      const scrolled = await measureSidebar(page);
      expectInside(scrolled.last, scrolled.nav, "the last item after scrolling");
    });
  }
}
