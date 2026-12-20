import { expect, test, type Page, type Route } from "@playwright/test";
import { syntheticCourseRoutes } from "./learn-synthetic";

// One menu (2026-12-19) on the built, unconfigured production server: the same places for everyone (This week, Readings, Learn, My Readings or
// Sign in, and Program for staff), in the row from 1000px and a bottom bar below it, current marking, the old addresses, and the bottom bar
// against the reader's dock. Session answers are synthetic route fulfilments; the reading is the invented synthetic week (learn-synthetic.ts).
const binding = "A".repeat(43);
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
const site = (page: Page) => page.getByRole("navigation", { name: "Site", exact: true });
const places = (page: Page) => site(page).locator("[data-place]").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-place")));
const current = (page: Page) => site(page).locator('[aria-current="page"]').evaluateAll(nodes => nodes.map(node => node.closest("[data-place]")!.getAttribute("data-place")));
async function signedOut(page: Page) { await page.route("**/api/session", route => json(route, 401, { error: "unauthenticated" })); }
async function signedIn(page: Page, roles: string[]) {
  await page.route("**/api/**", route => json(route, 503, {}));
  await page.route("**/api/session", route => json(route, 200, { membershipAvailable: true, roles, saved: true, approver: false, sessionBinding: binding }));
  await page.route("**/api/saved/readings", route => json(route, 200, { ok: true, readings: [] }));
  await page.route("**/api/admin/students", route => json(route, 200, { students: [] }));
  await page.route("**/api/students?*", route => json(route, 200, { students: [] }));
  await page.route("**/api/learners**", route => json(route, 200, { ok: true, learners: [] }));
}

test("everyone gets the same places; Program is added for staff and tutors alone", async ({ page }, info) => {
  test.skip(info.project.name === "tablet", "The list is the same at every width; phone and desktop cover both menus.");
  await signedOut(page);
  await page.goto("/learn");
  await expect.poll(() => places(page)).toEqual(["week", "readings", "learn", "sign-in"]);
  expect(await current(page)).toEqual(["learn"]);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  for (const [roles, expected] of [[["student"], ["week", "readings", "learn", "mine"]], [["parent"], ["week", "readings", "learn", "mine"]],
    [["tutor"], ["week", "readings", "learn", "mine", "program"]], [["admin"], ["week", "readings", "learn", "mine", "program"]]] as const) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await signedIn(page, [...roles]);
    // An admin whose tab opens on /mine from outside the site starts on Needs you, so My Readings is reached from the menu, as a person would.
    await page.goto("/mine");
    await expect(page.locator('[data-workspace-state="checking"]')).toHaveCount(0);
    await expect.poll(() => places(page), roles.join()).toEqual(expected);
    await site(page).locator('[data-place="mine"] a').click();
    await expect(page).toHaveURL(/\/mine$/);
    await expect(page.locator('[data-workspace-state="checking"]')).toHaveCount(0);
    await expect.poll(() => places(page), roles.join()).toEqual(expected);
    expect(await current(page), roles.join()).toEqual(["mine"]);
  }
});

test("Readings is current on the index and on a reading opened from it; This week on the plain reading page", async ({ page }) => {
  await signedOut(page);
  await page.goto("/readings");
  await expect.poll(() => current(page)).toEqual(["readings"]);
  await expect(page.getByTestId("readings-jumps")).toBeVisible();
  await syntheticCourseRoutes().install(page, { torah: "Genesis 12:1-20" });
  await page.goto("/read?step=chant");
  await expect.poll(() => current(page)).toEqual(["week"]);
});

test("below 1000px every place shows its label under an icon, as a 44px target, and nothing scrolls sideways", async ({ page }, info) => {
  test.skip(info.project.name === "desktop", "The bottom bar is a phone and tablet menu.");
  await signedIn(page, ["admin"]);
  await page.goto("/mine");
  const bar = page.getByTestId("bottom-bar");
  await expect(bar).toBeVisible();
  const items = bar.locator(".site-place");
  await expect(items).toHaveCount(5);
  for (const box of await items.evaluateAll(nodes => nodes.map(node => { const rect = node.getBoundingClientRect(), label = node.querySelector(".site-place-label")!.getBoundingClientRect(); return { width: rect.width, height: rect.height, label: label.width > 0 && label.height > 0 }; }))) {
    expect(box.width).toBeGreaterThanOrEqual(44); expect(box.height).toBeGreaterThanOrEqual(44); expect(box.label).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // The page keeps the bar's height clear at its foot, so the last thing on the page ends above the bar.
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  const clear = await page.evaluate(() => {
    const bar = document.querySelector("[data-testid=bottom-bar]")!.getBoundingClientRect();
    const last = [...document.querySelectorAll("main *")].filter(node => node.getClientRects().length > 0).at(-1)!.getBoundingClientRect();
    return last.bottom <= bar.top + 1;
  });
  expect(clear).toBe(true);
});

test("at 360px the five places of staff and tutors each fit one line, My Readings shown as Mine and still named My Readings", async ({ page }, info) => {
  test.skip(info.project.name !== "phone", "A phone-width check.");
  await page.setViewportSize({ width: 360, height: 780 });
  for (const roles of [["admin"], ["tutor"]]) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await signedIn(page, roles);
    await page.goto("/mine");
    const bar = page.getByTestId("bottom-bar");
    await expect(bar.locator(".site-place")).toHaveCount(5);
    // 2026-12-20 review, item 10: a label on two lines is taller than its own line height.
    const lines = await bar.locator(".site-place-label").evaluateAll(nodes => nodes.map(node => { const style = getComputedStyle(node); return Math.round(node.getBoundingClientRect().height / parseFloat(style.lineHeight)); }));
    expect(lines, roles.join()).toEqual([1, 1, 1, 1, 1]);
    await expect(bar.getByRole("link", { name: "My Readings", exact: true })).toBeVisible();
    await expect(bar.locator('[data-place="mine"] .site-place-label')).toHaveText("Mine");
  }
});

