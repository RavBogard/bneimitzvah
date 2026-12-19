import { expect, test, type Page } from "@playwright/test";
import { sourceSefariaUrl } from "../src/lib/readings/shelf";
import { creditLine, licenseLabel } from "../src/lib/readings/edition-credit";
const edition = (ref: string, language: "he" | "en", title: string, license: string) => ({ language, title, license, licenseLabel: licenseLabel(license), credit: creditLine(title, license), url: sourceSefariaUrl(ref, { language, title }) });
import { mockVayera, VAYERA_DATE } from "./aliyot-fixture";

// "This week" (2026-12-19): the weekly portion in Study opens as a home in three steps. Synthetic answers only: an invented guide, invented source
// segments and the aliyot fixture's invented syllables; no verse, translation or real commentary. Asserts roles, test ids and addresses, not wording.
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date("2026-10-21T15:00:00Z")); });
const week = `/read?date=${VAYERA_DATE}&lens=study`;
const HIGHLIGHTS = [
  { verse: "Genesis 18:1", ref: "Genesis Rabbah 48:9", kind: "Midrash", title: "A synthetic first source" },
  { verse: "Genesis 21:5", ref: "Rashi on Genesis 21:5:1", kind: "Commentary", title: "A synthetic second source" },
  { verse: "Genesis 22:1", ref: "Sanhedrin 89b", kind: "Talmud", title: "A synthetic third source" },
];
const guide = { reading: "vayera", rabbiName: "Rabbi Synthetic", guide: { overview: "A synthetic overview of a made-up portion, in two plain sentences. A second synthetic sentence.",
  aliyot: [1, 2, 3, 4, 5, 6, 7].map(n => `Synthetic line for aliyah ${n}.`), highlights: HIGHLIGHTS } };
const reply = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

async function mock(page: Page) {
  await mockVayera(page);
  await page.route("**/api/public/weekly-guide?*", route => route.fulfill(reply(guide)));
  await page.route("**/api/public/portion-summary?*", route => route.fulfill(reply({ reading: "vayera", summary: null })));
  await page.route("**/api/public/source?*", route => {
    const ref = new URL(route.request().url()).searchParams.get("ref")!;
    return route.fulfill(reply({ ref, sefariaUrl: sourceSefariaUrl(ref), segments: [{ hebrew: [{ text: "אָב גַּד הוּ" }], english: [{ text: `Synthetic segment of ${ref}.` }] }], editions: [edition(ref, "he", "Synthetic Hebrew Edition", "Public Domain"), edition(ref, "en", "Synthetic English Edition", "")] }));
  });
}
const step = (page: Page, id: string) => page.getByTestId(`week-step-${id}`);
const stepParam = (page: Page) => new URL(page.url()).searchParams.get("step");
const row = (page: Page, ref: string) => page.locator(`[data-week-choose] [data-verse-ref="${ref}"]`).first();
const aliyahTab = (page: Page, n: string) => page.getByRole("tablist", { name: "Aliyot" }).getByRole("tab").nth(Number(n) - 1);

