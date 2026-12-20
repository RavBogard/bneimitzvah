import { expect, test, type Page } from "@playwright/test";
import { mock, verseTotal } from "./student-fixture";

const card = (page: Page) => page.locator("[data-pinned-card]");

test.use({ timezoneId: "America/Chicago" });
test.describe("at 390x844", () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 390, height: 844 }); });

  test("the pinned card is first on /mine: the chip with the date, the name, the countdown and the ranges", async ({ page }) => {
    await mock(page, { practiced: ["2026-10-12", "2026-10-14", "2026-10-16"] });
    await page.goto("/mine");
    await expect(page.getByRole("heading", { level: 1, name: "My Readings", exact: true })).toBeVisible();
    await expect(card(page).getByText("Beit Mitzvah · Sat, Dec 12, 2026", { exact: true })).toBeVisible();
    await expect(card(page).getByRole("heading", { level: 2, name: "Noa Synthetic", exact: true })).toBeVisible();
    await expect(card(page).getByText("56 days to go", { exact: true })).toBeVisible();
    await expect(card(page).getByText("Torah Genesis 37:1–40:23 · Haftarah Amos 2:6–3:8", { exact: true })).toBeVisible();
    await expect(card(page).getByText("Rehearsal today", { exact: true })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Workspace", exact: true })).toHaveCount(0); // a student has no tab bar (Area A)
  });

  test("before the first rehearsal it names the next one; after both it names the Beit Mitzvah", async ({ page }) => {
    await mock(page, { today: "2026-10-10" });
    await page.goto("/mine");
    await expect(card(page).getByText("Next: Rehearsal Sat, Oct 17", { exact: true })).toBeVisible();
    await mock(page, { today: "2026-11-20" });
    await page.goto("/mine");
    await expect(card(page).getByText("Sat, Dec 12, 2026")).toBeVisible();
    await expect(card(page).getByTestId("rehearsal-line")).toHaveText("Next: Beit Mitzvah Sat, Dec 12");
  });

  test("it says what the student has, as a position: Verses you've got and 9 of the reading", async ({ page }) => {
    await mock(page, { got: [0, 1, 2, 3, 4, 5, 6, 7, 8] });
    await page.goto("/mine");
    const total = verseTotal;
    await expect(card(page).getByText("Verses you’ve got", { exact: true })).toBeVisible();
    await expect(card(page).getByText(`9 of ${total}`, { exact: true })).toBeVisible();
  });

  // Student gaps A3 (2026-11-16): the primary action names the first verse not marked Got it and opens it Up close; the whole reading is the second way in.
  test("the card's primary link opens Up close at the first verse not marked Got it, beside a way into the whole reading and the places inside it", async ({ page }) => {
    await mock(page, { got: [0, 1, 2] });
    await page.goto("/mine");
    await expect(card(page).getByTestId("pinned-next")).toHaveAttribute("data-step", "verse");
    await expect(card(page).getByTestId("pinned-next")).toHaveAttribute("href", "/mine/reading#up-close:torah:Genesis%2037%3A4");
    // The card is the student's home (2026-12-20 review, item 8): Open my reading opens the Reading part, and three cards open Lessons, Service and the booklet.
    await expect(card(page).getByTestId("pinned-open")).toHaveAttribute("href", "/mine/reading?part=reading");
    await expect(card(page).getByTestId("pinned-part-service")).toHaveAttribute("href", "/mine/reading?part=service");
    await expect(card(page).getByTestId("pinned-part-lessons")).toHaveAttribute("href", "/mine/reading?part=lessons");
    await expect(card(page).getByTestId("print-booklet")).toHaveAttribute("href", /^\/print\/booklet\//);
    // Student gaps A1 (Daniel, 2026-11-16): the service course has a way in from the card.
    await expect(card(page).getByTestId("service-course-link")).toHaveAttribute("href", "/learn/service");
    await expect(page.getByTestId("mine-add-another")).toHaveAttribute("href", "/readings?add=1");
  });

  test("no button or link in the card clips its text at 320px", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await mock(page, { practiced: ["2026-10-14"], got: [0, 1, 2] });
    await page.goto("/mine");
    await expect(card(page).getByTestId("pinned-next")).toBeVisible();
    // The next step sits in the first viewport, whole, and is the card's full-width primary action.
    const box = await card(page).getByTestId("pinned-next").boundingBox();
    expect(box && box.y + box.height <= 700 && box.y >= 0).toBe(true);
    const cardBox = await card(page).boundingBox();
    expect(box && cardBox && box.width > cardBox.width - 60).toBe(true);
    const clipped = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("button, a.button, [data-pinned-card] a")].filter(node => node.scrollWidth > node.clientWidth).map(node => node.textContent));
    expect(clipped).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  // The practice days and the calendar are in Lessons (2026-12-20 review, item 9).
  test("seven quiet dots in Lessons show the last seven days with no number, tally or streak wording", async ({ page }) => {
    await mock(page, { practiced: ["2026-10-12", "2026-10-14", "2026-10-16"] });
    await page.goto("/mine");
    await expect(card(page).getByTestId("pinned-next")).toBeVisible();
    await expect(card(page).locator(".practice-week")).toHaveCount(0);
    await page.goto("/mine/reading?part=lessons");
    const lessons = page.getByTestId("part-lessons");
    const dots = lessons.locator(".practice-week");
    await expect(dots.locator("li")).toHaveCount(7);
    await expect(dots.locator(".practice-day-done")).toHaveCount(3);
    const text = (await dots.textContent()) ?? "";
    // Each dot's accessible label names its date; there is no count, tally or streak.
    expect(text).not.toMatch(/streak|in a row|\b\d+\s*(?:of|days|times|\/)\b/i);
    expect(text).toContain("practiced");
    await expect(lessons.getByText("Days you practiced · Open Practice or finish a lesson, review, Run-through or service activity.", { exact: true })).toBeVisible();
  });

  test("the latest lesson note is pinned as Before your next lesson when the tutor wrote one; the whole note is in Lessons", async ({ page }) => {
    await mock(page, { beforeNext: "When I finish the first aliyah, I will chant it once without the recording." });
    await page.goto("/mine");
    await expect(card(page).getByText("Latest from Synthetic Tutor · Oct 14:", { exact: true })).toBeVisible();
    await expect(card(page).getByText("Before your next lesson: When I finish the first aliyah, I will chant it once without the recording.", { exact: true })).toBeVisible();
    await expect(card(page).getByText("Chanted the first aliyah twice. Slow down at the etnachta.")).toHaveCount(0);
  });

  test("without a note there is no note block, and without a Before next time line the note stands alone", async ({ page }) => {
    await mock(page, { note: false });
    await page.goto("/mine");
    await expect(card(page).getByRole("heading", { level: 2, name: "Noa Synthetic" })).toBeVisible();
    await expect(card(page).getByTestId("today-note")).toHaveCount(0);
    await mock(page);
    await page.goto("/mine");
    await expect(card(page).getByText(/Before your next lesson/)).toHaveCount(0);
    await expect(card(page).getByTestId("today-note")).toBeVisible();
  });

  test("the calendar in Lessons marks the rehearsals and the ceremony, and goes forward to the ceremony month", async ({ page }) => {
    await mock(page, { practiced: ["2026-10-14"] });
    await page.goto("/mine/reading?part=lessons");
    const lessons = page.getByTestId("part-lessons");
    await lessons.getByText("Practice calendar", { exact: true }).click();
    await expect(lessons.getByText("October 2026", { exact: true })).toBeVisible();
    await expect(lessons.getByRole("cell", { name: /Saturday, October 17, today, rehearsal/ })).toBeVisible();
    await lessons.getByRole("button", { name: "Next month", exact: true }).click();
    await expect(lessons.getByRole("cell", { name: /Saturday, November 7, rehearsal/ })).toBeVisible();
    await lessons.getByRole("button", { name: "Next month", exact: true }).click();
    await expect(lessons.getByText("December 2026", { exact: true })).toBeVisible();
    await expect(lessons.getByRole("cell", { name: /Saturday, December 12, ceremony/ })).toBeVisible();
    await expect(lessons.getByRole("button", { name: "Next month", exact: true })).toBeDisabled();
  });
});

