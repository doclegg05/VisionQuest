import { test, expect } from "@playwright/test";
import type { BrowserContext } from "@playwright/test";
import type { PrismaClient } from "@prisma/client";
import { TOUR_STOPS } from "../src/lib/tour-stops";
import { E2E_JOURNEY_STUDENT, E2E_STUDENT } from "./fixtures";
import { loginContext } from "./helpers/auth";
import { createPrisma, resetStudentToDayOne } from "./helpers/db";

/**
 * E2E: the day-1 student journey.
 *
 * Requires the fixture seed (idempotent — reruns are safe):
 *
 *   npx tsx scripts/seed-e2e-users.ts
 *
 * Two fixture students split the journey at the point where today's product
 * actually splits it: the day-1 student exercises sign-in → welcome tour →
 * orientation; the established student (seeded confirmed goal) sees the
 * dashboard as home with exactly one "Current Target" and an actionable CTA.
 *
 * Two gaps this spec used to work around are now product behaviour it
 * asserts (fixed 2026-08-20, see src/lib/progression/welcome-routing.ts):
 *
 *  1. The flow no longer self-destructs. The (student) layout's
 *     ProgressionProvider still calls GET /api/progression on mount, and that
 *     call still creates the Progression row — but neither redirect reads
 *     that row any more, so the walkthrough survives the provider and a
 *     reload. This spec runs with nothing stubbed or aborted; if the
 *     self-destruct returns, it fails on the tour's first stop.
 *
 *  2. Leaving the tour does not loop. "Start orientation" records an
 *     explicit completion fact first, so the dashboard does not send the
 *     student back to the tour (FS2).
 *
 * FS10: the day-1 student is not approved (the seed and the reset below
 * remove any approval), so after the tour home and the tour itself both send
 * them to Orientation. The established student is approved by the seed and
 * sees home as before. e2e/first-day-journey.spec.ts walks an instructor's
 * approval through to home.
 */

