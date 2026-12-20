import { expect, test, type Page } from "@playwright/test";
import { shelfSefariaUrl, sourceSefariaUrl } from "../src/lib/readings/shelf";
import { creditLine, licenseLabel } from "../src/lib/readings/edition-credit";
const edition = (ref: string, language: "he" | "en", title: string, license: string) => ({ language, title, license, licenseLabel: licenseLabel(license), credit: creditLine(title, license), url: sourceSefariaUrl(ref, { language, title }) });
import { mockVayera, VAYERA_DATE } from "./aliyot-fixture";
import { chooseVersesInRead, closeReadOptions, readOptions } from "./more-sheet";

// The one reading page (2026-12-19): the weekly portion opens on Overview, with Sources, Read and Chant beside it. Synthetic answers only: an invented guide, invented source
// segments and the aliyot fixture's invented syllables; no verse, translation or real commentary. Asserts roles, test ids and addresses, not wording.
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date("2026-10-21T15:00:00Z")); });
const week = `/read?date=${VAYERA_DATE}`;
const HIGHLIGHTS = [
  { verse: "Genesis 18:1", ref: "Genesis Rabbah 48:9", kind: "Midrash", title: "A synthetic first source" },
  { verse: "Genesis 21:5", ref: "Rashi on Genesis 21:5:1", kind: "Commentary", title: "A synthetic second source" },
  { verse: "Genesis 22:1", ref: "Sanhedrin 89b", kind: "Talmud", title: "A synthetic third source" },
];
// The fuller shape (2026-12-19): a note on every source, the two newer kinds, and one source whose English is Claude's own translation.
const FULLER = [
  { verse: "Genesis 18:1", ref: "Genesis Rabbah 48:9", kind: "Midrash" },
  { verse: "Genesis 18:2", ref: "Rashi on Genesis 18:2:1", kind: "Commentary" },
  { verse: "Genesis 18:14", ref: "Sefat Emet, Genesis, Vayera 1:1", kind: "Hasidic", translation: "A synthetic translation of an invented segment." },
  { verse: "Genesis 18:25", ref: "Rashi on Genesis 18:25:1", kind: "Commentary" },
  { verse: "Genesis 19:26", ref: "Genesis Rabbah 51:5", kind: "Midrash" },
  { verse: "Genesis 21:17", ref: "Bava Metzia 86b", kind: "Talmud" },
  { verse: "Genesis 22:1", ref: "Rashi on Genesis 22:1:1", kind: "Commentary" },
  { verse: "Genesis 22:12", ref: "Synthetic Modern Essay 1:1", kind: "Modern" },
].map((row, index) => ({ ...row, title: `A synthetic fuller source ${index + 1}`, note: `A synthetic note on source ${index + 1}, in one plain sentence.` }));
const fullerGuide = { reading: "vayera", rabbiName: "Rabbi Synthetic", guide: { overview: "A synthetic first paragraph.\n\nA synthetic second paragraph.",
  aliyot: [1, 2, 3, 4, 5, 6, 7].map(n => `A synthetic paragraph for aliyah ${n}, long enough to wrap onto a second line on a phone screen and keep going.`), highlights: FULLER } };
const guide = { reading: "vayera", rabbiName: "Rabbi Synthetic", guide: { overview: "A synthetic overview of a made-up portion, in two plain sentences. A second synthetic sentence.",
  aliyot: [1, 2, 3, 4, 5, 6, 7].map(n => `Synthetic line for aliyah ${n}.`), highlights: HIGHLIGHTS } };
const reply = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

