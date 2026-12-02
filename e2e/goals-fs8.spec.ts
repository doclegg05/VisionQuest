import { test, expect, type Page } from "@playwright/test";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * E2E: the Goals page's first save and its removal wiring (FS8), which a
 * server render cannot reach: focus, disabled state, router calls, and the
 * Undo notice. Renders the real components with the real stylesheet and no
 * app server; e2e/harness/goals-fs8.tsx stubs the network and the router.
 */

const ORIGIN = "https://goals-fs8-harness.test";
let bundle = "";
let styles = "";

test.beforeAll(async () => {
  const root = process.cwd();
  const stubs = join(root, "e2e/harness/next-stubs");
  const result = await build({
    entryPoints: [join(root, "e2e/harness/goals-fs8.tsx")],
    bundle: true,
    write: false,
    format: "iife",
    jsx: "automatic",
    alias: {
      "@": join(root, "src"),
      "next/link": join(stubs, "link.tsx"),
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

const SHELL = `<!doctype html><html lang="en" data-theme="light"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css"></head>
<body><main class="app-main min-h-screen pb-28 pt-20 md:ml-[19rem] md:pb-10 md:pr-5 md:pt-5"><div class="page-shell space-y-6">
<div id="root"></div></div></main><script src="/app.js"></script></body></html>`;

async function open(page: Page, query: string): Promise<void> {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.route(`${ORIGIN}/**`, (route) => {
    const url = route.request().url();
    if (url.endsWith(".js")) return route.fulfill({ contentType: "text/javascript", body: bundle });
    if (url.endsWith(".css")) return route.fulfill({ contentType: "text/css", body: styles });
    return route.fulfill({ contentType: "text/html", body: SHELL });
  });
  await page.goto(`${ORIGIN}/goals?${query}`);
}

const routerCalls = (page: Page) => page.evaluate(() => window.__routerCalls ?? []);
const requests = (page: Page) => page.evaluate(() => window.__goalRequests ?? []);

test("a goal Sage wrote down: Remove this goal opens Undo, and closing it saves and refreshes once", async ({ page }) => {
  await open(page, "case=proposed");
  await page.getByRole("button", { name: /^Remove this goal/ }).click();
  await expect(page.getByText("Get my GED")).toBeHidden();
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  expect(await routerCalls(page)).toEqual([]);

  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect.poll(() => requests(page)).toContain("PATCH /api/goals/m1");
  await expect.poll(() => routerCalls(page)).toEqual(["refresh"]);
});

test("the first save: one request, a disabled button while it runs, then the saved address", async ({ page }) => {
  await open(page, "case=empty");
  await page.getByLabel("What job do you want most?").fill("welder");
  const save = page.getByRole("button", { name: /Save my goal|Saving/ });
  // Two submits before React re-renders: the ref guard must stop the second.
  await page.locator("form").evaluate((form: HTMLFormElement) => {
    form.requestSubmit();
    form.requestSubmit();
  });
  await expect(save).toBeDisabled();
  await expect(save).toHaveText("Saving…");
  expect((await requests(page)).filter((r) => r === "POST /api/goals")).toHaveLength(1);

  await page.evaluate(() => window.__releaseCreate?.());
  await expect.poll(() => routerCalls(page)).toEqual(["replace:/goals?saved=1"]);
  expect((await requests(page)).filter((r) => r === "POST /api/goals")).toHaveLength(1);
});

test("a failed save: the fixed sentence, focus back on the field, and a retry is allowed", async ({ page }) => {
  await open(page, "case=empty&create=fail");
  const field = page.getByLabel("What job do you want most?");
  await field.fill("welder");
  await page.getByRole("button", { name: "Save my goal" }).click();
  await expect(page.getByRole("alert")).toHaveText("We couldn't save your goal. Check your internet, then try again.");
  await expect(field).toBeFocused();
  await expect(page.getByRole("button", { name: "Save my goal" })).toBeEnabled();
  expect(await routerCalls(page)).toEqual([]);
});

test("the empty page clears a leftover saved flag when it opens, so its save never targets its own address", async ({ page }) => {
  await open(page, "case=empty&saved=1");
  await expect(page.getByLabel("What job do you want most?")).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.location.search)).toBe("?case=empty");
  expect(await routerCalls(page)).toEqual([]);
});

test("the saved notice takes focus and clears the flag from the address without leaving", async ({ page }) => {
  await open(page, "case=saved&saved=1");
  const notice = page.getByRole("status").filter({ hasText: "is your Big Vision" });
  await expect(notice).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.location.search)).toBe("?case=saved");
  await expect(notice).toBeVisible();
  expect(await routerCalls(page)).toEqual([]);
});
