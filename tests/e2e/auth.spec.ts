import { expect, test } from "@playwright/test";
import { completeOnboarding, emailLink, PASSWORD, signUpAndConfirm, uniqueEmail } from "./helpers";

test("protected routes redirect to login and return afterwards", async ({ page }, testInfo) => {
  await page.goto("/progress/new?date=2026-12-01");
  await expect(page).toHaveURL(/\/login\?redirectTo=%2Fprogress%2Fnew%3Fdate%3D2026-12-01$/);

  const email = uniqueEmail(testInfo, "redirect");
  await signUpAndConfirm(page, email);
  await completeOnboarding(page);
  await page.getByRole("button", { name: /Log out/ }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/plans");
  await expect(page).toHaveURL(/\/login\?redirectTo=%2Fplans$/);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/plans$/);
});

test("login ignores an off-site redirectTo", async ({ page }, testInfo) => {
  const email = uniqueEmail(testInfo, "openredirect");
  await signUpAndConfirm(page, email);
  await completeOnboarding(page);
  await page.getByRole("button", { name: /Log out/ }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/login?redirectTo=//example.org/steal");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(new URL("/dashboard", testInfo.project.use.baseURL).toString());
});

test("sign up, confirm email, onboarding, log out", async ({ page }, testInfo) => {
  const email = uniqueEmail(testInfo, "signup");
  await signUpAndConfirm(page, email);
  await completeOnboarding(page, { displayName: "Asha" });
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Asha");
  await expect(page.getByRole("heading", { level: 1 })).not.toContainText("e2e-");

  await page.getByRole("button", { name: /Log out/ }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
});

test("password reset by email", async ({ page }, testInfo) => {
  const email = uniqueEmail(testInfo, "reset");
  await signUpAndConfirm(page, email);
  await completeOnboarding(page);
  await page.getByRole("button", { name: /Log out/ }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/login");
  await page.getByRole("link", { name: "Forgot your password?" }).click();
  // Both pages have an "Email" field; filling too early hits the login page's.
  await expect(page).toHaveURL(/\/forgot-password$/);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText(/a reset link is on its way/)).toBeVisible();

  await page.goto(await emailLink(email, /reset/i));
  await expect(page).toHaveURL(/\/reset-password$/);
  const newPassword = "new-horse-battery-7";
  await page.getByRole("textbox", { name: "New password", exact: true }).fill(newPassword);
  await page.getByLabel("Confirm new password").fill(newPassword);
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page).toHaveURL(/\/login\?notice=password_updated$/);

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Incorrect email or password" })).toBeVisible();

  await page.getByLabel("Password").fill(newPassword);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("an invalid reset link explains itself", async ({ page }) => {
  await page.goto("/reset-password");
  await expect(page.getByText("This reset link is invalid or has expired.")).toBeVisible();
  await page.goto("/auth/callback?code=not-a-real-code&next=/reset-password");
  await expect(page).toHaveURL(/\/login\?notice=link_expired$/);
});
