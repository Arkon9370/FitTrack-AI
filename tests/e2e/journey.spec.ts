import { expect, test, type Page } from "@playwright/test";
import { navTo, newUser } from "./helpers";

/** A dashboard summary card by its exact label. */
function summary(page: Page, label: string) {
  return page.getByText(label, { exact: true }).locator("..");
}

async function fillExercise(page: Page, index: number, name: string, minutes: string) {
  const row = page.getByRole("group", { name: `Exercise ${index}` });
  await row.getByLabel("Exercise name").fill(name);
  await row.getByLabel("Duration (min)").fill(minutes);
}

async function fillFood(page: Page, index: number, name: string, qty: string, unit: string) {
  const row = page.getByRole("group", { name: `Food ${index}` });
  await row.getByLabel("Food name").fill(name);
  await row.getByLabel("Quantity").fill(qty);
  await row.getByLabel("Unit").selectOption(unit);
}

test("log a day, preview nutrition, re-open and edit it, view and delete it", async ({ page }, testInfo) => {
  await newUser(page, testInfo, "journey");

  // --- log today ---
  await page.getByRole("link", { name: /Input Your Progress/ }).click();
  await expect(page.getByRole("heading", { name: "Input Your Progress" })).toBeVisible();
  await page.getByLabel("Weight (kg)").fill("71.5");
  await fillExercise(page, 1, "Run", "30");
  await fillFood(page, 1, "Rice", "1", "cup");
  await page.getByRole("button", { name: "Add Food" }).click();
  await fillFood(page, 2, "Egg", "2", "piece(s)");

  await page.getByRole("button", { name: "Estimate nutrition" }).click();
  await expect(page.getByRole("group", { name: "Food 1" })).toContainText("~205 kcal");
  await expect(page.getByText(/Food total/)).toContainText("~361 kcal");

  await page.getByRole("button", { name: "Save Progress" }).click();
  await expect(page.getByText("Progress saved!")).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard$/);

  // --- dashboard reflects it, charts render ---
  await expect(summary(page, "Calories Consumed")).toContainText("361");
  await expect(summary(page, "Current Weight")).toContainText("71.5 kg");
  await expect(page.locator(".recharts-surface").first()).toBeVisible();
  await page.getByRole("button", { name: "7d" }).click();
  await expect(page.getByRole("button", { name: "7d" })).toHaveAttribute("aria-pressed", "true");

  // --- re-open: the form is pre-filled with the stored day ---
  await page.getByRole("link", { name: /Input Your Progress/ }).click();
  await expect(page.getByRole("heading", { name: "Edit Your Progress" })).toBeVisible();
  await expect(page.getByLabel("Weight (kg)")).toHaveValue("71.5");
  await expect(page.getByRole("group", { name: "Exercise 1" }).getByLabel("Exercise name")).toHaveValue("Run");
  await expect(page.getByRole("group", { name: "Food 2" }).getByLabel("Food name")).toHaveValue("Egg");
  await expect(page.getByRole("group", { name: "Food 1" })).toContainText("medium confidence");

  // --- edit: remove the egg, change the run, keep the weight ---
  await page.getByRole("button", { name: /Remove food 2/ }).click();
  await page.getByRole("group", { name: "Exercise 1" }).getByLabel("Duration (min)").fill("45");
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(summary(page, "Calories Consumed")).toContainText("205");
  await expect(summary(page, "Current Weight")).toContainText("71.5 kg");

  // --- day view with macros and confidence ---
  await navTo(page, "Progress");
  await page.getByRole("list").getByRole("link").first().click();
  await expect(page.getByRole("table", { name: /Food with estimated calories/ })).toContainText("Rice");
  await expect(page.getByRole("table", { name: /Food with estimated calories/ })).not.toContainText("Egg");
  await expect(page.getByRole("table", { name: "Exercises" })).toContainText("45 min");

  // --- delete ---
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete day" }).click();
  await expect(page).toHaveURL(/\/progress$/);
  await expect(page.getByText("No workouts logged yet.")).toBeVisible();
});

