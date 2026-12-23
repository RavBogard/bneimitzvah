import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { expect as ui } from "@playwright/test";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { eq, inArray } from "drizzle-orm";
import { browserFixture } from "./fixture";
import { assertBrowserStartupAllowed, BROWSER_ORIGIN, startBrowserServer } from "./server";
import { installLoopbackFetchGuard } from "./egress";
import { entryTask, openAuthMail } from "./auth-navigation";
import { rateLimit } from "../../src/server/db/auth-schema";
import * as s from "../../src/server/db/index";
import { syntheticUiStudyPage } from "../helpers/study-ui";
import { createSefariaCommentaryReader } from "../../src/server/study/commentary";
import { syntheticCommentaryFetch } from "../helpers/commentary";
import { sharePassagePath } from "../../src/components/portal/public-reading/urls";
vi.mock("server-only", () => ({}));

// Release 1.4 saved readings end to end: the real dispatcher, cookie session, Origin check and
// owner-only database, driven from the signed-out reading and the front door. Synthetic people only.
let fixture: Awaited<ReturnType<typeof browserFixture>>, browser: Browser, stop: (() => Promise<void>) | undefined, restore: (() => void) | undefined;
const contexts: BrowserContext[] = [];
beforeAll(async () => {
  assertBrowserStartupAllowed(); restore = installLoopbackFetchGuard();
  fixture = await browserFixture({ studyLoad: async request => syntheticUiStudyPage(request), commentaryLoad: createSefariaCommentaryReader({ fetch: syntheticCommentaryFetch() as typeof globalThis.fetch }) });
  stop = await startBrowserServer(fixture.withRuntime, fixture.withPublicRuntime);
  browser = await chromium.launch({ headless: true });
}, 120_000);
beforeEach(async () => { await fixture.ownerDb.delete(rateLimit); });
afterAll(async () => {
  for (const context of contexts.splice(0)) await context.close().catch(() => undefined);
  await browser?.close().catch(() => undefined); await stop?.().catch(() => undefined); await fixture?.close().catch(() => undefined); restore?.();
}, 120_000);

async function visitor(width: number) {
  const context = await browser.newContext({ baseURL: BROWSER_ORIGIN, viewport: { width, height: 900 }, serviceWorkers: "block", acceptDownloads: false }); contexts.push(context);
  // Saved readings are asked for only when the member asks; the account's preferences (release 1.7 M3b) are counted apart.
  const seen: string[] = [], prefs: string[] = [];
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== BROWSER_ORIGIN) return route.abort();
    if (url.pathname.startsWith("/api/saved/preferences")) prefs.push(`${route.request().method()} ${url.pathname}`);
    else if (url.pathname.startsWith("/api/saved/")) seen.push(`${route.request().method()} ${url.pathname}`);
    return route.continue();
  });
  return { tab: await context.newPage(), seen, prefs };
}
async function signIn(tab: Page, email: string) {
  await tab.goto("/sign-in", { waitUntil: "domcontentloaded" });
  await ui(entryTask(tab, "sign-in", "address")).toBeVisible();
  await tab.getByLabel("Email address", { exact: true }).fill(email);
  await tab.getByTestId("entry-email-submit").click();
  await ui(entryTask(tab, "sign-in", "code")).toBeVisible();
  await openAuthMail(tab, fixture.takeMail(email));
  await tab.goto("/", { waitUntil: "domcontentloaded" }); // a plain sign-in lands on My Readings now; these flows start at the front door
  await ui(tab.locator('[data-testid="home-foot"]:not([data-foot-state="loading"])')).toBeVisible();
}
const noHorizontalScroll = (tab: Page) => tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

/** What was the Study lens is Read's Commentaries (one reading page, 2026-12-19): the Read tab, its section, Options, Commentaries. */
async function openCommentaries(tab: Page) {
  await tab.getByTestId("reading-tab-read").click();
  const notes = tab.locator("[data-week-commentaries] [data-verse-ref]");
  if (await notes.first().isVisible()) return;
  const use = tab.getByTestId("week-use-aliyah"), title = tab.getByTestId("week-passage-title");
  await ui(use.or(title).first()).toBeVisible();
  if (await use.isVisible()) await use.click();
  await ui(title).toBeVisible();
  await tab.getByTestId("week-options").click();
  await tab.getByTestId("week-commentaries").click();
  await ui(notes.first()).toBeVisible();
}