async function mock(page: Page, answer: unknown = guide) {
  await mockVayera(page);
  await page.route("**/api/public/weekly-guide?*", route => route.fulfill(reply(answer)));
  await page.route("**/api/public/portion-summary?*", route => route.fulfill(reply({ reading: "vayera", summary: null })));
  await page.route("**/api/public/source?*", route => {
    const ref = new URL(route.request().url()).searchParams.get("ref")!;
    // Sefaria has no English for the source the guide translates itself.
    if (ref.startsWith("Sefat Emet")) return route.fulfill(reply({ ref, sefariaUrl: sourceSefariaUrl(ref), segments: [{ hebrew: [{ text: "אָב גַּד הוּ" }], english: null }], editions: [edition(ref, "he", "Synthetic Hebrew Edition", "Public Domain")] }));
    return route.fulfill(reply({ ref, sefariaUrl: sourceSefariaUrl(ref), segments: [{ hebrew: [{ text: "אָב גַּד הוּ" }], english: [{ text: `Synthetic segment of ${ref}.` }] }], editions: [edition(ref, "he", "Synthetic Hebrew Edition", "Public Domain"), edition(ref, "en", "Synthetic English Edition", "")] }));
  });
}
const step = (page: Page, id: string) => page.getByTestId(`reading-tab-${id}`);
const stepParam = (page: Page) => new URL(page.url()).searchParams.get("step");
const row = (page: Page, ref: string) => page.locator(`[data-week-choose] [data-verse-ref="${ref}"]`).first();
const aliyahTab = (page: Page, n: string) => page.getByRole("tablist", { name: "Aliyot" }).getByRole("tab").nth(Number(n) - 1);