for (const width of [375, 390, 412]) {
  test(`no reference or date breaks across lines at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await mock(page, { practiced: ["2026-10-14"], solid: 23 });
    await page.goto("/mine");
    await expect(card(page).getByRole("heading", { level: 2, name: "Noa Synthetic" })).toBeVisible();
    const broken = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-pinned-card] [data-nobreak]")].flatMap(node => {
      const tops = new Set<number>(), walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      for (let text = walker.nextNode(); text; text = walker.nextNode()) { const range = document.createRange(); range.selectNodeContents(text); for (const rect of range.getClientRects()) if (rect.width > 0) tops.add(Math.round(rect.top / 4)); }
      return tops.size > 1 ? [`${node.textContent} on ${tops.size} lines`] : [];
    }));
    expect(broken).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

// Student gaps A3/A4 (2026-11-16): a signed-in student with an assigned reading sees it first on the front door, with the card's next step, and this Shabbat after it.
test("the front door leads a student with their own reading and its next step, above this Shabbat, at 360px with no sideways scroll", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await mock(page, { got: [0, 1, 2] });
  await page.route("**/api/session/door", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ pinned: { name: "Noa Synthetic", date: "2026-12-12", got: 3, total: verseTotal }, child: null, nearest: null, count: 0 }) }));
  await page.goto("/");
  const door = page.locator('[data-door="beit-mitzvah"]');
  await expect(door).toHaveAttribute("data-door-place", "first");
  await expect(door.getByTestId("door-next")).toHaveAttribute("href", "/mine/reading#up-close:torah:Genesis%2037%3A4");
  await expect(door.getByTestId("door-action")).toHaveAttribute("href", "/mine");
  const doorTop = (await door.boundingBox())!.y, weekTop = (await page.getByTestId("this-week").boundingBox())!.y;
  expect(doorTop).toBeLessThan(weekTop);
  expect((await door.getByTestId("door-next").boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("Account has Need help? for a student", async ({ page }) => {
  await mock(page);
  await page.goto("/account");
  await expect(page.getByRole("link", { name: "Need help?", exact: true })).toBeVisible();
});