/** A verse's notes (Study v6, 2026-10-28): its commentary, actions and Yours, inline under the verse on a phone, or its open card in the notes column. */
async function studyNotes(tab: Page, ref: string) {
  if ((tab.viewportSize()?.width ?? 0) < 900) { await ui(tab.locator(`[data-study-rows] article[data-verse-ref="${ref}"] [data-inline-notes]`)).toBeVisible(); return; }
  const rail = tab.locator("[data-study-rail]");
  await ui(rail.locator(`[data-rail-item="${ref}"]`)).toBeVisible();
  if (await rail.getAttribute("data-rail-verse") !== ref) await rail.locator(`[data-rail-head="${ref}"]`).click();
  await ui(rail).toHaveAttribute("data-rail-verse", ref);
}

it("a tutor-and-parent saves this week's Torah from /read and finds it under My Readings; the reading itself never asks first", async () => {
  for (const width of [360, 1280]) {
    const { tab, seen, prefs } = await visitor(width);
    await tab.goto("/read?step=chant", { waitUntil: "domcontentloaded" });
    await ui(tab.getByRole("heading", { level: 1, name: "Synthetic portion", exact: true })).toBeVisible();
    // Never signed in here: Save is Sign in to save from the start (F4, N20), and nothing was asked.
    await ui(tab.getByRole("link", { name: "Sign in to save", exact: true })).toBeVisible();
    await ui(tab.getByRole("button", { name: "Add to My Readings", exact: true })).toHaveCount(0);
    // Signed out in a browser that never signed in here, /read never asks about the account.
    expect(prefs).toEqual([]);
    await signIn(tab, "pg-tutor@example.test");
    // The front door, signed in with an account that keeps saved readings, asks for its preferences.
    await expect.poll(() => prefs.includes("GET /api/saved/preferences")).toBe(true);
    // Its answer marks this browser as signed in here (an opaque owner name, never an id or address).
    await expect.poll(() => tab.evaluate(() => { try { return JSON.parse(localStorage.getItem("crc-torah:preferences-sync/v1") ?? "null")?.active === true; } catch { return false; } }), { timeout: 15_000 }).toBe(true);
    prefs.length = 0;
    const mine = tab.locator("[data-my-readings]");
    seen.length = 0;
    await tab.goto("/read?step=chant", { waitUntil: "domcontentloaded" });
    await ui(tab.getByRole("heading", { level: 1, name: "Synthetic portion", exact: true })).toBeVisible();
    await ui(tab.locator('[data-testid="study-verses"]')).toBeVisible();
    expect(seen).toEqual([]);
    // Having signed in here, /read asks for the account's preferences, and only that.
    await expect.poll(() => prefs).toEqual(["GET /api/saved/preferences"]);
    await tab.getByRole("button", { name: "Add to My Readings", exact: true }).click();
    const form = tab.getByRole("form", { name: "Add this reading" });
    await ui(form.getByLabel("Name")).toHaveValue("Synthetic portion · Torah");
    await form.getByLabel("Name").fill(`Creation at ${width}`);
    await form.getByRole("button", { name: "Add", exact: true }).click();
    await ui(tab.getByRole("status").filter({ hasText: "In My Readings" })).toBeVisible();
    expect(seen).toEqual(["GET /api/saved/readings", "POST /api/saved/readings/create"]);
    expect(await noHorizontalScroll(tab)).toBe(true);
    await tab.getByRole("status").filter({ hasText: "In My Readings" }).getByRole("link", { name: "My Readings", exact: true }).click();
    await ui(mine.getByRole("link", { name: new RegExp(`^Creation at ${width}\\b`) })).toContainText("Genesis 1:1–6:8");
    expect(await noHorizontalScroll(tab)).toBe(true);
  }
  // Stored for that member only, in canonical form, with no audit row.
  const rows = await fixture.ownerDb.select().from(s.savedReading);
  expect(rows.map(row => [row.name, row.kind, row.ranges, row.verseCount]).sort()).toEqual([["Creation at 1280", "torah", "Genesis 1:1-6:8", 146], ["Creation at 360", "torah", "Genesis 1:1-6:8", 146]]);
  expect(new Set(rows.map(row => row.membershipId)).size).toBe(1);
  expect((await fixture.ownerDb.select().from(s.auditEvent).where(eq(s.auditEvent.targetType, "saved_reading"))).length).toBe(0);
}, 240_000);

