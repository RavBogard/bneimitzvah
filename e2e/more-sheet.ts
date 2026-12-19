import { expect, type Locator, type Page } from "@playwright/test";

// The public reader's Change sheet (B6, the 1.9 N5 More sheet regrouped): Find a reading, then Portion, Choose verses and Go to verse, then Start reading, Print, Save, the Trope chart and the siddur blessings.
export const moreButton = (page: Page) => page.locator("[data-more-button]");
export const moreSheet = (page: Page): Locator => page.getByRole("dialog", { name: "Change reading", exact: true });
/** Opens Change and returns its dialog. */
export async function openMore(page: Page): Promise<Locator> {
  await moreButton(page).click();
  const sheet = moreSheet(page);
  await expect(sheet).toBeVisible();
  return sheet;
}
export async function closeMore(page: Page) {
  await moreSheet(page).getByRole("button", { name: "Close", exact: true }).click();
  await expect(moreSheet(page)).toBeHidden();
}

/**
 * Chant's verse tools (the Portion control, Choose verses or Whole portion, Go to chapter): inline in Chant's row from 700px; on a phone behind the
 * one Verses button, in its sheet, which this opens. Returns where they are.
 */
export async function chantTools(page: Page): Promise<Locator> {
  const row = page.locator("[data-chant-tools]"), verses = row.locator("[data-verses-button]");
  await expect(row.getByRole("button", { name: "Start reading", exact: true })).toBeVisible();
  if (await verses.isVisible()) {
    await verses.click();
    const sheet = page.locator("[data-verses-sheet]");
    await expect(sheet).toBeVisible();
    return sheet;
  }
  return row;
}
/** Closes the Verses sheet if it is open (a phone); from 700px there is none. */
export async function closeChantTools(page: Page) {
  const sheet = page.getByRole("dialog", { name: "Verses", exact: true });
  if (await sheet.isVisible()) { await sheet.getByRole("button", { name: "Close", exact: true }).click(); await expect(sheet).toBeHidden(); }
}
/** Where focus goes back after choosing: Choose verses, or on a phone the Verses button. */
export const chooseOpener = (page: Page) => page.locator("[data-chant-tools] [data-verses-button]").or(page.getByTestId("choose-verses"));