test("the three steps switch, show in the address and come back with Back; the first screen holds the title, the steps and the start of the overview", async ({ page }) => {
  await mock(page);
  await page.goto(week);
  const home = page.locator("[data-week-home]");
  await expect(home).toBeVisible();
  await expect(page.getByRole("tablist", { name: "This week" }).getByRole("tab")).toHaveCount(3);
  await expect(step(page, "overview")).toHaveAttribute("aria-selected", "true");
  expect(stepParam(page)).toBeNull();
  await expect(page.locator("[data-week-summary]")).toBeVisible();
  for (const locator of [page.getByRole("heading", { level: 1 }), step(page, "reading"), page.locator("[data-week-summary]")]) await expect(locator).toBeInViewport();
  // No Lein/Study switch, Weekly prep or Start reading in the home's header.
  await expect(page.getByRole("group", { name: "Reading lens" })).toHaveCount(0);
  await step(page, "sources").click();
  await expect(step(page, "sources")).toHaveAttribute("aria-selected", "true");
  expect(stepParam(page)).toBe("sources");
  await expect(page.getByTestId("week-source")).toHaveCount(HIGHLIGHTS.length);
  await expect(page.locator(`[data-week-panel="sources"] [data-guide-label]`)).toBeVisible();
  await step(page, "reading").click();
  expect(stepParam(page)).toBe("reading");
  await expect(page.getByTestId("week-choose-line")).toBeVisible();
  // Arrow keys move along the steps.
  await step(page, "reading").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(step(page, "sources")).toBeFocused();
  await expect(step(page, "sources")).toHaveAttribute("aria-selected", "true");
  await page.goBack();
  await expect(step(page, "reading")).toHaveAttribute("aria-selected", "true");
  await page.goBack();
  await expect(step(page, "sources")).toHaveAttribute("aria-selected", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("an aliyah in the overview opens Reading at that aliyah, and a source opens Reading at its verse as the first verse", async ({ page }) => {
  await mock(page);
  await page.goto(week);
  await expect(page.getByTestId("week-aliyah")).toHaveCount(7);
  const third = page.locator('[data-testid="week-aliyah"][data-aliyah="3"]');
  expect((await third.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await third.click();
  expect(stepParam(page)).toBe("reading");
  await expect(aliyahTab(page, "3")).toHaveAttribute("aria-selected", "true");
  await expect(row(page, "Genesis 19:1")).toBeVisible();
  await step(page, "sources").click();
  await page.getByTestId("week-source").nth(1).getByTestId("week-source-read").click();
  expect(stepParam(page)).toBe("reading");
  await expect(aliyahTab(page, "5")).toHaveAttribute("aria-selected", "true");
  await expect(row(page, "Genesis 21:5")).toBeInViewport();
  await expect(row(page, "Genesis 21:5").getByRole("button", { name: "Select Genesis 21:5" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("week-just-this")).toBeVisible();
});

test("a first verse and a last verse across an aliyah break make the passage; it survives a reload and Print asks for exactly those verses", async ({ page }) => {
  await mock(page);
  await page.goto(`${week}&step=reading`);
  await aliyahTab(page, "2").click();
  await row(page, "Genesis 18:30").click();
  await expect(row(page, "Genesis 18:30").getByRole("button", { name: "Select Genesis 18:30" })).toHaveAttribute("aria-pressed", "true");
  await aliyahTab(page, "3").click();
  await row(page, "Genesis 19:3").click();
  const title = page.getByTestId("week-passage-title");
  await expect(title).toBeFocused();
  await expect(title).toContainText("Genesis 18:30");
  await expect(title).toContainText("19:3");
  await expect(page.locator("[data-week-verses] > li")).toHaveCount(7);
  const print = async () => new URL((await page.getByTestId("week-print").getAttribute("href"))!, page.url());
  for (const pass of ["before", "after"]) {
    const address = await print();
    expect(address.pathname, pass).toBe("/print");
    expect(address.searchParams.get("ref"), pass).toBe("Genesis 18:30-19:3");
    expect(address.searchParams.get("kind"), pass).toBe("torah");
    expect(address.searchParams.get("readingDate"), pass).toBe(VAYERA_DATE);
    if (pass === "before") { await page.reload(); await expect(page.locator("[data-week-verses] > li")).toHaveCount(7); }
  }
  // Change verses keeps the passage marked; More holds the rest.
  await page.getByTestId("week-more").click();
  await expect(page.getByTestId("week-more-menu")).toBeVisible();
  await expect(page.getByTestId("week-lein")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByTestId("week-change-verses").click();
  await expect(page.getByTestId("week-keep")).toBeVisible();
  await page.getByTestId("week-keep").click();
  await expect(page.locator("[data-week-verses] > li")).toHaveCount(7);
});

test("the home is only the full weekly portion in Study: Lein, triennial and a chosen passage keep the reader", async ({ page }) => {
  await mock(page);
  for (const address of [`/read?date=${VAYERA_DATE}`, `${week}&pick=triennial`, `/read?ref=Genesis+18%3A1-5&kind=torah&lens=study`]) {
    await page.goto(address);
    await expect(page.locator("[data-verse-ref]").first(), address).toBeVisible();
    await expect(page.locator("[data-week-home]"), address).toHaveCount(0);
  }
});
