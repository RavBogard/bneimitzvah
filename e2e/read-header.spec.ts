import { expect, test, type Page } from "@playwright/test";
import { commentaryCandidates, commentaryEditionUrl, parseCommentaryChapter } from "../src/lib/readings/commentary";
import { mockVayera, VAYERA_DATE } from "./aliyot-fixture";
import { chantTools, chooseOpener, closeChantTools, closeMore, moreButton, moreSheet, openMore } from "./more-sheet";
import { closeNotes, openStudy, verseNotes } from "./study-sheet";

// 1.9 N5 on the built, unconfigured production server: the public /read header and its Change sheet (B6).
// Synthetic data only (aliyot-fixture.ts): invented syllables and numbered English. The browser clock is pinned so 2026-10-31 is another week.
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date("2026-10-21T15:00:00Z")); });
const week = `/read?date=${VAYERA_DATE}&step=chant`;
const firstWord = (page: Page) => page.locator(".study-verses [data-verse-ref] [data-word-index], [data-study-rows] [data-verse-ref] [data-word-index]").first();

// Spec 2026-12-20 B: on a 390 by 844 phone the first Hebrew line starts above y 420 on Chant and on Read, with the week's aliyot and haftarah.
for (const [tab, first] of [["chant", firstWord], ["read", (page: Page) => page.locator("[data-week-verses] [data-verse-ref] [data-word-index]").first()]] as const) {
  test(`at 390 by 844 the first Hebrew starts above y 420 on ${tab === "chant" ? "Chant" : "Read"} with the week's aliyot and haftarah`, async ({ page }, info) => {
    test.skip(info.project.name !== "phone", "A phone-width check");
    await page.setViewportSize({ width: 390, height: 844 });
    await mockVayera(page, { mode: "ok" }, { haftarah: true });
    await page.goto(`/read?date=${VAYERA_DATE}&step=${tab}`);
    await expect(page.getByTestId("passage-switch")).toBeVisible();
    await expect(page.getByTestId("reading-tabs")).toBeVisible();
    if (tab === "chant") await expect(page.getByRole("tablist", { name: "Reading sections" })).toBeVisible();
    else await expect(page.getByTestId("week-section-navigation")).toBeVisible();
    await expect(first(page)).toBeVisible();
    const y = Math.round((await first(page).boundingBox())!.y);
    console.log(`FIRST HEBREW y at 390x844 on ${tab}`, y);
    // The name with the week arrows and Change, the date, the Torah | Haftarah switch, the four tabs, then one row of controls stand above the text.
    expect(y).toBeLessThan(420);
  });
}

test("on a phone, past the tabs, the title block is one sticky line of portion, tab and aliyah that goes back to the top; the bottom bar steps away on a scroll down", async ({ page }, info) => {
  test.skip(info.project.name !== "phone", "A phone-width check");
  await mockVayera(page, { mode: "ok" }, { haftarah: true });
  await page.goto(`/read?date=${VAYERA_DATE}&step=read`);
  await expect(page.getByTestId("week-section-navigation")).toBeVisible();
  const line = page.getByTestId("reading-line");
  await expect(line).toHaveCount(0);
  await page.mouse.wheel(0, 900);
  await expect(line).toBeVisible();
  await expect(line).toHaveAccessibleName(/Vayera · Read · Aliyah 1/);
  expect((await line.boundingBox())!.y).toBeLessThanOrEqual(1);
  await expect(page.getByTestId("bottom-bar")).toHaveAttribute("data-away", "");
  await page.mouse.wheel(0, -200);
  await expect(page.getByTestId("bottom-bar")).not.toHaveAttribute("data-away", "");
  await line.click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.getByTestId("reading-tab-read")).toBeFocused();
  await expect(line).toHaveCount(0);
});

