import type { Locator, Page } from "playwright";
import { expect as ui } from "@playwright/test";
import { clickSitePlace } from "./auth-navigation";

// Readings for everyone E2/E3: where the signed-in pages went. A student's reading is /mine/reading, a child's is /mine/child/<id>, a tutor's student is
// /workspace/tutor/<id>, and every staff action is in the Manage sheet. Signed-in homes (2026-12-19): each of those addresses opens a short hub, and each
// part (reading, lessons, service, honors, setup) opens on the same address with ?part=. These helpers say each move once so a suite names what it wants
// and not the route.

export type HubPart = "reading" | "lessons" | "service" | "honors" | "setup";

/** The pinned card's way into each part of the student's own reading (2026-12-20 review, item 8: the card on /mine is the student's home, with no hub). */
const PINNED_PARTS: Partial<Record<HubPart, string>> = { reading: "pinned-open", lessons: "pinned-part-lessons", service: "pinned-part-service" };

/**
 * Opens a part of a student page as a reader would: back to the hub if another part is open, then the part's card. Nothing if the part is already
 * shown. A student's own page has no hub: back leads to My Readings, and the pinned card's link (or, for a part it has none for, the part's address) opens it.
 */
export async function openPart(tab: Page, part: HubPart) {
  const view = tab.locator(`[data-hub-view="${part}"]`);
  await tab.getByTestId("student-page").or(tab.locator("[data-pinned-card]")).first().waitFor();
  if (await view.isVisible()) return;
  const back = tab.locator('[data-hub-view]:not([hidden]) [data-testid="part-back"]');
  if (await back.count()) await back.click();
  const hubCard = tab.getByTestId(`hub-open-${part}`), pinned = PINNED_PARTS[part];
  const card = pinned ? hubCard.or(tab.locator(`[data-pinned-card] [data-testid="${pinned}"]`)) : hubCard.or(tab.locator("[data-pinned-card]"));
  await card.first().waitFor();
  // A hub card is opened from the keyboard (focus, then Enter), which reaches the link wherever it is on the page. The cards are drawn as soon
  // as the student is known, but what sits above them answers afterwards (the header's service line; on a parent's hub "This week": the
  // lesson, the week's dots, the count, the consent notice), and each answer pushes the cards down. A pointer press that lands as a card moves
  // away releases on something else, so the browser sends the click to their common ancestor and the link never opens: the reading part stayed
  // hidden (Firefox, CI 2026-12-20, once the parent's hub also read its device list). Tests that hold those reads keep working, since nothing waits for them.
  if (await hubCard.count()) { await ui(hubCard).toBeVisible(); await hubCard.press("Enter"); }
  else if (pinned) await tab.locator(`[data-pinned-card] [data-testid="${pinned}"]`).click();
  else await tab.goto(`/mine/reading?part=${part}`, { waitUntil: "domcontentloaded" });
  await ui(view).toBeVisible();
}

/** The student page's hub: the visible way back from a part, or nothing when the hub is already shown. A student's own page has no hub: back is My Readings' pinned card. */
export async function toHub(tab: Page) {
  await tab.getByTestId("student-page").waitFor();
  const back = tab.locator('[data-hub-view]:not([hidden]) [data-testid="part-back"]');
  if (await back.count()) await back.click();
  await ui(tab.getByTestId("student-hub").or(tab.locator("[data-pinned-card]")).first()).toBeVisible();
}

/**
 * Waits until the reading page has stopped moving. The text is drawn before the page's load finishes, and on a staff page the setup checklist and
 * the lines under the student's name only start reading once it has: when they answer they grow above the text and push it some 500px down.
 * The recording list answers on its own time too, and when the verses have a cantor's recording the Recording choice appears above the verse bar.
 * A click aimed at the text in that moment lands on whatever slid under the pointer. Each of these says it is busy until it has answered.
 */
export async function readingSettled(tab: Page) {
  await ui(tab.getByTestId("reading-loading")).toHaveCount(0);
  await ui(tab.locator(['student-setup', 'staff-student-lines', 'reading-playback'].map(id => `[data-testid="${id}"][aria-busy="true"]`).join(", "))).toHaveCount(0);
}

