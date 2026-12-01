import { test, expect, type Page } from "@playwright/test";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * E2E: orientation ends on the right screen, from current facts, with one
 * completion save (FS7).
 *
 * The welcome video and the wizard are separate components on one page. The
 * wizard once read its items when the page opened and never heard that the
 * video finished, so a student who watched the video first was told to watch
 * it after their last step and completion was never saved. The video now
 * announces its saved completion on a window event, and the wizard's ending
 * reducer requests the save once. The unit tests prove the reducer; this plays
 * the wiring between the real components in a browser: the event, the last
 * step's dispatch, the effect's single POST, and focus on the end screen.
 */

const ORIGIN = "https://orientation-ending-harness.test";
let bundle = "";
let styles = "";

test.beforeAll(async () => {
  const root = process.cwd();
  const result = await build({
    entryPoints: [join(root, "e2e/harness/orientation-ending.tsx")],
    bundle: true, write: false, format: "iife", jsx: "automatic",
    alias: { "@": join(root, "src") },
    define: { "process.env.NODE_ENV": '"production"' },
    // Some imported modules read other env vars; give them an empty environment.
    banner: { js: 'var process = { env: { NODE_ENV: "production" } };' },
    logLevel: "silent",
  });
  bundle = result.outputFiles[0].text;
  const cssPath = join(root, "src/app/globals.css");
  styles = (await postcss([tailwind({ base: root })]).process(readFileSync(cssPath, "utf8"), { from: cssPath })).css;
});

const SHELL = `<!doctype html><html lang="en" data-theme="light"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css"></head>
<body><main class="app-main min-h-screen pb-28 pt-20"><div class="page-shell"><div id="root"></div></div></main>
<script src="/app.js"></script></body></html>`;

async function open(page: Page, scenario: "video-first" | "steps-first" | "sent"): Promise<void> {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route(`${ORIGIN}/**`, (route) => {
    const url = route.request().url();
    if (url.endsWith(".js")) return route.fulfill({ contentType: "text/javascript", body: bundle });
    if (url.endsWith(".css")) return route.fulfill({ contentType: "text/css", body: styles });
    if (url.endsWith(".mp4") || url.endsWith(".vtt") || url.endsWith(".jpg")) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: "text/html", body: SHELL });
  });
  await page.goto(`${ORIGIN}/?scenario=${scenario}`);
  await expect(page.getByText("Tour the classroom").first()).toBeVisible();
}

/** The video's `ended` event, as the player fires it when the video finishes. */
async function finishVideo(page: Page): Promise<void> {
  await page.locator("video").dispatchEvent("ended");
  await expect(page.getByText("Welcome video complete — 25 XP added.")).toBeVisible();
}

const markDone = (page: Page) => page.getByRole("button", { name: "Mark done. Your instructor will check it." });
const completePosts = (page: Page) => page.evaluate(() => window.__orientationHarness.completePosts);

test("the video first, then the last step: the complete screen, one completion save", async ({ page }) => {
  await open(page, "video-first");
  await finishVideo(page);
  expect(await completePosts(page)).toBe(0);

  await markDone(page).click();
  const heading = page.getByRole("heading", { name: "Orientation Complete!" });
  await expect(heading).toBeVisible();
  await expect(heading).toBeFocused();
  await expect.poll(() => completePosts(page)).toBe(1);
  // Nothing sends it again once the screen has settled.
  await page.waitForTimeout(500);
  expect(await completePosts(page)).toBe(1);
});

test("the steps first, then the video: one more step, then complete, one completion save", async ({ page }) => {
  await open(page, "steps-first");
  await markDone(page).click();
  const oneMore = page.getByRole("heading", { name: "One more step" });
  await expect(oneMore).toBeVisible();
  await expect(oneMore).toBeFocused();
  expect(await completePosts(page)).toBe(0);

  await finishVideo(page);
  await expect(page.getByRole("heading", { name: "Orientation Complete!" })).toBeVisible();
  await expect.poll(() => completePosts(page)).toBe(1);
  await page.waitForTimeout(500);
  expect(await completePosts(page)).toBe(1);
});

test("the last step sent for checking: the waiting screen, focus on its heading, no completion save", async ({ page }) => {
  await open(page, "sent");
  await markDone(page).click();
  const waiting = page.getByRole("heading", { name: "You did your part" });
  await expect(waiting).toBeVisible();
  await expect(waiting).toBeFocused();
  await expect(page.getByText("Sent to your instructor")).toBeVisible();
  await page.waitForTimeout(500);
  expect(await completePosts(page)).toBe(0);
});