test("the title block is the band with the date, the name, the week arrows and Change; Save is at the foot; the Change sheet holds Find a reading and All portions; Print and the blessings are at the foot", async ({ page }) => {
  await mockVayera(page, { mode: "ok" }, { haftarah: true });
  await page.goto(week);
  const header = page.locator("header", { has: page.locator("#public-reading-title") }).first();
  await expect(page.getByRole("heading", { level: 1, name: "Vayera", exact: true })).toBeVisible();
  // The band's eyebrow carries the date (another week's in full, 2026-12-20); with the Torah | Haftarah switch the line under the band is empty,
  // and the switch carries the verses of the passage showing.
  await expect(header.locator("[data-testid=this-week] time")).toHaveText("Saturday, October 31, 2026");
  await expect(header.locator("[data-reading-ranges]")).toHaveText("");
  await expect(page.getByTestId("passage-switch").locator("[data-passage-range]")).toHaveText("Genesis 18:1–22:24");
  await expect(page.getByTestId("week-previous")).toBeVisible();
  await expect(header.getByRole("button", { name: "Change reading", exact: true })).toBeVisible();
  // Signed out (never signed in here), Save is the way to sign in and come back, at the foot of the tab rather than in the title block (2026-12-20 B).
  await expect(header.getByRole("link", { name: "Sign in to save", exact: true })).toHaveCount(0);
  await expect(page.getByTestId("reading-save").getByRole("link", { name: "Sign in to save", exact: true })).toBeVisible();
  // What is in this reading sits with Chant: the Portion control, Choose verses and Go to verse (on a phone, in the Verses sheet).
  const tools = await chantTools(page);
  await expect(tools.getByLabel("Portion", { exact: true })).toBeVisible();
  await expect(tools.getByTestId("choose-verses")).toBeVisible();
  await expect(tools.getByLabel("Go to verse", { exact: true })).toBeVisible();
  await closeChantTools(page);
  const sheet = await openMore(page);
  await expect(sheet.getByRole("heading", { name: "Change reading", exact: true })).toBeFocused();
  await expect(sheet.getByRole("combobox", { name: "Find a reading", exact: true })).toBeVisible();
  await expect(sheet.getByTestId("week-all-portions-toggle")).toBeVisible();
  for (const name of ["Choose verses", "Start reading", "Print", "Trope chart"]) {
    await expect(sheet.getByRole("button", { name, exact: true }).or(sheet.getByRole("link", { name, exact: true })), name).toHaveCount(0);
  }
  await expect(sheet.getByLabel("Portion", { exact: true })).toHaveCount(0);
  await closeMore(page);
  // The foot: a quiet row after the last verse.
  const foot = page.getByRole("navigation", { name: "After the reading", exact: true });
  for (const name of ["Print", "Trope chart", "Torah blessings: siddur page 22 , opens in a new tab", "Haftarah blessings: siddur page 23, after Mi Shebeirach , opens in a new tab"]) await expect(foot.getByRole("link", { name, exact: true }), name).toBeVisible();
});

test("every action in Change is reachable by keyboard: Enter opens it, Tab walks its actions and wraps, Esc closes it and returns to Change", async ({ page }) => {
  await mockVayera(page, { mode: "ok" }, { haftarah: true });
  await page.goto(week);
  await expect(firstWord(page)).toBeVisible();
  await moreButton(page).focus();
  await page.keyboard.press("Enter");
  await expect(moreSheet(page)).toBeVisible();
  const names: string[] = [];
  for (let press = 0; press < 30; press++) {
    await page.keyboard.press("Tab");
    const name = await page.evaluate(() => {
      const node = document.activeElement as HTMLElement | null;
      if (!node || !node.closest("dialog")) return "outside";
      return node.getAttribute("aria-label") ?? (node as HTMLInputElement).labels?.[0]?.textContent ?? node.textContent ?? "";
    });
    names.push(name.trim());
    if (names.filter(item => item === names[0]).length > 1) break;
  }
  expect(names).not.toContain("outside");
  for (const expected of ["Find a reading", "Pick a date", "Every parashah, holiday and passage", "Close"])
    expect(names.some(item => item.startsWith(expected)), `${expected} in ${JSON.stringify(names)}`).toBe(true);
  await page.keyboard.press("Escape");
  await expect(moreSheet(page)).toBeHidden();
  await expect(moreButton(page)).toBeFocused();
  await expect(moreButton(page)).toHaveAttribute("aria-haspopup", "dialog");
});

test("from the top of the page the dock is reached in a pinned number of Tab presses, with Change and the tabs among them", async ({ page }, info) => {
  test.skip(info.project.name !== "phone", "One device is enough.");
  await mockVayera(page, { mode: "ok" }, { haftarah: true });
  await page.goto(week);
  await expect(firstWord(page)).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  let dock = 0;
  const stops: string[] = [];
  for (let press = 1; press <= 24 && !dock; press++) {
    await page.keyboard.press("Tab");
    const at = await page.evaluate(() => { const node = document.activeElement as HTMLElement | null; return { dock: Boolean(node?.closest(".reading-toolbar")), name: (node?.getAttribute("aria-label") ?? node?.textContent ?? "").trim().slice(0, 30) }; });
    stops.push(at.name);
    if (at.dock) dock = press;
  }
  console.log("TAB PRESSES FROM THE TOP TO THE DOCK", dock, JSON.stringify(stops));
  expect(dock).toBeGreaterThan(0);
  // Measured on the one reading page: skip link, the site bar, the week arrows, Change, the Torah and Haftarah buttons, the selected tab,
  // Start reading, the first aliyah tab and Verses (on a phone). Save is at the foot now. Pinned so a new stop fails here.
  expect(stops).toContain("Change reading");
  expect(dock).toBeLessThanOrEqual(20);
});

