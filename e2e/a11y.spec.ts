import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { composite, contrastRatio, parseColor } from "../src/lib/wcag-contrast";

/**
 * E2E: Automated accessibility scans (axe-core) for public routes.
 *
 * This is the gate behind `npm run test:a11y`, consumed by the /a11y-pipeline
 * workflow. Scans assert zero violations against the WCAG 2.0/2.1 A+AA
 * rulesets — fix the page, never filter the rule.
 *
 * Scope: public routes only. Authenticated pages are scanned by
 * e2e/a11y-authenticated.spec.ts against seeded fixture users
 * (scripts/seed-e2e-users.ts); that spec stays in the CI soak lane until
 * today's authenticated pages meet the zero-violation bar — see the notes in
 * that file and the e2e job in .github/workflows/ci.yml.
 */
const PUBLIC_ROUTES = [
  { path: "/", name: "landing page" },
  { path: "/teacher-register", name: "teacher registration" },
  { path: "/forgot-password", name: "forgot password" },
  // The SPOKES intake pair. /intake is the highest-stakes public page in the
  // product: it is reached by QR code off a printed flyer, so it is opened on
  // a phone, once, by an adult who may be filling out the first form of their
  // enrollment. A missing label or an unreachable control there is a student
  // who does not enrol. /verify/document is the other half of that flow.
  //
  // Heads-up for whoever sees this go red first: /intake currently declares no
  // id on any form control, and its <label>s are siblings carrying no htmlFor,
  // so axe's `label` rule should fire on ~10 controls (the signature input has
  // no label element at all). That is a real defect in the page, not in this
  // list — fix the page, never filter the rule.
  { path: "/intake", name: "SPOKES intake form" },
  { path: "/verify/document", name: "document verification" },
] as const;

/**
 * Both themes, set explicitly. The default follows the device, so an unset
 * cookie would scan whichever appearance the runner happens to report.
 */
const THEMES = ["light", "dark"] as const;

test.describe("Accessibility — public routes (WCAG 2.x A/AA)", () => {
  // The general scan runs with this link off screen. Check its keyboard-only state directly.
  for (const theme of THEMES) {
    test(`the focused skip link is readable and works in ${theme} mode`, async ({ page, context, baseURL }) => {
      await context.addCookies([{ name: "vq-theme", value: theme, url: baseURL! }]);
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await page.keyboard.press("Tab");
      const link = page.getByRole("link", { name: "Skip to main content" });
      await expect(link).toBeFocused();
      await expect(link).toBeInViewport();
      const paint = await link.evaluate((element) => {
        const style = getComputedStyle(element);
        return { text: style.color, background: style.backgroundColor, height: element.getBoundingClientRect().height };
      });
      const background = parseColor(paint.background);
      expect(background.a).toBe(1);
      expect(contrastRatio(composite(parseColor(paint.text), background), composite(background, background))).toBeGreaterThanOrEqual(4.5);
      expect(paint.height).toBeGreaterThanOrEqual(44);
      await link.press("Enter");
      await expect(page.locator("main#main-content:target")).toBeVisible();
    });
  }

  for (const theme of THEMES) for (const route of PUBLIC_ROUTES) {
    test(`${route.name} (${route.path}, ${theme}) has no axe violations`, async ({ page, context }) => {
      const { origin } = new URL(test.info().project.use.baseURL ?? "http://localhost:3000");
      await context.addCookies([{ name: "vq-theme", value: theme, url: origin }]);
      await page.goto(route.path);

      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();

      // Map violations to a compact shape so a failure prints the rule id,
      // impact, and offending selectors — gate-runner reports this verbatim.
      const violations = results.violations.map((violation) => ({
        id: violation.id,
        impact: violation.impact,
        nodes: violation.nodes.map((node) => node.target.join(" ")),
      }));

      expect(violations).toEqual([]);
    });
  }
});
