import { expect, test, type Page } from "@playwright/test";
import { SEAM_KEY } from "../src/lib/offline/policy";

const BINDING = "A".repeat(43);
const ALL_ROLES = ["student", "parent", "tutor", "admin"];
const summary = (roles: string[], sessionBinding = BINDING) => ({
  membershipAvailable: true, roles, saved: true, approver: roles.includes("admin"), sessionBinding,
});

async function previewApi(page: Page, answer: () => { status?: number; body: unknown }) {
  const calls: string[] = [];
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    calls.push(`${method} ${path}`);
    if (path !== "/api/session" || method !== "GET") return route.fulfill({ status: 503 });
    const { status = 200, body } = answer();
    return route.fulfill({ status, json: body });
  });
  return calls;
}

const restore = (page: Page) => page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));

test("an overlapping admin walks through all five sample views on the existing session", async ({ page }) => {
  const calls = await previewApi(page, () => ({ body: summary(ALL_ROLES) }));
  await page.addInitScript(key => {
    // Exercise the path as if opened in the installed app. Preview must not attempt a pack owner read.
    localStorage.setItem(key, "1");
  }, SEAM_KEY);
  await page.route("**/api/students?*", route => {
    // A live workspace read is allowed only after exiting preview.
    if (new URL(route.request().frame().url()).pathname === "/preview") return route.fallback();
    return route.fulfill({ json: { students: [] } });
  });
  await page.goto("/preview?mode=constructor");

  const group = page.getByRole("group", { name: "View as" });
  await expect(group.getByRole("button", { name: "Admin", exact: true })).toHaveAttribute("aria-pressed", "true");
  const preview = page.getByTestId("preview-screen");
  const banner = page.getByTestId("preview-banner");
  await expect(preview.getByRole("heading", { level: 1, name: "Needs you" })).toBeVisible();
  await expect(banner.getByRole("link")).toHaveAttribute("href", "/workspace/admin");
  await expect(page.locator('link[data-crc-offline]')).toHaveCount(0);
  // The site's own menu, not a look-alike: one Site navigation, with Program.
  const site = page.getByRole("navigation", { name: "Site", exact: true });
  await expect(site).toHaveCount(1);
  await expect(site.locator('[data-place="program"] a')).toHaveAttribute("href", /\/workspace\/admin/);

  const tutor = group.getByRole("button", { name: "Tutor", exact: true });
  await tutor.focus();
  await page.keyboard.press("Enter");
  await expect(tutor).toBeFocused();
  await expect(preview).toHaveAttribute("data-preview-role", "tutor");
  await preview.getByRole("button", { name: /Noa Example/ }).click();
  await expect(preview.getByTestId("preview-hub")).toBeVisible();
  await expect(preview.getByRole("heading", { level: 1, name: "Noa Example" })).toBeFocused();
  await expect(preview.getByTestId("hub-card-setup")).toBeVisible();
  await expect(preview.getByTestId("hub-card-honors")).toHaveCount(0);
  await preview.getByTestId("hub-open-lessons").click();
  await expect(preview.getByTestId("preview-part-lessons")).toBeVisible();
  await preview.getByTestId("part-back").click();
  await expect(preview.getByTestId("preview-hub")).toBeVisible();

  await group.getByRole("button", { name: "Student", exact: true }).click();
  await preview.getByRole("button", { name: "Open", exact: true }).click();
  await expect(preview.getByTestId("hub-card-setup")).toHaveCount(0);
  await preview.getByTestId("hub-open-reading").click();
  await preview.getByTestId("preview-part-reading").getByRole("button", { name: "Practice", exact: true }).click();
  await expect(preview.getByRole("heading", { name: "Practice", exact: true })).toBeFocused();
  await expect(preview.locator('[lang="he"][dir="rtl"]')).toHaveCount(2);
  await preview.getByRole("button", { name: "Got it, Genesis 1:1" }).click();
  await expect(preview.getByRole("button", { name: "Got it, Genesis 1:1" })).toHaveAttribute("aria-pressed", "true");
  await preview.getByRole("button", { name: "Tikkun" }).click();
  await expect(preview.locator("[data-tikkun-ref]")).toHaveCount(2);

  await group.getByRole("button", { name: "Parent", exact: true }).click();
  await expect(preview.getByText("Verses Noa has got: 1 of 2")).toBeVisible();
  await preview.getByRole("button", { name: "Open", exact: true }).click();
  await expect(preview.getByRole("heading", { level: 1, name: "Noa Example" })).toBeFocused();
  await expect(preview.getByTestId("hub-card-honors")).toBeVisible();

  await group.getByRole("button", { name: "Signed out", exact: true }).click();
  // Signed out, the sample home is the week itself (2026-12-20): the band, the four tabs and the foot row.
  await expect(preview.getByTestId("this-week")).toBeVisible();
  await expect(preview.getByRole("group", { name: "Sample tabs" }).getByRole("button")).toHaveCount(4);
  await preview.getByRole("button", { name: "Sign in" }).click();
  await expect(preview.getByRole("heading", { name: "Sign in" })).toBeFocused();
  await expect(page).toHaveURL(/\/preview\?mode=constructor$/);
  await expect(banner).toBeVisible();
  expect(new Set(calls)).toEqual(new Set(["GET /api/session"]));
  expect(await page.evaluate(() => ({ local: Object.keys(localStorage), session: Object.keys(sessionStorage) })))
    .toEqual({ local: [SEAM_KEY], session: [] });

  await banner.getByRole("link").click();
  await expect(page).toHaveURL(/\/workspace\/admin$/);
  await expect(page.getByRole("heading", { level: 1, name: "Needs you" })).toBeVisible();
  await expect(page.getByTestId("preview-screen")).toHaveCount(0);
});

