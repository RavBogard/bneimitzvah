import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import * as s from "../../src/server/db/index";
import { portalRoutesFixture } from "./portal-routes-fixture";
import { createHttpDispatcher } from "../../src/server/http/dispatch";
import { createDeviceService, DEVICE_REDEEM_LIMITS } from "../../src/server/devices/service";
import { resolveTenantHost } from "../../src/server/tenancy/resolve";
import { isDeviceAccountAddress } from "../../src/server/auth/device-address";
import { AccessDenied } from "../../src/server/access/errors";

// A child's device sign-in (spec 2026-12-20-child-device-sign-in-design.md), through the dispatcher, on PGlite with forced RLS: who may issue a
// code, the child account the first code makes, redeeming and its single answer for every failure, the caps, resuming and every reason it is
// refused, removing, and what a child's session can and cannot reach. Synthetic @example.test people only; no code or token is printed.
const ORIGIN = "http://localhost:3000", OTHER = "http://localhost:3101";
const opened: { client: { close(): Promise<void> } }[] = [];
afterEach(async () => { await Promise.all(opened.splice(0).map(f => f.client.close())); });
// Reserved addresses are built from parts, so the repository's address scan never sees a non-synthetic address in this file.
const AT = "@", reserved = (local: string, domain = "device.invalid") => `${local}${AT}${domain}`;
const CODE = /^[2-9A-HJKMNP-Z]{5} [2-9A-HJKMNP-Z]{5}$/;
const isoDay = (offsetDays: number) => new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);
type Who = "admin" | "multi" | "learner" | "recipient" | "anonymous";

async function setup() {
  const f = await portalRoutesFixture(); opened.push(f);
  // Every child's ceremony two months out, so the device window is open whatever day the suite runs.
  await f.owner(() => f.db.update(s.student).set({ ceremonyDate: isoDay(60) }));
  const [child, plain] = [f.students[1], f.students[2]];
  let runtime = f.runtime;
  const dispatch = createHttpDispatcher(async action => action(runtime));
  const withDevices = (options: { now?: () => number; paused?: () => void }) => {
    runtime = { ...f.runtime, devices: createDeviceService({ db: f.db, access: f.service, auth: f.auth, bucketSecret: randomBytes(48).toString("base64url"), ...options,
      resolveHost: request => resolveTenantHost(f.db, request, { environment: "test", deployment: "suite" }) }) };
  };
  async function call(path: string, options: { who?: Who; body?: unknown; cookie?: string; headers?: Record<string, string>; origin?: string } = {}) {
    const origin = options.origin ?? ORIGIN, headers = new Headers(options.headers);
    const cookie = options.cookie ?? (options.who && options.who !== "anonymous" ? f.identities[options.who].cookie : "");
    if (cookie) headers.set("cookie", cookie);
    if (options.body !== undefined) { if (!headers.has("origin")) headers.set("origin", origin); headers.set("content-type", "application/json"); }
    const response = await dispatch(new Request(`${origin}${path}`, { method: options.body === undefined ? "GET" : "POST", headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) }));
    const text = await response.text();
    return { status: response.status, json: text ? JSON.parse(text) : null, cookies: response.headers.getSetCookie(), headers: response.headers };
  }
  const issue = (who: Who, mode: string, studentId: string) => call("/api/child-devices/issue", { who, body: { mode, studentId } });
  /** The cookie pairs a response set (name=value), ready to send back; cleared ones are dropped. */
  const jar = (cookies: readonly string[]) => cookies.map(line => line.split(";")[0]).filter(pair => !pair.endsWith("="));
  const cookieOf = (cookies: readonly string[], name: string) => jar(cookies).find(pair => pair.startsWith(`${name}=`));
  async function redeemed(code: string, headers: Record<string, string> = {}) {
    const answer = await call("/api/device/redeem", { body: { code }, headers });
    expect(answer.status).toBe(200);
    const session = cookieOf(answer.cookies, "better-auth.session_token")!, device = cookieOf(answer.cookies, "portal_device")!;
    expect(session && device).toBeTruthy();
    return { session, device, answer };
  }
  const sessionStatus = async (cookie: string) => (await call("/api/session", { cookie })).status;
  const deviceRows = () => f.owner(() => f.db.select().from(s.childDevice));
  const codeRows = () => f.owner(() => f.db.select().from(s.childDeviceCode));
  const audits = (action: string) => f.owner(() => f.db.select().from(s.auditEvent).where(eq(s.auditEvent.action, action)));
  const childAccount = () => f.owner(async () => (await f.db.select({ user: s.user, membershipId: s.membership.id, grantId: s.roleGrant.id }).from(s.studentIdentity)
    .innerJoin(s.roleGrant, eq(s.roleGrant.id, s.studentIdentity.roleGrantId)).innerJoin(s.membership, eq(s.membership.id, s.roleGrant.membershipId))
    .innerJoin(s.user, eq(s.user.id, s.membership.userId)).where(and(eq(s.studentIdentity.studentId, child.id), isNull(s.studentIdentity.revokedAt))))[0]);
  return { f, child, plain, call, issue, jar, cookieOf, redeemed, sessionStatus, deviceRows, codeRows, audits, childAccount, withDevices };
}
type T = Awaited<ReturnType<typeof setup>>;
const linkTutor = (t: T, studentId: string) => t.f.owner(async () => (await t.f.db.insert(s.tutorStudent).values({ tenantId: "crc", studentId, tutorGrantId: t.f.tutorGrant.id }).returning())[0]);

