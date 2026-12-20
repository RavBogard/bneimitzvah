import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { eq } from "drizzle-orm";
import { browserFixture } from "./fixture";
import { assertBrowserStartupAllowed, BROWSER_ORIGIN, startBrowserServer } from "./server";
import { installLoopbackFetchGuard } from "./egress";
import { rateLimit } from "../../src/server/db/auth-schema";
import * as s from "../../src/server/db/index";

// A child's device sign-in (2026-12-20) on the real server: actual Better Auth cookies, the HTTP dispatcher and restricted PostgreSQL.
// A parent makes a code, a device redeems it once, resumes after its session ends and is removed. No code, token or cookie is printed.
let fixture: Awaited<ReturnType<typeof browserFixture>>, stop: (() => Promise<void>) | undefined, restore: (() => void) | undefined;
let parentCookie: string;
async function call(path: string, cookie: string, body?: unknown, headers: Record<string, string> = {}) {
  try {
    return await fetch(BROWSER_ORIGIN + path, { method: body === undefined ? "GET" : "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(30000),
      headers: { ...(cookie ? { cookie } : {}), ...(body === undefined ? {} : { origin: BROWSER_ORIGIN, "content-type": "application/json", "sec-fetch-site": "same-origin" }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body) });
  } catch { throw new Error("Synthetic device HTTP request failed; details withheld"); }
}
/** The name=value pairs a response sets, keyed by name; an empty value is a cleared cookie. */
function setCookies(response: Response) {
  return new Map(response.headers.getSetCookie().map(line => { const pair = line.split(";", 1)[0]; const at = pair.indexOf("="); return [pair.slice(0, at), { value: pair.slice(at + 1), line }] as const; }));
}
const jar = (...pairs: (readonly [string, string])[]) => pairs.map(([name, value]) => `${name}=${value}`).join("; ");
async function signIn(email: string) {
  const sent = await call("/api/auth/sign-in/magic-link", "", { email }); expect(sent.status).toBe(200); await sent.body?.cancel();
  const token = new URLSearchParams(new URL(fixture.takeMail(email)).hash.slice(1)).get("token"); if (!token) throw new Error("Synthetic sign-in proof missing");
  const result = await call("/api/auth/email/confirm", "", { token }); expect(result.status).toBe(200);
  const cookie = result.headers.getSetCookie().map(value => value.split(";", 1)[0]).join("; "); await result.body?.cancel(); if (!cookie) throw new Error("Synthetic session missing"); return cookie;
}
async function issue(cookie = parentCookie) {
  const response = await call("/api/child-devices/issue", cookie, { mode: "parent", studentId: fixture.student.id });
  expect(response.status).toBe(200); expect(response.headers.get("cache-control")).toBe("private, no-store");
  const body = await response.json() as { ok: true; code: string; expiresAt: string };
  expect(body.code).toMatch(/^[2-9A-HJKMNP-Z]{5} [2-9A-HJKMNP-Z]{5}$/);
  return body.code;
}
beforeAll(async () => {
  try {
    assertBrowserStartupAllowed(); restore = installLoopbackFetchGuard(); fixture = await browserFixture();
    stop = await startBrowserServer(fixture.withRuntime); parentCookie = await signIn("pg-tutor@example.test");
  } catch { await stop?.().catch(() => {}); await fixture?.close().catch(() => {}); restore?.(); throw new Error("Synthetic device HTTP setup failed; details withheld"); }
}, 120000);
afterAll(async () => { await stop?.().catch(() => {}); await fixture?.close().catch(() => {}); restore?.(); }, 120000);

it("a parent's code signs a device in once, the device resumes with a rotated token, and Remove ends it", async () => {
  await fixture.ownerDb.delete(rateLimit);
  const code = await issue();
  // A cross-site redeem is refused before the code is looked at, and sets nothing.
  const crossSite = await call("/api/device/redeem", "", { code }, { origin: "https://elsewhere.example.test", "sec-fetch-site": "cross-site" });
  expect(crossSite.status).toBe(403); expect(crossSite.headers.getSetCookie()).toEqual([]); await crossSite.body?.cancel();

  // A redeem without the check's confirmation is refused and uses nothing; the check names the child.
  const unconfirmed = await call("/api/device/redeem", "", { code });
  expect(unconfirmed.status).toBe(400); expect(await unconfirmed.json()).toEqual({ error: "code" });
  const checked = await call("/api/device/check", "", { code: code.toLowerCase().replace(" ", "-") });
  expect(checked.status).toBe(200); expect(checked.headers.getSetCookie()).toEqual([]);
  const { name, confirmation } = await checked.json() as { name: string; confirmation: string };
  expect(name).toBe("Synthetic");
  const redeemed = await call("/api/device/redeem", "", { code: code.toLowerCase().replace(" ", "-"), confirmation }, { "user-agent": "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)" });
  expect(redeemed.status).toBe(200);
  const body = await redeemed.text();
  const cookies = setCookies(redeemed);
  const device = cookies.get("portal_device"), session = cookies.get("better-auth.session_token"), hint = cookies.get("portal_device_hint");
  expect(device?.line).toMatch(/Path=\/api\/device/); expect(device?.line).toMatch(/HttpOnly/); expect(device?.line).toMatch(/SameSite=Lax/);
  expect(session?.line).toMatch(/HttpOnly/); expect(hint?.value).toBe("1");
  // The response body carries neither the device token nor the session.
  expect(body).not.toContain(device!.value); expect(body).not.toContain(decodeURIComponent(session!.value).split(".")[0]);
  const childSession = jar(["better-auth.session_token", session!.value]);
  const self = await call("/api/child-devices/self", childSession); expect(self.status).toBe(200);
  expect(await self.json()).toEqual({ device: true, name: "Synthetic" });

  // The same code never works twice, and every failed code has one answer.
  const again = await call("/api/device/redeem", "", { code, confirmation }); expect(again.status).toBe(400); expect(await again.json()).toEqual({ error: "code" });
  const used = await call("/api/device/check", "", { code }); expect(used.status).toBe(400); expect(await used.json()).toEqual({ error: "code" });
  const malformed = await call("/api/device/check", "", { code: "nope" }); expect(malformed.status).toBe(400); expect(await malformed.json()).toEqual({ error: "code" });

  // Resume: the device cookie alone brings a new session and a new token; for 60 seconds the replaced token gets the current session again.
  const resumed = await call("/api/device/resume", jar(["portal_device", device!.value]), {}); expect(resumed.status).toBe(200); await resumed.body?.cancel();
  const rotated = setCookies(resumed), nextDevice = rotated.get("portal_device"), nextSession = rotated.get("better-auth.session_token");
  expect(nextDevice?.value).toMatch(/^[A-Za-z0-9_-]{43}$/); expect(nextDevice?.value).not.toBe(device!.value); expect(nextSession?.value).toBeTruthy();
  expect((await call("/api/session", jar(["better-auth.session_token", nextSession!.value]))).status).toBe(200);
  const raced = await call("/api/device/resume", jar(["portal_device", device!.value]), {}); expect(raced.status).toBe(200); await raced.body?.cancel();
  expect(setCookies(raced).get("better-auth.session_token")?.value).toBe(nextSession!.value); expect(setCookies(raced).has("portal_device")).toBe(false);

  // The parent sees the device and removes it; its session and token end at once.
  const listed = await call(`/api/child-devices?mode=parent&studentId=${fixture.student.id}`, parentCookie); expect(listed.status).toBe(200);
  const list = await listed.json() as { state: string; devices: { id: string; label: string }[] };
  expect(list.state).toBe("ready"); expect(list.devices.map(row => row.label)).toEqual(["iPad"]);
  const removed = await call("/api/child-devices/remove", parentCookie, { mode: "parent", studentId: fixture.student.id, deviceId: list.devices[0].id });
  expect(removed.status).toBe(200); await removed.body?.cancel();
  expect((await call("/api/session", jar(["better-auth.session_token", nextSession!.value]))).status).toBe(401);
  const gone = await call("/api/device/resume", jar(["portal_device", nextDevice!.value]), {}); expect(gone.status).toBe(401);
  // A refused resume clears the device's cookies.
  expect(setCookies(gone).get("portal_device")?.value).toBe(""); await gone.body?.cancel();
  // Nothing in the database holds a code or token in the clear.
  const stored = JSON.stringify([await fixture.ownerDb.select().from(s.childDeviceCode), await fixture.ownerDb.select().from(s.childDevice)]);
  expect(stored).not.toContain(code.replace(" ", "")); expect(stored).not.toContain(device!.value); expect(stored).not.toContain(nextDevice!.value);
});

it("the child's account cannot sign in by email, and an unsigned or cross-site staff request is refused", async () => {
  await fixture.ownerDb.delete(rateLimit);
  const [account] = await fixture.ownerDb.select({ email: s.user.email }).from(s.user).innerJoin(s.membership, eq(s.membership.userId, s.user.id))
    .innerJoin(s.childDevice, eq(s.childDevice.membershipId, s.membership.id)).limit(1);
  expect(account?.email.endsWith(".invalid")).toBe(true);
  const magic = await call("/api/auth/sign-in/magic-link", "", { email: account!.email }); expect(magic.status).toBe(400); await magic.body?.cancel();
  const unsigned = await call("/api/child-devices/issue", "", { mode: "parent", studentId: fixture.student.id }); expect(unsigned.status).toBe(401); await unsigned.body?.cancel();
  const crossSite = await call("/api/child-devices/issue", parentCookie, { mode: "parent", studentId: fixture.student.id }, { origin: "https://elsewhere.example.test", "sec-fetch-site": "cross-site" });
  expect(crossSite.status).toBe(403); await crossSite.body?.cancel();
});
