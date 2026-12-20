import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { expect as ui } from "@playwright/test";
import { chromium, type Browser, type BrowserContext, type Page, type Request } from "playwright";
import { eq } from "drizzle-orm";
import { browserFixture } from "./fixture";
import { BROWSER_ORIGIN, assertBrowserStartupAllowed, startBrowserServer } from "./server";
import { installLoopbackFetchGuard } from "./egress";
import { openAuthMail } from "./auth-navigation";
import { syntheticUiStudyPage } from "../helpers/study-ui";
import * as s from "../../src/server/db/index";
vi.mock("server-only", () => ({}));

// Signed-in homes (2026-12-19): the hub and its parts choose only which already-loaded section is shown. Changing the id in each role's address to another
// family's student (here, a student of another congregation, which no account in this one may read) is refused exactly as before, whatever ?part= or old
// anchor the address carries, and no request about that student leaves the page. The student's own address takes no id: a part never names whose page it is.
// Synthetic people only.

let fixture: Awaited<ReturnType<typeof browserFixture>>, browser: Browser, stop: (() => Promise<void>) | undefined, restore: (() => void) | undefined;
const contexts: BrowserContext[] = [];
async function safe<T>(action: () => Promise<T>): Promise<T> { try { return await action(); } catch { throw new Error("Signed-in homes isolation browser operation failed; private details withheld"); } }
async function navigate(tab: Page, path: string) { await safe(() => tab.goto(path, { waitUntil: "domcontentloaded", timeout: 30_000 })); }
async function api(tab: Page, path: string) {
  return safe(() => tab.evaluate(async path => (await fetch(path, { cache: "no-store" })).status, path));
}
async function page(who: "tutor" | "admin" | "student") {
  const context = await browser.newContext({ baseURL: BROWSER_ORIGIN, serviceWorkers: "block", acceptDownloads: false, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" }); contexts.push(context);
  await context.route("**/*", async route => { try { if (new URL(route.request().url()).origin === BROWSER_ORIGIN) await route.continue(); else await route.abort(); } catch { await route.abort(); } });
  const tab = await context.newPage(); await navigate(tab, "/");
  const email = who === "tutor" ? "pg-tutor@example.test" : who === "student" ? "pg-homes-student@example.test" : "pg-admin@example.test";
  const sent = await safe(() => tab.evaluate(async email => (await fetch("/api/auth/sign-in/magic-link", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }), cache: "no-store" })).status, email));
  expect(sent).toBe(200); await openAuthMail(tab, fixture.takeMail(email)); return tab;
}
/** Every request the page makes about one student, by id in the path. */
function watch(tab: Page, id: string) {
  const seen: string[] = [];
  const listener = (request: Request) => { const path = new URL(request.url()).pathname; if (path.startsWith(`/api/students/${id}/`)) seen.push(path); };
  tab.on("request", listener);
  return { seen, off: () => tab.off("request", listener) };
}
const SUFFIXES = ["", "?part=reading", "?part=lessons", "?part=service", "?part=honors", "?part=setup", "?tab=honors", "#service-parts", "#lessons", "#student-setup"];

beforeAll(async () => {
  try {
    assertBrowserStartupAllowed(); restore = installLoopbackFetchGuard(); fixture = await browserFixture({ studyLoad: async request => syntheticUiStudyPage(request) });
    const student = await fixture.signIn("pg-homes-student");
    const [member] = await fixture.ownerDb.insert(s.membership).values({ tenantId: "crc", userId: student.id }).returning();
    const [grant] = await fixture.ownerDb.insert(s.roleGrant).values({ tenantId: "crc", membershipId: member.id, role: "student" }).returning();
    await fixture.ownerDb.insert(s.studentIdentity).values({ tenantId: "crc", studentId: fixture.student.id, roleGrantId: grant.id });
    const [admin] = await fixture.ownerDb.select().from(s.membership).where(eq(s.membership.userId, fixture.admin.id));
    const [row] = await fixture.ownerDb.insert(s.assignment).values({ tenantId: "crc", studentId: fixture.student.id, kind: "torah", basis: "custom", ref: "Genesis 1:1", status: "confirmed", setByMembershipId: admin.id,
      proposalSnapshot: { ranges: ["Genesis 1:1"], confirmationDate: "2027-01-02", needsReview: true } }).returning();
    await fixture.ownerDb.insert(s.assignmentVerse).values({ tenantId: "crc", studentId: fixture.student.id, assignmentId: row.id, ordinal: 1, verseRef: "Genesis 1:1" });
    stop = await startBrowserServer(fixture.withRuntime); browser = await chromium.launch({ headless: true });
  } catch { await browser?.close().catch(() => undefined); await stop?.().catch(() => undefined); await fixture?.close().catch(() => undefined); restore?.(); throw new Error("Signed-in homes isolation setup failed; private details withheld"); }
}, 120_000);
afterAll(async () => { await Promise.all(contexts.map(context => context.close().catch(() => undefined))); await browser?.close().catch(() => undefined); await stop?.().catch(() => undefined); await fixture?.close().catch(() => undefined); restore?.(); }, 120_000);