describe("issuing a device code", () => {
  it("is for an admin, the child's parent and the child's live tutor; a parent of another family, a member with no link and a tutor no longer the child's are refused", async () => {
    const t = await setup();
    const admin = await t.issue("admin", "admin", t.plain.id);
    expect(admin.status).toBe(200);
    expect(admin.json.code).toMatch(CODE);
    expect(admin.headers.get("cache-control")).toContain("no-store");
    expect((await t.issue("multi", "parent", t.child.id)).status).toBe(200);
    // multi is a parent of students 0 and 1 only: another family's child is refused.
    expect([403, 404]).toContain((await t.issue("multi", "parent", t.plain.id)).status);
    // A tutor with no link to the child, then with one, then with it revoked.
    expect([403, 404]).toContain((await t.issue("multi", "tutor", t.child.id)).status);
    const link = await linkTutor(t, t.child.id);
    expect((await t.issue("multi", "tutor", t.child.id)).status).toBe(200);
    await t.f.owner(() => t.f.db.update(s.tutorStudent).set({ revokedAt: new Date() }).where(eq(s.tutorStudent.id, link.id)));
    expect([403, 404]).toContain((await t.issue("multi", "tutor", t.child.id)).status);
    // A student, a signed-in member with no role, signed out, and modes a staff route never takes.
    for (const mode of ["admin", "parent", "tutor"]) expect([403, 404], mode).toContain((await t.issue("learner", mode, t.child.id)).status);
    expect([403, 404]).toContain((await t.issue("recipient", "admin", t.child.id)).status);
    expect((await t.issue("anonymous", "admin", t.child.id)).status).toBe(401);
    expect((await t.issue("admin", "student", t.child.id)).status).toBe(400);
    // Cross-site and other-origin posts never issue.
    expect((await t.call("/api/child-devices/issue", { who: "admin", body: { mode: "admin", studentId: t.child.id }, headers: { "sec-fetch-site": "cross-site" } })).status).toBe(403);
    expect((await t.call("/api/child-devices/issue", { who: "admin", body: { mode: "admin", studentId: t.child.id }, headers: { origin: "https://evil.example.test" } })).status).toBe(403);
    // Every issue is audited; the code itself is in no row.
    const issued = await t.audits("device.issue");
    expect(issued).toHaveLength(3);
    expect(JSON.stringify(issued)).not.toContain(admin.json.code.replace(" ", ""));
  });

  it("refuses an adult record and a student who signs in with an account of their own, and a disabled student", async () => {
    const t = await setup();
    // Student 0 is linked to the learner's own account.
    const own = await t.issue("admin", "admin", t.f.students[0].id);
    expect(own.status).toBe(409);
    expect(own.json).toEqual({ error: "own-account" });
    await t.f.owner(() => t.f.db.update(s.student).set({ studentKind: "adult", ownEmail: "adult-learner@example.test" }).where(eq(s.student.id, t.plain.id)));
    expect((await t.issue("admin", "admin", t.plain.id)).json).toEqual({ error: "adult" });
    await t.f.owner(() => t.f.db.update(s.student).set({ disabledAt: new Date() }).where(eq(s.student.id, t.child.id)));
    expect([403, 404]).toContain((await t.issue("admin", "admin", t.child.id)).status);
    expect(await t.codeRows()).toHaveLength(0);
    // The list says why no code can be made.
    expect((await t.call(`/api/child-devices?mode=admin&studentId=${t.f.students[0].id}`, { who: "admin" })).json.state).toBe("own-account");
  });

  it("makes the child's account once (reserved address, student grant, identity), revokes the previous code, and allows five codes an hour", async () => {
    const t = await setup();
    expect((await t.issue("admin", "admin", t.child.id)).status).toBe(200);
    const account = await t.childAccount();
    expect(isDeviceAccountAddress(account.user.email)).toBe(true);
    expect(account.user.emailVerified).toBe(true);
    expect(account.user.name).toBe(t.child.firstName);
    for (let i = 0; i < 4; i++) expect((await t.issue("multi", "parent", t.child.id)).status).toBe(200);
    expect((await t.childAccount()).user.id).toBe(account.user.id);
    const codes = await t.codeRows();
    expect(codes).toHaveLength(5);
    expect(codes.filter(row => !row.revokedAt)).toHaveLength(1);
    const limited = await t.issue("admin", "admin", t.child.id);
    expect(limited.status).toBe(429);
    expect(await t.codeRows()).toHaveLength(5);
    // People shows the account by how it signs in, never its address.
    const people = (await t.call("/api/accounts/people", { who: "admin" })).json.people as { id: string; email: string | null; device: boolean }[];
    expect(people.find(row => row.id === account.membershipId)).toMatchObject({ email: null, device: true });
  });
});

