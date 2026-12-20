import { openReadingPart } from "./reading-nav";
import type { Locator, Page } from "playwright";

// Synthetic mail only. Production links require the same explicit user action.
// The confirm button on both landing pages (sign-in link and invitation link) carries one test ID, so the helper never reads its label.
export async function openAuthMail(tab: Page, link: string) {
  try {
    const path = new URL(link).pathname;
    await tab.goto(link, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await Promise.all([
      tab.waitForURL(url => url.pathname !== path, { waitUntil: "domcontentloaded", timeout: 30_000 }),
      tab.getByTestId("auth-landing-continue").click(),
    ]);
  } catch { throw new Error("Synthetic mail confirmation failed; details withheld"); }
}

/** The entry task (sign-in, code, invitation review and the states after it), found by its state rather than by its heading. */
export type EntryState = "loading" | "unavailable" | "sign-in" | "signed-in" | "invitation" | "accepted" | "invalid-invitation" | "uncertain" | "forbidden";
export function entryTask(tab: Page, state: EntryState, step?: "address" | "code"): Locator {
  return tab.locator(`[data-testid="entry-task"][data-entry-state="${state}"]${step ? `[data-entry-step="${step}"]` : ""}`);
}

/**
 * One menu (2026-12-19): a place in the site menu, in the site row from 1000px and the bottom bar below it. On a page with the reader's dock the bottom
 * bar steps away while the reader scrolls down and returns on a scroll up, so a step up the page brings it back first, as a reader would.
 */
export async function clickSitePlace(tab: Page, name: "This week" | "Readings" | "Learn" | "My Readings" | "Program") {
  if (await tab.locator('[data-testid="bottom-bar"][data-away]').count()) {
    await tab.evaluate(() => scrollBy(0, -200));
    await tab.locator('[data-testid="bottom-bar"]:not([data-away])').or(tab.locator('[data-site-places="top"]:visible')).first().waitFor({ timeout: 5_000 }).catch(() => undefined);
  }
  await tab.getByRole("navigation", { name: "Site", exact: true }).getByRole("link", { name, exact: true }).click();
}

/**
 * Roles are reached from the menu (Readings for everyone E2, E3; one menu 2026-12-19): My Readings for a student or parent, then the way the shelf goes, and
 * Program's Students for a tutor. A student's pinned card opens /mine/reading; a parent's card for a child opens /mine/child/<id>; a tutor's Your students row opens /workspace/tutor/<id>. With no `studentId` a parent or
 * tutor stays on the shelf, where the cards and rows are.
 */
export async function switchRole(tab: Page, role: "Parent" | "Tutor" | "Student", studentId?: string) {
  // One menu (2026-12-19): a tutor's students are on Program's Students (/workspace/tutor), the same Your students rows.
  // Signed-in homes (2026-12-19): a student page opens on its hub, and the Reading card opens the reading.
  if (role === "Tutor") { await clickSitePlace(tab, "Program"); await tab.getByTestId("mine-students").waitFor(); if (studentId) { await tab.locator(`a[href="/workspace/tutor/${studentId}"]`).click(); await openReadingPart(tab); } return; }
  await clickSitePlace(tab, "My Readings");
  if (role === "Parent") { await tab.getByTestId("mine-children").waitFor(); if (studentId) { await tab.locator(`a[href="/mine/child/${studentId}"]`).click(); await openReadingPart(tab); } return; }
  // The student's home is the pinned card (2026-12-20 review, item 8): Open my reading opens the Reading part directly.
  await tab.locator('[data-pinned-card] [data-testid="pinned-open"]').click();
  await openReadingPart(tab);
}