/** Brings the Service parts or Lessons section into view: its part on a student page, else (a parent's sitting with a child) "Your plan" at the foot. */
export async function toSection(tab: Page, section: "service" | "lessons") {
  const heading = tab.locator(section === "service" ? "#service-parts" : "#lessons");
  await heading.waitFor({ state: "attached" });
  await tab.locator('[data-testid="reading-loading"]').waitFor({ state: "detached" }).catch(() => undefined);
  if (!(await heading.isVisible()) && await heading.evaluate(node => Boolean(node.closest("[data-hub-view]")))) await openPart(tab, section);
  // "Your plan" starts open while the readings load and folds when they arrive, unless a person has opened it: open it as a person would.
  if (await heading.evaluate(node => Boolean(node.closest("details[data-reading-plan]:not([data-plan-chosen])")))) await openPlan(tab);
  // The plan folds once the reading has loaded, so it is opened again until the section stays in view.
  for (let attempt = 0; attempt < 50 && !(await heading.isVisible()); attempt++) {
    if (await heading.evaluate(node => Boolean(node.closest("details[data-reading-plan]:not([open])")))) await openPlan(tab);
    else if (await heading.evaluate(node => Boolean(node.closest("details[data-tutor-lesson-fold]:not([open])")))) await tab.getByTestId("lesson-rail-toggle").click();
    // A parent's page folds Lesson notes and Service parts into rows that open in place: the row is opened, as a reader would.
    else if (await heading.evaluate(node => Boolean(node.closest("details[data-section-fold]:not([open])")))) await heading.evaluate(node => { const fold = node.closest<HTMLDetailsElement>("details[data-section-fold]"); fold?.querySelector<HTMLElement>(":scope > summary")?.click(); });
    else await tab.waitForTimeout(100);
  }
  await heading.scrollIntoViewIfNeeded();
}

/**
 * A student's page (and a parent's sitting with a child) folds the rehearsals, service parts and lesson notes into "Your plan" at the foot: opens it
 * as the person's own choice, which then holds when the readings arrive (a plan open only by default is closed and opened again). Nothing elsewhere.
 */
export async function openPlan(tab: Page) {
  const plan = tab.getByTestId("reading-plan");
  if (!(await plan.count())) return;
  if (await plan.evaluate(node => (node as HTMLDetailsElement).open && !node.hasAttribute("data-plan-chosen"))) await plan.locator("> summary").click();
  if (!(await plan.evaluate(node => (node as HTMLDetailsElement).open))) await plan.locator("> summary").click();
  await ui(plan).toHaveAttribute("data-plan-chosen", "");
}

/** A parent's child page, on its Reading part (the hub's Reading card). `hub` opens the hub itself. */
export async function openChild(tab: Page, studentId: string, hub = false) {
  await tab.goto(`/mine/child/${encodeURIComponent(studentId)}${hub ? "" : "?part=reading"}`, { waitUntil: "domcontentloaded" });
}

/** A tutor's student page, on its Reading part. `hub` opens the hub itself. */
export async function openStudent(tab: Page, studentId: string, hub = false) {
  await tab.goto(`/workspace/tutor/${encodeURIComponent(studentId)}${hub ? "" : "?part=reading"}`, { waitUntil: "domcontentloaded" });
}

/** The signed-in student's own reading, on its Reading part. `hub` opens the bare address, which goes on to My Readings (2026-12-20 review, item 8). */
export async function openOwnReading(tab: Page, hub = false) {
  await tab.goto(`/mine/reading${hub ? "" : "?part=reading"}`, { waitUntil: "domcontentloaded" });
}

/**
 * Waits for a verse of the text; when a student page opened on its hub instead (signed-in homes), opens the Reading part from its card first. Pages
 * that are not student pages (the public reading page, the practice route) show their text directly and are left as they are.
 */
export async function showReading(tab: Page, verse: Locator, timeout?: number) {
  // A student's bare /mine/reading goes on to My Readings (2026-12-20 review, item 8), whose pinned card opens the reading.
  const open = tab.locator('[data-testid="student-hub"]:not([hidden]) [data-testid="hub-open-reading"], [data-pinned-card] [data-testid="pinned-open"]');
  await ui(verse.or(open).first()).toBeVisible({ timeout });
  if (!(await verse.isVisible()) && await open.isVisible()) await open.click();
  await ui(verse).toBeVisible({ timeout });
}

