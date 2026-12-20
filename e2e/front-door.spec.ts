import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

// The built, unconfigured production server. Session and reading answers are synthetic route
// fulfilments, so the home's own client code is what is under test; no person or text is involved.
const binding = "A".repeat(43);
async function session(page: Page, answer: { status: number; body: unknown }) {
  await page.route("**/api/session", route => route.fulfill({ status: answer.status, contentType: "application/json", body: JSON.stringify(answer.body) }));
}
const signedOut = { status: 401, body: { error: "unauthenticated" } };
const roles = (list: string[]) => ({ status: 200, body: { membershipAvailable: list.length > 0, roles: list, saved: list.some(role => role !== "student"), approver: false, sessionBinding: binding } });
// The portion's own guide file from the repository, so the band shows its hook as it will in production.
const NOACH_GUIDE = JSON.parse(readFileSync("src/server/guide-admin/weekly/noach.json", "utf8"));
async function week(page: Page) {
  await page.route("**/api/public/weekly-guide?*", route => route.fulfill({ contentType: "application/json", body: JSON.stringify({ reading: "noach", rabbiName: "Rabbi Synthetic", guide: NOACH_GUIDE }) }));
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
// Every test but the Saturday one runs on a Wednesday, so the home's links do not depend on the day the suite runs.
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date("2026-10-21T15:00:00Z")); });

const DOORS = [["door-overview", "overview"], ["door-sources", "sources"], ["door-read", "read"], ["door-chant", "chant"]] as const;

// One menu (2026-12-19): on Shabbat itself This week is that day's portion, the same rule the reading page and the menu's This week follow.
test("on a Saturday the home shows that day's portion, and its four doors open the plain this-week addresses", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-10-24T15:00:00Z"));
  await session(page, signedOut); await week(page);
  await page.goto("/");
  await expect(page.getByTestId("this-week")).toHaveAttribute("data-week-which", "this");
  await expect(page.locator("[data-testid=this-week] time")).toHaveAttribute("datetime", "2026-10-24");
  for (const [id, tab] of DOORS) await expect(page.getByTestId(id)).toHaveAttribute("href", `/read?step=${tab}`);
  // Next week is the calendar's next row; the home's chips start after this Shabbat too.
  await expect(page.getByTestId("week-next")).toHaveAttribute("href", "/read?date=2026-10-31");
  await expect(page.locator("[data-chip-date]").first()).toHaveAttribute("data-chip-date", "2026-10-31");
});