it("Save, then sign in with the emailed code, comes back to the same reading with the same selection, offers Save, and saves those verses (N20)", async () => {
  const { tab, seen } = await visitor(390);
  await tab.goto("/read?step=chant", { waitUntil: "domcontentloaded" });
  await ui(tab.getByRole("heading", { level: 1, name: "Synthetic portion", exact: true })).toBeVisible();
  // On a phone Choose verses is in Chant's Verses sheet.
  await tab.locator("[data-chant-tools] [data-verses-button]").click();
  await tab.locator("[data-verses-sheet]").getByRole("button", { name: "Choose verses", exact: true }).click();
  await tab.getByRole("button", { name: "Select Genesis 1:2", exact: true }).click();
  await tab.getByRole("button", { name: "Select Genesis 1:4", exact: true }).click({ modifiers: ["Shift"] });
  const bar = tab.locator("[data-choose-bar]"), line = bar.locator("[data-choose-line]");
  await ui(bar).toHaveAttribute("data-choose-count", "3"); await ui(line).toContainText("Genesis 1:2–4");
  await bar.getByRole("link", { name: "Sign in to save", exact: true }).click();
  await ui(entryTask(tab, "sign-in", "address")).toBeVisible();
  expect(new URL(tab.url()).pathname).toBe("/sign-in");
  // The real round trip: the return address is sealed with the address on this device, and the code's answer is that page.
  await tab.getByLabel("Email address", { exact: true }).fill("pg-tutor@example.test");
  await tab.getByTestId("entry-email-submit").click();
  await ui(entryTask(tab, "sign-in", "code")).toBeVisible();
  await tab.getByLabel("Sign-in code", { exact: true }).fill(fixture.takeCode("pg-tutor@example.test"));
  await tab.getByTestId("entry-code-submit").click();
  await ui(tab.getByRole("heading", { level: 1, name: "Synthetic portion", exact: true })).toBeVisible();
  await ui(bar).toHaveAttribute("data-choose-count", "3"); await ui(line).toContainText("Genesis 1:2–4");
  const form = tab.getByRole("form", { name: "Add this reading" });
  await ui(form.getByLabel("Name")).toHaveValue("Synthetic portion · Genesis 1:2–4");
  const url = new URL(tab.url());
  expect(url.pathname).toBe("/read"); expect(url.searchParams.get("step")).toBe("chant"); expect(url.searchParams.has("save") || url.searchParams.has("choose")).toBe(false);
  await form.getByRole("button", { name: "Add", exact: true }).click();
  await ui(tab.getByRole("status").filter({ hasText: "In My Readings" })).toBeVisible();
  expect(seen).toContain("POST /api/saved/readings/create");
  const rows = await fixture.ownerDb.select().from(s.savedReading).where(eq(s.savedReading.name, "Synthetic portion · Genesis 1:2–4"));
  expect(rows.map(row => [row.kind, row.ranges, row.verseCount])).toEqual([["torah", "Genesis 1:2-4", 3]]);
  await fixture.ownerDb.delete(s.savedReading).where(inArray(s.savedReading.id, rows.map(row => row.id)));
}, 120_000);

