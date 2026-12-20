import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

// The built, unconfigured production server. Session and reading answers are synthetic route
// fulfilments, so the home's own client code is what is under test; no person or text is involved.
// 2026-12-20 (Daniel: the separate home was "confusing and unsuccessful"): `/` is this Shabbat's reading page itself, under the lake band,
// with the person's own card above the week and one quiet foot row (Find a reading, Learn to chant, Sign in or the person's own place).
const binding = "A".repeat(43);
async function session(page: Page, answer: { status: number; body: unknown }) {
  await page.route("**/api/session", route => route.fulfill({ status: answer.status, contentType: "application/json", body: JSON.stringify(answer.body) }));
}
const signedOut = { status: 401, body: { error: "unauthenticated" } };
const roles = (list: string[]) => ({ status: 200, body: { membershipAvailable: list.length > 0, roles: list, saved: list.some(role => role !== "student"), approver: false, sessionBinding: binding } });
// The portion's own guide file from the repository, so the band shows its hook as it will in production.
const NOACH_GUIDE = JSON.parse(readFileSync("src/server/guide-admin/weekly/noach.json", "utf8"));
// Noach's calendar divisions (numbers only, which are calendar data).
const NOACH_ALIYOT = [["1", "Genesis 6:9-22"], ["2", "Genesis 7:1-16"], ["3", "Genesis 7:17-8:14"], ["4", "Genesis 8:15-9:7"], ["5", "Genesis 9:8-17"],
  ["6", "Genesis 9:18-10:32"], ["7", "Genesis 11:1-32"], ["M", "Genesis 11:29-32"]];
async function week(page: Page) {
  await page.route("**/api/public/weekly-guide?*", route => route.fulfill({ contentType: "application/json", body: JSON.stringify({ reading: "noach", rabbiName: "Rabbi Synthetic", guide: NOACH_GUIDE }) }));
  await page.route("**/api/public/portion-summary?*", route => route.fulfill({ contentType: "application/json", body: JSON.stringify({ reading: "noach", summary: null }) }));
  await page.route("**/api/public/aliyot?*", route => route.fulfill({ contentType: "application/json", body: JSON.stringify({ date: new URL(route.request().url()).searchParams.get("date"),
    parashah: "Noach", full: NOACH_ALIYOT.map(([n, ref]) => ({ n, ref })), triennial: null }) }));
  // Find a reading's calendar (B1): 66 Saturdays from 2026-10-24, the Saturday after the pinned Wednesday and the one the Saturday test leads with.
  await page.route("**/api/public/calendar", route => route.fulfill({ contentType: "application/json", body: JSON.stringify({ today: "2026-10-24", rows:
    Array.from({ length: 66 }, (_, i) => ({ date: new Date(Date.UTC(2026, 9, 24 + 7 * i)).toISOString().slice(0, 10), name: "Noach", kind: "regular" })) }) }));
  await page.route("**/api/public/reading?*", route => {
    const date = new URL(route.request().url()).searchParams.get("date");
    return route.fulfill({ contentType: "application/json", body: JSON.stringify({ date, parashah: "Noach", fetchedAt: 0, listening: { pocketTorah: false },
      torah: { kind: "torah", ranges: ["Genesis 6:9-11:32"], verseCount: 153, pages: [{ offset: 0, first: "Genesis 6:9", last: "Genesis 10:11" }, { offset: 100, first: "Genesis 10:12", last: "Genesis 11:32" }] },
      haftarah: { kind: "haftarah", ranges: ["Isaiah 54:1-55:5"], verseCount: 22, pages: [{ offset: 0, first: "Isaiah 54:1", last: "Isaiah 55:5" }] } }) });
  });
}
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const foot = (page: Page) => page.getByTestId("home-foot");
const footLink = (page: Page, which: "find" | "learn" | "mine") => foot(page).locator(`[data-foot="${which}"]`);
const tab = (page: Page, id: string) => page.getByTestId(`reading-tab-${id}`);
// Every test but the Saturday one runs on a Wednesday, so the home's links do not depend on the day the suite runs.
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date("2026-10-21T15:00:00Z")); });