it("refuses another family's student at the tutor's and the parent's address, whatever part the address names, and asks nothing about that student", async () => {
  const tab = await page("tutor");
  // The tutor's own student opens on its hub first, so the refusal below is the page's and not an empty session.
  await navigate(tab, `/workspace/tutor/${fixture.student.id}`); await ui(tab.getByTestId("student-hub")).toBeVisible();
  for (const [base, mode] of [[`/workspace/tutor/${fixture.otherStudent.id}`, "tutor"], [`/mine/child/${fixture.otherStudent.id}`, "parent"]] as const) {
    for (const suffix of SUFFIXES) {
      const reads = watch(tab, fixture.otherStudent.id);
      await navigate(tab, `${base}${suffix}`);
      await ui(tab.getByTestId("student-not-found"), `${mode} ${suffix}`).toBeVisible();
      await ui(tab.getByTestId("student-hub")).toHaveCount(0);
      expect(await tab.locator('[data-hub-view]:not([hidden]), .study-verses, .verse-work, .lesson-log, .service-learning-panel').count()).toBe(0);
      expect(await tab.evaluate(() => document.body.textContent?.includes("Synthetic Other") ?? false)).toBe(false);
      reads.off(); expect(reads.seen, `${mode} ${suffix}`).toEqual([]);
    }
    expect(await api(tab, `/api/students/${fixture.otherStudent.id}/reading?mode=${mode}`)).toBe(404);
  }
});

it("refuses another congregation's student at the admin's address, whatever part the address names", async () => {
  const tab = await page("admin");
  for (const suffix of SUFFIXES) {
    await navigate(tab, `/workspace/admin/students/${fixture.otherStudent.id}/reading${suffix}`);
    // The reading is refused (404) and the page says so, as it did before the hub: no hub, no part, no name.
    await ui(tab.getByRole("heading", { level: 1, name: /^(Access has changed|Reading unavailable)$/ }), suffix).toBeVisible();
    await ui(tab.getByTestId("hub-cards")).toHaveCount(0);
    expect(await tab.locator(".study-verses, .verse-work, .lesson-log, .service-learning-panel, [data-testid='student-setup']").count()).toBe(0);
    expect(await tab.evaluate(() => document.body.textContent?.includes("Synthetic Other") ?? false)).toBe(false);
  }
  expect(await api(tab, `/api/students/${fixture.otherStudent.id}/reading?mode=admin`)).toBe(404);
});

it("keeps the student's own address on the student's own reading whatever the address adds", async () => {
  const tab = await page("student");
  for (const suffix of ["?part=lessons", `?part=service&student=${fixture.otherStudent.id}`, `?id=${fixture.otherStudent.id}#lessons`]) {
    const other = watch(tab, fixture.otherStudent.id), own = watch(tab, fixture.student.id);
    await navigate(tab, `/mine/reading${suffix}`);
    await ui(tab.getByTestId("student-page")).toBeVisible();
    await ui(tab.locator("[data-hub-view]:not([hidden])")).toHaveCount(1);
    await ui.poll(() => own.seen.some(path => path.endsWith("/reading"))).toBe(true); own.off();
    expect(await tab.evaluate(() => document.body.textContent?.includes("Synthetic Other") ?? false)).toBe(false);
    other.off(); expect(other.seen, suffix).toEqual([]);
  }
});
