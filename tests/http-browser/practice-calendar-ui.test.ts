import { observeSilentAudio, expectSilentAudio, observeInitialShortPage } from "./audio-observation";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { expect as ui } from "@playwright/test";
import { chromium, type Browser, type BrowserContext, type Page, type Request, type Route } from "playwright";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { eq, count } from "drizzle-orm";
import { isolatedEnv } from "../helpers/isolatedEnv.mjs";
import { browserFixture } from "./fixture";
import { BROWSER_ORIGIN, assertBrowserStartupAllowed, startBrowserServer } from "./server";
import { installLoopbackFetchGuard } from "./egress";
import { openAuthMail } from "./auth-navigation";
import { expandReadingRanges } from "../../src/lib/readings/ranges";
import { TANAKH_VERSE_COUNTS } from "../../src/lib/readings/catalog";
import { syntheticUiStudyPage } from "../helpers/study-ui";
import { dayOrdinal, parsePracticeDates } from "../../src/components/portal/workspace/practice-calendar/api";
import * as s from "../../src/server/db/index";
import { goChild, openPart, toHub, toSection } from "./reading-nav";
import { comeBack } from "./come-back";
vi.mock("server-only", () => ({}));

// Quiet dates: the student's calendar, a selected parent's summary, and explicitly selected child practice.
// Reading it never reports practice; an explicit open of an assigned verse reports one visit on the server's day.
let fixture: Awaited<ReturnType<typeof browserFixture>>, browser: Browser, stop: (() => Promise<void>) | undefined, restore: (() => void) | undefined;
let isolation: Awaited<ReturnType<typeof isolatedEnv>> | undefined, assignmentId = "";
const heldShortPages = new WeakMap<Page, ReturnType<typeof observeInitialShortPage>>();
const contexts: BrowserContext[] = [];
const safe = async <T>(action: () => Promise<T>): Promise<T> => { try { return await action(); } catch { throw new Error("Practice calendar browser operation failed; private details withheld"); } };
async function api(tab: Page, path: string, body?: unknown) {
  return safe(() => tab.evaluate(async ({ path, body }) => { const r = await fetch(path, { method: body === undefined ? "GET" : "POST", cache: "no-store", headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status }; }, { path, body }));
}
const heldMetadata = new WeakMap<Page, { count: number }>();
function observeHeldMetadata(tab: Page) {
  const seen = { count: 0 }; heldMetadata.set(tab, seen);
  tab.on("request", request => { if (/\/(?:reference-audio|reading\/explore\/reference)\//.test(new URL(request.url()).pathname)) seen.count++; });
}
async function heldReading(tab: Page) {
  expect(heldMetadata.get(tab)!.count).toBe(0);
  expect(heldShortPages.get(tab)!.counts()).toEqual({ seen: 0, terminals: 0, pending: 0 });
  await expectSilentAudio(tab);
  expect(await tab.evaluate(() => (window as unknown as { silentAudioProbe: { elements: HTMLAudioElement[] } }).silentAudioProbe.elements.length)).toBe(0);
}
// A test that only reads may reuse the tutor's earlier session, so it adds no magic-link sign-in to the rate window.
let tutorCookies: Awaited<ReturnType<BrowserContext["cookies"]>> | null = null;
async function page(role: "student" | "tutor", mobile = false, reuse = false) {
  const context = await browser.newContext({ baseURL: BROWSER_ORIGIN, serviceWorkers: "block", acceptDownloads: false, viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 }, reducedMotion: "reduce" }); contexts.push(context);
  await observeSilentAudio(context);
  await context.route("**/*", async route => { try { if (new URL(route.request().url()).origin === BROWSER_ORIGIN) await route.continue(); else await route.abort(); } catch { await route.abort(); } });
  if (reuse && role === "tutor" && tutorCookies) await context.addCookies(tutorCookies);
  const tab = await context.newPage(); observeHeldMetadata(tab); heldShortPages.set(tab, observeInitialShortPage(tab)); await safe(() => tab.goto("/", { waitUntil: "domcontentloaded" }));
  if (reuse && role === "tutor" && tutorCookies) return tab;
  const email = role === "student" ? "pg-calendar-student@example.test" : "pg-tutor@example.test";
  expect((await api(tab, "/api/auth/sign-in/magic-link", { email })).status).toBe(200); await openAuthMail(tab, fixture.takeMail(email));
  if (role === "tutor") tutorCookies = await context.cookies();
  return tab;
}
const click = (tab: Page, name: string) => safe(() => tab.getByRole("button", { name, exact: true }).click());
/** Opens a verse on a word, as a reader does. A student's word opens its tools in a sheet over the text (Hebrew first); it is closed again so the next tap reaches the page. */
async function tapWord(tab: Page, ref: string) {
  await safe(() => tab.locator(`.study-verses [data-verse-ref="${ref}"] [data-word-index="0"]`).first().click());
  // The tap opens the word tools, inline or (aria-haspopup) as a sheet. Waiting for the opening itself, rather than giving a sheet two seconds to
  // appear, keeps a slow sheet from staying open over the text, where the next tap would land on it and report no visit.
  const sheet = tab.getByRole("dialog", { name: "Word tools", exact: true });
  const disclosure = tab.getByRole("region", { name: "Word tools", exact: true }).locator("button[aria-expanded]").first();
  await ui(disclosure).toHaveAttribute("aria-expanded", "true");
  if (await disclosure.getAttribute("aria-haspopup") === "dialog") { await ui(sheet).toBeVisible(); await safe(() => tab.keyboard.press("Escape")); await ui(sheet).toHaveCount(0); }
}
const week = (tab: Page) => tab.getByRole("list", { name: "Practice this week", exact: true });
const checking = (tab: Page) => tab.locator("#workspace-main").getByRole("heading", { name: "Checking your access", exact: true });
const isCalendar = (request: Request) => new URL(request.url()).pathname.endsWith("/practice-calendar");
const isEvent = (request: Request) => new URL(request.url()).pathname.endsWith("/practice-events");
function traffic(tab: Page) {
  // `posts` is when a visit was SENT; `acks` is when the server ANSWERED it, which is after its row is committed. Read the database only after the acks.
  const posts: { body: Record<string, unknown>; context: string | null }[] = [], reads: string[] = [], acks: number[] = [];
  tab.on("request", request => {
    if (isEvent(request)) { expect(request.method()).toBe("POST"); posts.push({ body: request.postDataJSON(), context: request.headers()["x-practice-context"] ?? null }); }
    if (isCalendar(request)) reads.push(request.url());
  });
  tab.on("response", response => { if (isEvent(response.request())) acks.push(response.status()); });
  return { posts, reads, acks };
}
async function serverDay(tab: Page, action: () => Promise<unknown>) {
  // A navigation can discard the body of a calendar read the previous page had in flight (the signed-in landing page reads one
  // too), so the day is taken from the first calendar answer whose body is still readable.
  const seen: import("playwright").Response[] = [], listener = (response: import("playwright").Response) => { if (isCalendar(response.request()) && response.status() === 200) seen.push(response); };
  tab.on("response", listener);
  try {
    await action(); let day: string | undefined;
    await ui.poll(async () => { for (const response of seen.splice(0)) { const value = await response.json().catch(() => null); if (typeof value?.serverDay === "string") day = value.serverDay; } return day; }, { timeout: 30_000 }).toBeTruthy();
    return day as string;
  } finally { tab.off("response", listener); }
}
async function capture(tab: Page, name: string) {
  expect(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (process.env.CI) return;
  await safe(() => tab.evaluate(async () => { await document.fonts.ready; await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))); }));
  const dir = join(process.cwd(), ".impeccable", "review"); await mkdir(dir, { recursive: true });
  await safe(() => tab.screenshot({ path: join(dir, `${name}-${(tab.viewportSize()?.width ?? 0) < 640 ? "mobile" : "desktop"}.png`), fullPage: false }));
}
const todayMarked = (tab: Page, practiced: boolean) => ui(week(tab).locator(".practice-day-today")).toHaveClass(practiced ? /practice-day-done/ : /^(?!.*practice-day-done).*$/);
async function rows() {
  const [days] = await fixture.ownerDb.select({ n: count() }).from(s.practiceDay).where(eq(s.practiceDay.studentId, fixture.student.id));
  const [events] = await fixture.ownerDb.select({ n: count() }).from(s.practiceEvent).where(eq(s.practiceEvent.studentId, fixture.student.id));
  return { days: days.n, events: events.n };
}

beforeAll(async () => {
  try {
    assertBrowserStartupAllowed(); restore = installLoopbackFetchGuard(); fixture = await browserFixture({ referenceStudentRelease: false, studyLoad: async request => syntheticUiStudyPage(request) }); await fixture.practice();
    const learner = await fixture.signIn("pg-calendar-student"), [member] = await fixture.ownerDb.insert(s.membership).values({ tenantId: "crc", userId: learner.id }).returning();
    const [grant] = await fixture.ownerDb.insert(s.roleGrant).values({ tenantId: "crc", membershipId: member.id, role: "student" }).returning(); await fixture.ownerDb.insert(s.studentIdentity).values({ tenantId: "crc", studentId: fixture.student.id, roleGrantId: grant.id });
    const [admin] = await fixture.ownerDb.select().from(s.membership).where(eq(s.membership.userId, fixture.admin.id));
    const [assignment] = await fixture.ownerDb.insert(s.assignment).values({ tenantId: "crc", studentId: fixture.student.id, kind: "torah", basis: "custom", ref: "Genesis 1:1-3", status: "confirmed", setByMembershipId: admin.id, proposalSnapshot: { ranges: ["Genesis 1:1-3"], confirmationDate: "2027-01-02", needsReview: false } }).returning();
    await fixture.ownerDb.insert(s.assignmentVerse).values([1, 2, 3].map(ordinal => ({ tenantId: "crc", studentId: fixture.student.id, assignmentId: assignment.id, ordinal, verseRef: `Genesis 1:${ordinal}` })));
    assignmentId = assignment.id;
    stop = await startBrowserServer(fixture.withRuntime); isolation = await isolatedEnv(); browser = await chromium.launch({ headless: true, env: isolation.env });
  } catch { await browser?.close().catch(() => undefined); await stop?.().catch(() => undefined); await fixture?.close().catch(() => undefined); restore?.(); await isolation?.cleanup(); throw new Error("Practice calendar setup failed; private details withheld"); }
}, 120_000);
afterAll(async () => { await Promise.all(contexts.map(context => context.close().catch(() => undefined))); await browser?.close().catch(() => undefined); await stop?.().catch(() => undefined); await fixture?.close().catch(() => undefined); restore?.(); await isolation?.cleanup(); }, 120_000);

it("shows the student's week in Lessons, reports explicit inline verse visits on the server's day, and retains dates through unchanged quiet checks", async () => {
  for (const mobile of [false, true]) {
    const tab = await page("student", mobile), seen = traffic(tab);
    // The 2026-12-20 review (items 8, 9): the week's dots and the month are in the Lessons part, opened from the pinned card on /mine; the pinned card
    // has none of them. The reading keeps only the visits.
    const day = await serverDay(tab, () => safe(() => tab.goto("/mine", { waitUntil: "domcontentloaded" })));
    await ui(tab.getByTestId("pinned-reading")).toBeVisible(); expect(await tab.getByTestId("pinned-reading").locator(".practice-week").count()).toBe(0);
    await safe(() => openPart(tab, "lessons"));
    await ui(week(tab).getByRole("listitem")).toHaveCount(7);
    // Loading the shelf, the Lessons part and its calendar is not practice.
    expect(seen.posts).toHaveLength(0);
    const before = await rows();
    await safe(() => openPart(tab, "reading"));
    await ui(tab.locator(".study-verses").getByRole("heading", { name: "Genesis 1:1", exact: true })).toBeVisible();
    // Loading the reading page and its text is not practice either; there is no Start reading button, a verse opens on a word.
    expect(seen.posts).toHaveLength(0); expect(await tab.getByRole("button", { name: "Start reading", exact: true }).count()).toBe(0);
    await tapWord(tab, "Genesis 1:1");
    await heldReading(tab);
    await ui.poll(() => seen.posts.length).toBe(1);
    expect(seen.posts[0]).toEqual({ context: null, body: { mode: "student", eventId: expect.stringMatching(/^[0-9a-f-]{36}$/), expectedDay: day, action: "visit", target: { type: "verse", kind: "torah", assignmentId, assignmentRevision: 1, verseRef: "Genesis 1:1" } } });
    // Opening another verse is a new visit; opening the same one again adds nothing.
    await tapWord(tab, "Genesis 1:2"); await ui.poll(() => seen.posts.length).toBe(2);
    expect(seen.posts[1].body).toMatchObject({ expectedDay: day, target: { verseRef: "Genesis 1:2" } }); expect(seen.posts[1].body.eventId).not.toBe(seen.posts[0].body.eventId);
    await tapWord(tab, "Genesis 1:2");
    expect(seen.posts).toHaveLength(2);
    await ui.poll(() => seen.acks).toEqual([200, 200]);
    await ui.poll(async () => (await rows()).events - before.events).toBe(2); const after = await rows(); expect(after.days).toBe(1); expect(after.events - before.events).toBe(2);
    // Back in Lessons the day has filled.
    await safe(() => tab.goto("/mine/reading?part=lessons", { waitUntil: "domcontentloaded" }));
    await ui(week(tab).getByRole("listitem")).toHaveCount(7); await todayMarked(tab, true);
    await ui(week(tab).locator(".practice-day-today .sr-only")).toContainText("today: practiced");
    // Same-authority quiet verification retains the calendar and sends no visit.
    let release!: () => void, held = false; const gate = new Promise<void>(resolve => { release = resolve; });
    const hold = async (route: Route) => { held = true; await gate; await route.fallback().catch(() => undefined); };
    await safe(() => tab.route("**/api/session", hold));
    const readsBefore = seen.reads.length; let finalSessions = 0, readingReads = 0; // Coming back reads the session once and re-reads nothing else.
    const observed = (response: import("playwright").Response) => { const path = new URL(response.url()).pathname;
      if (path === `/api/students/${fixture.student.id}/reading`) readingReads++;
      if (path === "/api/session" && response.status() === 200) finalSessions++;
    }; tab.on("response", observed);
    try {
      await safe(() => comeBack(tab)); await ui.poll(() => held).toBe(true);
      await ui(checking(tab)).toBeHidden(); await ui(week(tab).getByRole("listitem")).toHaveCount(7); await todayMarked(tab, true); expect(seen.posts).toHaveLength(2);
    } finally { release(); }
    await ui(checking(tab)).toBeHidden(); await ui(week(tab).getByRole("listitem")).toHaveCount(7); await todayMarked(tab, true);
    await ui.poll(() => finalSessions).toBe(1); expect(readingReads).toBe(0); tab.off("response", observed);
    expect(seen.reads.length).toBe(readsBefore); expect(seen.posts).toHaveLength(2);
    await safe(() => tab.unroute("**/api/session", hold));
    // The month view is a plain disclosure: keyboard opens it and steps between months.
    const summary = tab.getByText("Practice calendar", { exact: true });
    await safe(() => summary.focus()); await safe(() => tab.keyboard.press("Enter"));
    const grid = tab.locator("table.practice-grid"); await ui(grid).toBeVisible();
    await ui(grid.locator("td.practice-cell-today")).toHaveClass(/practice-cell-done/);
    // The student's months run to the ceremony month, so Next month is still there from this month.
    await ui(tab.getByRole("button", { name: "Next month", exact: true })).toBeEnabled();
    await safe(() => tab.getByRole("button", { name: "Previous month", exact: true }).focus()); await safe(() => tab.keyboard.press("Enter"));
    await ui(grid.locator("td.practice-cell-today")).toHaveCount(0);
    await ui(tab.getByRole("button", { name: "Next month", exact: true })).toBeEnabled();
    await safe(() => tab.getByRole("button", { name: "Next month", exact: true }).click());
    await capture(tab, "practice-calendar-student");
    await heldReading(tab);
    // No raw practice detail is ever requested by this page.
    expect(seen.reads.every(url => new URL(url).pathname.endsWith("/practice-calendar"))).toBe(true);
    await safe(() => tab.context().close());
  }
});

it("re-reads after a stale day without resending, and the next explicit open uses the fresh day", async () => {
  const tab = await page("student"), seen = traffic(tab);
  const day = await serverDay(tab, () => safe(() => tab.goto("/mine/reading?part=reading", { waitUntil: "domcontentloaded" })));
  await ui(tab.locator(".study-verses").getByRole("heading", { name: "Genesis 1:1", exact: true })).toBeVisible();
  let stale = true;
  await safe(() => tab.route("**/practice-events", async route => { if (!stale) return route.fallback(); stale = false; await route.fulfill({ status: 409, contentType: "application/json", body: '{"ok":false,"code":"stale-day"}' }); }));
  const reread = tab.waitForResponse(response => isCalendar(response.request()) && response.status() === 200);
  await tapWord(tab, "Genesis 1:3"); await safe(() => reread);
  expect(seen.posts).toHaveLength(1); await safe(() => tab.waitForTimeout(600)); // the re-read has been answered and the store has taken it
  await tapWord(tab, "Genesis 1:3"); await ui.poll(() => seen.posts.length).toBe(2);
  await heldReading(tab);
  expect(seen.posts[1].body).toMatchObject({ expectedDay: day, target: { verseRef: "Genesis 1:3" } }); expect(seen.posts[1].body.eventId).not.toBe(seen.posts[0].body.eventId);
  await safe(() => tab.context().close());
});

it("shows read-only parent dates, then the selected child practice week with context-bound visits that clear on exit", async () => {
  const tab = await page("tutor"), seen = traffic(tab), beforeParent = await rows();
  await safe(() => tab.goto("/workspace/parent", { waitUntil: "domcontentloaded" }));
  await ui(tab.getByTestId("mine-children")).toBeVisible(); expect(seen.reads).toHaveLength(0); expect(seen.posts).toHaveLength(0);
  const parentResponse = tab.waitForResponse(response => isCalendar(response.request()) && response.status() === 200);
  await safe(() => goChild(tab, fixture.student.id));
  await ui(tab.locator("#reading-heading")).toBeVisible();
  // A chosen parent gets only its authorized dates summary, without the student's week or visit capability.
  const response = await safe(() => parentResponse), request = response.request(), url = new URL(request.url());
  expect({ method: request.method(), path: url.pathname, mode: url.searchParams.get("mode"), context: request.headers()["x-practice-context"] ?? null }).toEqual({ method: "GET", path: `/api/students/${fixture.student.id}/practice-calendar`, mode: "parent", context: null });
  expect([...url.searchParams.keys()].sort()).toEqual(["fromDate", "mode", "throughDate"]);
  const dates = parsePracticeDates(await safe(() => response.json()), "parent", fixture.student.id, url.searchParams.get("fromDate") ?? "", url.searchParams.get("throughDate") ?? "");
  expect(dayOrdinal(dates.throughDate) - dayOrdinal(dates.fromDate)).toBeLessThanOrEqual(8);
  expect(dayOrdinal(dates.fromDate)).toBeLessThanOrEqual(dayOrdinal(dates.serverDay) - 6); expect(dayOrdinal(dates.throughDate)).toBeGreaterThanOrEqual(dayOrdinal(dates.serverDay));
  expect(dates.dates).toEqual([dates.serverDay]);
  await safe(() => toHub(tab)); // the Preparation summary heads the child's hub (signed-in homes)
  const summary = tab.getByRole("region", { name: "Preparation summary", exact: true });
  await ui(summary.locator(".parent-summary-dates time")).toHaveCount(1); await ui(summary.locator(".parent-summary-dates time")).toHaveAttribute("datetime", dates.serverDay);
  await ui(tab.getByRole("button", { name: "Practice with Synthetic", exact: true })).toBeVisible();
  expect(await week(tab).count()).toBe(0); expect(seen.reads).toEqual([request.url()]); expect(seen.posts).toHaveLength(0); expect(await rows()).toEqual(beforeParent);
  const day = await serverDay(tab, () => click(tab, "Practice with Synthetic"));
  await ui(tab.getByRole("heading", { name: /^Practicing with /, level: 1 })).toBeVisible();
  await ui(week(tab).getByRole("listitem")).toHaveCount(7); await todayMarked(tab, true);
  // The parent's own dates may be read again as the page settles; once practice begins every read is the child-practice one.
  const modes = seen.reads.map(url => new URL(url).searchParams.get("mode")), firstPractice = modes.indexOf("child-practice");
  expect(firstPractice).toBeGreaterThan(0); expect(modes.slice(firstPractice).every(mode => mode === "child-practice")).toBe(true);
  expect(seen.posts).toHaveLength(0);
  await tapWord(tab, "Genesis 1:1"); await ui.poll(() => seen.posts.length).toBe(1);
  expect(seen.posts[0].context).toEqual(expect.any(String));
  expect(seen.posts[0].body).toMatchObject({ mode: "child-practice", expectedDay: day, action: "visit", target: { type: "verse", assignmentId, verseRef: "Genesis 1:1" } });
  await heldReading(tab);
  await capture(tab, "practice-calendar-child");
  await click(tab, "Done");
  await ui(tab.getByRole("heading", { name: /^Practicing with /, level: 1 })).toBeHidden();
  expect(await tab.locator(".practice-week, .practice-day").count()).toBe(0); expect(seen.posts).toHaveLength(1);
  await safe(() => tab.context().close());
});

it("shows an assigned tutor the student's practice days on the Lessons tab, dates only, and opening the reading reports nothing", async () => {
  {
    const tab = await page("tutor", false, true), seen = traffic(tab), before = await rows();
    const read = tab.waitForResponse(response => isCalendar(response.request()) && response.status() === 200);
    await safe(() => tab.goto(`/workspace/tutor/${fixture.student.id}?part=reading`, { waitUntil: "domcontentloaded" }));
    await ui(tab.locator("#reading-heading")).toBeVisible();
    const response = await safe(() => read), request = response.request(), url = new URL(request.url());
    expect({ method: request.method(), path: url.pathname, mode: url.searchParams.get("mode"), context: request.headers()["x-practice-context"] ?? null }).toEqual({ method: "GET", path: `/api/students/${fixture.student.id}/practice-calendar`, mode: "tutor", context: null });
    const dates = parsePracticeDates(await safe(() => response.json()), "tutor", fixture.student.id, url.searchParams.get("fromDate") ?? "", url.searchParams.get("throughDate") ?? "");
    // The header keeps no practice week for staff; the dates sit with the lessons.
    expect(await tab.locator(".reading-hero .practice-week").count()).toBe(0);
    await safe(() => toSection(tab, "lessons"));
    const section = tab.getByRole("region", { name: "Practice days", exact: true });
    await ui(section.getByText("Dates only.", { exact: false })).toBeVisible();
    await ui(week(tab).getByRole("listitem")).toHaveCount(7); await todayMarked(tab, dates.dates.includes(dates.serverDay));
    await capture(tab, "practice-calendar-tutor");
    await safe(() => openPart(tab, "reading"));
    await ui(tab.locator(".study-verses").first()).toBeVisible();
    await tapWord(tab, "Genesis 1:1");
    await safe(() => tab.waitForTimeout(300));
    expect(seen.posts).toHaveLength(0); expect(seen.reads.every(value => new URL(value).searchParams.get("mode") === "tutor")).toBe(true); expect(await rows()).toEqual(before);
    await safe(() => tab.context().close());
  }
});