it("a first sign-in has a shelf at once, so Save opens the form; a membership turned off is told saving isn't available", async () => {
  const { tab, seen } = await visitor(390);
  await signIn(tab, "saved-ui-recipient@example.test");
  await ui(tab.locator('[data-door="beit-mitzvah"]')).toBeVisible();
  // The entry made the membership at sign-in (plan D1): one row, no role, no approval.
  const [account] = await fixture.ownerDb.select({ id: s.user.id }).from(s.user).where(eq(s.user.email, "saved-ui-recipient@example.test"));
  const memberships = await fixture.ownerDb.select().from(s.membership).where(eq(s.membership.userId, account.id));
  expect(memberships).toHaveLength(1);
  expect(await fixture.ownerDb.select().from(s.roleGrant).where(eq(s.roleGrant.membershipId, memberships[0].id))).toEqual([]);
  await tab.goto("/read?step=chant", { waitUntil: "domcontentloaded" });
  await ui(tab.getByRole("heading", { level: 1, name: "Synthetic portion", exact: true })).toBeVisible();
  await tab.getByRole("button", { name: "Add to My Readings", exact: true }).click();
  await ui(tab.getByRole("form", { name: "Add this reading" })).toBeVisible();
  expect(seen).toContain("GET /api/saved/readings");
  // The membership turned off (plan D2): the server answers 403 and the sheet says so, with no form and nothing to ask for.
  await fixture.ownerDb.update(s.membership).set({ disabledAt: new Date() }).where(eq(s.membership.id, memberships[0].id));
  await tab.goto("/read?step=chant", { waitUntil: "domcontentloaded" });
  await ui(tab.getByRole("heading", { level: 1, name: "Synthetic portion", exact: true })).toBeVisible();
  await tab.getByRole("button", { name: "Add to My Readings", exact: true }).click();
  await ui(tab.getByRole("status").filter({ hasText: "Saving isn’t available for this account." })).toBeVisible();
  await ui(tab.getByRole("form", { name: "Add this reading" })).toHaveCount(0);
  await fixture.ownerDb.update(s.membership).set({ disabledAt: null }).where(eq(s.membership.id, memberships[0].id));
}, 120_000);

it("the member opens the saved reading from My Readings, marks a verse that stays marked after a reload, renames it and removes it", async () => {
  const { tab, seen } = await visitor(390);
  await signIn(tab, "pg-admin@example.test");
  await tab.goto("/read?step=chant", { waitUntil: "domcontentloaded" });
  await ui(tab.locator('[data-testid="study-verses"]')).toBeVisible();
  await tab.getByRole("button", { name: "Add to My Readings", exact: true }).click();
  const form = tab.getByRole("form", { name: "Add this reading" });
  await form.getByLabel("Name").fill("Admin creation");
  await form.getByRole("button", { name: "Add", exact: true }).click();
  await tab.getByRole("link", { name: "Open", exact: true }).click();
  await ui(tab.getByRole("heading", { level: 1, name: "Admin creation", exact: true })).toBeVisible();
  const id = new URL(tab.url()).searchParams.get("saved")!;
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  // Chant: choose the second verse, mark it, and find the mark again after a reload.
  const word = tab.locator('[data-testid="study-verses"] [data-verse-ref="Genesis 1:2"] [data-word-index="0"]').first();
  await word.click();
  const marks = tab.getByRole("group", { name: "How Genesis 1:2 is going" });
  await ui(marks.getByRole("button", { name: "Still working", exact: true })).toHaveAttribute("aria-pressed", "false");
  await marks.getByRole("button", { name: "Still working", exact: true }).click();
  await ui(marks.getByRole("button", { name: "Still working", exact: true })).toHaveAttribute("aria-pressed", "true");
  await tab.reload({ waitUntil: "domcontentloaded" });
  await ui(tab.locator('[data-testid="study-verses"]')).toBeVisible();
  await tab.locator('[data-testid="study-verses"] [data-verse-ref="Genesis 1:2"] [data-word-index="0"]').first().click();
  await ui(tab.getByRole("group", { name: "How Genesis 1:2 is going" }).getByRole("button", { name: "Still working", exact: true })).toHaveAttribute("aria-pressed", "true");
  // Rename, then remove: the marks go with it.
  await tab.getByRole("button", { name: "Edit", exact: true }).click();
  await tab.getByRole("button", { name: "Edit name and date", exact: true }).click();
  await tab.getByRole("form", { name: "Edit this reading" }).getByLabel("Name").fill("Admin creation, renamed");
  await tab.getByRole("button", { name: "Save changes", exact: true }).click();
  await ui(tab.getByRole("heading", { level: 1, name: "Admin creation, renamed", exact: true })).toBeVisible();
  expect(await noHorizontalScroll(tab)).toBe(true);
  await tab.getByRole("button", { name: "Edit", exact: true }).click();
  await tab.getByTestId("saved-remove").getByRole("button").click();
  await tab.getByRole("button", { name: "Remove", exact: true }).click();
  // Removed, the reader goes back to the shelf, which no longer lists it (with nothing left it shows the empty shelf).
  await expect.poll(() => new URL(tab.url()).pathname).toBe("/mine");
  await ui(tab.getByRole("heading", { level: 1, name: "My Readings", exact: true })).toBeVisible();
  await ui(tab.getByText("Admin creation, renamed")).toHaveCount(0);
  expect((await fixture.ownerDb.select().from(s.savedReading).where(eq(s.savedReading.id, id))).length).toBe(0);
  expect((await fixture.ownerDb.select().from(s.savedVerseMark).where(eq(s.savedVerseMark.savedReadingId, id))).length).toBe(0);
  // The member's saved-layer writes were exactly these four, and none of them reached the audit log.
  expect(seen.filter(row => row.startsWith("POST")).sort()).toEqual(["POST /api/saved/mark", "POST /api/saved/readings/create", "POST /api/saved/readings/remove", "POST /api/saved/readings/update"]);
  expect((await fixture.ownerDb.select().from(s.auditEvent).where(eq(s.auditEvent.targetType, "saved_reading"))).length).toBe(0);
}, 240_000);