// Deliberate wording test for the home: approved copy, change only with the copy.
test("the home leads with This Shabbat on the band, the four doors, Learn to chant, Find any reading and My Readings", async ({ page }, testInfo) => {
  await session(page, signedOut); await week(page);
  expect((await page.goto("/"))?.status()).toBe(200);
  await expect(page).toHaveTitle("CRC Torah");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", "Study the weekly Torah portion, explore commentary, and learn to chant with Central Reform Congregation.");
  await expect(page.getByTestId("site-brand")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Noach", exact: true })).toBeVisible();
  await expect(page.getByTestId("week-hebrew")).toBeVisible();
  await expect(page.getByTestId("week-hook")).toHaveText(NOACH_GUIDE.hook);
  await expect(page.locator('[data-testid="this-week"] [data-guide-label="claude-draft"]')).toBeVisible();
  await expect(page.getByTestId("week-ranges")).toHaveText(/Torah Genesis 6:9–11:32 · Haftarah Isaiah 54:1–55:5$/);
  await expect(page.getByTestId("week-all")).toHaveAttribute("href", "/readings#readings-torah");
  const doors = page.getByRole("navigation", { name: "This week's portion", exact: true });
  await expect(doors.getByRole("link")).toHaveCount(4);
  for (const [id, tab] of DOORS) await expect(page.getByTestId(id)).toHaveAttribute("href", `/read?step=${tab}`);
  await expect(page.getByTestId("door-overview")).toContainText("What it's about");
  // Find any reading: the field, the date button, three chips after this Shabbat and Holidays.
  await expect(page.getByRole("heading", { level: 2, name: "Find any reading", exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Find a reading" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Pick a date", exact: true })).toBeVisible();
  await expect(page.locator("[data-chip-date]")).toHaveCount(3);
  await expect(page.getByTestId("find-holidays")).toHaveAttribute("href", "/readings#readings-holidays");
  // Signed out, My Readings offers Sign in; the form itself lives on /sign-in alone.
  const mine = page.locator('[data-door="beit-mitzvah"]');
  await expect(mine).toHaveAttribute("data-door-place", "mine");
  await expect(mine.getByRole("heading", { level: 2, name: "My Readings", exact: true })).toBeVisible();
  await expect(mine.getByRole("link", { name: "Sign in", exact: true })).toHaveAttribute("href", "/sign-in");
  await expect(page.getByLabel("Email address")).toHaveCount(0);
  await expect(page.getByTestId("home-yours")).toHaveCount(0);
  const learn = page.locator('[data-door="learn"]');
  await expect(learn.getByRole("heading", { level: 2, name: "Learn to chant", exact: true })).toBeVisible();
  await expect(page.getByTestId("learn-door-line")).toHaveText("Start with one real verse. Hear each phrase, sing it back, put it together.");
  await expect(page.getByTestId("learn-first-verse")).toHaveAttribute("href", "/learn/chant?lesson=torah-sof-pasuk");
  await expect(learn.getByRole("link", { name: "Trope chart", exact: true })).toHaveAttribute("href", "/trope-chart");
  await expect(page.getByTestId("home-closing")).toContainText("Everything here is open to anyone.");
  for (const target of [...DOORS.map(([id]) => page.getByTestId(id)), page.getByTestId("learn-first-verse"), mine.getByRole("link", { name: "Sign in", exact: true })]) {
    const box = await target.boundingBox();
    expect(box && box.height >= 44 && box.width >= 44).toBe(true);
  }
  expect(await noHorizontalScroll(page)).toBe(true);
  await page.evaluate(async () => { await document.fonts.ready; scrollTo(0, 0); });
  if (testInfo.project.name !== "tablet") await page.screenshot({ path: testInfo.outputPath(`front-door-${testInfo.project.name}.png`), fullPage: true });
});

test("the four doors sit two by two below 1000px and four across from 1000px, and nothing scrolls sideways at 360px", async ({ page }, testInfo) => {
  await session(page, signedOut); await week(page);
  for (const [width, rows] of [[360, 2], [390, 2], [1280, 1]] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await expect(page.getByTestId("door-chant")).toBeVisible();
    const tops = await Promise.all(DOORS.map(async ([id]) => Math.round((await page.getByTestId(id).boundingBox())!.y)));
    expect(new Set(tops).size, `door rows at ${width}px`).toBe(rows);
    expect(await noHorizontalScroll(page)).toBe(true);
    const signIn = page.getByRole("navigation", { name: "Site", exact: true }).getByRole("link", { name: "Sign in", exact: true });
    await expect(signIn).toHaveAttribute("href", "/sign-in");
    if (width === 390 && testInfo.project.name === "phone") { await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: testInfo.outputPath("front-door-390.png"), fullPage: true }); }
  }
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

test("a failed reading call still shows This week's reading, and the doors still open the reading page", async ({ page }) => {
  await session(page, signedOut);
  await page.route("**/api/public/reading?*", route => route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"unavailable"}' }));
  await page.goto("/");
  await expect(page.getByTestId("this-week")).toHaveAttribute("data-week-state", "failed");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("[data-skeleton]")).toHaveCount(0);
  await expect(page.locator('[data-door="beit-mitzvah"]').getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
  // /read later tidies its own address, so check the navigation the link made rather than the final URL.
  const opened = page.waitForRequest(request => request.isNavigationRequest() && new URL(request.url()).pathname === "/read" && new URL(request.url()).searchParams.get("step") === "overview");
  await page.getByTestId("door-overview").click();
  await opened;
});

test("a single-role student at the root sees the home, not the workspace, with their own card first and My Readings one tap away", async ({ page }) => {
  await session(page, roles(["student"])); await week(page);
  await page.goto("/");
  const door = page.locator('[data-door="beit-mitzvah"]');
  await expect(door).toHaveAttribute("data-door-role", "student");
  await expect(door).toHaveAttribute("data-door-place", "first");
  expect(new URL(page.url()).pathname).toBe("/");
  await expect(door.getByTestId("door-action")).toHaveAttribute("href", "/mine");
  await expect(page.getByTestId("door-chant")).toHaveAttribute("href", "/read?step=chant");
  await door.getByTestId("door-action").click();
  await expect(page).toHaveURL(/\/mine$/);
});

test("signed in, each role's own card comes first, above this Shabbat; My Readings below and the form are gone", async ({ page }) => {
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
  await expect(page.getByTestId("account-roles")).toHaveCount(0);
  await page.unroute("**/api/session"); await session(page, roles(["student", "parent", "tutor", "admin"]));
  await page.reload();
  await expect(door).toHaveAttribute("data-door-role", "admin");
  await expect(door.getByTestId("door-action")).toHaveAttribute("href", "/workspace/admin");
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

test("signed out, My Readings holds its height while access is checked, so the closing line below does not move", async ({ page }) => {
  await week(page);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    let answer!: () => void; const held = new Promise<void>(resolve => { answer = resolve; });
    await page.unroute("**/api/session");
    await page.route("**/api/session", async route => { await held; await route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify(signedOut.body) }); });
    await page.goto("/");
    const mine = page.locator('[data-door="beit-mitzvah"]');
    await expect(mine).toHaveAttribute("data-door-state", "loading");
    await expect(page.locator("[data-chip-date]").first()).toBeVisible();
    // Measured from My Readings' own top, so anything above it settling does not count.
    const gap = () => page.evaluate(() => document.querySelector('[data-testid="home-closing"]')!.getBoundingClientRect().top - document.querySelector('[data-door="beit-mitzvah"]')!.getBoundingClientRect().top);
    const before = await gap();
    answer();
    await expect(mine).toHaveAttribute("data-door-state", "sign-in");
    expect(Math.abs(await gap() - before), `the closing line moved at ${width}px`).toBeLessThanOrEqual(8);
  }
});