/** After a card or row opened a student page on its hub, opens its Reading part; a page that shows no hub (not found, access changed, failed) is left as it is. */
export async function openReadingPart(tab: Page) {
  const ready = await tab.waitForFunction(() => {
    if (document.querySelector('[data-testid="student-hub"]:not([hidden]) [data-testid="hub-open-reading"]')) return "hub";
    if (document.querySelector('[data-pinned-card] [data-testid="pinned-open"]')) return "pinned";
    if (document.querySelector('[data-hub-view="reading"]:not([hidden])')) return "reading";
    return document.querySelector('[data-testid="student-not-found"], [data-workspace-state]:not([data-workspace-state="checking"])') ? "other" : false;
  }, undefined, { timeout: 30_000 }).then(handle => handle.jsonValue()).catch(() => "other");
  if (ready === "hub" || ready === "pinned") await openPart(tab, "reading");
}

/** Staff tools live with the reading: a page still on its hub (a roster row or a card just opened it) opens the Reading part first, as a reader would. */
async function readingTools(tab: Page) {
  const manageButton = tab.getByRole("button", { name: "Manage reading", exact: true }), assign = tab.getByRole("button", { name: "Assign verses", exact: true });
  const open = tab.locator('[data-testid="student-hub"]:not([hidden]) [data-testid="hub-open-reading"]');
  await ui(manageButton.or(assign).or(open).first()).toBeVisible({ timeout: 30_000 });
  if (!(await manageButton.count()) && !(await assign.count()) && await open.isVisible()) await openPart(tab, "reading");
}

/** Opens the Manage sheet (staff) and returns the row with this name. */
export async function manageRow(tab: Page, name: string) {
  await readingTools(tab);
  await tab.getByRole("button", { name: "Manage reading", exact: true }).click();
  return tab.getByRole("dialog", { name: "Manage reading", exact: true }).getByRole("button", { name, exact: true });
}

/** Chooses a Manage row by name: the sheet opens, the row is pressed and the sheet closes behind its action. */
export async function manage(tab: Page, name: string) {
  await (await manageRow(tab, name)).click();
}

/** The verse editor: through Manage reading's "Edit verses and aliyot", or the "Assign verses" button a reading with nothing assigned keeps. */
export async function openVerseEditor(tab: Page) {
  await readingTools(tab);
  const assign = tab.getByRole("button", { name: "Assign verses", exact: true });
  if (await assign.count()) await assign.click(); else await manage(tab, "Edit verses and aliyot");
}

/**
 * Asks the reading page to load again. Staff have it in Manage ("Refresh reading"); a learner's page has no such control (Readings for everyone E2), so the
 * page itself is reloaded, which asks for everything again as well.
 */
export async function refreshReading(tab: Page) {
  if (await tab.getByRole("button", { name: "Manage reading", exact: true }).count()) await manage(tab, "Refresh reading");
  else await tab.reload({ waitUntil: "domcontentloaded" });
}

/** Opens a child from the shelf's card and waits for the child's page, so a button pressed next is the page's own and not the card's. */
export async function goChild(tab: Page, studentId: string) {
  // A child's page has no way to another child (the cards are on the shelf), so from one the shelf comes first.
  if (new URL(tab.url()).pathname !== "/mine") {
    // Wait for the shelf itself: until it has replaced the child's page, the same address also matches that page's "back" links. A navigation
    // the previous step started (leaving practice with Done returns to the child's page) can land after the click and take the page back to the
    // child, so the shelf is asked for again, at most twice more.
    for (let attempt = 0; ; attempt++) {
      await clickSitePlace(tab, "My Readings");
      try { await tab.waitForURL(url => url.pathname === "/mine", { timeout: 10_000 }); break; }
      catch (error) { if (attempt >= 2) throw error; }
    }
  }
  await tab.locator(`a[href="/mine/child/${studentId}"]:not([data-testid="part-back"])`).click();
  await tab.waitForURL(url => url.pathname === `/mine/child/${studentId}`);
  await openChildReading(tab);
}

/**
 * A parent's child page opens on its hub (signed-in homes, 2026-12-19). The tests that read or tap the text open the Reading part as a reader would; a page
 * that never shows the reading (not found, access changed, failed) is left as it is.
 */
export async function openChildReading(tab: Page) {
  await openReadingPart(tab);
}
