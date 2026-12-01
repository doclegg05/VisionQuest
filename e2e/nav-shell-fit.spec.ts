import { test, expect, type Page } from "@playwright/test";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * E2E: the app shell fits (task SH2 of the 2026-12-01 review findings plan).
 *
 * Two faults were seen on the live site. On a 375px phone the VisionQuest wordmark ran over the
 * notification bell, and on a 1280x800 laptop the teacher sidebar's last item, Sage, sat below
 * the visible part of the nav. This spec renders the real NavBar with the real stylesheet (no
 * app server) and measures painted boxes: each box is clipped by every ancestor that hides
 * overflow, so a logo or title that spills out of its column counts where it is drawn, and a
 * clipped one counts only for what shows.
 *
 * Fonts. The app's fonts (DM Serif Display, Outfit) come from next/font at build time and are
 * not in the repo or node_modules, and this spec does not fetch them. So the harness names two
 * stand-ins that Playwright's Linux dependencies install: Liberation Serif for the title (Times
 * metrics, "VisionQuest" is 5.00em) and DejaVu Sans for the rest (a wide sans, so "Log out" is
 * measured wider than Outfit draws it). Georgia, the app's first fallback, draws "VisionQuest"
 * at 5.40em, so every "whole title" check also requires 8% spare room. How DM Serif Display
 * itself fits is unproven here.
 *
 * Text size. A raised browser text size is stood in for by a larger root font size. Media
 * queries in px, including Tailwind's `md` (48rem, which media queries read against the
 * browser's initial font size, not the root's), do not move with it here, whereas a browser's
 * own text-size setting can move rem/em media queries. So these runs keep the phone bar on
 * screen at every width below 768px, which is the harder case for the bar.
 */

const ORIGIN = "https://nav-shell-harness.test";
const LONG_NAME = "Maria-Guadalupe Hernandez-Castillo";
const GEORGIA_HEADROOM = 5.4 / 5.0;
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
  /** Student orientation finished (the default) or not. Unfinished puts Orientation in the main menu. */
  oriented?: boolean;
  /** Student nav phase. An unfinished orientation means phase 1 or 2 in the app (computeNavPhase). */
  phase?: 1 | 2 | 3;
  /** FS10: the student's orientation waits on an instructor, so the menu is locked. */
  locked?: boolean;
}

