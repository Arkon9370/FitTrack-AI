import { expect, test, type Page } from "@playwright/test";
import { navTo, newUser, signUpAndConfirm, uniqueEmail } from "./helpers";

const food = (page: Page, n: number) => page.getByRole("group", { name: `Food ${n}` });

test("landing page: own fonts load, icons sit beside the button text", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/");
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.toLowerCase());
  });
  expect(loaded.join()).toContain("fraunces");
  expect(loaded.join()).toContain("inter");
  const heading = await page.locator("h1").evaluate((el) => getComputedStyle(el).fontFamily.toLowerCase());
  expect(heading).toMatch(/^"?fraunces/);

  // The arrow used to drop onto its own line.
  const cta = page.getByRole("link", { name: /Start tracking free/ });
  const [box, icon] = [await cta.boundingBox(), await cta.locator("svg").boundingBox()];
  expect(Math.abs(icon!.y + icon!.height / 2 - (box!.y + box!.height / 2))).toBeLessThan(3);
  expect(box!.height).toBeLessThan(75);

  // Hero and feature sections share one left edge.
  const left = (sel: string) => page.locator(sel).first().evaluate((el) => Math.round(el.getBoundingClientRect().left));
  expect(await left("h1")).toBe(await left("h2"));
  expect(errors).toEqual([]);
});

test("describe a meal in plain language, then save it", async ({ page }, testInfo) => {
  await newUser(page, testInfo, "describe");
  await page.goto("/progress/new");
  await page.getByLabel("Describe your meal").fill("I went for a walk");
  await page.getByRole("button", { name: "Add to food list" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "No food found" })).toBeVisible();

  await page.getByLabel("Describe your meal").fill("2 eggs, a bowl of rice, a roti");
  await page.getByRole("button", { name: "Add to food list" }).click();
  await expect(food(page, 3).getByLabel("Food name")).toHaveValue("roti");
  await expect(food(page, 1).getByLabel("Quantity")).toHaveValue("2");
  await expect(food(page, 2).getByLabel("Unit")).toHaveValue("bowl");
  await expect(page.getByText(/Food total/)).toContainText("~481 kcal");

  await page.getByRole("button", { name: "Save Progress" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText("Calories Consumed", { exact: true }).locator("..")).toContainText("481");
});

test("one unbelievable food is named and left out; the rest is saved", async ({ page }, testInfo) => {
  await newUser(page, testInfo, "oversized");
  await page.goto("/progress/new");
  await food(page, 1).getByLabel("Food name").fill("Rice");
  await page.getByRole("button", { name: "Add Food" }).click();
  await food(page, 2).getByLabel("Food name").fill("Oat bar");
  await food(page, 2).getByLabel("Quantity").fill("40");
  await food(page, 2).getByLabel("Unit").selectOption("piece(s)");
  await page.getByRole("button", { name: "Save Progress" }).click();

  await expect(food(page, 2).getByRole("alert")).toContainText("40 piece(s) of Oat bar comes to about 6,000 kcal");
  await expect(page.getByText("Everything else was saved.")).toBeVisible();
  // Retrying cannot help, so it is not offered.
  await expect(page.getByRole("button", { name: /Retry/ })).toHaveCount(0);
  await expect(food(page, 1)).toContainText("~205 kcal");

  // Correcting the row clears its message and saves.
  await food(page, 2).getByLabel("Quantity").fill("2");
  await expect(food(page, 2).getByRole("alert")).toHaveCount(0);
  await page.getByRole("button", { name: /Save (Changes|Progress)/ }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText("Calories Consumed", { exact: true }).locator("..")).toContainText("505");
});

test("onboarding: clear messages, no underweight target; diet and allergies shape the plan", async ({ page }, testInfo) => {
  await signUpAndConfirm(page, uniqueEmail(testInfo, "needs"));
  await page.getByRole("button", { name: "Complete profile" }).click();
  await expect(page.getByText("Enter your age")).toBeVisible();
  await expect(page.getByText("Enter your height")).toBeVisible();

  await page.getByLabel("Age").fill("30");
  await page.getByLabel("Height (cm)").fill("165");
  await page.getByLabel("Current weight (kg)").fill("40");
  await page.getByLabel("Target weight (kg)").fill("30");
  await page.getByLabel("Fitness goal").selectOption("lose_weight");
  await page.getByRole("button", { name: "Complete profile" }).click();
  await expect(page.getByText(/underweight for your height\. Choose 50\.4 kg or more/)).toBeVisible();

  // A higher target with "lose weight" is allowed, with a hint and no deficit.
  await page.getByLabel("Target weight (kg)").fill("50.4");
  await expect(page.getByText(/Your target is not below your current weight/)).toBeVisible();
  await page.getByLabel("Diet").selectOption("vegetarian");
  await page.getByLabel("Food allergies").fill("oats");
  await page.getByRole("button", { name: "Complete profile" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("note")).toContainText("Your BMI is below the healthy range");
  await expect(page.getByText("Ready to work toward your goal?")).toHaveCount(0);

  await navTo(page, "Plans");
  await page.getByRole("button", { name: "Suggest My Fitness Plan" }).click();
  await expect(page).toHaveURL(/\/plans\/[0-9a-f-]{36}$/);
  await expect(page.getByText("Dal, rice and salad").first()).toBeVisible();
  await expect(page.getByText(/chicken|oats/i)).toHaveCount(0);
});

test("a plan made for an older goal is marked and can be updated", async ({ page }, testInfo) => {
  await newUser(page, testInfo, "stale");
  await navTo(page, "Plans");
  await page.getByRole("button", { name: "Suggest My Fitness Plan" }).click();
  await expect(page).toHaveURL(/\/plans\/[0-9a-f-]{36}$/);
  const planUrl = page.url();

  await navTo(page, "Profile");
  await page.getByLabel("Target weight (kg)").fill("78");
  await page.getByLabel("Fitness goal").selectOption("gain_weight");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await navTo(page, "Plans");
  await expect(page.getByText("Out of date")).toBeVisible();
  await page.goto(planUrl);
  await page.getByRole("button", { name: "Update This Week's Plan" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Gain Weight");
  await expect(page.getByRole("button", { name: "Update This Week's Plan" })).toHaveCount(0);
});

test("the demo opens a filled account without sign-up", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Try the demo/ }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText(/Demo account with sample data/)).toBeVisible();
  await expect(page.locator(".recharts-line-dots").first()).toBeVisible();
  // Two sample days are missing on purpose: the line breaks instead of joining them.
  const breaks = await page.locator(".recharts-line-curve").first().getAttribute("d");
  expect(breaks!.match(/M/g)!.length).toBeGreaterThan(1);
  await navTo(page, "Plans");
  await expect(page.locator('a[href^="/plans/"]')).toHaveCount(1);
  await expect(page.getByText("Out of date")).toHaveCount(0);
  await navTo(page, "Profile");
  await expect(page.getByText("Demo account", { exact: true })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
