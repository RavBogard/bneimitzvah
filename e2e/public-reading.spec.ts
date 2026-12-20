import { expect, test } from "@playwright/test";

// The built, unconfigured production server: the page and its headers are real; the
// reading API has no database here, so the page must fail plainly and stay signed-out.
// The home's Lein link gains a ?date= on a Saturday (congregation time), so the clock is pinned to a Wednesday rather than the runner's.
const WEEKDAY = new Date("2026-10-28T18:00:00Z");

test("the public reading is open to signed-out visitors, never asks for a session, is indexable at beta while the front door stays noindex", async ({ page, request }, testInfo) => {
  await page.clock.setFixedTime(WEEKDAY);
  const api: string[] = [];
  page.on("request", item => { const url = new URL(item.url()); if (url.pathname.startsWith("/api/")) api.push(url.pathname); if (item.headers().cookie) api.push("cookie"); });
  // The page-view counter's beacon ("path and day only"): one POST of the page's own address, with no cookie and no referrer.
  const counted = page.waitForRequest(item => new URL(item.url()).pathname === "/api/public/view");
  const response = await page.goto("/read?step=chant");
  expect(response?.status()).toBe(200);
  expect(response?.headers()["x-robots-tag"]).toBeUndefined();
  await expect(page).toHaveTitle("This week’s reading | CRC Torah");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /^index/);
  await expect(page.getByRole("link", { name: "Sign in", exact: true }).first()).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Reading unavailable", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Change reading", exact: true })).toBeEnabled();
  expect(api.length).toBeGreaterThan(0);
  expect(api.every(path => path === "/api/public/reading" || path === "/api/public/aliyot" || path === "/api/public/view")).toBe(true);
  const beacon = await counted;
  expect(beacon.method()).toBe("POST");
  expect(beacon.postDataJSON()).toEqual({ page: "/read" });
  expect(beacon.headers().cookie).toBeUndefined(); expect(beacon.headers().referer ?? "").toBe("");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (testInfo.project.name === "phone") await page.screenshot({ path: testInfo.outputPath("public-reading-phone-unconfigured.png"), fullPage: true });
  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  // Beta (Daniel, 2026-10-26): the four public routes are allowed, everything else stays disallowed.
  const robotsText = await robots.text();
  for (const path of ["/read", "/learn", "/trope-chart", "/about"]) expect(robotsText).toMatch(new RegExp(`^Allow: ${path}$`, "im"));
  expect(robotsText).toMatch(/^Disallow: \/$/im);
  const home = await page.goto("/");
  expect(home?.headers()["x-robots-tag"]).toBe("noindex, nofollow");
  // `/` is the week itself (2026-12-20); unconfigured, the reading fails and the foot still offers Learn to chant.
  await expect(page.getByTestId("this-week")).toBeVisible();
  await expect(page.getByTestId("home-foot").locator('[data-foot="learn"]')).toHaveAttribute("href", "/learn");
});
