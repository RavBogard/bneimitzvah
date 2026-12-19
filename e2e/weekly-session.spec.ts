import { expect, test } from "@playwright/test";
import { VAYERA_DATE, mockVayera } from "./aliyot-fixture";

const week = `/read?date=${VAYERA_DATE}&lens=study`;
const guide = { overview: "A synthetic draft that must disappear when this tab signs out.", aliyot: Array.from({ length: 7 }, (_, index) => `Synthetic line ${index + 1}`), highlights: [] };

test("a same-tab sign-out clears an open weekly draft, then pageshow revalidates before restoring it", async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem("crc-torah:signed-in/v1", "1"); localStorage.setItem("crc-torah:admin/v1", "1"); });
  await mockVayera(page, { mode: "ok" });
  await page.route("**/api/public/portion-summary*", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ reading: "vayera", summary: null }) }));
  let permitted = true, calls = 0;
  await page.route("**/api/admin/guides/weekly?reading=vayera", route => {
    calls += 1;
    return route.fulfill(permitted ? { status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, guide }) }
      : { status: 401, contentType: "application/json", body: JSON.stringify({ error: "authentication-required" }) });
  });
  await page.goto(week);
  await expect(page.getByText("Weekly prep", { exact: true }).first()).toBeVisible();
  const trigger = page.getByText("Weekly prep", { exact: true }).first();
  if ((await trigger.getAttribute("aria-expanded")) !== "true") await trigger.click();
  await expect(page.getByText(guide.overview, { exact: true })).toBeVisible();
  // This is the same notification `rememberSignedIn(false)` sends after clearing both hints.
  await page.evaluate(() => { localStorage.removeItem("crc-torah:signed-in/v1"); localStorage.removeItem("crc-torah:admin/v1"); window.dispatchEvent(new Event("crc-torah:identity-hint-change")); });
  await expect(page.getByText(guide.overview, { exact: true })).toHaveCount(0);
  expect(calls).toBeGreaterThan(0);
  permitted = false;
  await page.evaluate(() => { localStorage.setItem("crc-torah:signed-in/v1", "1"); localStorage.setItem("crc-torah:admin/v1", "1"); window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })); });
  await expect(page.getByText(guide.overview, { exact: true })).toHaveCount(0);
  await expect.poll(() => calls).toBeGreaterThan(1);
});