test("direct preview entry fails closed for signed-out and non-admin accounts", async ({ page }) => {
  let answer: { status?: number; body: unknown } = { status: 401, body: {} };
  const calls = await previewApi(page, () => answer);
  for (const status of [
    { status: 401, body: {} },
    { body: summary(["tutor", "parent"]) },
    { body: { ...summary([]), membershipAvailable: false, saved: false } },
  ]) {
    answer = status;
    await page.goto("/preview");
    await expect(page.getByRole("heading", { name: "Admin access required" })).toBeVisible();
    await expect(page.getByRole("group", { name: "View as" })).toHaveCount(0);
  }
  expect(calls).toEqual(["GET /api/session", "GET /api/session", "GET /api/session"]);
});

test("a restored preview closes on loss of admin or a different admin session", async ({ page }) => {
  let answer: { status?: number; body: unknown } = { body: summary(["admin"]) };
  const calls = await previewApi(page, () => answer);
  const group = page.getByRole("group", { name: "View as" });
  for (const revoked of [
    { body: summary(["tutor"]) },
    { body: summary(["admin"], "B".repeat(43)) },
    { status: 401, body: {} },
  ]) {
    answer = { body: summary(["admin"]) };
    await page.goto("/preview");
    await expect(group).toBeVisible();
    answer = revoked;
    await restore(page);
    await expect(page.getByRole("heading", { name: "Your admin session changed" })).toBeVisible();
    await expect(group).toHaveCount(0);
  }
  expect(new Set(calls)).toEqual(new Set(["GET /api/session"]));
});

test("an unavailable read hides preview until the same admin session is confirmed", async ({ page }) => {
  let answer: { status?: number; body: unknown } = { body: summary(["admin"]) };
  await previewApi(page, () => answer);
  await page.goto("/preview");
  const group = page.getByRole("group", { name: "View as" });
  await group.getByRole("button", { name: "Student" }).click();
  answer = { status: 503, body: {} };
  await restore(page);
  await expect(group).toBeHidden();
  answer = { body: summary(["admin"]) };
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(group.getByRole("button", { name: "Student" })).toHaveAttribute("aria-pressed", "true");
});

test("the preview controls and public bar fit a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await previewApi(page, () => ({ body: summary(["admin"]) }));
  await page.goto("/preview");
  const group = page.getByRole("group", { name: "View as" });
  for (const role of ["Admin", "Tutor", "Student", "Parent", "Signed out"]) {
    await group.getByRole("button", { name: role, exact: true }).click();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), { message: role }).toBe(true);
  }
});