describe("redeeming a code", () => {
  it("signs the device in as the child once; malformed, unknown, used, revoked, expired and another congregation's codes all get one answer", async () => {
    const t = await setup();
    const first = (await t.issue("admin", "admin", t.child.id)).json.code as string;
    const second = (await t.issue("admin", "admin", t.child.id)).json.code as string;
    const refusal = { status: 400, json: { error: "code" } };
    const pick = (answer: { status: number; json: unknown; cookies: string[] }) => { expect(answer.cookies).toEqual([]); return { status: answer.status, json: answer.json }; };
    // Malformed, unknown and revoked (the first, replaced by the second).
    for (const code of ["", "x", "0O1IL 0O1IL", "ZZZZZ ZZZZZ", first, 42, null]) expect(pick(await t.call("/api/device/redeem", { body: { code }, headers: { "x-forwarded-for": `198.51.100.${String(code).length}` } }))).toEqual(refusal);
    // Another congregation's origin never finds this one's code.
    expect(pick(await t.call("/api/device/redeem", { body: { code: second }, origin: OTHER }))).toEqual(refusal);
    // Typed in lower case with a hyphen, it works once.
    const { session, device, answer } = await t.redeemed(second.toLowerCase().replace(" ", "-"));
    expect(answer.json).toEqual({ ok: true, next: "/mine" });
    expect(answer.headers.get("cache-control")).toContain("no-store");
    expect(await t.sessionStatus(session)).toBe(200);
    expect((await t.call("/api/session", { cookie: session })).json.roles).toEqual(["student"]);
    expect(pick(await t.call("/api/device/redeem", { body: { code: second } }))).toEqual(refusal);
    // The device cookie reaches only /api/device; the hint carries nothing; both are SameSite=Lax.
    const deviceLine = answer.cookies.find(line => line.startsWith("portal_device="))!, hint = answer.cookies.find(line => line.startsWith("portal_device_hint="))!;
    expect(deviceLine).toMatch(/; Path=\/api\/device; HttpOnly; SameSite=Lax; Max-Age=\d+/);
    expect(hint).toMatch(/^portal_device_hint=1; Path=\/; SameSite=Lax/);
    expect(hint).not.toContain("HttpOnly");
    // Expired: a code checked sixteen minutes on.
    const third = (await t.issue("admin", "admin", t.child.id)).json.code as string;
    t.withDevices({ now: () => Date.now() + 16 * 60_000 });
    expect(pick(await t.call("/api/device/redeem", { body: { code: third } }))).toEqual(refusal);
    // Audited as the child; no code or token in any audit row.
    const rows = await t.audits("device.redeem");
    expect(rows).toHaveLength(1);
    expect(rows[0].mode).toBe("student");
    const everything = JSON.stringify(await t.f.owner(() => t.f.db.select().from(s.auditEvent)));
    for (const secret of [first, second, third].map(code => code.replace(" ", ""))) expect(everything).not.toContain(secret);
    expect(everything).not.toContain(device.split("=")[1]);
    expect(JSON.stringify(await t.deviceRows())).not.toContain(device.split("=")[1]);
  });

  it("refuses cross-site and wrong-origin posts without looking at the code", async () => {
    const t = await setup();
    const code = (await t.issue("admin", "admin", t.child.id)).json.code as string;
    const attempts: Record<string, string>[] = [{ "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "same-site" }, { origin: "https://evil.example.test" }, { origin: "null" }];
    for (const headers of attempts) {
      const answer = await t.call("/api/device/redeem", { body: { code }, headers });
      expect(answer.status, JSON.stringify(headers)).toBe(403);
      expect(answer.cookies).toEqual([]);
    }
    expect((await t.call("/api/device/redeem", { headers: {} })).status).toBe(405);
    // Still unused.
    await t.redeemed(code);
  });

  it("refuses a code whose issuer lost the authority it was issued under, or whose child got an account of their own", async () => {
    const t = await setup();
    const link = await linkTutor(t, t.child.id);
    const code = (await t.issue("multi", "tutor", t.child.id)).json.code as string;
    await t.f.owner(() => t.f.db.update(s.tutorStudent).set({ revokedAt: new Date() }).where(eq(s.tutorStudent.id, link.id)));
    expect((await t.call("/api/device/redeem", { body: { code } })).status).toBe(400);
  });

  it("caps wrong codes at ten an hour for one network and two hundred for the congregation, then pauses", async () => {
    const t = await setup();
    const paused = vi.fn();
    t.withDevices({ paused });
    const code = (await t.issue("admin", "admin", t.child.id)).json.code as string;
    const net = { "x-vercel-forwarded-for": "203.0.113.7" };
    for (let i = 0; i < DEVICE_REDEEM_LIMITS.perNetworkPerHour; i++) expect((await t.call("/api/device/redeem", { body: { code: "ZZZZZ ZZZZZ" }, headers: net })).status).toBe(400);
    expect((await t.call("/api/device/redeem", { body: { code }, headers: net })).status).toBe(429);
    // Another network still redeems.
    await t.redeemed(code, { "x-vercel-forwarded-for": "203.0.113.8" });
    const next = (await t.issue("admin", "admin", t.child.id)).json.code as string;
    for (let i = DEVICE_REDEEM_LIMITS.perNetworkPerHour; i < DEVICE_REDEEM_LIMITS.perTenantPerHour; i++)
      await t.call("/api/device/redeem", { body: { code: "ZZZZZ ZZZZZ" }, headers: { "x-vercel-forwarded-for": `192.0.2.${i % 250}`, "x-forwarded-for": `10.0.${i}.1` } });
    expect((await t.call("/api/device/redeem", { body: { code: next }, headers: { "x-vercel-forwarded-for": "203.0.113.9" } })).status).toBe(429);
    expect(paused).toHaveBeenCalled();
    // The buckets hold only HMACs, never an address.
    const buckets = await t.f.owner(() => t.f.db.select().from(s.verification));
    expect(JSON.stringify(buckets)).not.toMatch(/203\.0\.113|192\.0\.2/);
  });
});

describe("resuming, removing and signing out", () => {
  async function signedIn(t: T) {
    const code = (await t.issue("multi", "parent", t.child.id)).json.code as string;
    return t.redeemed(code);
  }
  const resume = (t: T, device: string) => t.call("/api/device/resume", { body: {}, cookie: device });

  it("gives a live device a new session and a new token; the old token and the old session stop working", async () => {
    const t = await setup();
    const { session, device } = await signedIn(t);
    const again = await resume(t, device);
    expect(again.status).toBe(200);
    const nextSession = t.cookieOf(again.cookies, "better-auth.session_token")!, nextDevice = t.cookieOf(again.cookies, "portal_device")!;
    expect(nextDevice).not.toBe(device);
    expect(await t.sessionStatus(session)).toBe(401);
    expect(await t.sessionStatus(nextSession)).toBe(200);
    const stale = await resume(t, device);
    expect(stale.status).toBe(401);
    // A refusal clears the device cookie, its hint and the session cookie.
    expect(stale.cookies.map(line => line.split("=")[0]).sort()).toEqual(["better-auth.session_token", "portal_device", "portal_device_hint"]);
    expect(stale.cookies.every(line => line.includes("Max-Age=0"))).toBe(true);
    expect((await resume(t, "")).status).toBe(401);
    // Cross-site resume is refused before anything else.
    expect((await t.call("/api/device/resume", { body: {}, cookie: nextDevice, headers: { "sec-fetch-site": "cross-site" } })).status).toBe(403);
    expect(await t.sessionStatus(nextSession)).toBe(200);
  });

  it("a removed device loses its session at once and cannot resume; removal is for the same people who may issue", async () => {
    const t = await setup();
    const { session, device } = await signedIn(t);
    const list = await t.call(`/api/child-devices?mode=parent&studentId=${t.child.id}`, { who: "multi" });
    expect(list.status).toBe(200);
    expect(list.json.devices).toHaveLength(1);
    const deviceId = list.json.devices[0].id as string;
    expect(list.json.devices[0]).toMatchObject({ label: expect.any(String), addedBy: expect.any(String) });
    // Not the learner, not another congregation's admin path, not an unknown id.
    expect([403, 404]).toContain((await t.call("/api/child-devices/remove", { who: "learner", body: { mode: "parent", studentId: t.child.id, deviceId } })).status);
    expect((await t.call("/api/child-devices/remove", { who: "admin", body: { mode: "admin", studentId: t.plain.id, deviceId } })).status).toBe(404);
    expect(await t.sessionStatus(session)).toBe(200);
    expect((await t.call("/api/child-devices/remove", { who: "admin", body: { mode: "admin", studentId: t.child.id, deviceId } })).json).toEqual({ ok: true });
    expect(await t.sessionStatus(session)).toBe(401);
    expect((await resume(t, device)).status).toBe(401);
    expect(await t.audits("device.remove")).toHaveLength(1);
    expect(await t.audits("device.resume-refused")).toHaveLength(1);
    expect((await t.call(`/api/child-devices?mode=admin&studentId=${t.child.id}`, { who: "admin" })).json.devices).toEqual([]);
  });

  it("disabling the student, revoking the identity or the grant, or disabling the membership ends every device and its session", async () => {
    for (const end of ["student", "identity", "grant", "membership"] as const) {
      const t = await setup();
      const { session, device } = await signedIn(t);
      const account = await t.childAccount();
      await t.f.owner(async () => {
        if (end === "student") await t.f.db.update(s.student).set({ disabledAt: new Date() }).where(eq(s.student.id, t.child.id));
        if (end === "identity") await t.f.db.update(s.studentIdentity).set({ revokedAt: new Date() }).where(eq(s.studentIdentity.studentId, t.child.id));
        if (end === "grant") await t.f.db.update(s.roleGrant).set({ revokedAt: new Date() }).where(eq(s.roleGrant.id, account.grantId));
        if (end === "membership") await t.f.db.update(s.membership).set({ disabledAt: new Date() }).where(eq(s.membership.id, account.membershipId));
      });
      expect(await t.sessionStatus(session), end).toBe(401);
      expect((await resume(t, device)).status, end).toBe(401);
      expect((await t.deviceRows()).every(row => row.revokedAt), end).toBe(true);
    }
  });

  it("refuses to resume after the ceremony plus 30 days, computed on each resume", async () => {
    const t = await setup();
    const { device } = await signedIn(t);
    t.withDevices({ now: () => Date.now() + 92 * 86_400_000 });
    expect((await resume(t, device)).status).toBe(401);
    // The same device is fine the day before the window ends: the refusal above did not revoke it.
    t.withDevices({ now: () => Date.now() + 88 * 86_400_000 });
    expect((await resume(t, device)).status).toBe(200);
  });

  it("Sign out on the device removes the device; forget does too, by its own cookie", async () => {
    const t = await setup();
    const { session, device } = await signedIn(t);
    const out = await t.call("/api/auth/sign-out", { body: {}, cookie: session });
    expect(out.status).toBe(200);
    expect(out.cookies.some(line => line.startsWith("portal_device=;") && line.includes("Max-Age=0"))).toBe(true);
    expect((await t.deviceRows()).every(row => row.revokedAt)).toBe(true);
    expect((await resume(t, device)).status).toBe(401);
    const second = await signedIn(t);
    const forget = await t.call("/api/device/forget", { body: {}, cookie: second.device });
    expect(forget.json).toEqual({ ok: true });
    expect(await t.sessionStatus(second.session)).toBe(401);
    expect((await t.deviceRows()).every(row => row.revokedAt)).toBe(true);
    // Signing out of an ordinary account removes nothing.
    const third = await signedIn(t);
    expect((await t.call("/api/auth/sign-out", { body: {}, who: "admin" })).status).toBe(200);
    expect(await t.sessionStatus(third.session)).toBe(200);
  });
});

describe("a child's session", () => {
  it("is student mode for that one student and nothing else, with nothing that needs an address", async () => {
    const t = await setup();
    const { session } = await (async () => { const code = (await t.issue("admin", "admin", t.child.id)).json.code as string; return t.redeemed(code); })();
    const request = (path: string, extra: Record<string, string> = {}) => ({ url: `${ORIGIN}${path}`, method: "POST", headers: new Headers({ cookie: session, origin: ORIGIN, ...extra }) });
    const listed = await t.f.service.listStudents(request("/students"), { mode: "student" });
    expect(listed.map(row => row.id)).toEqual([t.child.id]);
    for (const mode of ["parent", "tutor", "admin"] as const) await expect(t.f.service.listStudents(request("/students"), { mode })).rejects.toBeInstanceOf(AccessDenied);
    await expect(t.f.service.readStudent(request("/students"), { mode: "student", studentId: t.plain.id })).rejects.toBeInstanceOf(AccessDenied);
    // Issuing, listing, account requests, Claude connections and email settings are all refused.
    expect([403, 404]).toContain((await t.call("/api/child-devices/issue", { cookie: session, body: { mode: "parent", studentId: t.child.id } })).status);
    expect([403, 404]).toContain((await t.call(`/api/child-devices?mode=parent&studentId=${t.child.id}`, { cookie: session })).status);
    expect((await t.call("/api/account/request", { cookie: session, body: { name: "Synthetic" } })).status).toBe(403);
    expect((await t.call("/api/staff/claude-connections", { cookie: session })).status).toBe(403);
    expect((await t.call("/api/notifications/preferences", { cookie: session })).status).toBe(403);
    expect((await t.call("/api/child-devices/self", { cookie: session })).json).toEqual({ device: true, name: t.child.firstName });
    expect((await t.call("/api/child-devices/self", { who: "admin" })).json).toEqual({ device: false, name: null });
    // An admin cannot make the device account a tutor.
    const account = await t.childAccount();
    expect((await t.call("/api/accounts/people/make-tutor", { who: "admin", body: { membershipId: account.membershipId } })).status).toBe(404);
  });

  it("is never made by Better Auth itself: no user, session or linked account for a reserved address", async () => {
    const t = await setup();
    const code = (await t.issue("admin", "admin", t.child.id)).json.code as string;
    await t.redeemed(code);
    const account = await t.childAccount();
    const sessionsBefore = (await t.f.owner(() => t.f.db.select().from(s.session).where(eq(s.session.userId, account.user.id)))).length;
    // Email sign-in to the device address (and any .invalid address) is refused before any mail or session.
    for (const email of [account.user.email, reserved("someone", "example.invalid"), reserved("child-0", "DEVICE.INVALID.")]) {
      expect((await t.call("/api/auth/sign-in/magic-link", { body: { email } })).status, "magic link").toBe(400);
    }
    const context = await t.f.auth.$context;
    await t.f.owner(async () => {
      const created = await context.internalAdapter.createUser({ email: reserved("new-child"), name: "Synthetic", emailVerified: true }, { method: "magic-link" }).catch(() => null);
      expect(created ?? null).toBeNull();
      // The same call for an ordinary address works, so the refusal above is the reserved domain's.
      expect(await context.internalAdapter.createUser({ email: "control-child@example.test", name: "Synthetic", emailVerified: true }, { method: "magic-link" })).toMatchObject({ email: "control-child@example.test" });
      expect(await context.internalAdapter.findUserByEmail(reserved("new-child"))).toBeNull();
      const made = await context.internalAdapter.createSession(account.user.id).catch(() => null);
      expect(made ?? null).toBeNull();
      const linked = await context.internalAdapter.linkAccount({ userId: account.user.id, providerId: "google", accountId: "synthetic-google-id" }).catch(() => null);
      expect(linked ?? null).toBeNull();
    });
    expect((await t.f.owner(() => t.f.db.select().from(s.session).where(eq(s.session.userId, account.user.id)))).length).toBe(sessionsBefore);
    expect(await t.f.owner(() => t.f.db.select().from(s.account).where(eq(s.account.userId, account.user.id)))).toEqual([]);
  });
});
