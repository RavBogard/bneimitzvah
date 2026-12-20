import { expect, test, type Page } from "@playwright/test";
import { studyEditions } from "../src/components/portal/workspace/study/credits";

const student = { id: "11111111-1111-4111-8111-111111111111", firstName: "Noa", lastName: "Synthetic", ceremonyDate: "2027-03-06", revision: 1 };
const claimed = "22222222-2222-4222-8222-222222222222";
const reading = { id: "33333333-3333-4333-8333-333333333333", kind: "torah", status: "confirmed", revision: 1, ranges: ["Genesis 1:1-20"],
  verses: Array.from({ length: 20 }, (_, index) => `Genesis 1:${index + 1}`), basis: "custom", needsReview: false, confirmationDate: null, aliyahStarts: null,
  source: { status: "unknown", fetchedAt: null, date: null, calendar: null, attribution: null } };
const adminReading = `/workspace/admin/students/${student.id}/reading`;
const tutorReading = `/workspace/tutor/${student.id}`;
// One menu (2026-12-19): the site's places (in the row from 1000px, a bottom bar below it) and Program's one sub-navigation on Program pages.
const program = (page: Page) => page.getByRole("navigation", { name: "Program", exact: true });
const programLink = (page: Page, name: string) => program(page).getByRole("link", { name, exact: true });
const site = (page: Page) => page.getByRole("navigation", { name: "Site", exact: true });
const place = (page: Page, name: string) => site(page).getByRole("link", { name, exact: true });
const bottom = (page: Page) => page.getByTestId("bottom-bar");

async function setup(page: Page, roles: string[], needsReview = false) {
  const requests: string[] = [];
  page.on("request", request => { if (new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url()); });
  await page.route("**/api/**", route => route.fulfill({ status: 503, json: {} }));
  await page.route("**/api/session", route => route.fulfill({ json: { membershipAvailable: true, roles, saved: true, approver: false, sessionBinding: "A".repeat(43) } }));
  await page.route("**/api/admin/students", route => route.fulfill({ json: { students: [{ ...student, studentKind: "child", serviceSlot: "morning", parentEmail: "synthetic@example.test", ownEmail: null, disabledAt: null }] } }));
  await page.route("**/api/students?*", route => route.fulfill({ json: { students: [student] } }));
  await page.route("**/api/learners**", route => route.fulfill({ json: { ok: true, learners: [
    { membershipId: claimed, name: "Claimed Synthetic", readings: 1, nearest: null, tutor: { name: "Tutor Synthetic", claimed: true, mine: true }, tutors: [], student: null },
  ] } }));
  await page.route("**/api/students/*/reading?*", route => route.fulfill({ json: { student, mode: new URL(route.request().url()).searchParams.get("mode"),
    context: null, readings: [{ ...reading, needsReview }], referenceListeningEnabled: false } }));
  const syllables = "אָ֑ב גַּ֖ד דָּ֥ה".normalize("NFC");
  const hebrew = { text: syllables, readingText: syllables, segments: [{ kind: "text", text: syllables }], paragraphAfter: null };
  await page.route("**/api/students/*/study-text?*", route => route.fulfill({ json: {
    studentId: student.id, studentRevision: 1, mode: new URL(route.request().url()).searchParams.get("mode"), context: null,
    assignment: { id: reading.id, revision: reading.revision, kind: reading.kind, needsReview },
    offset: 0, nextOffset: null, totalVerses: reading.verses.length,
    translation: { key: "jps2023", status: "unavailable" }, verses: reading.verses.map(ref => ({ ref, english: null, hebrew })),
    chapters: [{ ref: "Genesis 1", sefariaUrl: "https://www.sefaria.org/Genesis.1", fetchedAt: 0, hash: "c".repeat(64), editions: [studyEditions.mam] }],
  } }));
  return requests;
}

test("an admin moves between Program, My Readings and a student with the same menu on every page", async ({ page }, info) => {
  test.skip(info.project.name === "tablet", "Covered at phone and desktop widths.");
  await setup(page, ["admin"]);
  await page.goto("/workspace/admin");
  await expect(programLink(page, "Needs you")).toHaveAttribute("aria-current", "page");
  await expect(place(page, "Program")).toHaveAttribute("aria-current", "page");
  await place(page, "My Readings").click();
  await expect(page).toHaveURL(/\/mine$/);
  await expect(place(page, "My Readings")).toHaveAttribute("aria-current", "page");
  await expect(program(page)).toHaveCount(0);
  await expect(site(page).getByRole("link")).toHaveCount(5);
  await place(page, "Program").click();
  await expect(page).toHaveURL(/\/workspace\/admin$/);
  await programLink(page, "Students").click();
  await expect(page).toHaveURL(/\/workspace\/admin\/students$/);
  await expect(programLink(page, "Students")).toHaveAttribute("aria-current", "page");
  const row = page.getByRole("link", { name: /Noa Synthetic/ }).first();
  await expect(row).toHaveAttribute("href", adminReading);
  await row.click();
  await expect(page).toHaveURL(adminReading);
  await expect(programLink(page, "Students")).toHaveAttribute("aria-current", "page");
  await expect(place(page, "Program")).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "All students", exact: true }).click();
  await expect(page).toHaveURL(/\/workspace\/admin\/students$/);
  // The Settings row of Program holds View as.
  await programLink(page, "People").click();
  await expect(page).toHaveURL(/\/workspace\/admin\/invitations$/);
  await expect(program(page).getByRole("group", { name: "People" }).getByRole("link", { name: "Accounts", exact: true })).toHaveAttribute("href", "/workspace/accounts");
});