it("an independent account can rehearse, resume after fresh sign-in, and share only the public passage", async () => {
  const email = "pg-independent-rehearsal@example.test", date = "2027-01-02", name = "Synthetic independent rehearsal";
  const { tab } = await visitor(360);
  await signIn(tab, email);
  const post = (page: Page, path: string, body: object) => page.evaluate(async ({ path, body }) => {
    const response = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
    if (!response.ok) throw new Error("Synthetic rehearsal request refused");
    return response.json();
  }, { path, body });
  const { reading } = await post(tab, "/api/saved/readings/create", { name, date, kind: "torah", ranges: "Genesis 1:1-2" });
  await tab.goto("/mine", { waitUntil: "domcontentloaded" });
  const rehearsalLink = (page: Page) => page.getByRole("link", { name: `Run-through for ${name}` });
  await rehearsalLink(tab).click();
  await tab.getByRole("button", { name: "Start Run-through" }).click();
  for (const ref of ["Genesis 1:1", "Genesis 1:2"]) {
    await ui(tab.locator(`[data-verse="${ref}"]`)).toBeVisible();
    await tab.getByRole("button", { name: "Still working", exact: true }).click();
  }
  await ui(tab.getByRole("button", { name: "Resume with marked verses" })).toBeVisible();
  expect(await noHorizontalScroll(tab)).toBe(true);

  await fixture.ownerDb.delete(rateLimit);
  const { tab: fresh } = await visitor(390);
  await signIn(fresh, email);
  await fresh.goto("/mine", { waitUntil: "domcontentloaded" });
  await rehearsalLink(fresh).click();
  await fresh.getByRole("button", { name: "Resume with marked verses" }).click();
  await ui(fresh.locator('[data-verse="Genesis 1:1"]')).toBeVisible();
  await post(fresh, "/api/saved/readings/update", { id: reading.id, revision: reading.revision, name, date, ranges: "Genesis 1:2-3" });
  await fresh.getByRole("button", { name: "Got it", exact: true }).click();
  await ui(fresh.getByRole("status").filter({ hasText: "Run-through now uses the current verses" })).toBeVisible();
  await fresh.getByRole("button", { name: "Resume with marked verses" }).click();
  await ui(fresh.locator('[data-verse="Genesis 1:2"]')).toBeVisible();
  await fresh.getByRole("button", { name: "Got it", exact: true }).click();
  await ui(fresh.getByRole("status").filter({ hasText: "Run-through complete." })).toBeVisible();
  await ui(fresh.getByRole("button", { name: "Resume with marked verses" })).toHaveCount(0);

  const share = sharePassagePath("Genesis 1:2-3", "torah")!;
  const { tab: guest, seen: guestRequests } = await visitor(390);
  const { tab: other, seen: otherRequests } = await visitor(390);
  await fixture.ownerDb.delete(rateLimit);
  await signIn(other, "pg-tutor@example.test");
  for (const page of [guest, other]) {
    await page.goto(`${share}&step=chant`, { waitUntil: "domcontentloaded" });
    await ui(page.locator('[data-testid="study-verses"]')).toBeVisible();
    await ui(page.getByText(name, { exact: true })).toHaveCount(0);
    await ui(page.getByRole("link", { name: /Run-through/ })).toHaveCount(0);
  }
  expect([...guestRequests, ...otherRequests].filter(row => row.includes("/rehearsal"))).toEqual([]);
  await other.goto(`/mine/rehearse/${reading.id}`, { waitUntil: "domcontentloaded" });
  await ui(other.getByRole("status").filter({ hasText: "This saved reading is unavailable" })).toBeVisible();
  await ui(other.getByText(name, { exact: true })).toHaveCount(0);
}, 240_000);

