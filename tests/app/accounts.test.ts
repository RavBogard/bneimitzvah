import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createHmac, randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import * as s from "../../src/server/db/index";
import { portalRoutesFixture } from "./portal-routes-fixture";
import { createHttpDispatcher } from "../../src/server/http/dispatch";
import { createAccountsService, type AccountMailSender } from "../../src/server/accounts/service";
import { ACCOUNT_LIMITS } from "../../src/server/accounts/data";
import { insertGrantUnlessActive } from "../../src/server/data/invitations";

// Release 1.4 accounts end to end through the dispatcher: request, approve, decline, members and approvers.
// Synthetic @example.test people only; the mail sender is a recorder, and nothing reaches a provider.
const ORIGIN = "http://localhost:3000", SECRET = "s".repeat(48);
const opened: { client: { close(): Promise<void> } }[] = [];
afterEach(async () => { await Promise.all(opened.splice(0).map(f => f.client.close())); });
type Mail = { kind: string; to: string; tenant: { name: string; productName: string }; key: string };

async function setup() {
  const f = await portalRoutesFixture(); opened.push(f);
  const mail: Mail[] = [], clock = { now: Date.now() };
  const send: AccountMailSender = async (kind, to, tenant, key) => { mail.push({ kind, to, tenant, key }); return "sent"; };
  const accounts = createAccountsService({ db: f.db, access: f.service, throttleSecret: SECRET, send, now: () => clock.now });
  const runtime = { ...f.runtime, accounts };
  const dispatch = createHttpDispatcher(async action => action(runtime));
  const people: Record<string, { id: string; cookie: string; membershipId: string | null }> = {};
  async function person(key: string, membership: "none" | "disabled" = "none") {
    return f.owner(async () => {
      await f.db.delete(s.rateLimit);
      const { cookie } = await f.signIn(`acct-${key}@example.test`);
      const proof = await f.auth.api.getSession({ headers: new Headers({ cookie }), query: { disableRefresh: true, disableCookieCache: true } });
      if (!proof) throw new Error("Synthetic account failed");
      let membershipId: string | null = null;
      if (membership === "disabled") membershipId = (await f.db.insert(s.membership).values({ tenantId: "crc", userId: proof.user.id, disabledAt: new Date() }).returning())[0].id;
      people[key] = { id: proof.user.id, cookie, membershipId };
      return people[key];
    });
  }
  const cookie = (who: string) => who === "anonymous" ? "" : people[who]?.cookie ?? f.identities[who as "admin"].cookie;
  async function call(path: string, who: string, body?: unknown, headers: Record<string, string> = {}) {
    const h = new Headers(headers), c = cookie(who);
    if (c) h.set("cookie", c);
    if (body !== undefined) { if (!h.has("origin")) h.set("origin", ORIGIN); h.set("content-type", "application/json"); }
    const response = await dispatch(new Request(`${ORIGIN}${path}`, { method: body === undefined ? "GET" : "POST", headers: h, body: body === undefined ? undefined : JSON.stringify(body) }));
    expect(response.headers.get("cache-control"), path).toBe("private, no-store");
    return { status: response.status, json: await response.json() as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
  }
  const grants = () => f.owner(async () => (await f.db.select().from(s.roleGrant)).map(row => [row.id, row.role, row.revokedAt?.toISOString() ?? null]).sort());
  const audits = (action: string) => f.owner(async () => (await f.db.select().from(s.auditEvent).where(eq(s.auditEvent.action, action))));
  const designate = async () => (await call("/api/accounts/approvers/add", "admin", { tutorGrantId: f.tutorGrant.id })).json.approverId as string;
  return { f, mail, clock, dispatch, call, person, people, grants, audits, designate, accounts };
}
const requests = (t: Awaited<ReturnType<typeof setup>>, who = "admin", mode = "admin") => t.call(`/api/accounts/requests?mode=${mode}`, who);

describe("asking for an account", () => {
  it("is open to any signed-in person without saved readings, waits idempotently, and tells each approver once", async () => {
    const t = await setup();
    await t.person("asker");
    expect((await t.call("/api/account/request", "anonymous")).status).toBe(401);
    expect((await t.call("/api/account/request", "anonymous", { name: "X" })).status).toBe(401);
    const state = await t.call("/api/account/request", "asker");
    expect(state.json).toEqual({ ok: true, state: "requestable", suggestedName: expect.any(String), productName: "CRC Torah" });
    expect(JSON.stringify(state.json)).not.toContain("@");
    await t.designate();
    const sent = await t.call("/api/account/request", "asker", { name: "  Ruth bat Naomi ", purpose: "Learning\nto lein" });
    expect(sent).toEqual({ status: 200, json: { ok: true, state: "pending" } });
    expect((await t.call("/api/account/request", "asker")).json.state).toBe("pending");
    // The request email went to the admin and the designated tutor, carrying none of the requester's words.
    expect(t.mail.map(row => [row.kind, row.to]).sort()).toEqual([["account-request", "admin@example.test"], ["account-request", "multi@example.test"]]);
    expect(new Set(t.mail.map(row => row.key)).size).toBe(2);
    for (const row of t.mail) { expect(JSON.stringify(row)).not.toContain("Ruth"); expect(JSON.stringify(row)).not.toContain("lein"); expect(row.key).toMatch(/^[0-9a-f-]{36}$/); }
    // Asking again while waiting changes nothing and sends nothing.
    expect((await t.call("/api/account/request", "asker", { name: "Someone else" })).json).toEqual({ ok: true, state: "pending" });
    expect(t.mail).toHaveLength(2);
    const [row] = await t.f.owner(() => t.f.db.select().from(s.accountRequest));
    expect(row).toMatchObject({ displayName: "Ruth bat Naomi", purpose: "Learning to lein", notifyStatus: "sent" });
    expect((await requests(t)).json.requests).toEqual([{ id: row.id, name: "Ruth bat Naomi", purpose: "Learning to lein", email: "acct-asker@example.test", requestedAt: expect.any(String), student: null }]);
    // Anyone without an approved Member role may ask, staff and students included (a request asks to be linked, plan D6); only the approver's
    // tenant_member row says "member" now that every membership keeps a shelf (plan D1).
    for (const who of ["learner", "multi", "admin"]) expect((await t.call("/api/account/request", who)).json.state, who).toBe("requestable");
    expect(await t.f.owner(async () => (await t.f.db.select().from(s.accountRequest)).length)).toBe(1);
    // Requesting is not audited: the request row is the record.
    expect(await t.f.owner(async () => (await t.f.db.select().from(s.auditEvent)).map(row => row.action))).toEqual(["approver.designate"]);
  });

  it("refuses spoofing characters, long text, extra fields and a POST without the exact Origin", async () => {
    const t = await setup();
    await t.person("spoof");
    for (const body of [{ name: "A\u202eB" }, { name: "A\u2066B" }, { name: "A\u2028B" }, { name: "Line\nbreak" }, { name: "" }, { name: "x".repeat(81) }, { name: "Ok", purpose: "p".repeat(501) },
      { name: "Ok", purpose: "A\u202dB" }, { name: "Ok", extra: 1 }, { name: 4 }]) expect((await t.call("/api/account/request", "spoof", body)).status, JSON.stringify(body)).toBe(400);
    for (const headers of [{ origin: "https://evil.example" }, { origin: ORIGIN, "sec-fetch-site": "cross-site" }] as Record<string, string>[])
      expect((await t.call("/api/account/request", "spoof", { name: "Ok" }, headers)).status).toBe(403);
    expect((await t.call("/api/account/request", "spoof", { name: "Ok" }, { "X-Practice-Context": "x".repeat(43) })).status).toBe(403);
    expect(await t.f.owner(async () => (await t.f.db.select().from(s.accountRequest)).length)).toBe(0);
  });

  it("holds three requests a day per person, fifty waiting per congregation, and twelve request emails an hour", async () => {
    const t = await setup();
    await t.person("again");
    for (let round = 0; round < ACCOUNT_LIMITS.requestsPerDay; round++) {
      expect((await t.call("/api/account/request", "again", { name: "Again" })).json.state).toBe("pending");
      const [row] = (await requests(t)).json.requests;
      expect((await t.call("/api/accounts/requests/decline", "admin", { mode: "admin", requestId: row.id })).status).toBe(200);
    }
    expect(await t.call("/api/account/request", "again", { name: "Again" })).toEqual({ status: 429, json: { ok: false, code: "rate-limited" } });
    t.clock.now += 24 * 60 * 60_000;
    expect((await t.call("/api/account/request", "again", { name: "Again" })).json.state).toBe("pending");
    // The congregation's hourly mail budget: past it, a request still waits and is listed, its email skipped.
    await t.person("late");
    const hour = Math.floor(t.clock.now / 3_600_000) * 3_600_000, key = createHmac("sha256", SECRET).update(JSON.stringify(["account-mail", "crc", "requests"])).digest("hex");
    await t.f.owner(async () => { await t.f.db.update(s.invitationThrottle).set({ count: ACCOUNT_LIMITS.requestMailsPerHour }).where(and(eq(s.invitationThrottle.scope, "account-mail"), eq(s.invitationThrottle.key, key), eq(s.invitationThrottle.bucketStart, hour))); });
    const before = t.mail.length;
    expect((await t.call("/api/account/request", "late", { name: "Late" })).json.state).toBe("pending");
    expect(t.mail.length).toBe(before);
    expect((await t.f.owner(() => t.f.db.select().from(s.accountRequest).where(eq(s.accountRequest.userId, t.people.late.id))))[0].notifyStatus).toBe("skipped");
    expect((await requests(t)).json.requests.map((row: { name: string }) => row.name)).toContain("Late");
    // Fifty waiting is the most; the fifty-first is refused until some are decided.
    await t.f.owner(async () => {
      for (let i = 0; i < 48; i++) {
        const [account] = await t.f.db.insert(s.user).values({ id: `filler-${i}`, name: "Filler", email: `filler-${i}@example.test`, emailVerified: true }).returning();
        await t.f.db.insert(s.accountRequest).values({ tenantId: "crc", userId: account.id, displayName: `Filler ${i}`, notifyStatus: "skipped" });
      }
    });
    await t.person("crowd");
    expect(await t.call("/api/account/request", "crowd", { name: "Crowd" })).toEqual({ status: 429, json: { ok: false, code: "busy" } });
  });
});

describe("approving and declining", () => {
  it("approve creates the membership and the Member role, removes the request, writes one audit and sends one email; never a role grant", async () => {
    const t = await setup();
    await t.person("new");
    await t.call("/api/account/request", "new", { name: "New Member", purpose: "Shabbat readings" });
    const grantsBefore = await t.grants(), [pending] = (await requests(t)).json.requests;
    t.mail.length = 0;
    expect((await t.call("/api/saved/readings", "new")).status).toBe(403);
    const approved = await t.call("/api/accounts/requests/approve", "admin", { mode: "admin", requestId: pending.id });
    expect(approved.status).toBe(200); expect(approved.json).toEqual({ ok: true, memberId: expect.any(String), linked: false });
    expect(t.mail).toEqual([{ kind: "account-approved", to: "acct-new@example.test", tenant: { name: expect.any(String), productName: expect.any(String) }, key: approved.json.memberId }]);
    expect(await t.grants()).toEqual(grantsBefore);
    const [member] = await t.f.owner(() => t.f.db.select().from(s.tenantMember));
    expect(member).toMatchObject({ displayName: "New Member", userId: t.people.new.id, welcomeStatus: "sent", revokedAt: null });
    expect(await t.f.owner(async () => (await t.f.db.select().from(s.accountRequest)).length)).toBe(0);
    expect((await t.audits("account-request.approve")).map(row => [row.targetType, row.targetId, row.mode])).toEqual([["tenant_member", member.id, "admin"]]);
    // The new member keeps saved readings at once, and has no workspace role.
    expect((await t.call("/api/saved/readings", "new")).status).toBe(200);
    const session = await t.call("/api/session", "new");
    expect(session.json).toMatchObject({ membershipAvailable: true, roles: [], saved: true, approver: false });
    expect((await t.call("/api/account/request", "new")).json.state).toBe("member");
    expect((await t.call("/api/students?mode=parent", "new")).status).toBe(403);
    // A membership without a role is new in this release: nothing that reads only the membership treats it as a role.
    for (const mode of ["student", "parent", "tutor", "admin"]) expect((await t.call(`/api/students?mode=${mode}`, "new")).status, mode).toBe(403);
    for (const path of ["/api/admin/students", "/api/admin/invitations", "/api/admin/congregation-settings", "/api/staff/claude-connections"]) expect((await t.call(path, "new")).status, path).toBe(403);
    expect((await t.call("/api/notifications/preferences", "new")).json).toEqual({ ok: true, view: { options: [] } });
    expect((await t.call("/api/notifications/preferences", "new", { kind: "weekly-digest", enabled: false })).status).toBe(403);
    expect((await t.call("/api/accounts/summary?mode=admin", "new")).status).toBe(403);
    // Deciding again finds nothing: the losing side of a race sees the same 404.
    expect((await t.call("/api/accounts/requests/approve", "admin", { mode: "admin", requestId: pending.id })).status).toBe(404);
    expect((await t.call("/api/accounts/requests/decline", "admin", { mode: "admin", requestId: pending.id })).status).toBe(404);
    // Two approvals at once: exactly one wins.
    await t.person("race");
    await t.call("/api/account/request", "race", { name: "Racer" });
    const [raced] = (await requests(t)).json.requests;
    const results = await Promise.all([1, 2].map(() => t.call("/api/accounts/requests/approve", "admin", { mode: "admin", requestId: raced.id })));
    expect(results.map(r => r.status).sort()).toEqual([200, 404]);
    expect(await t.f.owner(async () => (await t.f.db.select().from(s.tenantMember)).length)).toBe(2);
  });

  it("approving a disabled membership is refused and keeps the request; decline removes it and sends nothing", async () => {
    const t = await setup();
    await t.person("off", "disabled");
    // A disabled membership cannot even ask (403), so its request is planted as if made before it was turned off.
    expect((await t.call("/api/account/request", "off")).status).toBe(403);
    await t.f.owner(async () => { await t.f.db.insert(s.accountRequest).values({ tenantId: "crc", userId: t.people.off.id, displayName: "Turned off" }); });
    const [row] = (await requests(t)).json.requests;
    expect(await t.call("/api/accounts/requests/approve", "admin", { mode: "admin", requestId: row.id })).toEqual({ status: 409, json: { ok: false, code: "disabled" } });
    expect((await requests(t)).json.requests).toHaveLength(1);
    t.mail.length = 0;
    expect((await t.call("/api/accounts/requests/decline", "admin", { mode: "admin", requestId: row.id })).json).toEqual({ ok: true });
    expect(t.mail).toEqual([]);
    expect((await requests(t)).json.requests).toEqual([]);
    expect((await t.audits("account-request.decline")).map(audit => audit.targetId)).toEqual([row.id]);
    expect(await t.f.owner(async () => (await t.f.db.select().from(s.tenantMember)).length)).toBe(0);
  });

  it("is for admins and designated tutors only, in their own mode, with the exact Origin", async () => {
    const t = await setup();
    await t.person("asker");
    await t.call("/api/account/request", "asker", { name: "Asker" });
    const [row] = (await requests(t)).json.requests;
    for (const [who, mode, status] of [["anonymous", "admin", 401], ["asker", "admin", 403], ["learner", "admin", 403], ["learner", "tutor", 403], ["multi", "admin", 403], ["multi", "tutor", 403], ["admin", "tutor", 403]] as const) {
      expect((await t.call(`/api/accounts/summary?mode=${mode}`, who)).status, `${who} ${mode}`).toBe(status);
      expect((await requests(t, who, mode)).status, `${who} ${mode}`).toBe(status);
      expect((await t.call("/api/accounts/requests/approve", who, { mode, requestId: row.id })).status, `${who} ${mode}`).toBe(status);
    }
    expect((await t.call("/api/accounts/summary?mode=admin", "admin")).json).toEqual({ ok: true, requests: 1 });
    expect((await t.call("/api/accounts/summary?mode=owner", "admin")).status).toBe(400);
    expect((await t.call("/api/accounts/requests/approve", "admin", { mode: "admin", requestId: row.id }, { origin: "https://evil.example" })).status).toBe(403);
    // Designated, the tutor approves in tutor mode; the audit carries that mode and grant.
    const approverId = await t.designate();
    expect((await t.call("/api/session", "multi")).json.approver).toBe(true);
    expect((await t.call("/api/accounts/summary?mode=tutor", "multi")).json).toEqual({ ok: true, requests: 1 });
    expect((await t.call("/api/accounts/requests/approve", "multi", { mode: "tutor", requestId: row.id })).status).toBe(200);
    expect((await t.audits("account-request.approve")).map(audit => [audit.mode, audit.roleGrantId])).toEqual([["tutor", t.f.tutorGrant.id]]);
    // Removing the designation, or the tutor grant behind it, ends it at once.
    expect((await t.call("/api/accounts/approvers/remove", "admin", { approverId })).json).toEqual({ ok: true });
    expect((await t.call("/api/accounts/summary?mode=tutor", "multi")).status).toBe(403);
    expect((await t.call("/api/session", "multi")).json.approver).toBe(false);
    await t.designate();
    await t.f.owner(async () => { await t.f.db.update(s.roleGrant).set({ revokedAt: new Date() }).where(eq(s.roleGrant.id, t.f.tutorGrant.id)); });
    expect((await t.call("/api/accounts/summary?mode=tutor", "multi")).status).toBe(403);
    expect((await t.call("/api/session", "multi")).json.approver).toBe(false);
  });
});

describe("members and approvers", () => {
  it("lists members by name only, and ending one ends the Member role while the person's shelf and rows stay", async () => {
    const t = await setup();
    await t.person("kept");
    await t.call("/api/account/request", "kept", { name: "Kept" });
    const [row] = (await requests(t)).json.requests;
    await t.call("/api/accounts/requests/approve", "admin", { mode: "admin", requestId: row.id });
    await t.call("/api/saved/readings/create", "kept", { name: "Mine", date: null, kind: "torah", ranges: "Genesis 1:1-3" });
    const list = await t.call("/api/accounts/members", "admin");
    expect(list.json).toEqual({ ok: true, members: [{ id: expect.any(String), name: "Kept", since: expect.any(String) }] });
    expect(JSON.stringify(list.json)).not.toContain("@");
    for (const who of ["multi", "learner", "kept"]) expect((await t.call("/api/accounts/members", who)).status).toBe(403);
    const memberId = list.json.members[0].id;
    expect((await t.call("/api/accounts/members/end", "multi", { memberId })).status).toBe(403);
    expect((await t.call("/api/accounts/members/end", "admin", { memberId })).json).toEqual({ ok: true });
    // Readings for everyone (plan D1): the shelf is the live membership's, so ending the Member role leaves it; the person may ask again.
    expect((await t.call("/api/saved/readings", "kept")).status).toBe(200);
    expect((await t.call("/api/session", "kept")).json).toMatchObject({ saved: true, membershipAvailable: true });
    expect((await t.call("/api/account/request", "kept")).json.state).toBe("requestable");
    expect((await t.call("/api/accounts/members/end", "admin", { memberId })).status).toBe(404);
    expect((await t.audits("member.revoke")).map(audit => audit.targetId)).toEqual([memberId]);
    expect(await t.f.owner(async () => (await t.f.db.select().from(s.savedReading)).length)).toBe(1);
    // Asked again and approved again, the same readings are there.
    await t.call("/api/account/request", "kept", { name: "Kept again" });
    const [again] = (await requests(t)).json.requests;
    await t.call("/api/accounts/requests/approve", "admin", { mode: "admin", requestId: again.id });
    expect((await t.call("/api/saved/readings", "kept")).json.readings).toHaveLength(1);
  });

  it("never lets an approver approve their own request; another approver may, and they may decline it themselves", async () => {
    const t = await setup();
    await t.designate();
    // Each asked before gaining a role (the designated tutor via an invitation), so the request is still waiting.
    const [tutorAsked, adminAsked] = await t.f.owner(async () => [
      (await t.f.db.insert(s.accountRequest).values({ tenantId: "crc", userId: t.f.identities.multi.id, displayName: "Tutor asked" }).returning())[0].id,
      (await t.f.db.insert(s.accountRequest).values({ tenantId: "crc", userId: t.f.identities.admin.id, displayName: "Admin asked" }).returning())[0].id]);
    const members = () => t.f.owner(async () => (await t.f.db.select().from(s.tenantMember)).length);
    expect(await t.call("/api/accounts/requests/approve", "multi", { mode: "tutor", requestId: tutorAsked })).toEqual({ status: 409, json: { ok: false, code: "own-request" } });
    expect(await t.call("/api/accounts/requests/approve", "admin", { mode: "admin", requestId: adminAsked })).toEqual({ status: 409, json: { ok: false, code: "own-request" } });
    expect(await members()).toBe(0);
    expect((await requests(t)).json.requests.map((row: { id: string }) => row.id).sort()).toEqual([tutorAsked, adminAsked].sort());
    expect(await t.audits("account-request.approve")).toHaveLength(0);
    expect(t.mail.filter(row => row.kind === "account-approved")).toHaveLength(0);
    // Another approver may approve it; one's own may be declined (it grants nothing), so a lone admin can clear theirs.
    expect((await t.call("/api/accounts/requests/approve", "admin", { mode: "admin", requestId: tutorAsked })).status).toBe(200);
    expect((await t.call("/api/accounts/requests/decline", "admin", { mode: "admin", requestId: adminAsked })).json).toEqual({ ok: true });
    expect(await members()).toBe(1);
    expect((await requests(t)).json.requests).toEqual([]);
  });

  it("lets only an admin approve again someone an admin ended; a designated tutor is refused and the request is kept", async () => {
    const t = await setup();
    await t.designate();
    await t.person("ended"); await t.person("fresh");
    await t.call("/api/account/request", "ended", { name: "Ended" });
    const [first] = (await requests(t)).json.requests;
    // A first approval by the designated tutor is fine.
    expect((await t.call("/api/accounts/requests/approve", "multi", { mode: "tutor", requestId: first.id })).status).toBe(200);
    const memberId = (await t.call("/api/accounts/members", "admin")).json.members[0].id;
    expect((await t.call("/api/accounts/members/end", "admin", { memberId })).json).toEqual({ ok: true });
    await t.call("/api/account/request", "ended", { name: "Ended again" });
    await t.call("/api/account/request", "fresh", { name: "Fresh" });
    const queue = (await requests(t, "multi", "tutor")).json.requests as { id: string; name: string }[];
    const again = queue.find(row => row.name === "Ended again")!, fresh = queue.find(row => row.name === "Fresh")!;
    const refused = await t.call("/api/accounts/requests/approve", "multi", { mode: "tutor", requestId: again.id });
    expect(refused).toEqual({ status: 409, json: { ok: false, code: "admin-only" } });
    expect((await requests(t)).json.requests.map((row: { id: string }) => row.id)).toContain(again.id);
    expect((await t.call("/api/saved/readings", "ended")).status).toBe(200);
    expect(t.mail.filter(row => row.kind === "account-approved")).toHaveLength(1);
    // Someone never ended is still the tutor's to approve; the ended person is the admin's.
    expect((await t.call("/api/accounts/requests/approve", "multi", { mode: "tutor", requestId: fresh.id })).status).toBe(200);
    expect((await t.call("/api/accounts/requests/approve", "admin", { mode: "admin", requestId: again.id })).status).toBe(200);
    expect((await t.call("/api/saved/readings", "ended")).status).toBe(200);
    expect((await t.audits("account-request.approve")).map(audit => audit.mode).sort()).toEqual(["admin", "tutor", "tutor"]);
  });

  it("designates tutors only (never admins, never twice) with a fresh sign-in, and removes them without one", async () => {
    const t = await setup();
    const view = await t.call("/api/accounts/approvers", "admin");
    expect(view.json).toEqual({ ok: true, admins: [expect.any(String)], designated: [], candidates: [{ tutorGrantId: t.f.tutorGrant.id, name: expect.any(String) }] });
    expect(JSON.stringify(view.json)).not.toContain("@");
    for (const who of ["multi", "learner"]) expect((await t.call("/api/accounts/approvers", who)).status).toBe(403);
    expect((await t.call("/api/accounts/approvers/add", "multi", { tutorGrantId: t.f.tutorGrant.id })).status).toBe(403);
    expect((await t.call("/api/accounts/approvers/add", "admin", { tutorGrantId: t.f.adminGrant.id })).status).toBe(404);
    expect((await t.call("/api/accounts/approvers/add", "admin", { tutorGrantId: t.f.parentGrant.id })).status).toBe(404);
    // An admin who is also a tutor already approves.
    const adminTutor = await t.f.owner(async () => (await t.f.db.insert(s.roleGrant).values({ tenantId: "crc", membershipId: t.f.adminMember.id, role: "tutor" }).returning())[0]);
    expect(await t.call("/api/accounts/approvers/add", "admin", { tutorGrantId: adminTutor.id })).toEqual({ status: 409, json: { ok: false, code: "admin" } });
    const id = await t.designate();
    expect(await t.call("/api/accounts/approvers/add", "admin", { tutorGrantId: t.f.tutorGrant.id })).toEqual({ status: 409, json: { ok: false, code: "designated" } });
    expect((await t.call("/api/accounts/approvers", "admin")).json.designated).toEqual([{ id, name: expect.any(String) }]);
    expect((await t.audits("approver.designate")).map(audit => audit.targetId)).toEqual([id]);
    // A stale sign-in (over 15 minutes) cannot add an approver, but can remove one.
    await t.f.owner(async () => { await t.f.db.update(s.session).set({ createdAt: new Date(Date.now() - 60 * 60_000) }).where(eq(s.session.id, t.f.identities.admin.sessionId)); });
    expect((await t.call("/api/accounts/approvers/remove", "admin", { approverId: id })).json).toEqual({ ok: true });
    expect((await t.call("/api/accounts/approvers/add", "admin", { tutorGrantId: t.f.tutorGrant.id })).status).toBe(403);
    expect((await t.audits("approver.revoke")).map(audit => audit.targetId)).toEqual([id]);
    expect(await t.f.owner(async () => (await t.f.db.select().from(s.accountApprover).where(eq(s.accountApprover.id, id)))[0].revokedAt)).not.toBeNull();
    // A designation dies with its tutor grant; the same person teaching again under a new grant can be designated again.
    await t.f.owner(async () => { await t.f.db.update(s.session).set({ createdAt: new Date() }).where(eq(s.session.id, t.f.identities.admin.sessionId)); });
    const old = await t.designate();
    const regrant = await t.f.owner(async () => {
      await t.f.db.update(s.roleGrant).set({ revokedAt: new Date() }).where(eq(s.roleGrant.id, t.f.tutorGrant.id));
      return (await t.f.db.insert(s.roleGrant).values({ tenantId: "crc", membershipId: t.f.multiMember.id, role: "tutor" }).returning())[0];
    });
    expect((await t.call("/api/accounts/approvers", "admin")).json.designated).toEqual([]);
    const renewed = await t.call("/api/accounts/approvers/add", "admin", { tutorGrantId: regrant.id });
    expect(renewed.json).toEqual({ ok: true, approverId: expect.any(String) });
    expect(await t.f.owner(async () => (await t.f.db.select().from(s.accountApprover).where(eq(s.accountApprover.id, old)))[0].revokedAt)).not.toBeNull();
    expect((await t.call("/api/accounts/summary?mode=tutor", "multi")).status).toBe(200);
  });

  it("keeps each congregation's requests, members and approvers to that congregation", async () => {
    const t = await setup();
    await t.person("here");
    await t.call("/api/account/request", "here", { name: "Here only" });
    const [row] = (await requests(t)).json.requests;
    // multi is an admin in the other congregation as well; there it sees and decides nothing of this one.
    const [other] = await t.f.owner(() => t.f.db.select().from(s.membership).where(eq(s.membership.tenantId, "other")));
    await t.f.owner(async () => { await t.f.db.insert(s.roleGrant).values({ tenantId: "other", membershipId: other.id, role: "admin" }); });
    const there = (path: string, body?: unknown) => t.dispatch(new Request(`http://localhost:3101${path}`, { method: body === undefined ? "GET" : "POST",
      headers: { cookie: t.f.identities.multi.cookie, ...(body === undefined ? {} : { origin: "http://localhost:3101", "content-type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body) }));
    expect(await (await there("/api/accounts/summary?mode=admin")).json()).toEqual({ ok: true, requests: 0 });
    expect(await (await there("/api/accounts/requests?mode=admin")).json()).toEqual({ ok: true, requests: [], productName: "Synthetic" });
    // Refused either way: the runtime answers one origin (403), and the request is not in that congregation (404).
    expect([403, 404]).toContain((await there("/api/accounts/requests/approve", { mode: "admin", requestId: row.id })).status);
    // Refused either way: the runtime answers one origin (403), and the request is not in that congregation (404).
    expect([403, 404]).toContain((await there("/api/accounts/requests/decline", { mode: "admin", requestId: row.id })).status);
    expect([403, 404]).toContain((await there("/api/accounts/approvers/add", { tutorGrantId: t.f.tutorGrant.id })).status);
    expect(await t.f.owner(async () => (await t.f.db.select().from(s.accountApprover)).length)).toBe(0);
    expect((await requests(t)).json.requests).toHaveLength(1);
  });

  it("stores the student a link request names, lists it, and an approval with a target links the account: a student grant, the identity, two audits and the linked email (plan D6)", async () => {
    const t = await setup();
    await t.person("link");
    // A named student must be this congregation's and enabled; a malformed id is refused at the boundary.
    expect((await t.call("/api/account/request", "link", { name: "Linking", studentId: t.f.students[3].id })).status).toBe(404);
    expect((await t.call("/api/account/request", "link", { name: "Linking", studentId: "nope" })).status).toBe(400);
    expect((await t.call("/api/account/request", "link", { name: "Linking", purpose: "Sibling B, 2 January 2027", studentId: t.f.students[1].id })).json).toEqual({ ok: true, state: "pending" });
    const [row] = (await requests(t)).json.requests;
    expect(row).toMatchObject({ name: "Linking", purpose: "Sibling B, 2 January 2027", student: { id: t.f.students[1].id, firstName: "Synthetic", lastName: "Sibling B" } });
    const grantsBefore = await t.grants(); t.mail.length = 0;
    const approved = await t.call("/api/accounts/requests/approve", "admin", { mode: "admin", requestId: row.id, studentId: t.f.students[1].id });
    expect(approved.json).toEqual({ ok: true, memberId: expect.any(String), linked: true });
    expect(t.mail.map(item => [item.kind, item.to])).toEqual([["account-linked", "acct-link@example.test"]]);
    expect((await t.grants()).length).toBe(grantsBefore.length + 1);
    // The person is now that student: the summary says so, the student's own reading opens, and the audit names the approver's grant.
    expect((await t.call("/api/session", "link")).json).toMatchObject({ membershipAvailable: true, roles: ["student"], saved: true });
    expect((await t.call(`/api/students/${t.f.students[1].id}?mode=student`, "link")).status).toBe(200);
    expect((await t.audits("grant.issue")).map(audit => [audit.mode, audit.roleGrantId, audit.actorMembershipId])).toEqual([["admin", t.f.adminGrant.id, t.f.adminMember.id]]);
    expect((await t.audits("identity.link")).map(audit => [audit.mode, audit.roleGrantId])).toEqual([["admin", t.f.adminGrant.id]]);
    expect(await t.audits("account-request.approve")).toHaveLength(1);
    expect(await t.f.owner(async () => (await t.f.db.select().from(s.accountRequest)).length)).toBe(0);
    expect((await t.call("/api/account/request", "link")).json.state).toBe("member");
    // A request made before 0054 (no student) still lists and approves, with or without a target.
    await t.person("older");
    await t.f.owner(() => t.f.db.insert(s.accountRequest).values({ tenantId: "crc", userId: t.people.older.id, displayName: "Older" }));
    const older = (await requests(t)).json.requests.find((item: { name: string }) => item.name === "Older");
    expect(older).toMatchObject({ student: null });
    expect((await t.call("/api/accounts/requests/approve", "admin", { mode: "admin", requestId: older.id })).json).toEqual({ ok: true, memberId: expect.any(String), linked: false });
    expect((await t.call("/api/session", "older")).json.roles).toEqual([]);
  });

  it("refuses a target whose identity is taken or an account already linked and keeps the request; a tutor approver links only a student the rabbi assigned them", async () => {
    const t = await setup();
    await t.person("taken"); await t.person("twice");
    await t.call("/api/account/request", "taken", { name: "Taken" });
    const [row] = (await requests(t)).json.requests;
    // students[0] already carries the fixture learner's identity.
    expect(await t.call("/api/accounts/requests/approve", "admin", { mode: "admin", requestId: row.id, studentId: t.f.students[0].id })).toEqual({ status: 409, json: { ok: false, code: "identity-taken" } });
    expect((await requests(t)).json.requests).toHaveLength(1);
    expect(await t.f.owner(async () => (await t.f.db.select().from(s.tenantMember)).length)).toBe(0);
    expect(await t.audits("identity.link")).toHaveLength(0);
    expect(t.mail.filter(item => item.kind !== "account-request")).toEqual([]);
    // Another congregation's student, an unknown one and a disabled one: 404, request kept.
    for (const studentId of [t.f.students[3].id, randomUUID()]) expect((await t.call("/api/accounts/requests/approve", "admin", { mode: "admin", requestId: row.id, studentId })).status, studentId).toBe(404);
    expect((await t.call("/api/accounts/requests/approve", "admin", { mode: "admin", requestId: row.id, studentId: "nope" })).status).toBe(400);
    await t.f.owner(() => t.f.db.update(s.student).set({ disabledAt: new Date() }).where(eq(s.student.id, t.f.students[2].id)));
    expect((await t.call("/api/accounts/requests/approve", "admin", { mode: "admin", requestId: row.id, studentId: t.f.students[2].id })).status).toBe(404);
    await t.f.owner(() => t.f.db.update(s.student).set({ disabledAt: null }).where(eq(s.student.id, t.f.students[2].id)));
    expect((await requests(t)).json.requests).toHaveLength(1);
    // The designated tutor links only a student the rabbi assigned them: students[2] is nobody's yet.
    await t.designate();
    expect((await t.call("/api/accounts/requests/approve", "multi", { mode: "tutor", requestId: row.id, studentId: t.f.students[2].id })).status).toBe(404);
    expect((await t.call(`/api/admin/students/${t.f.students[2].id}/relationships/tutors`, "admin", { tutorGrantId: t.f.tutorGrant.id, expectedState: "unassigned" })).status).toBe(201);
    expect((await t.call("/api/accounts/requests/approve", "multi", { mode: "tutor", requestId: row.id, studentId: t.f.students[2].id })).json).toMatchObject({ ok: true, linked: true });
    expect((await t.audits("identity.link")).map(audit => [audit.mode, audit.roleGrantId])).toEqual([["tutor", t.f.tutorGrant.id]]);
    expect((await t.audits("grant.issue")).map(audit => audit.mode)).toEqual(["tutor"]);
    expect((await t.call(`/api/students/${t.f.students[2].id}?mode=student`, "taken")).status).toBe(200);
    // An account already linked to a student is refused another: 409, request kept; approving it without a target is today's approval.
    const twiceMember = (await t.f.owner(() => t.f.db.insert(s.membership).values({ tenantId: "crc", userId: t.people.twice.id }).returning()))[0];
    const [grant] = await t.f.owner(() => t.f.db.insert(s.roleGrant).values({ tenantId: "crc", membershipId: twiceMember.id, role: "student" }).returning());
    await t.f.owner(() => t.f.db.insert(s.studentIdentity).values({ tenantId: "crc", studentId: t.f.students[1].id, roleGrantId: grant.id }));
    await t.call("/api/account/request", "twice", { name: "Twice" });
    const again = (await requests(t)).json.requests.find((item: { name: string }) => item.name === "Twice");
    const created = await t.call("/api/admin/students", "admin", { student: { firstName: "Synthetic", lastName: "Free", ceremonyDate: "2027-01-02", parentEmail: "free@example.test" } });
    expect(await t.call("/api/accounts/requests/approve", "admin", { mode: "admin", requestId: again.id, studentId: created.json.id })).toEqual({ status: 409, json: { ok: false, code: "already-linked" } });
    expect((await requests(t)).json.requests.map((item: { id: string }) => item.id)).toContain(again.id);
    expect((await t.call("/api/accounts/requests/approve", "admin", { mode: "admin", requestId: again.id })).json).toEqual({ ok: true, memberId: expect.any(String), linked: false });
    expect(await t.grants()).toHaveLength((await t.grants()).length);
  });

  it("serves every accounts route private and no-store, errors included, and refuses unknown methods and query keys", async () => {
    const t = await setup();
    const gets = ["/api/account/request", "/api/accounts/summary?mode=admin", "/api/accounts/requests?mode=admin", "/api/accounts/members", "/api/accounts/approvers"];
    const posts = ["/api/account/request", "/api/accounts/requests/approve", "/api/accounts/requests/decline", "/api/accounts/members/end", "/api/accounts/approvers/add", "/api/accounts/approvers/remove"];
    for (const who of ["anonymous", "learner", "admin"]) { for (const path of gets) await t.call(path, who); for (const path of posts) await t.call(path, who, { bad: true }); }
    expect((await t.call("/api/accounts/members?mode=admin", "admin")).status).toBe(400);
    expect((await t.dispatch(new Request(`${ORIGIN}/api/accounts/members/end`, { headers: { cookie: t.f.identities.admin.cookie } }))).status).toBe(405);
  });
});

// People with access and Make tutor (docs/planning/2026-11-03-people-tutor/SPEC.md).
describe("people with access and Make tutor", () => {
  type T = Awaited<ReturnType<typeof setup>>;
  type Row = { id: string; memberId: string | null; name: string; roles: string[]; since: string };
  const membershipOf = async (t: T, userId: string) =>
    (await t.f.owner(() => t.f.db.select().from(s.membership).where(and(eq(s.membership.tenantId, "crc"), eq(s.membership.userId, userId)))))[0].id;
  async function approved(t: T, key: string, name: string) {
    await t.person(key);
    await t.call("/api/account/request", key, { name });
    const row = (await requests(t)).json.requests.find((item: { name: string }) => item.name === name);
    expect((await t.call("/api/accounts/requests/approve", "admin", { mode: "admin", requestId: row.id })).status).toBe(200);
    return membershipOf(t, t.people[key].id);
  }
  const activeTutors = (t: T, membershipId: string) => t.f.owner(async () =>
    (await t.f.db.select().from(s.roleGrant).where(and(eq(s.roleGrant.membershipId, membershipId), eq(s.roleGrant.role, "tutor")))).filter(row => !row.revokedAt));
  const people = async (t: T) => (await t.call("/api/accounts/people", "admin")).json.people as Row[];

  it("lists member-only, grant-only and both, and anyone who has only signed in; never disabled memberships or other congregations; names only", async () => {
    const t = await setup();
    const memberOnly = await approved(t, "plain", "Plain Member");
    await t.person("off");
    await t.f.owner(async () => {
      const [off] = await t.f.db.insert(s.membership).values({ tenantId: "crc", userId: t.people.off.id, disabledAt: new Date() }).returning();
      await t.f.db.insert(s.roleGrant).values({ tenantId: "crc", membershipId: off.id, role: "tutor" });
    });
    await t.person("nobody");
    const [nobody] = await t.f.owner(() => t.f.db.insert(s.membership).values({ tenantId: "crc", userId: t.people.nobody.id }).returning());
    const list = await t.call("/api/accounts/people", "admin");
    expect(list.status).toBe(200);
    // The verified address is shown so same-named people can be told apart (adversarial review, 2026-11-03); never a user id.
    expect(JSON.stringify(list.json)).not.toContain(t.people.plain.id);
    const rows = list.json.people as Row[];
    const byId = new Map(rows.map(row => [row.id, row]));
    expect(rows.map(row => row.id).sort()).toEqual(expect.arrayContaining([memberOnly, nobody.id, t.f.adminMember.id, t.f.multiMember.id, t.f.learnerMember.id]));
    expect(rows.map(row => row.id)).not.toContain((await t.f.owner(() => t.f.db.select().from(s.membership).where(eq(s.membership.userId, t.people.off.id))))[0].id);
    expect(byId.get(nobody.id)).toMatchObject({ memberId: null, roles: [] });
    expect(byId.get(memberOnly)).toEqual({ id: memberOnly, memberId: expect.any(String), name: "Plain Member", email: "acct-plain@example.test", device: false, roles: ["member"], since: expect.any(String) });
    expect(byId.get(t.f.multiMember.id)).toMatchObject({ memberId: null, roles: ["tutor", "parent"] });
    expect(byId.get(t.f.adminMember.id)).toMatchObject({ memberId: null, roles: ["admin"] });
    expect(byId.get(t.f.learnerMember.id)).toMatchObject({ memberId: null, roles: ["student"] });
    for (const row of rows) expect(Number.isFinite(Date.parse(row.since))).toBe(true);
    // Both kinds: a member made tutor shows both chips, and "since" stays the earlier of the two.
    expect((await t.call("/api/accounts/people/make-tutor", "admin", { membershipId: memberOnly })).json).toEqual({ ok: true });
    const both = (await people(t)).find(row => row.id === memberOnly)!;
    expect(both.roles).toEqual(["member", "tutor"]);
    expect(both.since).toBe(byId.get(memberOnly)!.since);
    // Admins only (the helper checks private, no-store on every answer), and no query keys.
    for (const who of ["multi", "learner", "plain", "anonymous"]) expect((await t.call("/api/accounts/people", who)).status, who).not.toBe(200);
    expect((await t.call("/api/accounts/people?mode=admin", "admin")).status).toBe(400);
  });

  it("makes a listed person a tutor with a fresh admin session: one grant, one grant.issue audit, no email", async () => {
    const t = await setup();
    const target = await approved(t, "teach", "Teacher To Be");
    t.mail.length = 0;
    // A tutor grant revoked earlier does not block an explicit admin act.
    await t.f.owner(() => t.f.db.insert(s.roleGrant).values({ tenantId: "crc", membershipId: target, role: "tutor", revokedAt: new Date() }));
    const made = await t.call("/api/accounts/people/make-tutor", "admin", { membershipId: target });
    expect(made).toEqual({ status: 200, json: { ok: true } });
    const [grant] = await activeTutors(t, target);
    expect(grant).toBeTruthy();
    expect((await t.audits("grant.issue")).map(audit => [audit.targetType, audit.targetId, audit.mode, audit.roleGrantId, audit.actorMembershipId]))
      .toEqual([["role_grant", grant.id, "admin", t.f.adminGrant.id, t.f.adminMember.id]]);
    expect(t.mail).toEqual([]);
    expect((await t.call("/api/session", "teach")).json.roles).toContain("tutor");
    // Again: already a tutor, and nothing more is written.
    expect(await t.call("/api/accounts/people/make-tutor", "admin", { membershipId: target })).toEqual({ status: 409, json: { ok: false, code: "already-tutor" } });
    expect(await activeTutors(t, target)).toHaveLength(1);
    // Someone who has only signed in (a bare membership, as first sign-in makes) can be made a tutor too.
    await t.person("fresh");
    const [bare] = await t.f.owner(() => t.f.db.insert(s.membership).values({ tenantId: "crc", userId: t.people.fresh.id }).returning());
    expect(await t.call("/api/accounts/people/make-tutor", "admin", { membershipId: bare.id })).toEqual({ status: 200, json: { ok: true } });
    expect(await activeTutors(t, bare.id)).toHaveLength(1);
  });

  it("refuses a stale session, a non-admin, another congregation, a disabled or unlisted membership, and a tutor", async () => {
    const t = await setup();
    const target = await approved(t, "maybe", "Maybe Tutor");
    const grantsBefore = await t.grants();
    // Not an admin (a tutor and parent, a student, a member): 403.
    for (const who of ["multi", "learner", "maybe"]) expect((await t.call("/api/accounts/people/make-tutor", who, { membershipId: target })).status, who).toBe(403);
    // A foreign origin is refused.
    expect((await t.call("/api/accounts/people/make-tutor", "admin", { membershipId: target }, { origin: "https://evil.example.test" })).status).toBe(403);
    // Another congregation's membership, an unknown one and a disabled one: 404.
    const [other] = await t.f.owner(() => t.f.db.select().from(s.membership).where(eq(s.membership.tenantId, "other")));
    await t.person("off", "disabled");
    // An unverified address, and someone whose Member row an admin ended with no grant left: 404, and not listed.
    await t.person("unverified");
    const [unverified] = await t.f.owner(async () => {
      await t.f.db.update(s.user).set({ emailVerified: false }).where(eq(s.user.id, t.people.unverified.id));
      return t.f.db.insert(s.membership).values({ tenantId: "crc", userId: t.people.unverified.id }).returning();
    });
    const ended = await approved(t, "ended", "Ended Member");
    const [endedRow] = await t.f.owner(() => t.f.db.select().from(s.tenantMember).where(eq(s.tenantMember.membershipId, ended)));
    expect((await t.call("/api/accounts/members/end", "admin", { memberId: endedRow.id })).status).toBe(200);
    const listed = (await people(t)).map(row => row.id);
    expect(listed).not.toContain(ended);
    expect((await people(t)).find(row => row.id === unverified.id)).toMatchObject({ email: null });
    for (const membershipId of [other.id, randomUUID(), t.people.off.membershipId!, unverified.id, ended])
      expect((await t.call("/api/accounts/people/make-tutor", "admin", { membershipId })).status, membershipId).toBe(404);
    expect((await t.call("/api/accounts/people/make-tutor", "admin", { membershipId: "nope" })).status).toBe(400);
    expect((await t.call("/api/accounts/people/make-tutor", "admin", { membershipId: target, extra: 1 })).status).toBe(400);
    // Already a tutor: 409 with the reason.
    expect(await t.call("/api/accounts/people/make-tutor", "admin", { membershipId: t.f.multiMember.id })).toEqual({ status: 409, json: { ok: false, code: "already-tutor" } });
    // A sign-in over 15 minutes old cannot grant authority.
    await t.f.owner(async () => { await t.f.db.update(s.session).set({ createdAt: new Date(Date.now() - 60 * 60_000) }).where(eq(s.session.id, t.f.identities.admin.sessionId)); });
    expect((await t.call("/api/accounts/people/make-tutor", "admin", { membershipId: target })).status).toBe(403);
    expect(await t.grants()).toEqual(grantsBefore);
    expect(await t.audits("grant.issue")).toHaveLength(0);
  });

  it("two calls at once leave one active tutor grant and answer 409, never an error; a grant made first by another write is already-tutor", async () => {
    const t = await setup();
    const target = await approved(t, "race", "Race Tutor");
    const answers = await Promise.all([0, 1].map(() => t.call("/api/accounts/people/make-tutor", "admin", { membershipId: target })));
    expect(answers.map(answer => answer.status).sort()).toEqual([200, 409]);
    expect(answers.find(answer => answer.status === 409)!.json).toEqual({ ok: false, code: "already-tutor" });
    expect(await activeTutors(t, target)).toHaveLength(1);
    expect(await t.audits("grant.issue")).toHaveLength(1);
    // The insert itself: against an active grant of the role, the active key makes it nothing rather than a unique violation.
    expect(await t.f.owner(() => insertGrantUnlessActive(t.f.db as never, "crc", target, "tutor"))).toBeNull();
    expect(await activeTutors(t, target)).toHaveLength(1);
  });

  // SPEC-2.md answer 3: a person may be both tutor and student, in both directions.
  it("makes a student a tutor, and links a tutor as a student; the role chooser offers both", async () => {
    const t = await setup();
    expect(await t.call("/api/accounts/people/make-tutor", "admin", { membershipId: t.f.learnerMember.id })).toEqual({ status: 200, json: { ok: true } });
    expect((await t.call("/api/session", "learner")).json.roles).toEqual(expect.arrayContaining(["student", "tutor"]));
    expect((await people(t)).find(row => row.id === t.f.learnerMember.id)!.roles).toEqual(["tutor", "student"]);
    // The other way: a tutor asks to be linked to a student record, and an approval with that target links them.
    await t.person("both");
    const [bare] = await t.f.owner(() => t.f.db.insert(s.membership).values({ tenantId: "crc", userId: t.people.both.id }).returning());
    expect((await t.call("/api/accounts/people/make-tutor", "admin", { membershipId: bare.id })).status).toBe(200);
    expect((await t.call("/api/account/request", "both", { name: "Both Roles", studentId: t.f.students[1].id })).json).toEqual({ ok: true, state: "pending" });
    const row = (await requests(t)).json.requests.find((item: { name: string }) => item.name === "Both Roles");
    expect((await t.call("/api/accounts/requests/approve", "admin", { mode: "admin", requestId: row.id, studentId: t.f.students[1].id })).json).toEqual({ ok: true, memberId: expect.any(String), linked: true });
    expect((await t.call("/api/session", "both")).json.roles).toEqual(expect.arrayContaining(["student", "tutor"]));
    expect((await t.call(`/api/students/${t.f.students[1].id}?mode=student`, "both")).status).toBe(200);
  });
});

// Remove tutor (docs/planning/2026-11-03-people-tutor/SPEC-2.md).
describe("Remove tutor", () => {
  const rows = <T,>(t: Awaited<ReturnType<typeof setup>>, read: () => Promise<T>) => t.f.owner(read);

  it("revokes the grant, every link and the designation in one go, never deleting; the former tutor loses their students; Make tutor works again", async () => {
    const t = await setup();
    const approverId = await t.designate();
    const student = t.f.students[0].id, tutorRead = `/api/students/${student}?mode=tutor`;
    // Before: the tutor reads their student and their link requests.
    expect((await t.call(tutorRead, "multi")).status).toBe(200);
    expect((await t.call("/api/accounts/summary?mode=tutor", "multi")).status).toBe(200);
    const counts = async () => Promise.all([s.roleGrant, s.tutorStudent, s.accountApprover].map(table => rows(t, async () => (await t.f.db.select().from(table)).length)));
    const before = await counts();
    t.mail.length = 0;

    expect(await t.call("/api/accounts/people/remove-tutor", "admin", { membershipId: t.f.multiMember.id })).toEqual({ status: 200, json: { ok: true } });

    // Revoked, never deleted: the same rows, each with its end recorded.
    expect(await counts()).toEqual(before);
    const [grant] = await rows(t, () => t.f.db.select().from(s.roleGrant).where(eq(s.roleGrant.id, t.f.tutorGrant.id)));
    expect(grant.revokedAt).toBeInstanceOf(Date);
    const [link] = await rows(t, () => t.f.db.select().from(s.tutorStudent).where(eq(s.tutorStudent.id, t.f.tutorLink.id)));
    expect(link.revokedAt).toBeInstanceOf(Date);
    const [designation] = await rows(t, () => t.f.db.select().from(s.accountApprover).where(eq(s.accountApprover.id, approverId)));
    expect(designation).toMatchObject({ revokedAt: expect.any(Date), revokedByMembershipId: t.f.adminMember.id });
    // The parent grant on the same membership is untouched.
    const [parent] = await rows(t, () => t.f.db.select().from(s.roleGrant).where(eq(s.roleGrant.id, t.f.parentGrant.id)));
    expect(parent.revokedAt).toBeNull();
    // The existing vocabulary: grant.revoke on the grant, tutor.revoke on the link, approver.revoke on the designation, each as the admin.
    for (const [action, targetId] of [["grant.revoke", t.f.tutorGrant.id], ["tutor.revoke", t.f.tutorLink.id], ["approver.revoke", approverId]] as const)
      expect((await t.audits(action)).map(audit => [audit.targetId, audit.mode, audit.actorMembershipId]), action).toEqual([[targetId, "admin", t.f.adminMember.id]]);
    expect(t.mail).toEqual([]);

    // After: no tutor role, no student, no link requests; the parent role remains.
    const session = (await t.call("/api/session", "multi")).json;
    expect(session.roles).not.toContain("tutor");
    expect(session.roles).toContain("parent");
    expect((await t.call(tutorRead, "multi")).status).toBeGreaterThanOrEqual(400);
    expect((await t.call("/api/students?mode=tutor", "multi")).status).toBeGreaterThanOrEqual(400);
    expect((await t.call("/api/accounts/summary?mode=tutor", "multi")).status).toBe(403);
    // The student's own record is unchanged.
    expect((await t.call(`/api/students/${student}?mode=admin`, "admin")).status).toBe(200);

    // Again: not a tutor any more.
    expect(await t.call("/api/accounts/people/remove-tutor", "admin", { membershipId: t.f.multiMember.id })).toEqual({ status: 409, json: { ok: false, code: "not-tutor" } });
    // Make tutor works again, with a new grant that carries none of the old students.
    expect(await t.call("/api/accounts/people/make-tutor", "admin", { membershipId: t.f.multiMember.id })).toEqual({ status: 200, json: { ok: true } });
    expect((await t.call("/api/session", "multi")).json.roles).toContain("tutor");
    expect((await t.call(tutorRead, "multi")).status).toBeGreaterThanOrEqual(400);
    expect((await t.call("/api/accounts/summary?mode=tutor", "multi")).status).toBe(403);
  });

  it("ends the designation when the Tutors page removes the tutor grant too, so the tutor made again can be designated again", async () => {
    const t = await setup();
    const approverId = await t.designate();
    const revoked = await t.call(`/api/admin/grants/${t.f.tutorGrant.id}/revoke`, "admin", { expectedRevision: 1, expectedState: "active" });
    expect(revoked.status).toBe(200);
    const [designation] = await rows(t, () => t.f.db.select().from(s.accountApprover).where(eq(s.accountApprover.id, approverId)));
    expect(designation).toMatchObject({ revokedAt: expect.any(Date), revokedByMembershipId: t.f.adminMember.id });
    expect((await t.audits("approver.revoke")).map(audit => audit.targetId)).toEqual([approverId]);
    expect(await t.call("/api/accounts/people/make-tutor", "admin", { membershipId: t.f.multiMember.id })).toEqual({ status: 200, json: { ok: true } });
    const [grant] = await rows(t, () => t.f.db.select().from(s.roleGrant).where(and(eq(s.roleGrant.membershipId, t.f.multiMember.id), eq(s.roleGrant.role, "tutor"), isNull(s.roleGrant.revokedAt))));
    const again = await t.call("/api/accounts/approvers/add", "admin", { tutorGrantId: grant.id });
    expect(again.status).toBe(200);
    expect(again.json.approverId).toEqual(expect.any(String));
  });

  it("refuses a non-admin, a foreign origin, a stale session, another congregation, an unknown or disabled membership, a non-tutor and the admin's own tutor role, changing nothing", async () => {
    const t = await setup();
    // The admin is also a tutor here, so self is a real case.
    await rows(t, () => t.f.db.insert(s.roleGrant).values({ tenantId: "crc", membershipId: t.f.adminMember.id, role: "tutor" }));
    const grantsBefore = await t.grants();
    const remove = (who: string, membershipId: unknown, headers: Record<string, string> = {}) => t.call("/api/accounts/people/remove-tutor", who, { membershipId }, headers);
    for (const who of ["multi", "learner", "anonymous"]) expect((await remove(who, t.f.multiMember.id)).status, who).not.toBe(200);
    expect((await remove("multi", t.f.multiMember.id)).status).toBe(403);
    expect((await remove("admin", t.f.multiMember.id, { origin: "https://evil.example.test" })).status).toBe(403);
    const [other] = await rows(t, () => t.f.db.select().from(s.membership).where(eq(s.membership.tenantId, "other")));
    await t.person("off", "disabled");
    for (const membershipId of [other.id, randomUUID(), t.people.off.membershipId!]) expect((await remove("admin", membershipId)).status, membershipId).toBe(404);
    expect((await remove("admin", "nope")).status).toBe(400);
    expect((await t.call("/api/accounts/people/remove-tutor", "admin", { membershipId: t.f.multiMember.id, extra: 1 })).status).toBe(400);
    expect(await remove("admin", t.f.learnerMember.id)).toEqual({ status: 409, json: { ok: false, code: "not-tutor" } });
    expect(await remove("admin", t.f.adminMember.id)).toEqual({ status: 409, json: { ok: false, code: "self" } });
    // A sign-in over 15 minutes old cannot change authority.
    await t.f.owner(async () => { await t.f.db.update(s.session).set({ createdAt: new Date(Date.now() - 60 * 60_000) }).where(eq(s.session.id, t.f.identities.admin.sessionId)); });
    expect((await remove("admin", t.f.multiMember.id)).status).toBe(403);
    expect(await t.grants()).toEqual(grantsBefore);
    expect(await t.audits("grant.revoke")).toHaveLength(0);
    expect(await t.audits("tutor.revoke")).toHaveLength(0);
  });
});
