import { expect, type Page, type TestInfo } from "@playwright/test";

const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
export const PASSWORD = "correct-horse-42";

export function uniqueEmail(testInfo: TestInfo, tag: string): string {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `e2e-${tag}-${testInfo.project.name}-${id}@example.test`;
}

interface MailpitMessage {
  ID: string;
  Subject: string;
  To: { Address: string }[];
}

/** Waits for the newest email to `to` (optionally matching subject) and returns its first link to Supabase verify. */
export async function emailLink(to: string, subjectPattern: RegExp): Promise<string> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const res = await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    if (res.ok) {
      const body = (await res.json()) as { messages: MailpitMessage[] };
      const msg = body.messages.find((m) => subjectPattern.test(m.Subject));
      if (msg) {
        const full = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${msg.ID}`)).json()) as { HTML: string; Text: string };
        const html = full.HTML || full.Text;
        const link = /href="([^"]+)"/.exec(html)?.[1] ?? /(https?:\/\/\S+verify\S+)/.exec(full.Text)?.[1];
        if (link) return link.replace(/&amp;/g, "&");
      }
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No email matching ${subjectPattern} for ${to} within 30s (is MAILPIT_URL=${MAILPIT_URL} right?)`);
}

/** Signs up through the UI and confirms via the emailed link (same browser, so PKCE works). Ends on /onboarding. */
export async function signUpAndConfirm(page: Page, email: string) {
  await page.goto("/signup");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("textbox", { name: "Password", exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page.getByText(/Check your email to confirm/)).toBeVisible();

  await page.goto(await emailLink(email, /confirm/i));
  await expect(page).toHaveURL(/\/onboarding$/);
}

export async function completeOnboarding(page: Page, opts: { displayName?: string; timezone?: string } = {}) {
  await expect(page.getByRole("heading", { name: "Tell us about you" })).toBeVisible();
  if (opts.displayName) await page.getByLabel("Display name").fill(opts.displayName);
  await page.getByLabel("Age").fill("30");
  await page.getByLabel("Height (cm)").fill("170");
  await page.getByLabel("Current weight (kg)").fill("72");
  await page.getByLabel("Target weight (kg)").fill("68");
  await page.getByLabel("Fitness goal").selectOption("lose_weight");
  await page.getByLabel("Time zone").selectOption(opts.timezone ?? "Asia/Kolkata");
  await page.getByRole("button", { name: "Complete profile" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

export async function newUser(page: Page, testInfo: TestInfo, tag: string, displayName = "Tester") {
  const email = uniqueEmail(testInfo, tag);
  await signUpAndConfirm(page, email);
  await completeOnboarding(page, { displayName });
  return email;
}

/** Opens the primary nav link (on mobile the nav is a scrollable second row). */
export async function navTo(page: Page, name: "Dashboard" | "Progress" | "Plans" | "Profile") {
  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name }).click();
}
