import { expect, test } from "@playwright/test";
import { mockVayera, VAYERA_DATE } from "./aliyot-fixture";
import { creditLine, licenseLabel } from "../src/lib/readings/edition-credit";
import { shelfSefariaUrl, sourceSefariaUrl } from "../src/lib/readings/shelf";

// This suite is run by the release browser build with NEXT_PUBLIC_AI_TRANSLATION_ENABLED=true.
// Keeping it inert in the normal public build proves that the opt-in is genuinely build-time.
test.skip(process.env.NEXT_PUBLIC_AI_TRANSLATION_ENABLED !== "true", "AI translation is disabled in this build");

const reply = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
const edition = (ref: string) => ({ language: "he", title: "Synthetic public-domain Hebrew", license: "Public Domain", licenseLabel: licenseLabel("Public Domain"), credit: creditLine("Synthetic public-domain Hebrew", "Public Domain"), url: sourceSefariaUrl(ref, { language: "he", title: "Synthetic public-domain Hebrew" }) });
const related = (verse: string) => ({ verse, sefariaUrl: shelfSefariaUrl(verse), productName: "Synthetic Portal", groups: [{ key: "commentary", label: "Commentary", count: 1, works: [{ title: "Synthetic Rashi", heTitle: "רש״י", dates: null, category: "Commentary", curated: true, items: [{ ref: `Rashi on ${verse}:1`, segments: 1 }], more: 0 }] }] });

test("translation is click-only, sends a citation, handles service responses, and never duplicates an in-flight click", async ({ page }) => {
  await mockVayera(page);
  await page.route("**/api/public/weekly-guide?*", route => route.fulfill(reply({ reading: "vayera", rabbiName: "Synthetic", guide: { overview: "Synthetic.", aliyot: Array.from({ length: 7 }, () => "Synthetic."), highlights: [{ verse: "Genesis 18:1", ref: "Genesis Rabbah 48:9", kind: "Midrash", title: "Synthetic source", note: "Synthetic note." }] } })));
  await page.route("**/api/public/portion-summary?*", route => route.fulfill(reply({ reading: "vayera", summary: null })));
  await page.route("**/api/public/related?*", route => route.fulfill(reply(related(new URL(route.request().url()).searchParams.get("verse")!))));
  await page.route("**/api/public/source?*", route => {
    const ref = new URL(route.request().url()).searchParams.get("ref")!;
    return route.fulfill(reply({ ref, sefariaUrl: sourceSefariaUrl(ref), segments: [{ hebrew: [{ text: "אָב גַּד" }], english: null }], editions: [edition(ref)] }));
  });
  const requests: unknown[] = [];
  let release: () => void = () => { throw new Error("translation request did not start"); };
  await page.route("**/api/study/translate", async route => {
    requests.push(route.request().postDataJSON());
    if (requests.length === 1) await new Promise<void>(resolve => { release = resolve; });
    const response = requests.length === 1 ? reply({ text: "Synthetic AI wording." })
      : requests.length === 2 ? reply({}, 401) : requests.length === 3 ? reply({}, 409)
        : requests.length === 4 ? reply({}, 429) : reply({}, 503);
    return route.fulfill(response);
  });
  await page.addInitScript(() => localStorage.setItem("crc-torah:signed-in/v1", "1"));
  await page.goto(`/read?date=${VAYERA_DATE}&step=sources`);
  await page.getByRole("button", { name: "Everything linked" }).click();
  await page.getByRole("button", { name: /Synthetic Rashi/ }).click();
  const translate = page.getByRole("button", { name: "Translate with AI" });
  await expect(translate).toBeVisible();
  expect(requests).toHaveLength(0);
  // Dispatch both taps in the same turn: the second must be rejected by the in-flight ref,
  // rather than Playwright waiting for a now-disabled button.
  await translate.evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click(); });
  await expect.poll(() => requests.length).toBe(1);
  release();
  await expect(page.getByLabel("AI translation")).toContainText("Synthetic AI wording.");
  expect(requests).toEqual([{ ref: "Rashi on Genesis 18:1:1", index: 0, edition: "Synthetic public-domain Hebrew" }]);

  for (const [message] of [["Sign in"], ["already in progress"], ["limit reached"], ["unavailable right now"]]) {
    await page.goto(`/read?date=${VAYERA_DATE}&step=sources`);
    await page.getByRole("button", { name: "Everything linked" }).click();
    await page.getByRole("button", { name: /Synthetic Rashi/ }).click();
    await page.getByRole("button", { name: "Translate with AI" }).click();
    await expect(page.getByRole("status")).toContainText(message);
  }
});
