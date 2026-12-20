import { expect, test, type Page } from "@playwright/test";
import { binding, mock } from "./student-fixture";

// Signed-in homes (2026-12-19): one short hub per student at each role's address, each card opening its part on the same address with a visible way
// back; the Reading part wears Overview · Sources · Read · Chant and opens on Chant. The built, unconfigured production server; synthetic answers only.
const ID = "11111111-1111-4111-8111-111111111111"; // the fixture student
const ADDRESSES = {
  // The student has no hub (2026-12-20 review, item 8): the pinned card on /mine opens each part, tested below.
  student: { path: "/mine/reading", roles: ["student"], cards: [] },
  parent: { path: `/mine/child/${ID}`, roles: ["parent"], cards: ["reading", "lessons", "service", "honors"] },
  tutor: { path: `/workspace/tutor/${ID}`, roles: ["tutor"], cards: ["reading", "lessons", "service", "setup"] },
  admin: { path: `/workspace/admin/students/${ID}/reading`, roles: ["admin"], cards: ["reading", "lessons", "service", "honors", "setup"] },
} as const;
type Role = keyof typeof ADDRESSES;

async function as(page: Page, role: Role) {
  await mock(page, { beforeNext: "Practice the first aliyah twice." });
  await page.route("**/api/session", route => route.fulfill({ contentType: "application/json", body: JSON.stringify({ membershipAvailable: true, roles: ADDRESSES[role].roles, saved: true, approver: role === "admin", sessionBinding: binding }) }));
  // The public reads the Overview, Sources and Read tabs make: answered empty here, and watched to show they carry nothing about the student.
  await page.route("**/api/public/**", route => route.fulfill({ status: 503, contentType: "application/json", body: "{}" }));
}
const hub = (page: Page) => page.getByTestId("student-hub");