// One menu (2026-12-19): on Shabbat itself This week is that day's portion, the same rule the reading page and the menu's This week follow.
test("on a Saturday `/` is that day's portion, and the next week moves the address to /read with Back coming home", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-10-24T15:00:00Z"));
  await session(page, signedOut); await week(page);
  await page.goto("/");
  await expect(page.locator("[data-testid=this-week] time")).toHaveAttribute("datetime", "2026-10-24");
  await expect(page.getByRole("heading", { level: 1, name: "Noach", exact: true })).toBeVisible();
  await page.getByTestId("week-next").click();
  await expect.poll(() => new URL(page.url()).searchParams.get("date")).toBe("2026-10-31");
  expect(new URL(page.url()).pathname).toBe("/read");
  await expect(page.locator("[data-testid=this-week] time")).toHaveAttribute("datetime", "2026-10-31");
  await expect(foot(page)).toHaveCount(0);
  await page.goBack();
  await expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).search).toBe("/");
  await expect(page.locator("[data-testid=this-week] time")).toHaveAttribute("datetime", "2026-10-24");
  await expect(foot(page)).toBeVisible();
});

test("`/` is the week itself: the band with the name, the Hebrew and the hook, the four tabs on Overview, the aliyot, then the foot row", async ({ page }, testInfo) => {
  await session(page, signedOut); await week(page);
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle("CRC Torah");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", "Study the weekly Torah portion, explore commentary, and learn to chant with Central Reform Congregation.");
  await expect(page.getByTestId("site-brand")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Noach", exact: true })).toBeVisible();
  await expect(page.locator("[data-testid=this-week] time")).toHaveAttribute("datetime", "2026-10-24");
  await expect(page.getByTestId("week-hebrew")).toBeVisible();
  await expect(page.getByTestId("week-hook")).toHaveText(NOACH_GUIDE.hook);
  await expect(page.locator('[data-testid="this-week"] [data-guide-label="claude-draft"]')).toBeVisible();
  // The hook is the band's alone: Overview's body does not repeat it.
  await expect(page.locator('[data-reading-panel="overview"] [data-testid="week-hook"]')).toHaveCount(0);
  await expect(page.getByTestId("reading-tabs").getByRole("tab")).toHaveCount(4);
  await expect(tab(page, "overview")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("week-aliyah")).toHaveCount(7);
  await expect(page.getByTestId("week-aliyah-chant")).toHaveCount(7);
  // This week is current in the menu at `/`.
  await expect(page.getByRole("navigation", { name: "Site", exact: true }).locator('[data-place="week"] a')).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("navigation", { name: "Site", exact: true }).locator('[data-place="week"] a')).toHaveAttribute("href", "/");
  // The foot: three quiet links, Learn to chant one of them; no Learn card, no verse, no doors, no Find any reading block.
  await expect(foot(page).getByRole("link")).toHaveCount(3);
  await expect(footLink(page, "find")).toHaveAttribute("href", "/readings");
  await expect(footLink(page, "learn")).toHaveAttribute("href", "/learn");
  await expect(footLink(page, "mine")).toHaveAttribute("href", "/sign-in");
  for (const id of ["home-doors", "learn-first-verse", "door-overview", "home-find", "week-ranges"]) await expect(page.getByTestId(id), id).toHaveCount(0);
  await expect(page.locator('[data-door="learn"]')).toHaveCount(0);
  await expect(page.getByLabel("Email address")).toHaveCount(0);
  await expect(page.getByTestId("home-yours")).toHaveCount(0);
  await expect(page.getByTestId("home-closing")).toBeVisible();
  // The aliyot come after the story, and the foot after the aliyot.
  const y = async (locator: ReturnType<Page["locator"]>) => (await locator.boundingBox())!.y;
  expect(await y(page.getByTestId("week-aliyah").first())).toBeGreaterThan(await y(page.locator("[data-week-summary]")));
  expect(await y(foot(page))).toBeGreaterThan(await y(page.getByTestId("week-aliyah").last()));
  const boxes = await foot(page).getByRole("link").evaluateAll(links => links.map(link => link.getBoundingClientRect()).map(box => ({ width: box.width, height: box.height })));
  for (const box of boxes) expect(box.height >= 44 && box.width >= 44).toBe(true);
  expect(await noHorizontalScroll(page)).toBe(true);
  await page.evaluate(async () => { await document.fonts.ready; scrollTo(0, 0); });
  if (testInfo.project.name !== "tablet") await page.screenshot({ path: testInfo.outputPath(`front-door-${testInfo.project.name}.png`), fullPage: true });
});

