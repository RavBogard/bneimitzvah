import { expect, test, type Locator, type Page } from "@playwright/test";
import { sourceSefariaUrl } from "../src/lib/readings/shelf";
import { creditLine, licenseLabel } from "../src/lib/readings/edition-credit";
import { mockVayera, VAYERA_DATE } from "./aliyot-fixture";

// The weekly home in dark mode (Daniel, 2026-12-19): measured contrast of its text, chips, tabs, star, verse numbers, focus ring and
// selection on the device's dark setting, and a print that stays light. Synthetic answers only: an invented guide, invented source
// segments and the aliyot fixture's invented syllables. Asserts computed contrast ratios, never colors by value.
test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "desktop", "the phone and the tablet are where the home is read in the evening");
  await page.clock.setFixedTime(new Date("2026-10-21T15:00:00Z"));
});
const week = `/read?date=${VAYERA_DATE}`;
const HIGHLIGHTS = [
  { verse: "Genesis 18:1", ref: "Genesis Rabbah 48:9", kind: "Midrash", title: "A synthetic first source", note: "A synthetic note." },
  { verse: "Genesis 18:2", ref: "Rashi on Genesis 18:2:1", kind: "Commentary", title: "A synthetic second source", note: "A synthetic note." },
  { verse: "Genesis 21:17", ref: "Bava Metzia 86b", kind: "Talmud", title: "A synthetic third source", note: "A synthetic note." },
];
const guide = { reading: "vayera", rabbiName: "Rabbi Synthetic", guide: { overview: "A synthetic overview in one plain sentence.",
  aliyot: [1, 2, 3, 4, 5, 6, 7].map(n => `Synthetic line for aliyah ${n}.`), highlights: HIGHLIGHTS } };
const reply = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const edition = (ref: string, language: "he" | "en", title: string, license: string) => ({ language, title, license, licenseLabel: licenseLabel(license), credit: creditLine(title, license), url: sourceSefariaUrl(ref, { language, title }) });
async function open(page: Page, step: "overview" | "sources" | "read", media: { colorScheme: "light" | "dark"; media?: "print" | "screen" } = { colorScheme: "dark" }) {
  await mockVayera(page);
  await page.route("**/api/public/weekly-guide?*", route => route.fulfill(reply(guide)));
  await page.route("**/api/public/portion-summary?*", route => route.fulfill(reply({ reading: "vayera", summary: null })));
  await page.route("**/api/public/source?*", route => {
    const ref = new URL(route.request().url()).searchParams.get("ref")!;
    return route.fulfill(reply({ ref, sefariaUrl: sourceSefariaUrl(ref), segments: [{ hebrew: [{ text: "אָב גַּד הוּ" }], english: [{ text: `Synthetic segment of ${ref}.` }] }], editions: [edition(ref, "he", "Synthetic Hebrew Edition", "Public Domain"), edition(ref, "en", "Synthetic English Edition", "")] }));
  });
  await page.emulateMedia({ media: media.media ?? "screen", colorScheme: media.colorScheme });
  await page.goto(step === "overview" ? week : `${week}&step=${step}`);
  await expect(page.getByTestId("reading-tabs")).toBeVisible();
}

// ---- WCAG helpers ----
type Rgb = [number, number, number];
const channel = (value: number) => { const c = value / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const luminance = ([r, g, b]: Rgb) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a: Rgb, b: Rgb) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
function parseColor(value: string): Rgb {
  const srgb = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/.exec(value);
  if (srgb) return [srgb[1], srgb[2], srgb[3]].map(part => Math.round(Number(part) * 255)) as Rgb;
  const rgb = /^rgba?\((\d+), (\d+), (\d+)/.exec(value);
  if (!rgb) throw new Error(`unparsed colour ${value}`);
  return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
}
/** The element's text colour (or its outline colour) and the first opaque background up the tree. */
async function inks(locator: Locator, which: "color" | "outlineColor" = "color") {
  const value = await locator.evaluate((node, key) => {
    let background = "rgb(255, 255, 255)";
    for (let at: Element | null = node; at; at = at.parentElement) { const color = getComputedStyle(at).backgroundColor; if (!/, 0\)$|transparent/.test(color)) { background = color; break; } }
    const style = getComputedStyle(node);
    return { ink: key === "color" ? style.color : style.outlineColor, outline: style.outlineStyle, background };
  }, which);
  return { ...value, ratio: contrast(parseColor(value.ink), parseColor(value.background)), page: parseColor(value.background) };
}
async function atLeast(locator: Locator, minimum: number, label: string, which: "color" | "outlineColor" = "color") {
  await expect(locator).toBeVisible();
  const measured = await inks(locator, which);
  expect(measured.ratio, `${label}: ${measured.ink} on ${measured.background}`).toBeGreaterThanOrEqual(minimum);
  return measured;
}
const dark = (rgb: Rgb) => luminance(rgb) < 0.05;

