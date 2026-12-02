import { test, expect } from "@playwright/test";

test("landing and discovery pages render", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/SKOR/i);
  await page.goto("/discover");
  await expect(page.locator("body")).toContainText(/discover|competition|tournament/i);
});

test("prediction centre exposes prediction actions for fixtures", async ({ page }) => {
  await page.goto("/predict");
  await expect(page.locator("body")).toContainText(/predict/i);
  const fixtures = page.locator("[data-testid='fixture-card'], article");
  if (await fixtures.count()) {
    await expect(page.getByRole("button", { name: /predict/i }).first()).toBeVisible();
  }
});

test("protected organizer page redirects anonymous users", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
});

test("login page has working form controls", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("textbox").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /sign in|login/i })).toBeVisible();
});