test("the four tabs switch, show in the address and come back with Back; the first screen holds the title, the tabs and the start of the overview", async ({ page }) => {
  await mock(page);
  await page.goto(week);
  await expect(page.getByTestId("reading-tabs")).toBeVisible();
  await expect(page.getByTestId("reading-tabs").getByRole("tab")).toHaveCount(4);
  await expect(step(page, "overview")).toHaveAttribute("aria-selected", "true");
  expect(stepParam(page)).toBeNull();
  await expect(page.locator("[data-week-summary]")).toBeVisible();
  for (const locator of [page.getByRole("heading", { level: 1 }), step(page, "read"), page.locator("[data-week-summary]")]) await expect(locator).toBeInViewport();
  // No Lein/Study switch: the tabs are the page's views.
  await expect(page.getByRole("group", { name: "Reading lens" })).toHaveCount(0);
  await step(page, "sources").click();
  await expect(step(page, "sources")).toHaveAttribute("aria-selected", "true");
  expect(stepParam(page)).toBe("sources");
  await expect(page.getByTestId("week-source")).toHaveCount(HIGHLIGHTS.length);
  await expect(page.locator(`[data-reading-panel="sources"] [data-guide-label]`)).toBeVisible();
  await step(page, "read").click();
  expect(stepParam(page)).toBe("read");
  await expect(page.getByTestId("week-passage-title")).toBeVisible();
  // One row of controls (2026-12-20 B): Options holds Choose verses with the rest.
  await expect((await readOptions(page)).getByTestId("week-change-verses")).toHaveAccessibleName("Choose verses");
  await closeReadOptions(page);
  await expect(page.getByTestId("reading-tab-help")).toContainText("Tap a Hebrew word");
  // Arrow keys move along the steps.
  await step(page, "read").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(step(page, "sources")).toBeFocused();
  await expect(step(page, "sources")).toHaveAttribute("aria-selected", "true");
  await page.goBack();
  await expect(step(page, "read")).toHaveAttribute("aria-selected", "true");
  await page.goBack();
  await expect(step(page, "sources")).toHaveAttribute("aria-selected", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("an aliyah in the overview opens Reading directly, and a source opens optional selection at its verse", async ({ page }) => {
  await mock(page);
  await page.goto(week);
  await expect(page.getByTestId("week-aliyah")).toHaveCount(7);
  const third = page.locator('[data-testid="week-aliyah"][data-aliyah="3"]');
  expect((await third.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await third.click();
  expect(stepParam(page)).toBe("read");
  await expect(page.getByTestId("week-passage-title")).toBeVisible();
  await expect(page.getByTestId("week-section-navigation")).toContainText("Aliyah 3");
  await expect(page.getByTestId("week-section-navigation").getByRole("button", { name: "Next Aliyah 4" })).toBeEnabled();
  await page.getByTestId("week-section-navigation").getByRole("button", { name: "Next Aliyah 4" }).click();
  await expect(page.getByTestId("week-section-navigation")).toContainText("Aliyah 4");
  await page.getByTestId("week-section-navigation").getByRole("button", { name: "Previous Aliyah 3" }).click();
  await expect(page.getByTestId("week-section-navigation")).toContainText("Aliyah 3");
  await step(page, "sources").click();
  await page.getByTestId("week-source").nth(1).getByTestId("week-source-read").click();
  expect(stepParam(page)).toBe("read");
  await expect(aliyahTab(page, "5")).toHaveAttribute("aria-selected", "true");
  await expect(row(page, "Genesis 21:5")).toBeInViewport();
  await expect(row(page, "Genesis 21:5").getByRole("button", { name: "Select Genesis 21:5" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("week-just-this")).toBeVisible();
});

test("fuller sources show their note and both languages at once, Claude's own translation is labeled, and the kind chips narrow the cards", async ({ page }) => {
  await mock(page, fullerGuide);
  await page.goto(`${week}&step=sources`);
  const cards = page.getByTestId("week-source");
  await expect(cards).toHaveCount(FULLER.length);
  // Both languages on the card itself, with no Hebrew button.
  const first = cards.first();
  await expect(first.locator('[data-source-language="he"]')).toBeVisible();
  await expect(first.locator('[data-source-language="en"]')).toBeVisible();
  await expect(first.getByRole("button", { name: "Hebrew" })).toHaveCount(0);
  await expect(first.locator("[data-source-credit]")).toBeVisible();
  // The translated source: Sefaria's Hebrew, then Claude's English with its label.
  const translated = page.locator('[data-testid="week-source"][data-source-translated]');
  await expect(translated).toHaveCount(1);
  await translated.scrollIntoViewIfNeeded();
  await expect(translated.locator('[data-source-language="he"]')).toBeVisible();
  await expect(translated.locator('[data-source-language="en"]')).toHaveText(FULLER[2].translation!);
  await expect(translated.locator('[data-guide-label="claude-translation"]')).toBeVisible();
  await expect(page.locator('[data-guide-label="claude-translation"]')).toHaveCount(1);
  // Chips: All and only the kinds present, as toggles.
  const chips = page.getByTestId("week-source-kinds").getByRole("button");
  await expect(chips).toHaveCount(6);
  await expect(chips.first()).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("week-source-kinds").locator('[data-kind="Commentary"]').click();
  await expect(page.getByTestId("week-source-kinds").locator('[data-kind="Commentary"]')).toHaveAttribute("aria-pressed", "true");
  await expect(chips.first()).toHaveAttribute("aria-pressed", "false");
  await expect(cards.locator("visible=true")).toHaveCount(FULLER.filter(row => row.kind === "Commentary").length);
  await page.getByTestId("week-source-kinds").locator('[data-kind="Modern"]').click();
  await expect(cards.locator("visible=true")).toHaveCount(1);
  await chips.first().click();
  await expect(cards.locator("visible=true")).toHaveCount(FULLER.length);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // With fewer than six sources there are no chips.
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mock(page);
  await page.goto(`${week}&step=sources`);
  await expect(page.getByTestId("week-source")).toHaveCount(HIGHLIGHTS.length);
  await expect(page.getByTestId("week-source-kinds")).toHaveCount(0);
});

test("stars keep sources for the week on this device: the Starred chip narrows the cards, and starred sources gather under the chosen verses", async ({ page }) => {
  await mock(page);
  await page.goto(`${week}&step=sources`);
  const cards = page.getByTestId("week-source"), star = (at: number) => cards.nth(at).getByTestId("week-source-star");
  await expect(cards).toHaveCount(HIGHLIGHTS.length);
  // No chips until something is starred (fewer than six sources).
  await expect(page.getByTestId("week-source-kinds")).toHaveCount(0);
  await expect(star(0)).toHaveAttribute("aria-pressed", "false");
  await expect(star(0)).toHaveAccessibleName(new RegExp(HIGHLIGHTS[0].title));
  expect((await star(0).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await star(2).click();
  await star(0).click();
  await expect(star(0)).toHaveAttribute("aria-pressed", "true");
  await expect(star(2)).toHaveAttribute("aria-pressed", "true");
  await expect(star(0)).toHaveAccessibleName(new RegExp(HIGHLIGHTS[0].title));
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("crc-torah:week-stars/v1") ?? "null") as Record<string, { reading: string; stars: { ref: string }[] }>);
  expect(Object.keys(kept)).toEqual([VAYERA_DATE]);
  expect(kept[VAYERA_DATE].reading).toBe("vayera");
  expect(kept[VAYERA_DATE].stars.map(row => row.ref).sort()).toEqual([HIGHLIGHTS[0].ref, HIGHLIGHTS[2].ref].sort());
  // The stars survive a reload; the Starred chip shows only them.
  await page.reload();
  await expect(star(0)).toHaveAttribute("aria-pressed", "true");
  await expect(star(1)).toHaveAttribute("aria-pressed", "false");
  await expect(star(2)).toHaveAttribute("aria-pressed", "true");
  const chips = page.getByTestId("week-source-kinds");
  await expect(chips.getByRole("button")).toHaveCount(2);
  await chips.locator('[data-kind="starred"]').click();
  await expect(chips.locator('[data-kind="starred"]')).toHaveAttribute("aria-pressed", "true");
  await expect(cards.locator("visible=true")).toHaveCount(2);
  await chips.locator('[data-kind="all"]').click();
  await expect(cards.locator("visible=true")).toHaveCount(HIGHLIGHTS.length);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // Reading opens on its first aliyah; selecting another focus remains optional.
  await step(page, "read").click();
  await expect(page.getByTestId("week-passage-title")).toBeVisible();
  await expect(page.getByTestId("week-starred")).toBeVisible();
  await chooseVersesInRead(page);
  await expect(page.getByTestId("week-starred")).toHaveCount(0);
  await page.getByTestId("week-use-aliyah").click();
  const starred = page.getByTestId("week-starred"), gathered = starred.getByTestId("week-starred-source");
  await expect(gathered).toHaveCount(2);
  expect(await gathered.evaluateAll(nodes => nodes.map(node => node.getAttribute("data-source-verse")))).toEqual([HIGHLIGHTS[0].verse, HIGHLIGHTS[2].verse]);
  await expect(starred.getByRole("heading")).toHaveCount(3);
  await gathered.first().scrollIntoViewIfNeeded();
  await expect(gathered.first().locator('[data-source-language="he"]')).toBeVisible();
  await expect(gathered.first().locator('[data-source-language="en"]')).toBeVisible();
  await expect(gathered.getByTestId("week-source-read")).toHaveCount(0);
  await gathered.first().getByTestId("week-source-star").click();
  await expect(gathered).toHaveCount(1);
  await gathered.first().getByTestId("week-source-star").click();
  await expect(starred).toHaveCount(0);
  await step(page, "sources").click();
  await expect(star(0)).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("week-source-kinds")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("crc-torah:week-stars/v1"))).toBe("{}");
});

test("the overview's paragraphs and long aliyah rows: each row stays one left-aligned button", async ({ page }) => {
  await mock(page, fullerGuide);
  await page.goto(week);
  await expect(page.locator(`[data-week-summary] p[dir="auto"]`)).toHaveCount(2);
  const rows = page.getByTestId("week-aliyah");
  await expect(rows).toHaveCount(7);
  await expect(rows.first().locator("button")).toHaveCount(0);
  expect(await rows.first().evaluate(node => getComputedStyle(node).textAlign)).toMatch(/start|left/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("a first verse and a last verse across an aliyah break make the passage; it survives a reload and Print asks for exactly those verses", async ({ page }) => {
  await mock(page);
  await page.goto(`${week}&step=read`);
  await chooseVersesInRead(page);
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
  const print = async () => { const href = await (await readOptions(page)).getByTestId("week-print").getAttribute("href"); await closeReadOptions(page); return new URL(href!, page.url()); };
  for (const pass of ["before", "after"]) {
    const address = await print();
    expect(address.pathname, pass).toBe("/print");
    expect(address.searchParams.get("ref"), pass).toBe("Genesis 18:30-19:3");
    expect(address.searchParams.get("kind"), pass).toBe("torah");
    expect(address.searchParams.get("readingDate"), pass).toBe(VAYERA_DATE);
    if (pass === "before") { await page.reload(); await expect(page.locator("[data-week-verses] > li")).toHaveCount(7); }
  }
  // Change verses keeps the passage marked; Options holds the rest, and Escape closes it back to Options.
  await page.getByTestId("week-options").click();
  await expect(page.getByTestId("week-options-sheet")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("week-options")).toBeFocused();
  await chooseVersesInRead(page);
  await expect(page.getByTestId("week-keep")).toBeVisible();
  await page.getByTestId("week-keep").click();
  await expect(page.locator("[data-week-verses] > li")).toHaveCount(7);
});

test("every mode is the one page: Chant, a triennial pick and a chosen passage inside the portion all carry the tabs, and old addresses land on their tab", async ({ page }) => {
  await mock(page);
  for (const [address, tab] of [[`/read?date=${VAYERA_DATE}&step=chant`, "chant"], [`${week}&lens=lein`, "chant"], [`${week}&pick=triennial`, "chant"], [`${week}&lens=study`, "overview"], [`${week}&step=reading`, "read"]] as const) {
    await page.goto(address);
    await expect(step(page, tab), address).toHaveAttribute("aria-selected", "true");
  }
  await expect(page.getByRole("group", { name: "Reading lens" })).toHaveCount(0);
  // A chosen passage inside a portion with a guide: Overview and Sources are the portion's; Sources says which are on these verses.
  await page.goto("/read?ref=Genesis+18%3A1-5&kind=torah");
  await expect(page.getByTestId("reading-tabs").getByRole("tab")).toHaveCount(4);
  await expect(step(page, "overview")).toHaveAttribute("aria-selected", "true");
  await step(page, "sources").click();
  await expect(page.getByTestId("week-all-sources")).toBeVisible();
  await step(page, "chant").click();
  await expect(page.locator("[data-verse-ref]").first()).toBeVisible();
});

test("an aliyah row also offers Chant, and the verses chosen on Read are where Chant opens", async ({ page }) => {
  await mock(page);
  await page.goto(week);
  const chant = page.getByTestId("week-aliyah-chant");
  await expect(chant).toHaveCount(7);
  expect((await chant.first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await chant.nth(3).click();
  await expect(step(page, "chant")).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => new URL(page.url()).searchParams.get("pick")).toBe("aliyah-4");
  await step(page, "read").click();
  await chooseVersesInRead(page);
  await aliyahTab(page, "2").click();
  await row(page, "Genesis 18:30").click();
  await aliyahTab(page, "3").click();
  await row(page, "Genesis 19:3").click();
  await expect(page.getByTestId("week-passage-title")).toBeVisible();
  await step(page, "chant").click();
  await expect(step(page, "chant")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('[data-reading-panel="chant"] [data-verse-ref="Genesis 18:30"]').first()).toBeVisible();
});

test("a person this browser saw signed in is never shown the Sign in card", async ({ page }) => {
  await mock(page);
  await page.goto(week);
  await expect(page.getByTestId("public-sign-in")).toBeVisible();
  await page.evaluate(() => localStorage.setItem("crc-torah:signed-in/v1", "1"));
  for (const address of [week, `${week}&step=chant`, "/read?ref=Genesis+18%3A1-5&kind=torah"]) {
    await page.goto(address);
    await expect(page.getByTestId("reading-tabs"), address).toBeVisible();
    await expect(page.getByTestId("public-sign-in"), address).toHaveCount(0);
  }
});

const related = (verse: string) => ({ verse, sefariaUrl: shelfSefariaUrl(verse), productName: "Synthetic Portal", groups: [{ key: "commentary", label: "Commentary", count: 4, works: ["Rashi", "Ramban", "Ibn Ezra", "Sforno"].map((title, index) => ({ title, heTitle: ["רש״י", "רמב״ן", "אבן עזרא", "ספורנו"][index], dates: null, category: "Commentary", curated: index < 2, items: [{ ref: `${title} on ${verse}:1`, segments: 1 }], more: 0 })) }] });

test("Read commentary choices are independent of the guide and follow the selected range", async ({ page }) => {
  await mock(page, fullerGuide);
  // This later route overrides the fixture's generic public 503 and keeps the whole test synthetic.
  await page.route("**/api/public/related?*", route => route.fulfill(reply(related(new URL(route.request().url()).searchParams.get("verse")!))));
  await page.goto(week);
  await step(page, "read").click();
  const options = await readOptions(page);
  await expect(options.getByTestId("read-commentaries")).toBeVisible();
  await expect(page.getByTestId("week-verse-sources")).toHaveCount(0);
  await options.getByTestId("read-commentaries").click();
  for (const name of ["Rashi", "Ramban", "Ibn Ezra", "Sforno"]) await expect(page.getByRole("button", { name: new RegExp(name) }).first()).toBeVisible();
  await page.getByRole("button", { name: "Preview", exact: true }).first().click();
  await expect(page.getByRole("region", { name: "Preview Rashi" })).toBeVisible();
  await page.getByRole("button", { name: "Close preview", exact: true }).click();
  for (const name of ["Ramban", "Ibn Ezra", "Sforno"]) await page.getByRole("button", { name: new RegExp(name) }).first().click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await closeReadOptions(page);
  const book = page.getByRole("button", { name: "Open commentaries on Genesis 18:1", exact: true });
  await book.click();
  await expect(page.locator('[data-read-commentary-panel="Genesis 18:1"]')).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(book).toBeFocused();
  // Range selection remains the number's job, and the same choices arrive with the chosen passage.
  await chooseVersesInRead(page);
  await row(page, "Genesis 18:1").getByRole("button", { name: "Select Genesis 18:1", exact: true }).click();
  await row(page, "Genesis 18:2").getByRole("button", { name: "Select Genesis 18:2" }).click();
  await expect(page.getByTestId("week-passage-title")).toBeVisible();
  await expect((await readOptions(page)).getByTestId("read-commentaries")).toContainText("Rashi + 3");
  await closeReadOptions(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("a tap on a word of the chosen passage opens its word card in one tap, and Escape gives focus back to the word", async ({ page }) => {
  await mock(page);
  await page.goto(`${week}&step=read`);
  await chooseVersesInRead(page);
  await page.getByTestId("week-use-aliyah").click();
  const word = page.locator('[data-week-verses] [data-verse-ref="Genesis 18:2"] [role="button"][data-word-index="1"]');
  await expect(word).toBeVisible();
  // The passage's words are one Tab stop.
  await expect(page.locator('[data-week-verses] [role="button"][data-word-index][tabindex="0"]')).toHaveCount(1);
  await word.click();
  const card = page.getByRole("dialog");
  await expect(card.locator("[data-word-panel]")).toBeVisible();
  await expect(card.locator('[data-word-step="next"]')).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  await expect(word).toBeFocused();
});

test("a link to the passage opens Reading with it chosen, wins over the passage kept on this device, follows a change without new history, and Copy link copies it", async ({ page }) => {
  await mock(page);
  await page.addInitScript(([date]) => {
    if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("crc-torah:week-passage/v1", JSON.stringify({ [date]: "Genesis 18:1-5" })); }
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text: string) => { sessionStorage.setItem("test-clipboard", text); } } });
  }, [VAYERA_DATE]);
  await page.goto(`${week}&passage=${encodeURIComponent("Genesis 18:30-19:3")}`);
  await expect(step(page, "read")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("[data-week-verses] > li")).toHaveCount(7);
  expect(new URL(page.url()).searchParams.get("passage")).toBe("Genesis 18:30-19:3");
  expect(stepParam(page)).toBe("read");
  expect(await page.evaluate(date => JSON.parse(localStorage.getItem("crc-torah:week-passage/v1")!)[date], VAYERA_DATE)).toBe("Genesis 18:30-19:3");
  // Choosing again replaces the address; no history entry per tap.
  const entries = await page.evaluate(() => history.length);
  await chooseVersesInRead(page);
  await expect(new URL(page.url()).searchParams.get("passage")).toBeNull();
  await row(page, "Genesis 18:31").click();
  await row(page, "Genesis 18:32").click();
  await expect(page.locator("[data-week-verses] > li")).toHaveCount(2);
  await expect.poll(() => new URL(page.url()).searchParams.get("passage")).toBe("Genesis 18:31-32");
  expect(await page.evaluate(() => history.length)).toBe(entries);
  // Copy link: the clipboard gets the full address, with its date, and a status says so.
  await (await readOptions(page)).getByTestId("week-copy-link").click();
  await expect(page.getByTestId("week-copy-status")).not.toBeEmpty();
  const copied = new URL((await page.evaluate(() => sessionStorage.getItem("test-clipboard")))!);
  expect(copied.pathname).toBe("/read");
  expect(Object.fromEntries(copied.searchParams)).toEqual({ date: VAYERA_DATE, step: "read", passage: "Genesis 18:31-32" });
  // A passage outside the week is ignored: Reading opens with the passage kept on this device.
  await page.goto(`${week}&passage=${encodeURIComponent("Exodus 1:1-3")}`);
  await expect(page.locator("[data-week-verses] > li")).toHaveCount(2);
  await expect.poll(() => new URL(page.url()).searchParams.get("passage")).toBe("Genesis 18:31-32");
});

test("without a clipboard, Copy link shows the link selected in a read-only field", async ({ page }) => {
  await mock(page);
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined }));
  await page.goto(`${week}&passage=${encodeURIComponent("Genesis 18:1-3")}`);
  await expect(page.locator("[data-week-verses] > li")).toHaveCount(3);
  await (await readOptions(page)).getByTestId("week-copy-link").click();
  const field = page.getByTestId("week-copy-field");
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute("readonly", "");
  expect(new URL(await field.inputValue()).searchParams.get("passage")).toBe("Genesis 18:1-3");
});

test("with stars, Print offers the passage alone or with the starred sources, and the sheet prints only this week's starred sources after the verses", async ({ page }) => {
  await mock(page);
  await page.goto(`${week}&step=sources`);
  const cards = page.getByTestId("week-source");
  await cards.nth(2).getByTestId("week-source-star").click();
  await cards.nth(0).getByTestId("week-source-star").click();
  await step(page, "read").click();
  await chooseVersesInRead(page);
  await page.getByTestId("week-use-aliyah").click();
  await readOptions(page);
  await expect(page.getByTestId("week-print-menu")).toBeVisible();
  const plain = new URL((await page.getByTestId("week-print-passage").getAttribute("href"))!, page.url());
  const starred = new URL((await page.getByTestId("week-print-starred").getAttribute("href"))!, page.url());
  expect(plain.searchParams.getAll("star")).toEqual([]);
  expect(plain.searchParams.get("ref")).toBe(starred.searchParams.get("ref"));
  expect(starred.searchParams.getAll("star")).toEqual([HIGHLIGHTS[0].ref, HIGHLIGHTS[2].ref]);
  // The sheet: one citation that is not this week's is left out.
  starred.searchParams.append("star", "Synthetic Not In The Guide 1:1");
  await page.goto(starred.pathname + starred.search);
  const sheet = page.locator("[data-print-starred]");
  await expect(sheet).toBeVisible();
  await expect(sheet.locator("[data-starred-ref]")).toHaveCount(2);
  expect(await sheet.locator("[data-starred-ref]").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-starred-ref")))).toEqual([HIGHLIGHTS[0].ref, HIGHLIGHTS[2].ref]);
  await expect(sheet.locator('[lang="he"]').first()).toBeVisible();
  // The address keeps the stars it can print with; the plain passage prints none.
  await expect.poll(() => new URL(page.url()).searchParams.getAll("star").length).toBe(3);
  await page.goto(plain.pathname + plain.search);
  await expect(page.locator("[data-print-sheet-document]")).toBeVisible();
  await expect(page.locator("[data-print-starred]")).toHaveCount(0);
  expect(new URL(page.url()).search).toBe(plain.search);
});

test("week arrows step to the next and previous Shabbat in the same step, This week comes back, and All portions lists the 54 by book", async ({ page }) => {
  await mock(page);
  await page.goto(`${week}&step=sources`);
  await expect(page.getByTestId("week-source")).toHaveCount(HIGHLIGHTS.length);
  await expect(page.getByTestId("week-previous")).toHaveAccessibleName(/./);
  await page.getByTestId("week-next").click();
  await expect.poll(() => new URL(page.url()).searchParams.get("date")).toBe("2026-11-07");
  await expect(step(page, "sources")).toHaveAttribute("aria-selected", "true");
  expect(stepParam(page)).toBe("sources");
  await page.goBack();
  await expect.poll(() => new URL(page.url()).searchParams.get("date")).toBe(VAYERA_DATE);
  await expect(page.getByTestId("reading-tabs")).toBeVisible();
  // A chosen passage stays with its week.
  await step(page, "read").click();
  await chooseVersesInRead(page);
  await page.getByTestId("week-use-aliyah").click();
  await expect(page.getByTestId("week-passage-title")).toBeVisible();
  await page.getByTestId("week-previous").click();
  await expect(page.getByTestId("week-passage-title")).toBeVisible();
  // 2026-10-24 is this week (the clock is pinned to 2026-10-21): the address drops the date and "This week" goes; on another week it is back.
  await expect.poll(() => new URL(page.url()).searchParams.get("date")).toBeNull();
  await expect(page.getByTestId("week-this")).toHaveCount(0);
  await page.getByTestId("week-next").click();
  await expect(page.getByTestId("week-this")).toBeVisible();
  await page.getByTestId("week-this").click();
  await expect.poll(() => new URL(page.url()).searchParams.get("date")).toBeNull();
  // All portions, in the Change sheet.
  await page.locator('[data-pill="change"]').click();
  const toggle = page.getByTestId("week-all-portions-toggle");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const portions = page.getByTestId("week-portion");
  await expect(portions).toHaveCount(54);
  await expect(page.getByTestId("week-all-portions").getByRole("heading", { level: 4 })).toHaveCount(5);
  const vayera = page.locator('[data-testid="week-portion"][data-portion="vayera"]');
  await expect(vayera).toHaveAttribute("data-date", "2026-10-24");
  await expect(page.locator('[data-testid="week-portion"][data-portion="noach"]')).toHaveAttribute("href", "/read?reading=noach");
  await page.locator('[data-testid="week-portion"][data-portion="vayera"]').click();
  await expect(page).toHaveURL(/\/read$/);
});

test("Everything linked focuses a verse, finds a work across the reading, and opens its citation", async ({ page }) => {
  await mock(page, fullerGuide);
  await page.route("**/api/public/related?*", route => route.fulfill(reply(related(new URL(route.request().url()).searchParams.get("verse")!))));
  await page.goto(`${week}&step=sources`);
  await page.getByRole("button", { name: "Everything linked" }).click();
  await page.getByRole("group", { name: "Most discussed verses" }).getByRole("button").first().click();
  await expect(page.getByRole("heading", { name: /Genesis/ }).last()).toBeVisible();
  const search = page.getByRole("searchbox", { name: "Find a source" });
  await search.fill("Rashi");
  await page.getByRole("button", { name: "Search this reading" }).click();
  await expect(page.getByRole("group", { name: "Verses matching this source" }).getByRole("button").first()).toBeVisible();
  await page.getByRole("group", { name: "Verses matching this source" }).getByRole("button").first().click();
  await page.getByRole("button", { name: /Rashi.*1 citation/ }).click();
  await page.getByRole("button", { name: /Find this work/ }).click();
  await page.getByRole("group", { name: "Verses matching this source" }).getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("button", { name: /Rashi on Genesis/ }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("Everything linked pages a dense work through its last citation without preloading source text", async ({ page }) => {
  await mock(page, fullerGuide);
  let sourceRequests = 0;
  await page.route("**/api/public/related?*", route => {
    const verse = new URL(route.request().url()).searchParams.get("verse")!;
    const items = Array.from({ length: 216 }, (_, at) => ({ ref: `Rashi on ${verse}:${at + 1}`, segments: 1 }));
    return route.fulfill(reply({ verse, sefariaUrl: shelfSefariaUrl(verse), productName: "Synthetic Portal", groups: [{ key: "commentary", label: "Commentary", count: 216, works: [{ title: "Rashi", heTitle: "רש״י", dates: null, category: "Commentary", curated: true, items, more: 0 }] }] }));
  });
  await page.goto(`${week}&step=sources`);
  await page.getByRole("button", { name: "Everything linked" }).click();
  // Picked for this portion fetches its own five texts on entry. Count requests from the explorer once its metadata has arrived.
  const dense = page.getByRole("button", { name: /Rashi.*216 citations/ });
  await expect(dense).toBeVisible();
  page.on("request", request => { if (new URL(request.url()).pathname === "/api/public/source") sourceRequests++; });
  await dense.click();
  await expect(page.getByRole("button", { name: /Rashi on Genesis.*:1$/ }).first()).toBeVisible();
  expect(sourceRequests).toBe(0);
  await page.getByRole("button", { name: "Show all 216 citations" }).click();
  await expect(page.getByRole("button", { name: /Rashi on Genesis.*:216$/ })).toBeVisible();
  expect(sourceRequests).toBe(0);
  await page.getByRole("button", { name: /Rashi on Genesis.*:216$/ }).click();
  await expect.poll(() => sourceRequests).toBe(1);
});
