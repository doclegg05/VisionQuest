import { test, expect } from "@playwright/test";

/**
 * E2E: Student login and Sage chat flow.
 *
 * Verifies that a student can:
 * 1. See the landing page
 * 2. Interact with the sign-in form on the landing page
 * 3. Submit credentials (expects error for invalid creds)
 * 4. Verify the auth error is displayed properly
 *
 * Note: Full login requires a seeded test user. This test verifies
 * the auth flow UI contract without requiring a real user in the DB.
 */
test.describe("Student login flow", () => {
  test("landing page loads with sign-in form", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "Take the next step toward a job.", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign in to see what to do today." }).first()).toBeVisible();
    await expect(page.getByLabel(/username or email/i)).toBeVisible();
    await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
  });

  test("sign-in form validates required fields", async ({ page }) => {
    await page.goto("/");

    const usernameInput = page.getByLabel(/username or email/i);
    const passwordInput = page.getByLabel("Password", { exact: true });
    const signInButton = page.getByRole("button", { name: "Sign in to see what to do today." }).first();

    await expect(usernameInput).toBeVisible();
    await expect(passwordInput).toBeVisible();
    await signInButton.click();

    await expect(usernameInput).toBeFocused();
    await expect(page).toHaveURL(/\/$/);
  });

  test("sign-in with invalid credentials shows error", async ({ page }) => {
    await page.goto("/");

    await page.getByLabel(/username or email/i).fill("nonexistent-user");
    await page.getByLabel("Password", { exact: true }).fill("wrongpassword");
    await page.getByRole("button", { name: /sign in to see what to do today/i }).click();

    await expect(
      page.getByText(/invalid|incorrect|not found|too many/i),
    ).toBeVisible({ timeout: 10_000 });
  });

  test("a shown password is hidden again when sign-in fails, and keeps what was typed", async ({ page }) => {
    await page.goto("/");

    const passwordInput = page.getByLabel("Password", { exact: true });
    await page.getByLabel(/username or email/i).fill("nonexistent-user");
    await passwordInput.fill("wrongpassword");

    await page.getByRole("button", { name: "Show password", exact: true }).click();
    await expect(passwordInput).toHaveAttribute("type", "text");

    await page.getByRole("button", { name: /sign in to see what to do today/i }).click();

    await expect(
      page.getByText(/invalid|incorrect|not found|too many/i),
    ).toBeVisible({ timeout: 10_000 });
    await expect(passwordInput).toHaveAttribute("type", "password");
    await expect(passwordInput).toHaveValue("wrongpassword");
    await expect(page.getByRole("button", { name: "Show password", exact: true })).toBeVisible();
  });
});

test.describe("Forgot password flow", () => {
  test("forgot password page loads", async ({ page }) => {
    await page.goto("/forgot-password");
    await expect(
      page.getByRole("heading", { name: /reset your password/i }),
    ).toBeVisible();
  });
});