test("a signed-in account that is refused gets Sign out in the My Readings place, under the same site bar as every page", async ({ page }) => {
  await session(page, { status: 403, body: { error: "forbidden" } }); await week(page);
  await page.goto("/");
  await expect(page.locator('[data-testid="entry-task"][data-entry-state="forbidden"]')).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
  const site = page.getByRole("navigation", { name: "Site", exact: true });
  await expect(site.locator('[data-place="week"] a')).toHaveAttribute("href", "/read");
  await expect(site.locator('[data-place="learn"] a')).toHaveAttribute("href", "/learn");
});

test("the invitation page stays a plain invitation page with no doors", async ({ page }) => {
  await page.route("**/api/invitations/pending", route => route.fulfill({ status: 404, contentType: "application/json", body: '{"error":"not_found"}' }));
  await page.goto("/invitations/accept");
  await expect(page.getByTestId("entry-introduction")).toHaveAttribute("data-entry-mode", "invitation");
  await expect(page.locator('[data-testid="entry-task"][data-entry-state="invalid-invitation"]')).toBeVisible();
  await expect(page.locator("[data-door]")).toHaveCount(0);
  await expect(page.getByTestId("door-chant")).toHaveCount(0);
});

// 2026-12-20: the home is at / on every host (src/lib/navigation/canonical.ts, unit and built-server tests). /home keeps working for old links, kept out of search.
test("the home is also at /home, the same page and not for search engines", async ({ page }) => {
  await session(page, signedOut); await week(page);
  const response = await page.goto("/home");
  expect(response?.status()).toBe(200);
  expect(response?.headers()["x-robots-tag"]).toBe("noindex, nofollow");
  await expect(page.getByTestId("this-week")).toBeVisible();
  await expect(page.getByTestId("home-doors")).toBeVisible();
  await expect(page.locator('[data-door="beit-mitzvah"]')).toBeVisible();
  await expect(page.locator('[data-door="learn"]')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/home");
});