for (const role of (Object.keys(ADDRESSES) as Role[]).filter(role => role !== "student")) {
  test(`the ${role}'s student page opens on a short hub whose cards open each part and come back`, async ({ page }, info) => {
    await as(page, role);
    const publicReads: string[] = [];
    page.on("request", request => { const url = new URL(request.url()); if (url.pathname.startsWith("/api/public/")) publicReads.push(url.pathname + url.search); });
    await page.goto(ADDRESSES[role].path);
    await expect(hub(page)).toBeVisible();
    await expect(hub(page)).toHaveAttribute("data-hub-role", role);
    await expect(hub(page).getByTestId("hub-header")).toBeVisible();
    const cards = await hub(page).getByTestId("hub-cards").locator(":scope > li").evaluateAll(rows => rows.map(row => row.getAttribute("data-testid")));
    expect(cards).toEqual(ADDRESSES[role].cards.map(part => `hub-card-${part}`));
    await expect(hub(page).getByTestId("print-booklet")).toHaveAttribute("href", `/print/booklet/${ID}`);
    // The hub is at most two screens on a phone.
    if (info.project.name === "phone") {
      const height = await page.evaluate(() => document.querySelector('[data-testid="student-hub"]')!.getBoundingClientRect().height);
      test.info().annotations.push({ type: "hub height", description: `${role}: ${Math.round(height)}px` });
      expect(height).toBeLessThanOrEqual(2 * (page.viewportSize()?.height ?? 0));
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    for (const part of ADDRESSES[role].cards) {
      await hub(page).getByTestId(`hub-open-${part}`).click();
      await expect(page).toHaveURL(new RegExp(`[?&]part=${part}(&|$)`));
      const view = page.getByTestId(`part-${part}`);
      await expect(view).toBeVisible();
      await expect(hub(page)).toBeHidden();
      await expect(view.getByTestId("part-back")).toBeVisible();
      if (part === "reading") {
        const tabs = view.getByTestId("reading-tabs");
        await expect(tabs.getByRole("tab")).toHaveCount(4);
        await expect(tabs.getByRole("tab", { selected: true })).toHaveAttribute("id", "reading-tab-chant");
        await expect(view.getByTestId("assigned-chant")).toBeVisible();
      }
      await view.getByTestId("part-back").click();
      await expect(hub(page)).toBeVisible();
      await expect(page).not.toHaveURL(/[?&]part=/);
      await expect(hub(page).getByTestId(`hub-open-${part}`)).toBeFocused();
    }
    // The browser's Back returns from a part to the hub as well.
    await hub(page).getByTestId("hub-open-lessons").click();
    await expect(page.getByTestId("part-lessons")).toBeVisible();
    await page.goBack();
    await expect(hub(page)).toBeVisible();

    // Overview and Read are the public page's, for these verses only: their reads name a passage and never the student.
    await hub(page).getByTestId("hub-open-reading").click();
    const tabs = page.getByTestId("part-reading").getByTestId("reading-tabs");
    await tabs.getByRole("tab").nth(0).click();
    await tabs.getByRole("tab").nth(2).click();
    for (const read of publicReads) expect(read, read).not.toMatch(new RegExp(`${ID}|Noa|Synthetic|student`, "i"));
  });
}

test("the student's home is the pinned card on My Readings: /mine/reading goes there, and the card's links open each part directly and come back", async ({ page }, info) => {
  await as(page, "student");
  await page.goto("/mine/reading");
  await expect(page).toHaveURL(/\/mine$/);
  const card = page.locator("[data-pinned-card]");
  await expect(card.getByTestId("pinned-open")).toBeVisible();
  await expect(page.getByTestId("student-hub")).toHaveCount(0);
  // The card's places are cards, not a row of text links.
  await expect(card.getByTestId("pinned-parts").locator(":scope > li")).toHaveCount(3);
  await expect(card.getByTestId("print-booklet")).toHaveAttribute("href", `/print/booklet/${ID}`);
  if (info.project.name === "phone") expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  for (const [link, part] of [["pinned-open", "reading"], ["pinned-part-lessons", "lessons"], ["pinned-part-service", "service"]] as const) {
    await card.getByTestId(link).click();
    await expect(page).toHaveURL(new RegExp(`/mine/reading\\?part=${part}$`));
    const view = page.getByTestId(`part-${part}`);
    await expect(view).toBeVisible();
    if (part === "reading") await expect(view.getByTestId("reading-tabs").getByRole("tab", { selected: true })).toHaveAttribute("id", "reading-tab-chant");
    // The practice days and the calendar are in Lessons (item 9).
    if (part === "lessons") await expect(view.getByTestId("practice-days")).toBeVisible();
    await view.getByTestId("part-back").click();
    await expect(page).toHaveURL(/\/mine$/);
    await expect(card.getByTestId("pinned-open")).toBeVisible();
  }
  // The browser's Back from a part returns to My Readings as well.
  await card.getByTestId("pinned-part-lessons").click();
  await expect(page.getByTestId("part-lessons")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/mine$/);
  // Addresses that name a part, an old tab or an old anchor still open it.
  for (const [from, part] of [["?part=service", "service"], ["?tab=lessons", "lessons"], ["#lessons", "lessons"]] as const) {
    await page.goto(`/mine/reading${from}`);
    await expect(page.getByTestId(`part-${part}`), from).toBeVisible();
    await expect(page, from).toHaveURL(new RegExp(`/mine/reading\\?part=${part}$`));
  }
});

test("old deep links land on their part", async ({ page }) => {
  await as(page, "tutor");
  for (const [from, part] of [["#service-parts", "service"], ["#lessons", "lessons"], ["#student-setup", "setup"], ["?tab=lessons", "lessons"]] as const) {
    await page.goto(`/workspace/tutor/${ID}${from}`);
    await expect(page.getByTestId(`part-${part}`), from).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`\\?part=${part}$`));
  }
  await as(page, "parent");
  await page.goto(`/mine/child/${ID}?tab=honors`);
  await expect(page.getByTestId("part-honors")).toBeVisible();
});

test("My Readings shows one first-visit line, dismissed for good on this device", async ({ page }) => {
  await as(page, "student");
  await page.goto("/mine");
  const line = page.getByTestId("first-visit");
  await expect(line).toHaveAttribute("data-first-visit-role", "student");
  await line.getByTestId("first-visit-dismiss").click();
  await expect(line).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("mine-pinned")).toBeVisible();
  await expect(page.getByTestId("first-visit")).toHaveCount(0);
});