test("Overview in dark mode: the page goes dark, and its text, the selected step, the aliyah rows and the focus ring keep their contrast", async ({ page }) => {
  await open(page, "overview");
  expect(dark(parseColor(await page.evaluate(() => getComputedStyle(document.body).backgroundColor))), "the page background").toBe(true);
  const card = await inks(page.getByTestId("week-aliyah").first());
  const canvas = parseColor(await page.evaluate(() => getComputedStyle(document.body).backgroundColor));
  expect(card.page, "a row is set off from the page").not.toEqual(canvas);
  await atLeast(page.locator("[data-week-summary] p").first(), 4.5, "overview text");
  await atLeast(page.locator("[data-guide-label]").first(), 4.5, "the muted label");
  await atLeast(page.getByTestId("reading-tab-overview"), 4.5, "the selected step");
  await atLeast(page.getByTestId("reading-tab-sources"), 4.5, "an unselected step");
  await atLeast(page.getByTestId("week-aliyah").first(), 4.5, "an aliyah row");
  // The ring is drawn outside the tab, so it is measured on the row of steps around it.
  await page.getByTestId("reading-tab-overview").focus();
  await page.keyboard.press("ArrowRight");
  const focused = page.getByTestId("reading-tab-sources");
  await expect(focused).toBeFocused();
  const ring = await focused.evaluate(node => ({ style: getComputedStyle(node).outlineStyle, color: getComputedStyle(node).outlineColor, around: getComputedStyle(node.parentElement!).backgroundColor }));
  expect(ring.style).not.toBe("none");
  expect(contrast(parseColor(ring.color), parseColor(ring.around)), `the focus ring: ${ring.color} on ${ring.around}`).toBeGreaterThanOrEqual(3);
});

test("Sources in dark mode: card text, Hebrew, muted lines, links, chips and the star keep their contrast", async ({ page }) => {
  await open(page, "sources");
  const card = page.getByTestId("week-source").first();
  await atLeast(card.locator('[data-source-language="he"]').first(), 7, "a source's Hebrew");
  await atLeast(card.locator('[data-source-language="en"]').first(), 4.5, "a source's English");
  await atLeast(card.getByRole("heading").first(), 4.5, "a card title");
  await atLeast(card.locator("p").first(), 4.5, "the card's meta line");
  await atLeast(card.getByTestId("week-source-read"), 4.5, "Read around this verse");
  await atLeast(card.getByTestId("week-source-star"), 3, "the star, unpressed");
  await card.getByTestId("week-source-star").click();
  await expect(card.getByTestId("week-source-star")).toHaveAttribute("aria-pressed", "true");
  await atLeast(card.getByTestId("week-source-star"), 3, "the star, pressed");
  const chips = page.getByTestId("week-source-kinds");
  await atLeast(chips.locator('[aria-pressed="true"]').first(), 4.5, "the pressed chip");
  await atLeast(chips.locator('[aria-pressed="false"]').first(), 4.5, "an unpressed chip");
});

test("Reading in dark mode: the Hebrew is at least 7:1 while choosing, on the chosen verse and once chosen; verse numbers and English stay readable", async ({ page }) => {
  await open(page, "read");
  await page.getByTestId("week-options").click();
  await page.getByTestId("week-change-verses").click();
  const row = (ref: string) => page.locator(`[data-week-choose] [data-verse-ref="${ref}"]`).first();
  await atLeast(row("Genesis 18:2").locator("[data-hebrew-ref], [lang='he']").first(), 7, "Hebrew while choosing");
  await row("Genesis 18:3").click();
  const chosen = row("Genesis 18:3");
  const selected = await atLeast(chosen.locator("[data-hebrew-ref], [lang='he']").first(), 7, "Hebrew on the chosen verse");
  const plain = await inks(row("Genesis 18:2").locator("[data-hebrew-ref], [lang='he']").first());
  expect(selected.page, "the chosen verse is marked").not.toEqual(plain.page);
  await atLeast(chosen.getByRole("button", { name: "Select Genesis 18:3" }), 4.5, "the chosen verse's number");
  await row("Genesis 18:6").click();
  await expect(page.getByTestId("week-passage-title")).toBeVisible();
  const verse = page.locator("[data-week-verses] > li").first();
  await atLeast(verse.locator("[lang='he'], [data-hebrew-ref]").first(), 7, "Hebrew once chosen");
  await atLeast(verse.locator("span").first(), 4.5, "the verse number");
  await atLeast(verse.locator("p[lang='en']"), 4.5, "the English");
  await atLeast(page.getByTestId("week-options"), 4.5, "Options");
});

test("printing in dark mode prints the light page: dark ink at least 7:1 on white, the same inks as a light print", async ({ page }) => {
  const sample = async (colorScheme: "light" | "dark") => {
    await open(page, "overview", { colorScheme, media: "print" });
    for (const drawn of [page.locator("[data-week-summary] p"), page.getByTestId("week-aliyah"), page.locator("[data-guide-label]")]) await expect(drawn.first()).toBeAttached();
    return page.evaluate(() => {
      const of = (selector: string) => getComputedStyle(document.querySelector(selector)!).color;
      return { body: getComputedStyle(document.body).color, prose: of("[data-week-summary] p"), row: of("[data-testid='week-aliyah']"), label: of("[data-guide-label]") };
    });
  };
  const light = await sample("light");
  const darkPrint = await sample("dark");
  expect(darkPrint).toEqual(light);
  for (const [name, value] of Object.entries(darkPrint)) expect(contrast(parseColor(value), [255, 255, 255]), name).toBeGreaterThanOrEqual(name === "label" ? 4.5 : 7);
});
