import { expect, test, type Page, type Route } from "@playwright/test";

// A child's device sign-in (2026-12-20) on the built, unconfigured production server. Session, student and device answers are synthetic
// route fulfilments (made-up names only), so the pages' own client code is under test; the server side is tested in tests/app,
// tests/postgres and tests/http-browser. The code below is synthetic and works nowhere.
const binding = "A".repeat(43);
const ID_A = "11111111-1111-4111-8111-111111111111";
const CODE = "ABCDE FGHJK";
const CONFIRMATION = `${Date.now() + 300_000}.${"A".repeat(43)}`;
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

test("a scanned code only fills the field; the check names the child, and only Sign in as the child redeems it", async ({ page }) => {
  const calls: { path: string; body: unknown }[] = [];
  let checkAnswer = 400, redeemed = false;
  // Signed out until the code works; then the session My Readings asks for is the child's.
  await page.route("**/api/session", route => redeemed ? json(route, 200, { membershipAvailable: true, roles: ["student"], saved: true, approver: false, sessionBinding: binding })
    : json(route, 401, { error: "authentication-required" }));
  await page.route("**/api/device/*", async route => {
    const url = new URL(route.request().url());
    expect(route.request().method()).toBe("POST"); expect(url.search).toBe("");
    calls.push({ path: url.pathname, body: route.request().postDataJSON() });
    if (url.pathname === "/api/device/check") return checkAnswer === 200 ? json(route, 200, { ok: true, name: "Noa", confirmation: CONFIRMATION }) : json(route, checkAnswer, { error: "code" });
    if (url.pathname === "/api/device/redeem") { redeemed = true; return json(route, 200, { ok: true, next: "/mine" }); }
    return json(route, 404, {});
  });

  await page.goto("/device#abcde-fghjk");
  const field = page.getByRole("textbox");
  // The fragment left the address and filled the field; nothing was sent.
  await expect(field).toHaveValue(CODE);
  expect(new URL(page.url()).hash).toBe("");
  expect(calls).toEqual([]);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);

  // A refused code empties the field and asks for a new one.
  await page.getByTestId("device-submit").click();
  await expect(page.getByTestId("device-problem")).toBeVisible();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("");
  expect(calls).toEqual([{ path: "/api/device/check", body: { code: CODE } }]);

  // A good code: the check names the child; Cancel goes back without redeeming.
  checkAnswer = 200;
  await field.fill("abcdefghjk");
  await expect(field).toHaveValue(CODE);
  await page.getByTestId("device-submit").click();
  const confirm = page.getByTestId("device-confirm");
  await expect(confirm).toContainText("Noa");
  await expect(page.getByTestId("device-signed-in")).toHaveCount(0);
  await expect(page.getByTestId("device-confirm-sign-in")).toBeFocused();
  await page.getByTestId("device-cancel").click();
  await expect(confirm).toHaveCount(0);
  expect(calls.filter(call => call.path === "/api/device/redeem")).toEqual([]);

  await page.getByRole("textbox").fill(CODE);
  await page.getByTestId("device-submit").click();
  await page.getByTestId("device-confirm-sign-in").click();
  await expect(page).toHaveURL(/\/mine$/);
  expect(calls.at(-1)).toEqual({ path: "/api/device/redeem", body: { code: CODE, confirmation: CONFIRMATION } });
  expect(calls.filter(call => call.path === "/api/device/redeem")).toHaveLength(1);
});

test("a browser that may be signed in (the session check failed) is signed out before the redeem, and the button waits for the check", async ({ page }) => {
  const order: string[] = [];
  let answerSession: (() => void) | undefined;
  const sessionHeld = new Promise<void>(resolve => { answerSession = resolve; });
  await page.route("**/api/session", async route => { order.push("session"); await sessionHeld; return json(route, 503, { error: "unavailable" }); });
  await page.route("**/api/device/check", route => json(route, 200, { ok: true, name: "Noa", confirmation: CONFIRMATION }));
  await page.route("**/api/auth/sign-out", route => { order.push("sign-out"); return json(route, 200, { ok: true }); });
  await page.route("**/api/device/redeem", route => { order.push("redeem"); return json(route, 200, { ok: true, next: "/mine" }); });
  await page.goto("/device");
  await page.getByRole("textbox").fill(CODE);
  await page.getByTestId("device-submit").click();
  const confirm = page.getByTestId("device-confirm-sign-in");
  await expect(confirm).toBeDisabled();
  answerSession!();
  await expect(page.getByTestId("device-signed-in")).toBeVisible();
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(page).toHaveURL(/\/mine$/);
  expect(order.filter(step => step !== "session")).toEqual(["sign-out", "redeem"]);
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