test("the aliyot run full width under the story at every size, each row one button with a small Chant beside it", async ({ page }) => {
  await session(page, signedOut); await week(page);
  for (const width of [360, 390, 1000, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const rows = page.getByTestId("week-aliyah");
    await expect(rows).toHaveCount(7);
    const summary = (await page.locator("[data-week-summary]").boundingBox())!, first = (await rows.first().boundingBox())!, chant = (await page.getByTestId("week-aliyah-chant").first().boundingBox())!;
    // Under the story, not beside it.
    expect(first.y, `aliyot under the story at ${width}px`).toBeGreaterThan(summary.y + summary.height - 1);
    expect(first.x + first.width + chant.width, `aliyot full width at ${width}px`).toBeGreaterThan(summary.width * 0.8);
    expect(chant.height, `Chant is a small control at ${width}px`).toBeLessThanOrEqual(first.height + 1);
    expect(chant.height).toBeGreaterThanOrEqual(44);
    expect(await noHorizontalScroll(page)).toBe(true);
  }
});

test("a tab from `/` moves the address to /read with a compact band and no foot, and Back brings the home back without a loop", async ({ page }) => {
  await session(page, signedOut); await week(page);
  await page.goto("/");
  await expect(page.getByTestId("week-hook")).toBeVisible();
  const start = await page.evaluate(() => history.length);
  await tab(page, "sources").click();
  await expect.poll(() => new URL(page.url()).searchParams.get("step")).toBe("sources");
  expect(new URL(page.url()).pathname).toBe("/read");
  await expect(page.getByTestId("this-week")).toHaveAttribute("data-compact", "");
  await expect(page.getByTestId("week-hook")).toHaveCount(0);
  await expect(foot(page)).toHaveCount(0);
  await page.goBack();
  await expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).search).toBe("/");
  await expect(tab(page, "overview")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("week-hook")).toBeVisible();
  await expect(foot(page)).toBeVisible();
  // Coming back did not add history of its own.
  expect(await page.evaluate(() => history.length)).toBe(start + 1);
  // An aliyah's Chant opens Chant on that aliyah.
  await page.getByTestId("week-aliyah-chant").nth(2).click();
  await expect(tab(page, "chant")).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => new URL(page.url()).searchParams.get("pick")).toBe("aliyah-3");
});

test("the foot's Find a reading opens the Change sheet with the field", async ({ page }) => {
  await session(page, signedOut); await week(page);
  await page.goto("/");
  await footLink(page, "find").click();
  const sheet = page.getByRole("dialog", { name: "Change reading", exact: true });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("combobox", { name: "Find a reading", exact: true })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/");
});

test("a week with no hook lets the band go of the room it held for one, once the guide has answered", async ({ page }) => {
  await session(page, signedOut); await week(page);
  await page.unroute("**/api/public/weekly-guide?*");
  let answer!: () => void; const held = new Promise<void>(resolve => { answer = resolve; });
  await page.route("**/api/public/weekly-guide?*", async route => { await held; await route.fulfill({ status: 404, contentType: "application/json", body: '{"error":"not-found"}' }); });
  await page.goto("/");
  const band = page.getByTestId("this-week");
  await expect(page.getByRole("heading", { level: 1, name: "Noach", exact: true })).toBeVisible();
  // While the guide is out the band keeps its room, so nothing below moves if a hook arrives.
  await expect(band).toHaveAttribute("data-hook", "pending");
  const holding = (await band.boundingBox())!.height;
  answer();
  await expect(band).toHaveAttribute("data-hook", "none");
  await expect(page.getByTestId("week-hook")).toHaveCount(0);
  expect((await band.boundingBox())!.height).toBeLessThan(holding);
});

