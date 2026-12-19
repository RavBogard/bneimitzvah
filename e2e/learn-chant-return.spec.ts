import { expect, test, type Page } from "@playwright/test";
import { syntheticCourseRoutes } from "./learn-synthetic";

const KEY = "crc-torah:learn-progress/v1";
type ReturnSeed = Readonly<{ key: string; done: number }>;
const progress = (done: number) => JSON.stringify({ schema: "learn-progress/v1", lessons: { "torah-sof-pasuk": { done: new Date(done).toISOString() } }, cards: {} });
const seedReturn = (page: Page, value: ReturnSeed) => page.addInitScript(({ key, done }: ReturnSeed) => {
  if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ schema: "learn-progress/v1", lessons: { "torah-sof-pasuk": { done: new Date(done).toISOString() } }, cards: {} }));
}, value);

test.beforeEach(async ({ page }) => { await syntheticCourseRoutes().install(page); });

test("a direct return link waits for its calendar delay before showing the held-out ending", async ({ page }) => {
  await seedReturn(page, { key: KEY, done: Date.now() - 24 * 60 * 60 * 1000 });
  await page.goto("/learn/chant?lesson=return");
  const session = page.getByTestId("chant-session");
  await expect(session).toBeVisible();
  await expect(session.getByText("Exodus 25:8", { exact: true })).toBeVisible();
  await expect(session.getByText("Numbers 33:5", { exact: true })).toHaveCount(0);

  await page.evaluate(({ key, value }: { key: string; value: string }) => localStorage.setItem(key, value), { key: KEY, value: progress(Date.now() - 4 * 24 * 60 * 60 * 1000) });
  await page.goto("/learn/chant?lesson=return");
  await expect(session).toBeVisible();
  await expect(session.getByText("Numbers 33:5", { exact: true })).toBeVisible();
});