test("an AI failure keeps the typed food, saves the rest, and can be retried", async ({ page }, testInfo) => {
  await newUser(page, testInfo, "aifail");
  await page.goto("/progress/new");
  await page.getByLabel("Weight (kg)").fill("70");
  await fillExercise(page, 1, "Cycling", "20");
  await fillFood(page, 1, "Toast [mock:fail]", "2", "slice(s)");
  await page.getByRole("button", { name: "Save Progress" }).click();

  const warning = page.getByRole("alert").filter({ hasText: "food list was not changed" });
  await expect(warning).toBeVisible();
  // No auto-redirect past a warning (regression), and the typed food is still there.
  await page.waitForTimeout(1500);
  await expect(page).toHaveURL(/\/progress\/new/);
  await expect(page.getByRole("group", { name: "Food 1" }).getByLabel("Food name")).toHaveValue("Toast [mock:fail]");

  // Weight and exercise were saved.
  await page.goto("/dashboard");
  await expect(summary(page, "Current Weight")).toContainText("70 kg");
  await expect(summary(page, "Calories Burned")).not.toContainText(/^0$/);

  // Retry after fixing the input.
  await page.goto("/progress/new");
  await fillFood(page, 1, "Toast", "2", "slice(s)");
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(summary(page, "Calories Consumed")).toContainText("200");
});

test("future dates cannot be logged", async ({ page }, testInfo) => {
  await newUser(page, testInfo, "future");
  await page.goto("/progress/new?date=2999-01-01");
  // Falls back to today rather than opening a future day.
  await expect(page.getByLabel("Date")).not.toHaveValue("2999-01-01");
  await expect(page.getByLabel("Date")).toHaveAttribute("max", /\d{4}-\d{2}-\d{2}/);
});

test("generate, view and regenerate this week's plan", async ({ page }, testInfo) => {
  await newUser(page, testInfo, "plan");
  await navTo(page, "Plans");
  await expect(page.getByText("You haven't generated a fitness plan yet.")).toBeVisible();

  await page.getByRole("button", { name: "Suggest My Fitness Plan" }).click();
  await expect(page).toHaveURL(/\/plans\/[0-9a-f-]{36}$/);
  const planUrl = page.url();
  for (const day of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]) {
    await expect(page.getByRole("button", { name: new RegExp(day) })).toBeVisible();
  }
  await page.getByRole("button", { name: /Tuesday/ }).click();
  await expect(page.getByText("Breakfast").first()).toBeVisible();

  // Regenerating used to fail with an RLS error (no UPDATE policy).
  await page.getByRole("link", { name: "All plans" }).click();
  await page.getByRole("button", { name: "Regenerate This Week's Plan" }).click();
  await expect(page).toHaveURL(planUrl);
  await page.getByRole("link", { name: "All plans" }).click();
  await expect(page.locator('a[href^="/plans/"]')).toHaveCount(1);
});

test("edit profile updates the greeting and target", async ({ page }, testInfo) => {
  await newUser(page, testInfo, "profile", "Tester");
  await navTo(page, "Profile");
  await page.getByLabel("Display name").fill("Mira");
  await page.getByLabel("Target weight (kg)").fill("65");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Mira");
  await expect(summary(page, "Target Weight")).toContainText("65 kg");
});

test("layout fits the viewport without horizontal scrolling", async ({ page }, testInfo) => {
  await newUser(page, testInfo, "layout");
  for (const path of ["/dashboard", "/progress/new", "/progress", "/plans", "/profile"]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${path} overflows by ${overflow}px`).toBeLessThanOrEqual(0);
    // Regression: page wrappers zeroed the container's side padding, so text touched the screen edge.
    const left = await page.locator("main h1").first().evaluate((el) => el.getBoundingClientRect().left);
    expect(left, `${path} heading has no side gutter`).toBeGreaterThanOrEqual(12);
  }
  // Keyboard: the skip link is the first tab stop and moves focus to main.
  await page.goto("/dashboard");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
});

test("typing a date does not jump days mid-entry or drop unsaved food", async ({ page }, testInfo) => {
  await newUser(page, testInfo, "datefield");
  await page.goto("/progress/new");
  await fillFood(page, 1, "Apple", "1", "piece(s)");
  const date = page.getByLabel("Date");
  const before = await date.inputValue();

  // Editing the field alone must not navigate (regression: every keystroke opened a day).
  await date.fill("2026-01-01");
  await page.waitForTimeout(800);
  await expect(page).toHaveURL(/\/progress\/new$/);
  await expect(page.getByRole("group", { name: "Food 1" }).getByLabel("Food name")).toHaveValue("Apple");

  // Committing with unsaved edits asks first; dismissing keeps everything.
  page.once("dialog", (d) => d.dismiss());
  await date.press("Enter");
  await expect(page).toHaveURL(/\/progress\/new$/);
  await expect(date).toHaveValue(before);
  await expect(page.getByRole("group", { name: "Food 1" }).getByLabel("Food name")).toHaveValue("Apple");

  // Accepting opens that day.
  await date.fill("2026-01-01");
  page.once("dialog", (d) => d.accept());
  await date.press("Enter");
  await expect(page).toHaveURL(/date=2026-01-01$/);
});