test("a failed reading call still names the page and keeps the foot, with Sign in", async ({ page }) => {
  await session(page, signedOut);
  await page.route("**/api/public/reading?*", route => route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"unavailable"}' }));
  await page.goto("/");
  await expect(page.getByTestId("this-week")).toHaveAttribute("data-week-state", "failed");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("[data-skeleton]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Try again", exact: true })).toBeVisible();
  await expect(footLink(page, "mine")).toHaveAttribute("href", "/sign-in");
});

test("a single-role student at the root sees the week, not the workspace, with their own card first and My Readings one tap away", async ({ page }) => {
  await session(page, roles(["student"])); await week(page);
  await page.goto("/");
  const door = page.locator('[data-door="beit-mitzvah"]');
  await expect(door).toHaveAttribute("data-door-role", "student");
  await expect(door).toHaveAttribute("data-door-place", "first");
  expect(new URL(page.url()).pathname).toBe("/");
  await expect(door.getByTestId("door-action")).toHaveAttribute("href", "/mine");
  await expect(footLink(page, "mine")).toHaveAttribute("href", "/mine");
  await door.getByTestId("door-action").click();
  await expect(page).toHaveURL(/\/mine$/);
});

test("signed in, each role's own card comes first, above the week; the foot names the person's place and there is no Sign in", async ({ page }) => {
  await session(page, roles(["tutor"])); await week(page);
  await page.goto("/");
  const door = page.locator('[data-door="beit-mitzvah"]');
  await expect(door).toHaveAttribute("data-door-role", "tutor");
  await expect(page.getByTestId("home-yours")).toHaveAttribute("data-yours-role", "tutor");
  expect((await page.getByTestId("home-yours").boundingBox())!.y).toBeLessThan((await page.getByTestId("this-week").boundingBox())!.y);
  await expect(page.locator('[data-door-place="mine"]')).toHaveCount(0);
  const site = page.getByRole("navigation", { name: "Site", exact: true });
  await expect(site.locator('[data-place="mine"] a')).toHaveAttribute("href", "/mine");
  await expect(site.locator('[data-place="program"] a')).toHaveAttribute("href", "/workspace/tutor");
  await expect(page.getByRole("link", { name: "Sign in", exact: true })).toHaveCount(0);
  await expect(door.getByTestId("door-action")).toHaveAttribute("href", "/workspace/tutor");
  await expect(footLink(page, "mine")).toHaveAttribute("href", "/workspace/tutor");
  await expect(page.getByTestId("account-roles")).toHaveCount(0);
  // The own card goes with the week's first tab only.
  await tab(page, "sources").click();
  await expect(page.getByTestId("home-yours")).toHaveCount(0);
  await page.goBack();
  await expect(page.getByTestId("home-yours")).toBeVisible();
  await page.unroute("**/api/session"); await session(page, roles(["student", "parent", "tutor", "admin"]));
  await page.reload();
  await expect(door).toHaveAttribute("data-door-role", "admin");
  await expect(door.getByTestId("door-action")).toHaveAttribute("href", "/workspace/admin");
  await expect(footLink(page, "mine")).toHaveAttribute("href", "/workspace/admin");
  await page.unroute("**/api/session"); await session(page, roles(["parent"]));
  await page.reload();
  await expect(door).toHaveAttribute("data-door-role", "parent");
  await expect(door.getByTestId("door-action")).toHaveAttribute("href", "/mine");
  await expect(door.getByRole("heading", { level: 2, name: "My Readings", exact: true })).toBeVisible();
  await expect(site.locator('[data-place="program"]')).toHaveCount(0);
});

