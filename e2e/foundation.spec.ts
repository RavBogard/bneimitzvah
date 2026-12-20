import { expect, test } from "@playwright/test";

// The home leads with the Shabbat after it on a Saturday (congregation time, 1.9 N5), so the Lein link gains a ?date=. These specs assert the ordinary weekday link, so they pin the clock to a Wednesday instead of reading the runner's.
const WEEKDAY = new Date("2026-10-28T18:00:00Z");

test("built portal presents an honest unavailable state with accessible retry at each supported device size", async ({ page }) => {
  await page.clock.setFixedTime(WEEKDAY);
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle("CRC Torah");
  // Unconfigured, the reading call fails too: `/` (the week itself) says so plainly, and its foot still works.
  await expect(page.getByTestId("this-week")).toHaveAttribute("data-week-state", "failed");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("[data-skeleton]")).toHaveCount(0);
  const foot = page.getByTestId("home-foot");
  await expect(foot.getByRole("link")).toHaveCount(3);
  await expect(foot.locator('[data-foot="learn"]')).toHaveAttribute("href", "/learn");
  await expect(page.getByRole("heading", { level: 2, name: "Beit Mitzvah", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sign-in is unavailable", exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByLabel("Email address")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Continue with Google" })).toHaveCount(0);
  // The sign-in task's Try again (the failed reading has its own).
  const retry = page.getByTestId("entry-task").getByRole("button", { name: "Try again", exact: true });
  await retry.click();
  await expect(page.getByRole("heading", { name: "Sign-in is unavailable", exact: true })).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.keyboard.press("Tab");
  await expect(retry).toBeFocused();
  const unavailable = await page.request.get("/api/session");
  expect(unavailable.status()).toBe(503);
  expect(await unavailable.json()).toEqual({ error: "unavailable" });
});

test("built sign-in and invitation entry preserve private setup failure without test identity or provider diagnostics", async ({ page }) => {
  for (const path of ["/sign-in?error=authentication", "/invitations/accept"]) {
    expect((await page.goto(path))?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Sign-in is unavailable", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Accept invitation", exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