test("Start reading, where the text begins, puts focus in the reading; Choose verses in Chant's row puts focus on the bar and gives it back", async ({ page }) => {
  await mockVayera(page, { mode: "ok" });
  await page.goto(week);
  await expect(firstWord(page)).toBeVisible();
  await page.getByRole("button", { name: "Start reading", exact: true }).click();
  await expect.poll(() => page.evaluate(() => Boolean(document.activeElement?.closest(".study-verses")))).toBe(true);
  await (await chantTools(page)).getByTestId("choose-verses").click();
  await expect(page.locator("[data-choose-bar]")).toBeFocused();
  const box = (await page.locator("[data-choose-bar]").boundingBox())!;
  expect(box.height).toBeLessThan(110);
  await page.locator("[data-choose-bar]").getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(chooseOpener(page)).toBeFocused();
});

test("choosing a portion in Chant's row opens that aliyah; a Coming up chip in Change opens that Shabbat", async ({ page }) => {
  await mockVayera(page);
  await page.goto(week);
  await expect(firstWord(page)).toBeVisible();
  await (await chantTools(page)).getByLabel("Portion", { exact: true }).selectOption("aliyah-3");
  await expect(page.getByRole("tab", { name: "Aliyah 3", exact: true })).toHaveAttribute("aria-selected", "true");
  const sheet = await openMore(page);
  await expect(sheet.locator("[data-chip-date]")).toHaveCount(4);
  await expect(sheet.locator('[data-chip-date="2026-10-24"]')).toHaveText("This Shabbat");
  await sheet.locator('[data-chip-date="2026-11-07"]').click();
  await expect(moreSheet(page)).toBeHidden();
  await expect(page).toHaveURL(/date=2026-11-07/);
  await expect(page.locator("[data-testid=this-week] time")).toContainText("November 7");
});

test("Go to verse in Chant's row takes the reader to the first verse of that chapter", async ({ page }) => {
  await mockVayera(page);
  await page.goto(week);
  await expect(firstWord(page)).toBeVisible();
  const select = (await chantTools(page)).getByLabel("Go to verse", { exact: true });
  const chapters = await select.locator("option:not([disabled])").allTextContents();
  expect(chapters.length).toBeGreaterThan(1);
  await select.selectOption({ index: 1 });
  await expect(page.locator(".study-verses [data-verse-ref]").first()).toBeVisible();
});

// ---- G17: commentary Hebrew scales with the size control ----
const word = ["אָבָ֑ג", "דֵּ֖ה", "וְזַ֥ח"];
const runs = (lead: string, rest: string) => [{ text: lead, bold: true }, { text: ` ${rest}` }];
async function withRashi(page: Page) {
  await mockVayera(page);
  await page.route("**/api/public/commentary?*", route => {
    const q = new URL(route.request().url()).searchParams, work = q.get("work")!, chapter = q.get("chapter")!;
    const parsed = parseCommentaryChapter(work, chapter), candidates = parsed ? commentaryCandidates(parsed) : null;
    const editions = parsed && candidates ? [candidates.he[0], candidates.en[0]].filter(Boolean).map(item => ({ language: item.language, title: item.title, license: item.license, credit: item.credit, url: commentaryEditionUrl(parsed, item) })) : [];
    // Verse 1 of Genesis 18: a comment in Hebrew only, so its Hebrew is on the page without a press.
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ work, chapter, verses: work === "rashi" && chapter === "Genesis 18" ? { "1": { comments: [{ hebrew: runs(word[0], word.join(" ")), english: null }] } } : {}, editions }) });
  });
}
test("commentary Hebrew grows with each size step", async ({ page }) => {
  await withRashi(page);
  await openStudy(page, "/read?ref=Genesis+18%3A1-14&kind=torah&step=read");
  // The comment is with the verse's notes in Read's Commentaries: the rail beside the verses, or inline on a phone.
  const comment = async () => (await verseNotes(page, "Genesis 18:1")).locator('[data-note-work="rashi"] p[lang="he"]').first();
  await expect(await comment()).toBeVisible();
  const sizeOf = async () => (await comment()).evaluate(node => parseFloat(getComputedStyle(node).fontSize));
  const sizes: Record<string, number> = {};
  for (const [id, label] of [["small", "Small"], ["standard", "Standard"], ["large", "Large"], ["huge", "Huge"]] as const) {
    await closeNotes(page);
    await page.getByRole("button", { name: /^Text size/ }).click();
    await page.locator(`.toolbar-menu:popover-open [data-size="${id}"]`).click();
    await expect(page.getByRole("button", { name: `Text size: ${label}`, exact: true })).toBeVisible();
    sizes[id] = await sizeOf();
  }
  console.log("COMMENTARY HEBREW px by size", JSON.stringify(sizes));
  expect(sizes.small).toBeLessThan(sizes.standard);
  expect(sizes.standard).toBeLessThan(sizes.large);
  expect(sizes.large).toBeLessThan(sizes.huge);
  // Study v6 sets a note's quoted Hebrew at 1.125rem (18px) at Standard; the other steps scale from it.
  expect(sizes.standard, "Standard is the size the notes column sets").toBeCloseTo(18, 0);
});