function shell(theme: Theme, textScale: number): string {
  return `<!doctype html><html lang="en" data-theme="${theme}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css">
<style>:root{--font-display:"Liberation Serif","Times New Roman";--font-body:"DejaVu Sans",Verdana}html{font-size:${textScale}%}</style></head>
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
    phase: String(opts.phase ?? 3),
    oriented: opts.oriented === false ? "0" : "1",
    locked: opts.locked ? "1" : "0",
  });
  await page.goto(`${ORIGIN}/?${query}`);
  await page.waitForSelector("aside[aria-label='Main navigation']", { state: "attached" });
  // Logos must have their real size, and fonts must be in, before anything is measured.
  await page.waitForFunction(() => [...document.images].every((img) => img.complete && img.naturalWidth > 0));
  await page.evaluate(() => document.fonts.ready);
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Control {
  name: string;
  text: string;
  box: Box;
}

interface TopBarMeasure {
  bar: Box;
  wordmark: Box | null;
  wordmarkTruncated: boolean;
  wordmarkWidth: number;
  brandWidth: number;
  logos: { wvae: Box | null; spokes: Box | null };
  firstRightControl: Box;
  bell: Box;
  logout: Control;
  controls: Control[];
}

async function measureTopBar(page: Page): Promise<TopBarMeasure> {
  return page.evaluate(() => {
    const toBox = (r: DOMRect | Box): Box => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    const bar = document.querySelector(".app-mobile-topbar") as HTMLElement;

    // A box clipped by each ancestor whose overflow hides content, up to the bar; null if nothing shows.
    const painted = (start: Element, rect: DOMRect | Box): Box | null => {
      let box: Box | null = toBox(rect);
      for (let el: Element | null = start; el && box; el = el.parentElement) {
        const style = getComputedStyle(el);
        if (style.display === "none") return null;
        if (style.overflowX !== "visible" || style.overflowY !== "visible") {
          const clip = el.getBoundingClientRect();
          const next: Box = {
            left: Math.max(box.left, clip.left),
            top: Math.max(box.top, clip.top),
            right: Math.min(box.right, clip.right),
            bottom: Math.min(box.bottom, clip.bottom),
          };
          box = next.right - next.left > 0.5 && next.bottom - next.top > 0.5 ? next : null;
        }
        if (el === bar) break;
      }
      return box;
    };

    const walker = document.createTreeWalker(bar, NodeFilter.SHOW_TEXT);
    let textNode: Text | null = null;
    while (walker.nextNode()) {
      if (walker.currentNode.textContent?.trim() === "VisionQuest") {
        textNode = walker.currentNode as Text;
        break;
      }
    }
    if (!textNode?.parentElement) throw new Error("no VisionQuest wordmark in the top bar");
    const title = textNode.parentElement;
    const range = document.createRange();
    range.selectNodeContents(textNode);

    const plate = (file: string) => {
      const img = bar.querySelector(`img[src$='${file}']`);
      const host = img?.parentElement;
      return host ? painted(host, host.getBoundingClientRect()) : null;
    };

    const brandLink = bar.firstElementChild?.querySelector("a") as HTMLElement;
    const right = bar.lastElementChild as HTMLElement;
    const visible = (el: HTMLElement) => getComputedStyle(el).display !== "none" && el.getBoundingClientRect().width > 0;
    const describe = (el: HTMLElement) => ({
      name: el.getAttribute("aria-label") ?? el.textContent?.trim() ?? el.tagName,
      text: el.innerText.trim(),
      box: toBox(el.getBoundingClientRect()),
    });
    const rightControls = [...right.querySelectorAll<HTMLElement>("a, button")].filter(visible);
    const logout = rightControls[rightControls.length - 1];
    const bell = right.querySelector("button[aria-label^='Notifications']") as HTMLElement;

    return {
      bar: toBox(bar.getBoundingClientRect()),
      wordmark: painted(title, range.getBoundingClientRect()),
      wordmarkTruncated: title.scrollWidth > title.clientWidth + 0.5,
      wordmarkWidth: title.scrollWidth,
      brandWidth: brandLink.getBoundingClientRect().width,
      logos: { wvae: plate("wvae-logo.png"), spokes: plate("spokes-logo.png") },
      firstRightControl: toBox(rightControls[0].getBoundingClientRect()),
      bell: toBox(bell.getBoundingClientRect()),
      logout: describe(logout),
      controls: [...bar.querySelectorAll<HTMLElement>("a, button")].filter(visible).map(describe),
    };
  });
}

function intersects(a: Box, b: Box): boolean {
  return a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
}

/** Every check that holds at any width and any text size. */
function expectBarSound(m: TopBarMeasure, where: string): void {
  expect(m.wordmark, `${where}: some of the wordmark must show`).not.toBeNull();
  expect(m.wordmark!.right, `${where}: wordmark clears the first control`).toBeLessThanOrEqual(m.firstRightControl.left + 0.5);
  for (const logo of [m.logos.wvae, m.logos.spokes]) {
    if (logo) expect(logo.right, `${where}: logo clears the first control`).toBeLessThanOrEqual(m.firstRightControl.left + 0.5);
  }
  // The order of giving way: WVAE first, then SPOKES, and the title only once both are gone.
  if (m.logos.wvae) expect(m.logos.spokes, `${where}: WVAE shows only while SPOKES does`).not.toBeNull();
  if (m.logos.wvae || m.logos.spokes) expect(m.wordmarkTruncated, `${where}: title cut while a logo shows`).toBe(false);
  // "Log out" keeps its word, 12px or more from the bell.
  expect(m.logout.text, `${where}: Log out keeps its word`).toBe("Log out");
  expect(m.logout.box.left - m.bell.right, `${where}: gap between the bell and Log out`).toBeGreaterThanOrEqual(11.5);
  for (const [index, c] of m.controls.entries()) {
    expect(c.box.bottom - c.box.top, `${where}: ${c.name} height`).toBeGreaterThanOrEqual(44);
    // The brand link (first) may be narrow at 150%; it is a home link, 44px tall, never a lone icon.
    if (index > 0) expect(c.box.right - c.box.left, `${where}: ${c.name} width`).toBeGreaterThanOrEqual(44);
    expect(c.box.left, `${where}: ${c.name} inside the bar`).toBeGreaterThanOrEqual(m.bar.left);
    expect(c.box.right, `${where}: ${c.name} inside the bar`).toBeLessThanOrEqual(m.bar.right);
  }
  for (let i = 0; i < m.controls.length; i++) {
    for (let j = i + 1; j < m.controls.length; j++) {
      expect(intersects(m.controls[i].box, m.controls[j].box), `${where}: ${m.controls[i].name} overlaps ${m.controls[j].name}`).toBe(false);
    }
  }
}

/** The whole title shows, with room for one 8% wider (Georgia). */
function expectWholeTitle(m: TopBarMeasure, where: string): void {
  expect(m.wordmarkTruncated, `${where}: title is cut`).toBe(false);
  expect(m.brandWidth, `${where}: no room for a Georgia-width title`).toBeGreaterThanOrEqual(m.wordmarkWidth * GEORGIA_HEADROOM);
}

const PHONE_WIDTHS = [320, 360, 375, 390, 412, 430, 480, 640, 767];
const PHONE_ROLES = [
  { role: "student", path: "/chat" },
  { role: "teacher", path: "/teacher/chat" },
];

for (const theme of ["light", "dark"] as const) {
  for (const { role, path } of PHONE_ROLES) {
    for (const width of PHONE_WIDTHS) {
      test(`phone top bar, ${role}, ${theme}, ${width}px: nothing is drawn over anything`, async ({ page }) => {
        await open(page, { width, height: 800, role, path, theme });
        expectBarSound(await measureTopBar(page), `${role} ${theme} ${width}px`);
      });
    }
  }
}

for (const textScale of [125, 150]) {
  for (const width of PHONE_WIDTHS) {
    test(`phone top bar at ${width}px with text at ${textScale}%: nothing is drawn over anything`, async ({ page }) => {
      await open(page, { width, height: 800, role: "student", path: "/chat", textScale });
      expectBarSound(await measureTopBar(page), `${width}px at ${textScale}%`);
    });
  }
}

// The whole title, where the arithmetic leaves at least 8px to spare under the stand-in fonts
// (390px at 125% is the tightest kept, at 14px). At 320px and 125% the Georgia arithmetic is
// 3px short and the harness fonts only about 4px over, which a stand-in font cannot settle, so
// that row is held to the rule alone (the raised-text loop above): nothing overlaps, and the
// title is cut only once no logo shows.
const WHOLE_TITLE_ROWS: Array<[number, number]> = [
  [320, 100],
  [360, 100],
  [375, 100],
  [390, 100],
  [360, 125],
  [375, 125],
  [390, 125],
];
for (const [width, textScale] of WHOLE_TITLE_ROWS) {
  test(`phone top bar at ${width}px with text at ${textScale}% shows the whole title`, async ({ page }) => {
    await open(page, { width, height: 800, role: "student", path: "/chat", textScale });
    expectWholeTitle(await measureTopBar(page), `${width}px at ${textScale}%`);
  });
}

// One tap on the phone bar's Log out, with the request held open and then failed.
test("phone top bar: Log out shows Logging out… in place, then a failure that Dismiss puts away", async ({ page }) => {
  await open(page, { width: 375, height: 800, role: "student", path: "/chat" });
  const bar = page.locator(".app-mobile-topbar");
  const logout = bar.getByRole("button", { name: /^Log(ging)? out/ });
  const before = await measureTopBar(page);

  await logout.click();
  await expect(logout).toHaveText("Logging out…");
  await expect(logout).toBeDisabled();
  const label = await logout.evaluate((el) => ({ fitsWide: el.scrollWidth <= el.clientWidth, fitsTall: el.scrollHeight <= el.clientHeight }));
  expect(label, "Logging out… fits inside the pill").toEqual({ fitsWide: true, fitsTall: true });
  const during = await measureTopBar(page);
  expect(during.bar.right - during.bar.left, "the bar keeps its width").toBeCloseTo(before.bar.right - before.bar.left, 0);
  expect(during.logout.box.right - during.logout.box.left, "the pill keeps its width").toBeCloseTo(before.logout.box.right - before.logout.box.left, 0);
  expect(during.wordmark, "the title box does not move").toEqual(before.wordmark);

  await page.evaluate(() => window.__logoutRequest?.answer(500));
  const notice = page.getByRole("alert");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("We couldn't log you out. Please try again.");
  await expect(logout).toHaveText("Log out");
  const noticeBox = await notice.boundingBox();
  const logoutBox = await logout.boundingBox();
  expect(noticeBox && logoutBox, "both boxes measured").toBeTruthy();
  expect(noticeBox!.y, "the notice sits below the bar").toBeGreaterThanOrEqual(during.bar.bottom);
  expect(noticeBox!.y >= logoutBox!.y + logoutBox!.height || noticeBox!.y + noticeBox!.height <= logoutBox!.y, "the notice does not cover Log out").toBe(true);

  await notice.getByRole("button", { name: "Dismiss" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(logout).toBeFocused();
});

interface SidebarMeasure {
  aside: Box;
  nav: Box;
  last: Box;
  lastLabel: string;
  count: number;
  cue: boolean;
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
      cue: aside.querySelector("[data-scroll-cue='more-below']") !== null,
    };
  });
}

function expectInside(inner: Box, outer: Box, what: string): void {
  expect(inner.top, `${what}: top`).toBeGreaterThanOrEqual(outer.top - 0.5);
  expect(inner.bottom, `${what}: bottom`).toBeLessThanOrEqual(outer.bottom + 0.5);
}

// A 1280x800 screen leaves a page about 620 to 700px tall once browser chrome and the taskbar
// are counted, so the teacher list is checked at all three heights.
// The teacher runs with the long name, the longest staff footer.
for (const height of [650, 700, 800]) {
  test(`sidebar at 1280x${height}: a teacher with a long name sees Sage, the last item, without scrolling, and no cue`, async ({ page }) => {
    await open(page, { width: 1280, height, role: "teacher", path: "/teacher", name: LONG_NAME });
    const m = await measureSidebar(page);
    expect(m.lastLabel).toBe("Sage");
    expectInside(m.nav, m.aside, "the nav sits inside the sidebar");
    expectInside(m.last, m.nav, "Sage sits inside the nav's visible area");
    expect(m.cue, "no cue when nothing is below").toBe(false);
  });
}

// The longest list each role can have. Admin's ten items and the student's eleven do not fit,
// so those scroll; the check is that the last one can be reached.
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
      await expect
        .poll(async () => {
          const m = await measureSidebar(page);
          return m.last.bottom <= m.nav.bottom + 0.5 && m.last.top >= m.nav.top - 0.5;
        })
        .toBe(true);

      // Scrolling: back to the top, then to the end.
      await nav.evaluate((el) => {
        el.scrollTop = 0;
        el.scrollTop = el.scrollHeight;
      });
      const scrolled = await measureSidebar(page);
      expectInside(scrolled.last, scrolled.nav, "the last item after scrolling");
    });
  }
}

test("sidebar scroll cue: shown while a student's list runs past the bottom, gone at the end", async ({ page }) => {
  await open(page, { width: 1280, height: 650, role: "student", path: "/dashboard" });
  const nav = page.locator("aside[aria-label='Main navigation'] nav");
  const overflows = await nav.evaluate((el) => el.scrollHeight > el.clientHeight + 1);
  expect(overflows, "the student list should overflow a 650px page").toBe(true);
  await expect.poll(async () => (await measureSidebar(page)).cue).toBe(true);

  // The cue never takes a tap: the link under it still receives the click target.
  const hit = await page.evaluate(() => {
    const cue = document.querySelector("[data-scroll-cue='more-below']") as HTMLElement;
    const r = cue.getBoundingClientRect();
    return document.elementFromPoint(r.left + r.width / 2, r.bottom - 4)?.closest("[data-scroll-cue]") === null;
  });
  expect(hit, "the cue must not catch taps").toBe(true);

  await nav.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect.poll(async () => (await measureSidebar(page)).cue).toBe(false);
});

// Orientation unfinished: the menu every new student sees (FS7 puts Orientation third in the
// main menu, so it leads the More sheet). Run at the narrowest phone and the largest text size
// above. computeNavPhase keeps an unoriented student below phase 3, so these use phase 2, the
// longest list such a student can have.
const UNORIENTED = { role: "student", oriented: false, phase: 2 } as const;
const NARROWEST_PHONE = PHONE_WIDTHS[0];

for (const textScale of [100, 150]) {
  test(`orientation unfinished, phone top bar at ${NARROWEST_PHONE}px with text at ${textScale}%: nothing is drawn over anything`, async ({ page }) => {
    await open(page, { ...UNORIENTED, width: NARROWEST_PHONE, height: 800, path: "/orientation", textScale });
    expectBarSound(await measureTopBar(page), `unoriented ${NARROWEST_PHONE}px at ${textScale}%`);
  });

  test(`orientation unfinished, More sheet at ${NARROWEST_PHONE}px with text at ${textScale}%: Orientation is the first link and every link fits`, async ({ page }) => {
    await open(page, { ...UNORIENTED, width: NARROWEST_PHONE, height: 800, path: "/dashboard", textScale });
    await page.getByRole("button", { name: "More navigation options" }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    const links = sheet.getByRole("link");
    await expect(links.first()).toHaveText("Orientation");
    await expect(links.first()).toHaveAttribute("href", "/orientation");
    const sheetBox = await sheet.boundingBox();
    expect(sheetBox, "the sheet is measured").toBeTruthy();
    expect(sheetBox!.x, "the sheet starts on screen").toBeGreaterThanOrEqual(0);
    expect(sheetBox!.x + sheetBox!.width, "the sheet ends on screen").toBeLessThanOrEqual(NARROWEST_PHONE + 0.5);
    for (const link of await links.all()) {
      const box = await link.boundingBox();
      const label = (await link.textContent())?.trim() ?? "";
      expect(box, `${label}: measured`).toBeTruthy();
      expect(box!.height, `${label}: height`).toBeGreaterThanOrEqual(44);
      expect(box!.x, `${label}: inside the sheet`).toBeGreaterThanOrEqual(sheetBox!.x - 0.5);
      expect(box!.x + box!.width, `${label}: inside the sheet`).toBeLessThanOrEqual(sheetBox!.x + sheetBox!.width + 0.5);
    }
  });

  test(`orientation unfinished, sidebar at 1280x800 with text at ${textScale}%: Orientation is third and the last item is reachable`, async ({ page }) => {
    await open(page, { ...UNORIENTED, width: 1280, height: 800, path: "/dashboard", textScale });
    const nav = page.locator("aside[aria-label='Main navigation'] nav");
    await expect(nav.locator("a").nth(2)).toHaveText("Orientation");
    await expect(nav.locator("a", { hasText: "Orientation" })).toHaveCount(1);
    const before = await measureSidebar(page);
    expect(before.lastLabel).toBe("Help");
    expectInside(before.nav, before.aside, "the nav sits inside the sidebar");
    await nav.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    const scrolled = await measureSidebar(page);
    expectInside(scrolled.last, scrolled.nav, "the last item after scrolling");
  });
}

// On a sheet page the phone More button is the "you are here" tab, as it is for staff.
test(`orientation unfinished, on Orientation at ${NARROWEST_PHONE}px: the More button is marked current`, async ({ page }) => {
  await open(page, { ...UNORIENTED, width: NARROWEST_PHONE, height: 800, path: "/orientation" });
  // On a sheet page the name goes on to say which page is open, so match its start.
  const more = page.getByRole("button", { name: /^More navigation options/ });
  await expect(more.locator("span")).toHaveClass(/text-success/);
  await expect(more.locator("div.rounded-full")).toHaveCount(1);
  await more.click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Orientation" })).toHaveAttribute("aria-current", "page");
});

// A button cannot be aria-current, so the More button's name says which sheet page is open.
test(`orientation unfinished at ${NARROWEST_PHONE}px: the More button's name says Orientation on Orientation, and is plain on Home`, async ({ page }) => {
  await open(page, { ...UNORIENTED, width: NARROWEST_PHONE, height: 800, path: "/orientation" });
  const more = page.getByRole("button", { name: /^More navigation options/ });
  await expect(more).toHaveAccessibleName(/, you are on Orientation$/);

  await open(page, { ...UNORIENTED, width: NARROWEST_PHONE, height: 800, path: "/dashboard" });
  await expect(page.getByRole("button", { name: /^More navigation options/ })).toHaveAccessibleName("More navigation options");
});

