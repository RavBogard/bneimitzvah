import { expect, test, type Page, type Route } from "@playwright/test";

// A child's device sign-in (2026-12-20) on the built, unconfigured production server. Session, student and device answers are synthetic
// route fulfilments (made-up names only), so the pages' own client code is under test; the server side is tested in tests/app,
// tests/postgres and tests/http-browser. The code below is synthetic and works nowhere.
const binding = "A".repeat(43);
const ID_A = "11111111-1111-4111-8111-111111111111";
const CODE = "ABCDE FGHJK";
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

test("a scanned code is taken out of the address, sent once in the body, and opens My Readings; a refused code asks for a new one", async ({ page }) => {
  const bodies: unknown[] = [];
  let answer = 400;
  // Signed out until the code works; then the session My Readings asks for is the child's.
  await page.route("**/api/session", route => answer === 200 ? json(route, 200, { membershipAvailable: true, roles: ["student"], saved: true, approver: false, sessionBinding: binding })
    : json(route, 401, { error: "authentication-required" }));
  await page.route("**/api/device/redeem", async route => {
    expect(route.request().method()).toBe("POST");
    expect(new URL(route.request().url()).search).toBe("");
    bodies.push(route.request().postDataJSON());
    return answer === 200 ? json(route, 200, { ok: true, next: "/mine" }) : json(route, answer, { error: "code" });
  });

  await page.goto("/device#abcde-fghjk");
  await expect(page.getByTestId("device-problem")).toBeVisible();
  // The fragment left the address before anything else happened, and the code went only in the body.
  expect(new URL(page.url()).hash).toBe("");
  expect(bodies).toEqual([{ code: CODE }]);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  const field = page.getByRole("textbox");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("");

  answer = 200;
  await field.fill("abcdefghjk");
  await expect(field).toHaveValue(CODE);
  await page.getByTestId("device-submit").click();
  await expect(page).toHaveURL(/\/mine$/);
  expect(bodies).toEqual([{ code: CODE }, { code: CODE }]);
});

test("the sign-in page links to /device", async ({ page }) => {
  await page.route("**/api/session", route => json(route, 401, { error: "authentication-required" }));
  await page.goto("/sign-in");
  await expect(page.getByTestId("device-code-link")).toHaveAttribute("href", "/device");
});

test("a parent sets up a device from the child's page: one code, a QR of the device link, and the device list", async ({ page }) => {
  let issued = 0;
  const student = { id: ID_A, firstName: "Noa", lastName: "Synthetic", ceremonyDate: "2027-03-06", revision: 1 };
  // Anything not answered below is unavailable; the hub still draws.
  await page.route("**/api/**", route => json(route, 503, {}));
  await page.route("**/api/students/*/reading?*", route => json(route, 200, { student, mode: "parent", context: null, readings: [], referenceListeningEnabled: false }));
  await page.route("**/api/session", route => json(route, 200, { membershipAvailable: true, roles: ["parent"], saved: true, approver: false, sessionBinding: binding }));
  await page.route("**/api/students?*", route => json(route, 200, { students: [student] }));
  await page.route("**/api/child-devices?*", route => {
    const query = new URL(route.request().url()).searchParams;
    expect(query.get("mode")).toBe("parent"); expect(query.get("studentId")).toBe(ID_A);
    return json(route, 200, { state: "ready", name: "Noa", devices: issued ? [{ id: "33333333-3333-4333-8333-333333333333", label: "iPad", createdAt: "2026-12-20T15:00:00.000Z", lastUsedAt: "2026-12-20T15:00:00.000Z", addedBy: "Synthetic Parent" }] : [] });
  });
  await page.route("**/api/child-devices/issue", route => {
    expect(route.request().postDataJSON()).toEqual({ mode: "parent", studentId: ID_A });
    issued++;
    return json(route, 200, { ok: true, code: CODE, expiresAt: new Date(Date.now() + 15 * 60_000).toISOString() });
  });

  await page.goto(`/mine/child/${ID_A}`);
  const devices = page.getByTestId("child-devices");
  await expect(devices.getByTestId("device-row")).toHaveCount(0);
  await devices.getByTestId("device-set-up").click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByTestId("device-code")).toHaveText(CODE);
  await expect(sheet.getByRole("img")).toBeVisible();
  expect(issued).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await sheet.getByRole("button", { name: "Close", exact: true }).first().click();
  await expect(sheet).toBeHidden();
  await expect(devices.getByTestId("device-row")).toHaveCount(1);
});