test("a parent's card names the first child with a link to that child's page", async ({ page }) => {
  await session(page, roles(["parent"])); await week(page);
  await page.route("**/api/session/door", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ pinned: null, child: { name: "Synthetic Child", date: "2027-06-05" }, nearest: null, count: 1 }) }));
  await page.goto("/");
  const card = page.getByTestId("home-yours");
  await expect(card).toHaveAttribute("data-yours-role", "parent");
  await expect(card.getByRole("heading", { level: 2, name: "Synthetic Child", exact: true })).toBeVisible();
  await expect(card.getByTestId("door-action")).toHaveAttribute("href", "/mine");
  expect(await noHorizontalScroll(page)).toBe(true);
});

test("signed out, the foot holds its height while access is checked, so the closing line below does not move", async ({ page }) => {
  await week(page);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    let answer!: () => void; const held = new Promise<void>(resolve => { answer = resolve; });
    await page.unroute("**/api/session");
    await page.route("**/api/session", async route => { await held; await route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify(signedOut.body) }); });
    await page.goto("/");
    await expect(foot(page)).toHaveAttribute("data-foot-state", "loading");
    await expect(page.getByTestId("week-aliyah").first()).toBeVisible();
    // Measured from the foot's own top, so anything above it settling does not count.
    const gap = () => page.evaluate(() => document.querySelector('[data-testid="home-closing"]')!.getBoundingClientRect().top - document.querySelector('[data-testid="home-foot"]')!.getBoundingClientRect().top);
    const before = await gap();
    answer();
    await expect(foot(page)).toHaveAttribute("data-foot-state", "ready");
    await expect(footLink(page, "mine")).toHaveAttribute("href", "/sign-in");
    expect(Math.abs(await gap() - before), `the closing line moved at ${width}px`).toBeLessThanOrEqual(8);
  }
});

test("a signed-in account that is refused gets Sign out in a plain card in the foot, under the same site bar as every page", async ({ page }) => {
  await session(page, { status: 403, body: { error: "forbidden" } }); await week(page);
  await page.goto("/");
  await expect(foot(page)).toHaveAttribute("data-foot-state", "task");
  const task = page.locator('[data-door="beit-mitzvah"][data-door-state="task"]');
  await expect(task.locator('[data-testid="entry-task"][data-entry-state="forbidden"]')).toBeVisible();
  await expect(task.getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
  expect((await task.boundingBox())!.y).toBeGreaterThan((await foot(page).boundingBox())!.y);
  const site = page.getByRole("navigation", { name: "Site", exact: true });
  await expect(site.locator('[data-place="week"] a')).toHaveAttribute("href", "/");
  await expect(site.locator('[data-place="learn"] a')).toHaveAttribute("href", "/learn");
});

test("the invitation page stays a plain invitation page with no week and no foot", async ({ page }) => {
  await page.route("**/api/invitations/pending", route => route.fulfill({ status: 404, contentType: "application/json", body: '{"error":"not_found"}' }));
  await page.goto("/invitations/accept");
  await expect(page.getByTestId("entry-introduction")).toHaveAttribute("data-entry-mode", "invitation");
  await expect(page.locator('[data-testid="entry-task"][data-entry-state="invalid-invitation"]')).toBeVisible();
  await expect(page.locator("[data-door]")).toHaveCount(0);
  await expect(page.getByTestId("this-week")).toHaveCount(0);
  await expect(foot(page)).toHaveCount(0);
});

// 2026-12-20: `/` is the week on every host; the old /home address lands on it, with no fragment of its own.
test("/home lands on `/`", async ({ page }) => {
  await session(page, signedOut); await week(page);
  await page.goto("/home");
  await expect(page.getByTestId("this-week")).toBeVisible();
  const url = new URL(page.url());
  expect(url.pathname).toBe("/");
  expect(url.hash).toBe("");
  await expect(foot(page)).toBeVisible();
});