// FS10: while an instructor has not approved orientation, the menu holds Orientation, Help,
// Settings and Log out on the sidebar, the phone bar and the More sheet, and there is no Sage
// button or mini chat. A locked student is below phase 3 in the app, so phase 1 is used.
const LOCKED = { role: "student", oriented: false, phase: 1, locked: true } as const;
const LOCKED_LINKS = ["/orientation", "/help", "/settings"];

test(`orientation locked, phone at ${NARROWEST_PHONE}px: the bar shows Orientation and Help and no Sage`, async ({ page }) => {
  await open(page, { ...LOCKED, width: NARROWEST_PHONE, height: 800, path: "/orientation" });
  const bar = page.locator("nav.app-mobile-nav");
  await expect(bar.getByRole("link")).toHaveText(["Orientation", "Help"]);
  await expect(page.getByRole("link", { name: "Open Sage chat" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Sage chat/ })).toHaveCount(0);
  for (const link of await bar.getByRole("link").all()) {
    const box = await link.boundingBox();
    expect(box!.height, "a 44px target").toBeGreaterThanOrEqual(44);
  }
  expectBarSound(await measureTopBar(page), `locked ${NARROWEST_PHONE}px`);
});

test(`orientation locked, More sheet at ${NARROWEST_PHONE}px: Settings and Log out, and no closed page`, async ({ page }) => {
  await open(page, { ...LOCKED, width: NARROWEST_PHONE, height: 800, path: "/orientation" });
  await page.getByRole("button", { name: /^More navigation options/ }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
  await expect(sheet.getByText("More pages open after your instructor approves your orientation.")).toBeVisible();
  await expect(sheet.getByRole("button", { name: /Log out/ })).toBeVisible();
  for (const link of await sheet.getByRole("link").all()) {
    expect(LOCKED_LINKS).toContain(await link.getAttribute("href"));
  }
});

test("orientation locked, sidebar at 1280x800: Orientation, Help, Settings and Log out, and no Sage button", async ({ page }) => {
  await open(page, { ...LOCKED, width: 1280, height: 800, path: "/help" });
  const aside = page.locator("aside[aria-label='Main navigation']");
  await expect(aside.locator("nav a")).toHaveText(["Orientation", "Help"]);
  await expect(aside.getByText("More pages open after your instructor approves your orientation.")).toBeVisible();
  await expect(aside.getByRole("link", { name: "Settings" })).toBeVisible();
  await expect(aside.getByRole("button", { name: /Log out/ }).first()).toBeVisible();
  for (const link of await aside.locator("nav a").all()) {
    expect(LOCKED_LINKS).toContain(await link.getAttribute("href"));
  }
  await expect(page.getByRole("button", { name: /Sage chat/ })).toHaveCount(0);
});