test("a tutor reaches assigned students and claimed learners through Program's Students, not My Readings", async ({ page }, info) => {
  test.skip(info.project.name === "tablet", "Covered at phone and desktop widths.");
  const requests = await setup(page, ["tutor", "parent", "student"]);
  await page.goto(tutorReading);
  await expect(programLink(page, "Students")).toHaveAttribute("aria-current", "page");
  await expect(place(page, "Program")).toHaveAttribute("href", "/workspace/tutor");
  await place(page, "My Readings").click();
  await expect(page).toHaveURL(/\/mine$/);
  await expect(program(page)).toHaveCount(0);
  await expect(page.getByTestId("mine-students")).toHaveCount(0);
  await expect(page.getByTestId("mine-find")).toHaveCount(0);
  await place(page, "Program").click();
  await expect(page).toHaveURL(/\/workspace\/tutor$/);
  await expect(page.getByTestId("mine-students").getByRole("link", { name: /Claimed Synthetic/ })).toHaveAttribute("href", `/mine/learner/${claimed}`);
  await expect(page.getByTestId("mine-find")).toBeVisible();
  expect(requests.some(url => new URL(url).pathname === "/api/admin/students")).toBe(false);
  await page.getByTestId("mine-students").getByRole("link", { name: /Noa Synthetic/ }).click();
  await expect(page).toHaveURL(tutorReading);

  for (const path of [`/mine/child/${student.id}`, "/mine/reading", `/workspace/practice/${student.id}`]) {
    await page.goto(path);
    await expect(page.locator('[data-workspace-state="checking"]')).toHaveCount(0);
    await expect(program(page)).toHaveCount(0);
  }
});

test("a pending review keeps the native sheet and its focus in place", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "One viewport covers the confirmation flow.");
  await setup(page, ["admin"], true);
  let resume = () => {};
  const pending = new Promise<void>(resolve => { resume = resolve; });
  await page.route("**/api/students/*/reading/reconfirm", async route => {
    await pending;
    await route.fulfill({ status: 409, json: {} });
  });
  await page.goto(`${adminReading}?part=reading`);
  await page.getByRole("button", { name: "Manage reading", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Manage reading", exact: true });
  const confirm = sheet.getByRole("button", { name: "Confirm reading is still right", exact: true });
  try {
    await confirm.click();
    await expect(confirm).toBeDisabled();
    await expect(confirm).toBeFocused();
    for (const action of ["Close", "Edit verses and aliyot", "Refresh reading", "Add lesson note", "Print practice sheet"]) {
      await expect(sheet.getByRole("button", { name: action, exact: true })).toBeDisabled();
    }
    await expect(sheet.getByRole("link", { name: "Print booklet", exact: true })).not.toHaveAttribute("href");
    await page.keyboard.press("Escape");
    await expect(sheet).toBeVisible();
  } finally { resume(); }
  await expect(sheet.getByRole("status")).toContainText("The reading changed.");
  await expect(confirm).toBeEnabled();
  await expect(sheet.getByRole("link", { name: "Print booklet", exact: true })).toHaveAttribute("href", `/print/booklet/${student.id}`);
});

for (const width of [320, 390]) {
  test(`the admin's reading dock sits above the bottom bar at ${width}px and Practice hides the menu`, async ({ page }, info) => {
    test.skip(info.project.name !== "phone", "The test sets each phone width.");
    await page.setViewportSize({ width, height: 720 });
    await setup(page, ["admin"]);
    await page.goto(`${adminReading}?part=reading`);
    const dock = page.locator(".reading-toolbar");
    const action = page.locator(".reading-practice-action");
    const trigger = page.getByRole("button", { name: "Manage reading", exact: true });
    await expect(dock).toBeVisible();
    await expect(trigger).toBeVisible();
    await expect(bottom(page)).toBeVisible();
    await expect.poll(async () => {
      const [dockBox, barBox] = await Promise.all([dock.boundingBox(), bottom(page).boundingBox()]);
      return dockBox !== null && barBox !== null && dockBox.y + dockBox.height <= barBox.y + 0.5;
    }).toBe(true);
    const header = (await page.getByRole("banner").boundingBox())!;
    const dockBox = (await dock.boundingBox())!;
    expect(dockBox.y - header.height).toBeGreaterThan(300);
    const manageBox = (await trigger.boundingBox())!;
    expect(manageBox.x + manageBox.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(page.getByTestId("study-verses").locator('[data-verse-ref="Genesis 1:1"]')).toBeVisible();
    await action.click();
    await expect(page.locator("[data-assigned-practice]")).toBeVisible();
    await expect(bottom(page)).toBeHidden();
    await expect(page.getByRole("link", { name: "All students", exact: true })).toBeHidden();
    await page.getByTestId("close-assigned-practice").click();
    await expect(bottom(page)).toBeVisible();
  });
}
