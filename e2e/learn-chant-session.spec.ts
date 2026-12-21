import { expect, test, type Page } from "@playwright/test";
import { syntheticCourseRoutes } from "./learn-synthetic";

const plays = (page: Page) => page.evaluate(() => (window as unknown as { learnPlays: string[] }).learnPlays.length);

test.beforeEach(async ({ page }) => { await syntheticCourseRoutes().install(page); });

test("the beginner route leaves each solo attempt silent and completes without claiming to assess singing", async ({ page }) => {
  await page.goto("/learn/chant?lesson=torah-sof-pasuk");
  const session = page.getByTestId("chant-session");
  await expect(session).toHaveAttribute("data-chant-mode", "echo");
  expect(await plays(page)).toBe(0);

  // A learner may start independently, before hearing a model. The screen has no microphone or score.
  await page.getByRole("button", { name: "Try from the text", exact: true }).click();
  await expect(session).toHaveAttribute("data-chant-state", "solo");
  expect(await plays(page)).toBe(0);
  await expect(page.getByTestId("chant-cue")).toBeVisible();

  await page.getByRole("button", { name: "Hear the reader", exact: true }).click();
  // Each requested recording first primes a silent clip, then plays the reader; wait for the pair so the baseline is not captured mid-request.
  await expect.poll(() => plays(page)).toBe(2);
  const heard = await plays(page);

  const repair = page.getByTestId("chant-repair");
  await repair.locator("summary").click();
  const wordReplay = repair.getByTestId("play-tile").first();
  await wordReplay.click();
  await expect.poll(() => plays(page)).toBe(heard + 2);
  const repaired = await plays(page);

  // Move through the remaining guided steps without letting a transition play the reader.
  for (let step = 0; step < 2; step++) {
    await page.getByRole("button", { name: "Next phrase", exact: true }).click();
    await page.getByRole("button", { name: "Try from the text", exact: true }).click();
    await expect(session).toHaveAttribute("data-chant-state", "solo");
    expect(await plays(page)).toBe(repaired);
  }
  await page.getByRole("button", { name: "Next phrase", exact: true }).click();
  await expect(session).toHaveAttribute("data-chant-mode", "try");
  await page.getByRole("button", { name: "Try from the text", exact: true }).click();
  await expect(session).toHaveAttribute("data-chant-state", "solo");
  expect(await plays(page)).toBe(repaired);
  await page.getByRole("button", { name: "Finish this practice", exact: true }).click();
  await expect(page.getByTestId("chant-finished")).toBeVisible();
  // Deliberate wording test for the chant session: nothing on the finished screen claims to assess, score or record singing.
  await expect(page.getByText(/assess|score|record/i)).toHaveCount(0);
});

test("the scroll step begins with letters only and restores pointed Hebrew on request", async ({ page }) => {
  await page.goto("/learn/chant?lesson=torah-first-verse");
  const session = page.getByTestId("chant-session");
  for (let step = 0; step < 3; step++) {
    await page.getByRole("button", { name: "Try from the text", exact: true }).click();
    await page.getByRole("button", { name: "Next phrase", exact: true }).click();
  }
  await expect(session).toHaveAttribute("data-chant-mode", "scroll");
  await expect(page.getByTestId("chant-letters")).toBeVisible();
  expect(await plays(page)).toBe(0);
  await page.getByRole("button", { name: "Show pointed Hebrew", exact: true }).click();
  await expect(page.getByTestId("chant-letters")).toHaveCount(0);
  expect(await session.locator("[data-unit]").count()).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Return to letters only", exact: true }).click();
  await expect(page.getByTestId("chant-letters")).toBeVisible();
});