for (const width of [390, 820]) {
  test(`on the reading page at ${width}px the dock sits directly above the bottom bar, the bar steps away on a scroll down and returns on a scroll up`, async ({ page }, info) => {
    test.skip(info.project.name !== "phone", "Widths are set by the test.");
    await page.setViewportSize({ width, height: 844 });
    await signedOut(page);
    await syntheticCourseRoutes().install(page, { torah: "Genesis 12:1-20" });
    await page.goto("/read?step=chant");
    await expect(page.locator(".study-verses").getByRole("heading", { name: "Genesis 12:1", exact: true })).toBeVisible();
    const bar = page.getByTestId("bottom-bar"), dock = page.locator(".reading-toolbar");
    await expect(bar).toBeVisible();
    await expect.poll(async () => {
      const [dockBox, barBox] = await Promise.all([dock.boundingBox(), bar.boundingBox()]);
      // Directly above: the dock's own small gap (its base offset), never under the bar and never a second bar's height away.
      const gap = dockBox && barBox ? barBox.y - (dockBox.y + dockBox.height) : -1;
      return gap >= -0.5 && gap <= 12;
    }).toBe(true);
    await page.mouse.wheel(0, 600);
    await expect(bar).toHaveAttribute("data-away", "");
    await expect.poll(async () => { const box = await dock.boundingBox(); return box !== null && 844 - (box.y + box.height) <= 12 && box.y + box.height <= 844; }).toBe(true);
    await page.mouse.wheel(0, -200);
    await expect(bar).not.toHaveAttribute("data-away", "");
    // At the foot the bar is back, and the last verse ends above the dock.
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await expect(bar).not.toHaveAttribute("data-away", "");
    await expect.poll(() => page.evaluate(() => {
      const dock = document.querySelector(".reading-toolbar")!.getBoundingClientRect(), last = [...document.querySelectorAll(".study-verses [data-verse-ref]")].at(-1)!.getBoundingClientRect();
      return last.bottom <= dock.top + 1;
    })).toBe(true);
  });
}

test("the old addresses still open: /admin, /workspace/more, the Students tab and the tutor's page", async ({ page }, info) => {
  test.skip(info.project.name === "tablet", "Addresses do not depend on the width.");
  await signedIn(page, ["admin"]);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/workspace\/admin$/);
  await expect(page.getByTestId("program-nav")).toBeVisible();
  await page.goto("/workspace/more");
  await expect(page).toHaveURL(/\/workspace\/admin\/settings$/);
  await page.goto("/workspace/admin/students?tab=students");
  await expect(page.getByTestId("admin-learners")).toBeVisible();
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await signedIn(page, ["tutor"]);
  await page.goto("/workspace/tutor");
  await expect(page.getByTestId("tutor-students")).toBeVisible();
  await page.goto("/workspace/more");
  await expect(page).toHaveURL(/\/mine$/);
});

test("Account holds personal things only; Program pages are not linked from it", async ({ page }, info) => {
  test.skip(info.project.name === "tablet", "One phone and one desktop cover it.");
  await signedIn(page, ["admin", "tutor"]);
  await page.goto("/account");
  await expect(page.getByTestId("account-roles").getByRole("link")).toHaveCount(2);
  for (const href of ["/preview", "/workspace/admin/settings", "/workspace/claude", "/workspace/accounts"]) await expect(page.locator(`main a[href="${href}"]`)).toHaveCount(0);
  // A tutor's Claude connections is a personal setting on Account, not in Program (2026-12-20 review, item 11).
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await signedIn(page, ["tutor"]);
  await page.goto("/account");
  await expect(page.locator('main a[href="/workspace/claude"]')).toBeVisible();
  await page.goto("/workspace/tutor");
  await expect(page.getByTestId("program-nav").locator('[data-program-link="claude"]')).toHaveCount(0);
});

test("no Program page scrolls sideways on a phone: each row of the sub-navigation scrolls inside itself", async ({ page }, info) => {
  test.skip(info.project.name !== "phone", "A phone-width check.");
  await signedIn(page, ["admin", "tutor"]);
  // A phone widens its layout viewport to fit overflow, so the device's own width is the measure, not innerWidth.
  const screen = info.project.use.viewport!.width;
  for (const path of ["/workspace/admin", "/workspace/admin/students", "/workspace/admin/invitations", "/workspace/admin/guides", "/workspace/admin/settings", "/workspace/claude", "/workspace/tutor"]) {
    await page.goto(path);
    await expect(page.getByTestId("program-nav")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(screen);
  }
});
