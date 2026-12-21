import { expect, test, type Page } from "./csp-guard";
import { binding, mock } from "./student-fixture";

// Security headers (2026-12-21) on the built, unconfigured production server. Every test here, as in every spec, also fails on any CSP
// violation (csp-guard.ts). Synthetic answers only; nothing reaches Google.
const ID = "11111111-1111-4111-8111-111111111111";
const NONCE_PAGES = ["/", "/sign-in", "/account", "/connect", "/device", "/mine", "/workspace", "/invitations/accept", "/unsubscribe"];
const PRERENDERED_PAGES = ["/read", "/learn", "/readings", "/trope-chart", "/about", "/print", "/offline"];
const directive = (policy: string, name: string) => policy.split(";").map(part => part.trim()).find(part => part.startsWith(name + " ")) ?? "";

test("each page rendered per request gets a fresh nonce that every script carries; prerendered pages keep a fixed policy", async ({ request }, info) => {
  test.skip(info.project.name !== "desktop", "Headers do not depend on the device.");
  for (const path of NONCE_PAGES) {
    const [first, second] = [await request.get(path), await request.get(path)];
    const policy = first.headers()["content-security-policy"] ?? "", nonce = /'nonce-([A-Za-z0-9+/=]+)'/.exec(policy)?.[1];
    expect(nonce, path).toBeTruthy();
    expect(second.headers()["content-security-policy"], path).not.toBe(policy);
    expect(directive(policy, "script-src"), path).toContain("'strict-dynamic'");
    expect(directive(policy, "script-src"), path).not.toContain("'unsafe-inline'");
    const scripts = [...(await first.text()).matchAll(/<script\b[^>]*>/g)].map(match => match[0]);
    expect(scripts.length, path).toBeGreaterThan(0);
    for (const tag of scripts) expect(tag, path).toContain(`nonce="${nonce}"`);
  }
  for (const path of PRERENDERED_PAGES) {
    const policy = (await request.get(path)).headers()["content-security-policy"] ?? "";
    expect(directive(policy, "script-src"), path).toBe("script-src 'self' 'unsafe-inline'");
  }
  for (const path of [...NONCE_PAGES, ...PRERENDERED_PAGES]) {
    const headers = (await request.get(path)).headers(), policy = headers["content-security-policy"] ?? "";
    for (const part of ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "default-src 'self'", "font-src 'self'", "media-src 'self' blob: https://karaites.org/uploads/7/4/1/3/7413835/"])
      expect(policy, `${path} ${part}`).toContain(part);
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["permissions-policy"], path).toContain("camera=()");
    expect(headers["permissions-policy"], path).toContain("microphone=(self)");
    expect(headers["referrer-policy"], path).toBe(["/device", "/invitations/accept"].includes(path) ? "no-referrer" : "strict-origin-when-cross-origin");
  }
  // The reviewed landing handlers keep their own hash policy; the proxy adds only Permissions-Policy.
  const landing = await request.get("/honoree");
  expect(landing.headers()["content-security-policy"]).toContain("default-src 'none'");
  expect(landing.headers()["permissions-policy"]).toContain("camera=()");
});

test("an address no page answers renders its not-found page per request, with the nonce on every script and no CSP violation", async ({ page, request }) => {
  for (const path of ["/no-such-page", "/workspace/no-such-part", "/admin/no-such-part"]) {
    const answer = await request.get(path);
    expect(answer.status(), path).toBe(404);
    const nonce = /'nonce-([A-Za-z0-9+/=]+)'/.exec(answer.headers()["content-security-policy"] ?? "")?.[1];
    expect(nonce, path).toBeTruthy();
    const scripts = [...(await answer.text()).matchAll(/<script\b[^>]*>/g)].map(match => match[0]);
    expect(scripts.length, path).toBeGreaterThan(0);
    for (const tag of scripts) expect(tag, path).toContain(`nonce="${nonce}"`);
  }
  await page.route("**/api/**", route => route.fulfill({ status: 503, contentType: "application/json", body: "{}" }));
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await page.waitForLoadState("networkidle");
  // The page's own scripts ran (React hydrated the document).
  await expect.poll(() => page.evaluate(() => Boolean((window as unknown as { __next_f?: unknown }).__next_f))).toBe(true);
});

test("public pages and the sign-in pages load with no CSP violation", async ({ page }) => {
  await page.route("**/api/**", route => route.fulfill({ status: 503, contentType: "application/json", body: "{}" }));
  for (const path of [...PRERENDERED_PAGES, "/", "/recordings", "/sign-in", "/device", "/account", "/invitations/accept", "/unsubscribe"]) {
    await page.goto(path);
    await expect(page.locator("main").first()).toBeVisible();
    await page.waitForLoadState("networkidle");
  }
});

test("the Claude consent page shows Google's sign-in button, loaded only then, with no CSP violation", async ({ page }) => {
  let libraries = 0;
  await page.route("**/api/**", route => route.fulfill({ status: 503, contentType: "application/json", body: "{}" }));
  await page.route("**/api/oauth/consent/view", route => route.fulfill({ contentType: "application/json", body: JSON.stringify({ clientName: "Claude", destination: "claude.ai", account: null }) }));
  await page.route("**/api/auth/google/challenge", route => route.fulfill({ contentType: "application/json",
    body: JSON.stringify({ challengeId: "C".repeat(43), nonce: "N".repeat(43), csrfToken: "T".repeat(43), clientId: "synthetic.apps.example.test", expiresAt: Date.now() + 120_000 }) }));
  // Only Google's library is replaced: a stand-in that draws a plain button, as tests/http-browser does.
  await page.route("https://accounts.google.com/gsi/client", route => { libraries++; return route.fulfill({ contentType: "text/javascript", body: `(() => {
    window.google = { accounts: { id: {
      initialize() {},
      renderButton(parent, options) { const button = document.createElement("button"); button.type = "button"; button.dataset.testid = "synthetic-google-button"; button.textContent = "Continue with Google"; button.addEventListener("click", () => options.click_listener()); parent.append(button); }
    } } };
  })();` }); });
  await page.goto("/connect#request=synthetic.request");
  await expect(page.getByTestId("synthetic-google-button")).toBeVisible();
  expect(libraries).toBe(1);
});

const ROLES = {
  student: { path: "/mine/reading", roles: ["student"] },
  parent: { path: `/mine/child/${ID}`, roles: ["parent"] },
  tutor: { path: `/workspace/tutor/${ID}`, roles: ["tutor"] },
  admin: { path: `/workspace/admin/students/${ID}/reading`, roles: ["admin"] },
} as const;
async function as(page: Page, role: keyof typeof ROLES) {
  await mock(page, { beforeNext: "Practice the first aliyah twice." });
  await page.route("**/api/session", route => route.fulfill({ contentType: "application/json", body: JSON.stringify({ membershipAvailable: true, roles: ROLES[role].roles, saved: true, approver: role === "admin", sessionBinding: binding }) }));
  await page.route("**/api/public/**", route => route.fulfill({ status: 503, contentType: "application/json", body: "{}" }));
}
for (const role of Object.keys(ROLES) as (keyof typeof ROLES)[]) test(`the ${role}'s signed-in pages load with no CSP violation`, async ({ page }) => {
  await as(page, role);
  await page.goto(ROLES[role].path);
  await expect(page.locator("#workspace-main")).toBeVisible();
  await page.waitForLoadState("networkidle");
  // Client navigation inside the signed-in shell, then a full load of the shelf.
  await page.goto("/mine");
  await page.waitForLoadState("networkidle");
});