test.describe("Day-1 student journey", () => {
  // These tests share one signed-in context, which exists per worker — so
  // splitting them across workers would mean one login per worker, all firing
  // at once from one IP. That makes concurrent writes to the same
  // RateLimitEntry row, and Postgres answers the losers with a write-conflict
  // 500. Serial keeps the file on one worker and one login, which is also how
  // CI runs it (playwright.config.ts sets workers: 1 under CI).
  test.describe.configure({ mode: "serial" });

  let prisma: PrismaClient;
  let studentContext: BrowserContext | undefined;

  /**
   * One signed-in context for the established student, shared by every test
   * that needs them, which saves a sign-in per test. /api/auth/login allows
   * 30 failed sign-ins per address and 5 per account per 15 minutes. A
   * sign-in that works gives its units back, so only failed ones add up to
   * an HTTP 429. Viewport is per-page, not per-context, so the 375px tests
   * still get a phone-sized page out of this same context.
   */
  test.beforeAll(async ({ browser }) => {
    prisma = createPrisma();
    studentContext = await loginContext(browser, E2E_STUDENT);
  });

  // Guarded: if beforeAll's login failed, teardown must not bury that real
  // error under a TypeError about an undefined context.
  test.afterAll(async () => {
    await studentContext?.close();
    await prisma?.$disconnect();
  });

  /** The shared signed-in context, or a clear error instead of `undefined`. */
  function signedIn(): BrowserContext {
    if (!studentContext) throw new Error("student context missing — beforeAll login failed");
    return studentContext;
  }

  /** A phone-sized page on the shared signed-in context. */
  async function phonePage() {
    const page = await signedIn().newPage();
    await page.setViewportSize({ width: 375, height: 812 });
    return page;
  }

  test("new student signs in, takes the welcome tour, and it ends at orientation", async ({ page }) => {
    // Restore true day-1 state BEFORE the browser touches anything, so the
    // walkthrough that follows is the student's real first session. (Reruns
    // need this: the previous run left a welcome-completion event behind.)
    const journeyStudent = await prisma.student.findUnique({
      where: { studentId: E2E_JOURNEY_STUDENT.login },
      select: { id: true },
    });
    expect(journeyStudent, "journey student must be seeded").toBeTruthy();
    await resetStudentToDayOne(prisma, journeyStudent!.id);

    // Real sign-in form — the actual day-1 entry path.
    await page.goto("/");
    await page.getByLabel(/username or email/i).fill(E2E_JOURNEY_STUDENT.login);
    await page.getByLabel("Password", { exact: true }).fill(E2E_JOURNEY_STUDENT.password);
    await page.getByRole("button", { name: /sign in to see what to do today/i }).click();

    // Login lands every student on /dashboard, which sends a day-1 student to
    // the welcome tour. Nothing is stubbed here: the ProgressionProvider that
    // used to end this walkthrough is mounted and firing.
    await page.waitForURL(/\/welcome/, { timeout: 20_000 });
    const main = page.locator("#main-content");

    // The tour's first stop: orientation, greeted by name.
    const firstStop = main.getByRole("heading", { name: /start with orientation/i });
    await expect(firstStop).toBeVisible();
    await expect(main.getByText(new RegExp(`hi, ${E2E_JOURNEY_STUDENT.displayName}`, "i"))).toBeVisible();

    // The self-destruct, reproduced on purpose: by now the mounted
    // ProgressionProvider has called GET /api/progression at least once, so
    // the student HAS a Progression row. A reload used to hand them to
    // /dashboard here. It must not.
    await expect
      .poll(
        async () =>
          prisma.progression.count({ where: { studentId: journeyStudent!.id } }),
        { message: "the provider should have created the Progression row", timeout: 15_000 },
      )
      .toBeGreaterThan(0);
    await page.reload();
    await expect(page).toHaveURL(/\/welcome/);
    await expect(firstStop).toBeVisible();

    // Next, then Back, returns to the first stop.
    const next = main.getByRole("button", { name: "Next", exact: true });
    const stepCount = (stop: number) => main.getByText(`Step ${stop} of ${TOUR_STOPS.length}`, { exact: true });
    await next.click();
    await expect(stepCount(2)).toBeVisible();
    await main.getByRole("button", { name: "Back", exact: true }).click();
    await expect(stepCount(1)).toBeVisible();
    await expect(firstStop).toBeVisible();

    // Walk every stop to the one closing button, one Next per stop, waiting
    // for each new count. Skip is not offered on the last stop.
    for (let stop = 2; stop <= TOUR_STOPS.length; stop += 1) {
      await next.click();
      await expect(stepCount(stop)).toBeVisible();
    }
    const startOrientation = main.getByRole("button", { name: "Start orientation", exact: true });
    await expect(startOrientation).toBeVisible();
    await expect(main.getByRole("button", { name: "Skip the tour", exact: true })).toHaveCount(0);

    // The tour ends at orientation.
    await startOrientation.click();
    await expect(page).toHaveURL(/\/orientation/, { timeout: 20_000 });
    await expect(main.getByRole("heading", { name: "Orientation", exact: true })).toBeVisible({
      timeout: 20_000,
    });

    // FS10: until an instructor approves orientation, home is closed. The
    // finished tour is what keeps this from looping: home sends the student to
    // Orientation (not back to the tour), and the tour sends them on to
    // Orientation too, never home. Wait for the Orientation heading before
    // judging the URL: this page group streams, so a redirect arrives AFTER the
    // shell, and a URL checked too early would still read /dashboard.
    const orientationHeading = main.getByRole("heading", { name: "Orientation", exact: true });
    await page.goto("/dashboard");
    await expect(orientationHeading).toBeVisible({ timeout: 20_000 });
    await expect(page).toHaveURL(/\/orientation/);

    await page.goto("/welcome");
    await expect(orientationHeading).toBeVisible({ timeout: 20_000 });
    await expect(page).toHaveURL(/\/orientation/);

    // The locked menu: Orientation and Help, and no Sage button.
    await expect(page.getByRole("link", { name: "Open Sage chat" })).toHaveCount(0);
  });

  test("student with an active plan sees exactly one next-step card with an actionable CTA", async () => {
    const page = await signedIn().newPage();
    try {
      await page.goto("/dashboard");

      // No welcome redirect — this student has a confirmed goal.
      await expect(page).toHaveURL(/\/dashboard/);

      // Exactly one next-step badge. ("Current Target" was renamed to plain
      // language on 2026-08-20 — the invariant this pins is the count, not
      // the wording.)
      // Scoped to #main-content on purpose: while a route segment streams,
      // React parks a second copy of the page in a hidden <div id="S:n"> at
      // the end of <body> for ~200 ms before swapping it in (reproduced
      // locally 2026-09-07 — the copy is outside <main>). Strict locators see
      // both; the student sees one. The invariant is what is inside <main>.
      const main = page.locator("#main-content");
      const nextStepBadge = main.getByText("Do this next", { exact: true });
      await expect(nextStepBadge).toHaveCount(1);
      await expect(nextStepBadge).toBeVisible();

      // ...with an actionable CTA. FS10: the established student's
      // orientation is done and approved (the seed asserts it), so the one
      // next step is past orientation: a real link inside the app, and not
      // back to Orientation. Which step it is belongs to the next-step
      // engine's own tests.
      const cta = main.getByTestId("current-target-cta");
      // Same transient-duplicate guard as the secondary-page loop below.
      await expect(cta).toHaveCount(1, { timeout: 20_000 });
      await expect(cta).toBeVisible();
      await expect(cta).toHaveAttribute("href", /^\/(?!orientation(?:$|[?#/]))/u);
      await expect(cta).not.toHaveText(/^\s*$/);
    } finally {
      await page.close();
    }
  });

  /**
   * The 2026-08-20 mobile review: at 375px the eight-step strip wrapped into
   * four rows of mostly-locked circles, and the full card rendered on all five
   * student pages, so every page's own content began a viewport down.
   *
   * These assert the fix where the fix applies — a real 375px viewport — and
   * they fail if either half regresses: the strip coming back on phones, or
   * the full card returning to the four secondary pages.
   */
  test.describe("journey strip at 375px", () => {
    test("dashboard collapses the 8-step strip to a one-step summary", async () => {
      const page = await phonePage();
      try {
        await page.goto("/dashboard");

        // The summary replaces the strip — not both, not neither.
        const main = page.locator("#main-content");
        const summary = main.getByTestId("journey-step-summary");
        await expect(summary).toBeVisible();
        await expect(summary).toContainText(/Step \d+ of \d+/);
        await expect(main.getByTestId("journey-steps")).toBeHidden();

        // The whole journey block must fit inside one phone screen's worth of
        // page. Measured in DOCUMENT coordinates on purpose: the chat-first
        // dashboard auto-scrolls to the composer, so viewport-relative y goes
        // negative here and a `y < 812` check would pass on an element that
        // had scrolled off the top — proving nothing.
        const journeyBottom = await page.evaluate(() => {
          const cta = document.querySelector('[data-testid="current-target-cta"]');
          if (!cta) return null;
          const rect = cta.getBoundingClientRect();
          return { top: rect.top + window.scrollY, bottom: rect.bottom + window.scrollY, height: rect.height };
        });
        expect(journeyBottom, "the CTA should be laid out").toBeTruthy();
        expect(
          journeyBottom!.bottom,
          "the whole journey block must fit in one 812px screen (the 8-circle strip needed ~4 rows)",
        ).toBeLessThan(812);
        // Touch target: the review's floor is 44px.
        expect(journeyBottom!.height).toBeGreaterThanOrEqual(44);
      } finally {
        await page.close();
      }
    });

    test("the four secondary pages carry the one-line variant, not the full card", async () => {
      const page = await phonePage();
      try {
        for (const path of ["/goals", "/learning", "/portfolio", "/career"]) {
          await page.goto(path);

          // Scoped to <main>: see the note in the next-step-card test above.
          const main = page.locator("#main-content");
          const cta = main.getByTestId("current-target-cta");
          // Poll for exactly one before touching it. A strict locator throws
          // the instant a second CTA exists, and during this page group's
          // streamed hydration a transient duplicate has been observed twice
          // (2026-09-05 on e81666d, 2026-09-07 on d8483f8). toHaveCount
          // retries until the DOM settles, and still fails if two persist —
          // the invariant is unchanged, only the timing is honest.
          await expect(cta, `${path} should render exactly one next-step CTA`).toHaveCount(1, {
            timeout: 20_000,
          });
          await expect(cta, `${path} should show the next step`).toBeVisible();
          await expect(cta, `${path} should name the next step`).toContainText(/Next:/);

          // The full card's parts must be absent here — that is the whole
          // point of the compact variant.
          await expect(main.getByText("Do this next", { exact: true })).toHaveCount(0);
          await expect(main.getByTestId("journey-step-summary")).toHaveCount(0);

          const box = await cta.boundingBox();
          expect(box, `${path}: the CTA should be laid out`).toBeTruthy();
          expect(box!.height, `${path}: 44px touch-target floor`).toBeGreaterThanOrEqual(44);
        }
      } finally {
        await page.close();
      }
    });
  });
});