it("another member's saved reading id opens nothing", async () => {
  // Its own row: a reading the tutor-and-parent keeps, which the admin then tries to open by id.
  const [tutor] = await fixture.ownerDb.select().from(s.membership).where(eq(s.membership.userId, fixture.tutor.id));
  const [other] = await fixture.ownerDb.insert(s.savedReading).values({ tenantId: "crc", membershipId: tutor.id, userId: fixture.tutor.id, name: "Tutor private reading",
    kind: "torah", ranges: "Genesis 1:1-3", verseCount: 3 }).returning();
  const { tab } = await visitor(390);
  await signIn(tab, "pg-admin@example.test");
  await tab.goto(`/read?saved=${other.id}`, { waitUntil: "domcontentloaded" });
  await ui(tab.getByTestId("saved-reading-state")).toHaveAttribute("data-saved-state", "missing");
  await ui(tab.locator('[data-testid="study-verses"]')).toHaveCount(0);
  expect(await tab.content()).not.toContain(other.name);
}, 120_000);

it("on their own saved reading a member sees the stored note read-only in Yours (a stored translation is shown nowhere), stars a comment, and the drill reveals JPS only; no editor is offered, and no work is written or audited", async () => {
  const { tab, seen } = await visitor(390);
  await signIn(tab, "pg-admin@example.test");
  await tab.goto("/read?step=chant", { waitUntil: "domcontentloaded" });
  await ui(tab.locator('[data-testid="study-verses"]')).toBeVisible();
  // A public reading never shows Yours or stars: it does not ask about the account.
  await ui(tab.locator("[data-yours-ref], [data-star]")).toHaveCount(0);
  await tab.getByRole("button", { name: "Add to My Readings", exact: true }).click();
  await tab.getByRole("form", { name: "Add this reading" }).getByLabel("Name").fill("Admin study");
  await tab.getByRole("form", { name: "Add this reading" }).getByRole("button", { name: "Add", exact: true }).click();
  await tab.getByRole("link", { name: "Open", exact: true }).click();
  await ui(tab.getByRole("heading", { level: 1, name: "Admin study", exact: true })).toBeVisible();
  const id = new URL(tab.url()).searchParams.get("saved")!;
  // Text stored before 1.7 removed the editors: written straight to the owner's rows, as the retired editors once did.
  const [saved] = await fixture.ownerDb.select().from(s.savedReading).where(eq(s.savedReading.id, id));
  await fixture.ownerDb.insert(s.savedVerseWork).values([
    { tenantId: "crc", membershipId: saved.membershipId, savedReadingId: id, verseRef: "Genesis 1:1", stream: "translation", text: "Synthetic own words for the first verse.", version: 1 },
    { tenantId: "crc", membershipId: saved.membershipId, savedReadingId: id, verseRef: "Genesis 1:1", stream: "note", text: "Synthetic private note.", version: 1 },
  ]);
  await tab.reload({ waitUntil: "domcontentloaded" });
  await openCommentaries(tab);
  // On a phone a verse's commentary and Yours are inline under it.
  await studyNotes(tab, "Genesis 1:1");
  const first = tab.locator('[data-yours-ref="Genesis 1:1"]');
  await ui(first.getByTestId("yours-toggle")).toHaveAttribute("aria-expanded", "false");
  await first.getByTestId("yours-toggle").click();
  // A translation row stored before its removal (2026-11-17) is shown nowhere.
  await ui(first.getByText("Synthetic own words for the first verse.", { exact: true })).toHaveCount(0);
  await ui(first.getByText("Synthetic private note.", { exact: true })).toBeVisible();
  await ui(first.locator('[data-yours-stream="translation"]')).toHaveCount(0); await ui(first.locator('[data-yours-stream="note"]')).toBeVisible();
  await ui(first.locator("textarea, form")).toHaveCount(0);
  await ui(first.getByRole("button", { name: "Add to My Readings", exact: true })).toHaveCount(0);
  // A star on the inline Rashi comment: pressed in place, and listed in Yours.
  const star = tab.getByRole("article", { name: "Rashi on Genesis 1:1" }).locator('[data-star="rashi|Genesis 1:1|1"]');
  await ui(star).toHaveAttribute("aria-pressed", "false");
  await star.click();
  await ui(star).toHaveAttribute("aria-pressed", "true");
  await ui(first.getByTestId("yours-starred").getByText("SYNTHETIC LEMMA", { exact: false })).toBeVisible();
  expect(await noHorizontalScroll(tab)).toBe(true);
  for (const height of await tab.locator("[data-yours-ref] button, [data-star]").evaluateAll(nodes => nodes.filter(node => (node as HTMLElement).offsetParent).map(node => node.getBoundingClientRect().height)))
    expect(height).toBeGreaterThanOrEqual(44);
  // After a reload all of it is still there, for this member.
  await tab.reload({ waitUntil: "domcontentloaded" });
  await openCommentaries(tab);
  await studyNotes(tab, "Genesis 1:1");
  await ui(tab.getByRole("article", { name: "Rashi on Genesis 1:1" }).locator('[data-star="rashi|Genesis 1:1|1"]')).toHaveAttribute("aria-pressed", "true");
  await tab.locator('[data-yours-ref="Genesis 1:1"]').getByTestId("yours-toggle").click();
  await ui(tab.locator('[data-yours-ref="Genesis 1:1"]').getByText("Synthetic private note.", { exact: true })).toBeVisible();
  // Chant: the drill reveals JPS only, with no own translation and no way into Yours.
  await tab.getByTestId("reading-tab-chant").click();
  // Read stays drawn (hidden) once opened, with its Commentaries' own verse rows, so the word is taken from the Chant panel.
  await tab.locator('[data-reading-panel="chant"] [data-testid="study-verses"] [data-verse-ref="Genesis 1:1"] [data-word-index="0"]').first().click();
  await tab.getByTestId("translate-drill-toggle").click();
  const drill = tab.getByRole("region", { name: "Practice translating Genesis 1:1", exact: true });
  await drill.getByRole("button", { name: "Reveal", exact: true }).click();
  await ui(drill.getByRole("heading", { name: "JPS", exact: true })).toBeVisible();
  await ui(drill.getByText(/My translation|Synthetic own words|Write one|Yours/)).toHaveCount(0);
  // Unstarring deletes the star (in Read's Commentaries, where the comment and its star are).
  await openCommentaries(tab);
  await studyNotes(tab, "Genesis 1:1");
  await tab.getByRole("article", { name: "Rashi on Genesis 1:1" }).locator('[data-star="rashi|Genesis 1:1|1"]').click();
  await ui(tab.getByRole("article", { name: "Rashi on Genesis 1:1" }).locator('[data-star="rashi|Genesis 1:1|1"]')).toHaveAttribute("aria-pressed", "false");
  // Nothing was written or audited by the page: the two stored rows are untouched, and only the star was posted.
  const work = await fixture.ownerDb.select().from(s.savedVerseWork).where(eq(s.savedVerseWork.savedReadingId, id));
  expect(work.map(row => [row.verseRef, row.stream, row.text, row.version]).sort()).toEqual([["Genesis 1:1", "note", "Synthetic private note.", 1], ["Genesis 1:1", "translation", "Synthetic own words for the first verse.", 1]]);
  expect(work.every(row => row.membershipId === saved.membershipId)).toBe(true);
  expect((await fixture.ownerDb.select().from(s.starredComment).where(eq(s.starredComment.membershipId, saved.membershipId))).length).toBe(0);
  expect((await fixture.ownerDb.select().from(s.auditEvent).where(inArray(s.auditEvent.targetType, ["saved_reading", "saved_verse_work", "starred_comment"]))).length).toBe(0);
  expect(seen.filter(row => row.startsWith("POST")).sort()).toEqual(["POST /api/saved/readings/create", "POST /api/saved/star", "POST /api/saved/star"]);
}, 240_000);
