import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { and, asc, count, countDistinct, desc, eq, gt, gte, inArray, isNull, or, sql } from "drizzle-orm";
import type { PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { createAuthStack } from "../auth/factory";
import type { createAccessService } from "../access/service";
import type { AccessDatabase, AccessRequest, AccessTransaction, ActiveMode, StudentActor, VerifiedIdentity } from "../access/types";
import { AccessDenied } from "../access/errors";
import { requireCookieMutation } from "../http/mutations";
import { withTenantTransaction } from "../db/runtime";
import * as s from "../db/index";
import { verification } from "../db/auth-schema";
import { nameForMembership } from "../account-display-name/data";
import { insertGrant, linkInvitedStudent, obtainMembership, writeInvitationAudit } from "../data/invitations";
import { isDeviceAccountAddress, isReservedAddress, newDeviceAddress } from "../auth/device-address";
import {
  DEVICE_CODE_LIFETIME_MS, DEVICE_CODES_PER_HOUR, DEVICE_TOKEN_SHAPE, deviceLabel, deviceWindowEnd, formatDeviceCode, hashDeviceCode, hashDeviceToken,
  networkOf, newAuthId, newDeviceCode, newDeviceToken, normalizeDeviceCode, unmatchableCodeHash,
} from "./codes";

/**
 * Failed attempts (checking or redeeming a code, or resuming with an unknown token) are capped per network (10 an hour) and per congregation:
 * 200 failures in the hour from at least 5 different networks pause the congregation's device sign-in for the hour, so one address alone
 * cannot pause every family (its own cap stops it first).
 */
export const DEVICE_REDEEM_LIMITS = Object.freeze({ perNetworkPerHour: 10, perTenantPerHour: 200, pauseNetworks: 5, windowMs: 60 * 60_000 });
/** How long the confirmation from a code check stays good for the redeem that follows it. */
export const DEVICE_CONFIRMATION_MS = 5 * 60_000;
const CONFIRMATION_SHAPE = /^[0-9]{13}\.[A-Za-z0-9_-]{43}$/;
const SESSION_MS = 7 * 24 * 60 * 60_000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The cookie that carries the device token: HttpOnly, SameSite=Lax, and sent only to /api/device, so no page or other route ever receives it. */
export const DEVICE_COOKIE_PATH = "/api/device";
export const deviceCookieName = (secure: boolean) => secure ? "__Secure-portal_device" : "portal_device";
/** A readable, valueless hint that this browser holds a device cookie, so a signed-out page asks to resume only then. It carries no secret. */
export const DEVICE_HINT_COOKIE = "portal_device_hint";
export const sessionCookieName = (secure: boolean) => secure ? "__Secure-better-auth.session_token" : "better-auth.session_token";

export type DeviceCookies = readonly string[];
type ChildAccount = Readonly<{ userId: string; membershipId: string; grantId: string; identityId: string }>;
type DeviceState = "ready" | "adult" | "own-account" | "ended";

export function createDeviceService<Q extends PgQueryResultHKT>(input: {
  db: AccessDatabase<Q>;
  access: ReturnType<typeof createAccessService<Q>>;
  auth: Pick<ReturnType<typeof createAuthStack>, "api" | "$context">;
  /** The request's congregation from its exact host (the runtime's resolveHost: canonical origin only). */
  resolveHost: (request: AccessRequest) => Promise<Readonly<{ tenantId: string; origin: string }>>;
  /** Purpose key for the network and congregation bucket names; buckets store only its HMAC, never an address. */
  bucketSecret: string;
  paused?: () => void;
  now?: () => number;
}) {
  if (typeof input.bucketSecret !== "string" || input.bucketSecret.length < 32) throw new Error("Device service unavailable");
  const now = input.now ?? (() => Date.now());

  // ---- Cookies ---------------------------------------------------------------------------------------------------------------------------
  const secureFor = (origin: string) => origin.startsWith("https:");
  function deviceCookie(origin: string, token: string, until: number) {
    const secure = secureFor(origin), maxAge = Math.max(0, Math.min(Math.floor((until - now()) / 1000), 400 * 24 * 60 * 60));
    return [`${deviceCookieName(secure)}=${token}; Path=${DEVICE_COOKIE_PATH}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`,
      `${DEVICE_HINT_COOKIE}=1; Path=/; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`];
  }
  async function sessionCookie(origin: string, token: string, expiresAt: number) {
    const secret = (await input.auth.$context).secret, secure = secureFor(origin);
    const signature = createHmac("sha256", secret).update(token).digest("base64");
    const maxAge = Math.max(0, Math.min(Math.floor((expiresAt - now()) / 1000), SESSION_MS / 1000));
    return `${sessionCookieName(secure)}=${encodeURIComponent(`${token}.${signature}`)}; Max-Age=${maxAge}; Path=/; HttpOnly${secure ? "; Secure" : ""}; SameSite=Lax`;
  }
  /** Clears the device cookie and its hint, and the session cookie too unless only the device is being forgotten. */
  function clearCookies(origin: string, session = true): DeviceCookies {
    const secure = secureFor(origin), tail = secure ? "; Secure" : "";
    return [`${deviceCookieName(secure)}=; Path=${DEVICE_COOKIE_PATH}; HttpOnly; SameSite=Lax; Max-Age=0${tail}`, `${DEVICE_HINT_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0${tail}`,
      ...(session ? [`${sessionCookieName(secure)}=; Max-Age=0; Path=/; HttpOnly${tail}; SameSite=Lax`] : [])];
  }
  /** The device token this request carries, from its one cookie of the exact name (the dispatcher refuses a duplicated name). */
  function deviceTokenOf(request: AccessRequest, origin: string): string | null {
    const name = deviceCookieName(secureFor(origin));
    for (const part of (request.headers.get("cookie") ?? "").split(";")) {
      const pair = part.trim(), equal = pair.indexOf("=");
      if (equal > 0 && pair.slice(0, equal) === name) { const value = pair.slice(equal + 1); return DEVICE_TOKEN_SHAPE.test(value) ? value : null; }
    }
    return null;
  }

  /**
   * The session token this request's own session cookie names, when its signature is good: the account this browser is signed in to, which a
   * redeem ends before it signs the browser in as the child.
   */
  async function ownSessionToken(request: AccessRequest, origin: string): Promise<string | null> {
    const name = sessionCookieName(secureFor(origin));
    for (const part of (request.headers.get("cookie") ?? "").split(";")) {
      const pair = part.trim(), equal = pair.indexOf("=");
      if (equal < 1 || pair.slice(0, equal) !== name) continue;
      let value: string;
      try { value = decodeURIComponent(pair.slice(equal + 1)); } catch { return null; }
      const dot = value.lastIndexOf(".");
      if (dot < 1) return null;
      const token = value.slice(0, dot), given = Buffer.from(value.slice(dot + 1));
      const expected = Buffer.from(createHmac("sha256", (await input.auth.$context).secret).update(token).digest("base64"));
      return given.length === expected.length && timingSafeEqual(given, expected) ? token : null;
    }
    return null;
  }

  // ---- Attempt caps (verification rows, like the sign-in code cap: keyed on an HMAC, gone after the hour) ---------------------------------
  const hmac = (value: string) => createHmac("sha256", input.bucketSecret).update(value).digest("hex");
  /**
   * The network is read only from the platform's own client address header (Vercel sets x-vercel-forwarded-for and a client cannot); a
   * client's x-forwarded-for is never read. Without the platform header every request shares one bucket. Only an HMAC is stored, for an hour.
   */
  function networkKey(tenantId: string, request: AccessRequest) {
    // An IPv6 address counts by its /64, an IPv4 address whole (networkOf).
    const address = networkOf((request.headers.get("x-vercel-forwarded-for") ?? "").split(",")[0].trim().slice(0, 64));
    return hmac(JSON.stringify(["network", tenantId, address]));
  }
  const tenantBucket = (tenantId: string) => `device-redeem:tenant:${hmac(JSON.stringify(["tenant", tenantId, ""]))}`;
  /**
   * Every check, redeem and resume records its attempt before it looks anything up (one row in the network's bucket and one in the
   * congregation's, which names the network's key), then counts the window with that row in it, so a burst of concurrent requests cannot
   * slip past the caps. A refused or successful attempt takes its rows back; only failures stay for the hour.
   */
  async function attempt(tenantId: string, request: AccessRequest): Promise<{ limited: true } | { limited: false; release: () => Promise<void> }> {
    const network = networkKey(tenantId, request), networkBucket = `device-redeem:network:${network}`, tenant = tenantBucket(tenantId);
    const ids = [randomUUID(), randomUUID()], at = new Date(now()), expiresAt = new Date(now() + DEVICE_REDEEM_LIMITS.windowMs);
    await input.db.insert(verification).values([{ id: ids[0], identifier: networkBucket, value: "1", expiresAt }, { id: ids[1], identifier: tenant, value: network, expiresAt }]);
    const release = async () => { await input.db.delete(verification).where(inArray(verification.id, ids)); };
    const [mine] = await input.db.select({ value: count() }).from(verification).where(and(eq(verification.identifier, networkBucket), gt(verification.expiresAt, at)));
    if (Number(mine?.value ?? 0) > DEVICE_REDEEM_LIMITS.perNetworkPerHour) { await release(); return { limited: true }; }
    const [all] = await input.db.select({ value: count(), networks: countDistinct(verification.value) }).from(verification)
      .where(and(eq(verification.identifier, tenant), gt(verification.expiresAt, at)));
    if (Number(all?.value ?? 0) > DEVICE_REDEEM_LIMITS.perTenantPerHour && Number(all?.networks ?? 0) >= DEVICE_REDEEM_LIMITS.pauseNetworks) {
      await release();
      // One warning line per congregation per window, not one per refused request.
      const window = Math.floor(now() / DEVICE_REDEEM_LIMITS.windowMs);
      const [logged] = await input.db.insert(verification).values({ id: `device-pause:${hmac(JSON.stringify(["pause", tenantId, window]))}`, identifier: `device-redeem:paused:${hmac(tenantId)}`, value: "1", expiresAt })
        .onConflictDoNothing().returning({ id: verification.id });
      if (logged) { try { input.paused?.(); } catch { /* Logging cannot change the outcome. */ } }
      return { limited: true };
    }
    return { limited: false, release };
  }

  // ---- The confirmation a code check returns and its redeem must carry ------------------------------------------------------------------
  // An HMAC under its own purpose key, over the congregation, origin, the code's hash and an end five minutes away: it cannot be made
  // without the check, names no person and is good only for that code.
  const confirmationKey = createHmac("sha256", input.bucketSecret).update("crc-portal:device-confirmation:v1").digest();
  const confirmationMac = (resolved: Readonly<{ tenantId: string; origin: string }>, hash: string, until: number) =>
    createHmac("sha256", confirmationKey).update(JSON.stringify([1, resolved.tenantId, resolved.origin, hash, until])).digest("base64url");
  function confirmationFor(resolved: Readonly<{ tenantId: string; origin: string }>, hash: string) {
    const until = now() + DEVICE_CONFIRMATION_MS;
    return `${until}.${confirmationMac(resolved, hash, until)}`;
  }
  function confirmed(resolved: Readonly<{ tenantId: string; origin: string }>, hash: string, value: unknown): boolean {
    if (typeof value !== "string" || !CONFIRMATION_SHAPE.test(value)) return false;
    const until = Number(value.slice(0, 13));
    if (!Number.isSafeInteger(until) || until <= now() || until > now() + DEVICE_CONFIRMATION_MS) return false;
    const given = Buffer.from(value.slice(14)), expected = Buffer.from(confirmationMac(resolved, hash, until));
    return given.length === expected.length && timingSafeEqual(given, expected);
  }

  // ---- Shared reads ----------------------------------------------------------------------------------------------------------------------
  /** The student's live identity and the account behind it: a device account (reserved address) or a person's own. */
  async function liveIdentity(tx: AccessTransaction<Q>, tenantId: string, studentId: string, intent: "read" | "update") {
    const query = tx.select({ identityId: s.studentIdentity.id, grantId: s.roleGrant.id, grantRevoked: s.roleGrant.revokedAt, membershipId: s.membership.id,
      membershipDisabled: s.membership.disabledAt, userId: s.user.id, email: s.user.email })
      .from(s.studentIdentity)
      .innerJoin(s.roleGrant, and(eq(s.roleGrant.tenantId, s.studentIdentity.tenantId), eq(s.roleGrant.id, s.studentIdentity.roleGrantId)))
      .innerJoin(s.membership, and(eq(s.membership.tenantId, s.roleGrant.tenantId), eq(s.membership.id, s.roleGrant.membershipId)))
      .innerJoin(s.user, eq(s.user.id, s.membership.userId))
      .where(and(eq(s.studentIdentity.tenantId, tenantId), eq(s.studentIdentity.studentId, studentId), isNull(s.studentIdentity.revokedAt)));
    const [row] = intent === "update" ? await query.for("update", { of: [s.studentIdentity, s.roleGrant, s.membership] }) : await query;
    return row;
  }
  async function studentRow(tx: AccessTransaction<Q>, tenantId: string, studentId: string) {
    const [row] = await tx.select({ id: s.student.id, firstName: s.student.firstName, studentKind: s.student.studentKind, ceremonyDate: s.student.ceremonyDate, disabledAt: s.student.disabledAt })
      .from(s.student).where(and(eq(s.student.tenantId, tenantId), eq(s.student.id, studentId)));
    return row;
  }
  const stateOf = (student: { studentKind: string; ceremonyDate: string }, identity: Awaited<ReturnType<typeof liveIdentity>>): DeviceState =>
    student.studentKind !== "child" ? "adult" : identity && !isDeviceAccountAddress(identity.email) ? "own-account" : now() > deviceWindowEnd(student.ceremonyDate) ? "ended" : "ready";
  async function audit(tx: AccessTransaction<Q>, who: Readonly<{ tenantId: string; userId: string; membershipId: string; roleGrantId: string; mode: ActiveMode }>,
    action: "device.issue" | "device.redeem" | "device.resume-refused" | "device.remove", studentId: string, targetType: "child_device_code" | "child_device", targetId: string) {
    await tx.insert(s.auditEvent).values({ tenantId: who.tenantId, actorUserId: who.userId, actorMembershipId: who.membershipId, roleGrantId: who.roleGrantId,
      mode: who.mode, actingStudentId: studentId, action, targetType, targetId, requestId: randomUUID() });
  }

  /**
   * The child's account, made on the first code (in the issuer's transaction): a user with a reserved address that cannot receive mail and is
   * refused by every sign-in path, its membership, a student grant and the student's identity, through the same helpers an accepted student
   * invitation uses. Audited as the issuer, as grant.issue and identity.link.
   */
  async function createChildAccount(tx: AccessTransaction<Q>, actor: StudentActor, studentId: string, firstName: string, codeId: string): Promise<ChildAccount> {
    const userId = newAuthId(), at = new Date(now());
    await tx.insert(s.user).values({ id: userId, name: firstName, email: newDeviceAddress(), emailVerified: true, createdAt: at, updatedAt: at });
    const identity: VerifiedIdentity = Object.freeze({ tenantId: actor.tenantId, origin: actor.origin, userId, email: "", authSessionId: "", sessionExpiresAt: at, membership: null });
    const membershipId = await obtainMembership(tx, identity);
    const grantId = await insertGrant(tx, actor.tenantId, membershipId, "student");
    await writeInvitationAudit(tx, actor, "grant.issue", grantId);
    const link = await linkInvitedStudent(tx, actor.tenantId, studentId, grantId, "student", codeId, at);
    if (link.created) await writeInvitationAudit(tx, actor, "identity.link", link.id);
    return { userId, membershipId, grantId, identityId: link.id };
  }

  async function newSession(tx: AccessTransaction<Q>, userId: string, until: number) {
    const id = newAuthId(), token = newAuthId(), at = new Date(now()), expiresAt = Math.min(now() + SESSION_MS, until);
    await tx.insert(s.session).values({ id, token, userId, expiresAt: new Date(expiresAt), createdAt: at, updatedAt: at });
    return { id, token, expiresAt };
  }

  /**
   * Everything a device needs to be signed in as the child, checked under locks: the student is an enabled child within the ceremony plus 30
   * days, and its live identity is the device account's, under a live student grant of an enabled membership.
   */
  async function childStanding(tx: AccessTransaction<Q>, tenantId: string, studentId: string, membershipId: string | null) {
    const [student] = await tx.select({ id: s.student.id, firstName: s.student.firstName, studentKind: s.student.studentKind, ceremonyDate: s.student.ceremonyDate, disabledAt: s.student.disabledAt })
      .from(s.student).where(and(eq(s.student.tenantId, tenantId), eq(s.student.id, studentId))).for("share");
    if (!student || student.disabledAt || student.studentKind !== "child") return null;
    const until = deviceWindowEnd(student.ceremonyDate);
    if (now() > until) return null;
    const identity = await liveIdentity(tx, tenantId, studentId, "update");
    if (!identity || (membershipId !== null && identity.membershipId !== membershipId) || identity.grantRevoked || identity.membershipDisabled || !isDeviceAccountAddress(identity.email)) return null;
    return { until, identity, firstName: student.firstName };
  }

  // ---- Staff and parent: issue, list, remove ---------------------------------------------------------------------------------------------
  async function issue(request: AccessRequest & { method?: string }, selection: { mode: ActiveMode; studentId: string }) {
    return input.access.withStudentCapability(request, { mode: selection.mode, studentId: selection.studentId, capability: "device-write" }, async (tx, actor) => {
      const student = await studentRow(tx, actor.tenantId, actor.studentId);
      if (!student || student.disabledAt) throw new AccessDenied(404);
      const identity = await liveIdentity(tx, actor.tenantId, student.id, "update");
      const state = stateOf(student, identity);
      if (state !== "ready") return { ok: false as const, reason: state };
      if (identity && (identity.grantRevoked || identity.membershipDisabled)) throw new AccessDenied(404);
      // At most 5 codes an hour for one student (the student row is locked FOR UPDATE by the capability, so concurrent issues queue here).
      const [issued] = await tx.select({ value: count() }).from(s.childDeviceCode)
        .where(and(eq(s.childDeviceCode.tenantId, actor.tenantId), eq(s.childDeviceCode.studentId, student.id), gte(s.childDeviceCode.createdAt, new Date(now() - 60 * 60_000))));
      if (Number(issued?.value ?? 0) >= DEVICE_CODES_PER_HOUR) return { ok: false as const, reason: "rate-limited" as const };
      // A new code revokes the student's unredeemed ones.
      await tx.update(s.childDeviceCode).set({ revokedAt: new Date(now()) }).where(and(eq(s.childDeviceCode.tenantId, actor.tenantId), eq(s.childDeviceCode.studentId, student.id),
        isNull(s.childDeviceCode.redeemedAt), isNull(s.childDeviceCode.revokedAt)));
      const code = newDeviceCode();
      // The database sets created_at and expires_at (15 minutes) and refuses an issuer without a live grant and link (migration 0070).
      // Names only the columns 0070 grants INSERT on (the ORM's insert would name every column, defaults included, and be refused).
      const inserted = (await tx.execute(sql`insert into ${s.childDeviceCode} (tenant_id, student_id, code_hash, issuer_membership_id, issuer_role, expires_at)
        values (${actor.tenantId}, ${student.id}::uuid, ${hashDeviceCode(code)}, ${actor.membershipId}::uuid, ${actor.mode}::portal_role, ${new Date(now() + DEVICE_CODE_LIFETIME_MS).toISOString()}::timestamptz)
        returning id, expires_at`)) as unknown as { rows: { id: string; expires_at: string | Date }[] };
      const row = inserted.rows[0] ? { id: inserted.rows[0].id, expiresAt: new Date(inserted.rows[0].expires_at) } : null;
      if (!row) throw new Error("Device code unavailable");
      await audit(tx, actor, "device.issue", student.id, "child_device_code", row.id);
      if (!identity) await createChildAccount(tx, actor, student.id, student.firstName, row.id);
      // The code is returned once, to this person, and never stored, logged or audited.
      return { ok: true as const, code: formatDeviceCode(code), expiresAt: row.expiresAt.toISOString() };
    });
  }

  async function list(request: AccessRequest, selection: { mode: ActiveMode; studentId: string }) {
    return input.access.withStudentCapability(request, { mode: selection.mode, studentId: selection.studentId, capability: "device-read" }, async (tx, actor) => {
      const student = await studentRow(tx, actor.tenantId, actor.studentId);
      if (!student || student.disabledAt) throw new AccessDenied(404);
      const state = stateOf(student, await liveIdentity(tx, actor.tenantId, student.id, "read"));
      const issuer = sql`(select ${nameForMembership(sql`u.name`, s.childDevice.tenantId, s.childDevice.issuerMembershipId)} from membership m join "user" u on u.id = m.user_id
        where m.tenant_id = ${s.childDevice.tenantId} and m.id = ${s.childDevice.issuerMembershipId})`;
      const rows = await tx.select({ id: s.childDevice.id, label: s.childDevice.label, createdAt: s.childDevice.createdAt, lastUsedAt: s.childDevice.lastUsedAt, addedBy: sql<string>`${issuer}` })
        .from(s.childDevice).where(and(eq(s.childDevice.tenantId, actor.tenantId), eq(s.childDevice.studentId, student.id), isNull(s.childDevice.revokedAt)))
        .orderBy(desc(s.childDevice.createdAt), asc(s.childDevice.id)).limit(50);
      return { state, name: student.firstName, devices: rows.map(row => ({ id: row.id, label: row.label, createdAt: row.createdAt.toISOString(), lastUsedAt: row.lastUsedAt.toISOString(),
        addedBy: typeof row.addedBy === "string" && row.addedBy.trim() ? row.addedBy.slice(0, 120) : "" })) };
    });
  }

  async function remove(request: AccessRequest & { method?: string }, selection: { mode: ActiveMode; studentId: string; deviceId: string }) {
    if (typeof selection.deviceId !== "string" || !uuid.test(selection.deviceId)) throw new AccessDenied(404);
    return input.access.withStudentCapability(request, { mode: selection.mode, studentId: selection.studentId, capability: "device-write" }, async (tx, actor) => {
      // Setting revoked_at deletes the device's session in the same transaction (migration 0070's trigger).
      const [row] = await tx.update(s.childDevice).set({ revokedAt: new Date(now()) }).where(and(eq(s.childDevice.tenantId, actor.tenantId), eq(s.childDevice.studentId, actor.studentId),
        eq(s.childDevice.id, selection.deviceId), isNull(s.childDevice.revokedAt))).returning({ id: s.childDevice.id });
      if (!row) throw new AccessDenied(404);
      await audit(tx, actor, "device.remove", actor.studentId, "child_device", row.id);
      return { ok: true as const };
    });
  }

  // ---- The child's device: check, redeem, resume, forget --------------------------------------------------------------------------------
  /**
   * Whether a code works now, under locks: unused, unexpired and unrevoked, its issuer still holding the authority it was issued under, the
   * student an enabled child within the window with a live device-account identity, the congregation enabled. Every failure answers null.
   */
  async function usableCode(tx: AccessTransaction<Q>, tenantId: string, hash: string) {
    // Locks are taken student first, then the code, then the identity: the order issuing and removing use, so they queue rather than deadlock.
    const [peek] = await tx.select({ studentId: s.childDeviceCode.studentId }).from(s.childDeviceCode)
      .where(and(eq(s.childDeviceCode.tenantId, tenantId), eq(s.childDeviceCode.codeHash, hash)));
    if (!peek) return null;
    await tx.select({ id: s.student.id }).from(s.student).where(and(eq(s.student.tenantId, tenantId), eq(s.student.id, peek.studentId))).for("share");
    const [row] = await tx.select().from(s.childDeviceCode).where(and(eq(s.childDeviceCode.tenantId, tenantId), eq(s.childDeviceCode.codeHash, hash))).for("update");
    if (!row || row.studentId !== peek.studentId || row.redeemedAt || row.revokedAt || row.expiresAt.getTime() <= now()) return null;
    // The issuer must still hold the authority the code was issued under (the same rule the database applied at issue).
    const [issuer] = await tx.select({ id: s.roleGrant.id }).from(s.roleGrant)
      .innerJoin(s.membership, and(eq(s.membership.tenantId, s.roleGrant.tenantId), eq(s.membership.id, s.roleGrant.membershipId)))
      .where(and(eq(s.roleGrant.tenantId, row.tenantId), eq(s.roleGrant.membershipId, row.issuerMembershipId), eq(s.roleGrant.role, row.issuerRole), isNull(s.roleGrant.revokedAt), isNull(s.membership.disabledAt),
        row.issuerRole === "parent" ? sql`exists (select 1 from guardian x where x.tenant_id = ${s.roleGrant.tenantId} and x.parent_grant_id = ${s.roleGrant.id} and x.student_id = ${row.studentId} and x.revoked_at is null)`
          : row.issuerRole === "tutor" ? sql`exists (select 1 from tutor_student x where x.tenant_id = ${s.roleGrant.tenantId} and x.tutor_grant_id = ${s.roleGrant.id} and x.student_id = ${row.studentId} and x.revoked_at is null)`
            : undefined));
    if (!issuer) return null;
    const standing = await childStanding(tx, tenantId, row.studentId, null);
    if (!standing) return null;
    const [tenantRow] = await tx.select({ enabled: s.tenant.enabled }).from(s.tenant).where(eq(s.tenant.id, tenantId));
    if (!tenantRow?.enabled) return null;
    return { row, standing };
  }

  /**
   * POST /api/device/check: the first of the two steps. Says whose device this would become (the child's first name) and returns the
   * confirmation the redeem must carry; it never uses the code. Every failure (malformed, unknown, used, expired, revoked, another
   * congregation's, no longer eligible) has one answer, names nobody, and counts against the same caps as a redeem.
   */
  async function check(request: AccessRequest & { method?: string }, supplied: unknown):
    Promise<{ ok: true; name: string; confirmation: string } | { ok: false; reason: "code" | "rate-limited" }> {
    const resolved = await input.resolveHost(request);
    requireCookieMutation(request, resolved.origin);
    const tried = await attempt(resolved.tenantId, request);
    if (tried.limited) return { ok: false, reason: "rate-limited" };
    const code = normalizeDeviceCode(supplied), hash = code ? hashDeviceCode(code) : unmatchableCodeHash();
    const found = await withTenantTransaction(input.db, resolved, async tx => {
      const usable = await usableCode(tx, resolved.tenantId, hash);
      return usable ? { name: usable.standing.firstName } : null;
    });
    if (!found) return { ok: false, reason: "code" };
    await tried.release();
    return { ok: true, name: found.name, confirmation: confirmationFor(resolved, hash) };
  }

  /**
   * POST /api/device/redeem: the second step, only with the confirmation the check returned for this code (so neither a link nor a single
   * scripted request signs a browser in). Every failure takes the same answer. The code is never logged or returned.
   */
  async function redeem(request: AccessRequest & { method?: string }, supplied: unknown, confirmation: unknown, userAgent: string | null):
    Promise<{ ok: true; cookies: DeviceCookies } | { ok: false; reason: "code" | "rate-limited" }> {
    const resolved = await input.resolveHost(request);
    requireCookieMutation(request, resolved.origin);
    const tried = await attempt(resolved.tenantId, request);
    if (tried.limited) return { ok: false, reason: "rate-limited" };
    const code = normalizeDeviceCode(supplied), hash = code ? hashDeviceCode(code) : unmatchableCodeHash();
    const previous = await ownSessionToken(request, resolved.origin);
    const result = !code || !confirmed(resolved, hash, confirmation) ? null : await withTenantTransaction(input.db, resolved, async tx => {
      const usable = await usableCode(tx, resolved.tenantId, hash);
      if (!usable) return null;
      const { row, standing } = usable;
      // The account this browser was signed in to is signed out first, in the same transaction, so the child's session never sits beside it.
      if (previous) await tx.delete(s.session).where(eq(s.session.token, previous));
      await tx.update(s.childDeviceCode).set({ redeemedAt: new Date(now()) }).where(and(eq(s.childDeviceCode.tenantId, row.tenantId), eq(s.childDeviceCode.id, row.id)));
      const session = await newSession(tx, standing.identity.userId, standing.until);
      const device = newDeviceToken();
      const inserted = (await tx.execute(sql`insert into ${s.childDevice} (tenant_id, student_id, membership_id, code_id, issuer_membership_id, token_hash, session_id, label)
        values (${row.tenantId}, ${row.studentId}::uuid, ${standing.identity.membershipId}::uuid, ${row.id}::uuid, ${row.issuerMembershipId}::uuid, ${device.hash}, ${session.id}, ${deviceLabel(userAgent)})
        returning id`)) as unknown as { rows: { id: string }[] };
      const made = inserted.rows[0];
      if (!made) return null;
      await audit(tx, { tenantId: row.tenantId, userId: standing.identity.userId, membershipId: standing.identity.membershipId, roleGrantId: standing.identity.grantId, mode: "student" },
        "device.redeem", row.studentId, "child_device", made.id);
      return { session, device, until: standing.until };
    });
    if (!result) return { ok: false, reason: "code" };
    await tried.release();
    return { ok: true, cookies: [await sessionCookie(resolved.origin, result.session.token, result.session.expiresAt), ...deviceCookie(resolved.origin, result.device.token, result.until)] };
  }

  /**
   * POST /api/device/resume: a new session for this device if and only if the device is live, the student is an enabled child, the identity,
   * its student grant and the child's membership are live, and today is on or before the ceremony plus 30 days (the current date, read now).
   * The current token rotates; the token it replaced still answers for 60 seconds with the current session and no new token (a second tab,
   * or a request that raced the first), so two resumes never sign a device out. A token that matches no device is refused without touching
   * any cookie; only a known device that is refused (removed, past its window, its student or account ended) has its cookies cleared.
   */
  async function resume(request: AccessRequest & { method?: string }): Promise<{ ok: true; cookies: DeviceCookies } | { ok: false; limited?: true; cookies: DeviceCookies }> {
    const resolved = await input.resolveHost(request);
    requireCookieMutation(request, resolved.origin);
    const token = deviceTokenOf(request, resolved.origin);
    if (!token) return { ok: false, cookies: [] };
    const tried = await attempt(resolved.tenantId, request);
    if (tried.limited) return { ok: false, limited: true, cookies: [] };
    const tokenHash = hashDeviceToken(token);
    const matches = and(eq(s.childDevice.tenantId, resolved.tenantId), or(eq(s.childDevice.tokenHash, tokenHash), eq(s.childDevice.previousTokenHash, tokenHash)));
    type Outcome = { kind: "unknown" } | { kind: "refused" } | { kind: "stale" } | { kind: "rotated"; session: { token: string; expiresAt: number }; rotated: { token: string }; until: number }
      | { kind: "current"; session: { token: string; expiresAt: number } };
    const outcome = await withTenantTransaction(input.db, resolved, async (tx): Promise<Outcome> => {
      // Student first, then the identity, then the device: the order removing a device and disabling a student use.
      const [peek] = await tx.select({ studentId: s.childDevice.studentId, membershipId: s.childDevice.membershipId }).from(s.childDevice).where(matches);
      if (!peek) return { kind: "unknown" };
      const [tenantRow] = await tx.select({ enabled: s.tenant.enabled }).from(s.tenant).where(eq(s.tenant.id, resolved.tenantId));
      const standing = tenantRow?.enabled ? await childStanding(tx, resolved.tenantId, peek.studentId, peek.membershipId) : null;
      const [device] = await tx.select().from(s.childDevice).where(matches).for("update");
      if (!device) return { kind: "unknown" };
      if (!standing || device.revokedAt || device.studentId !== peek.studentId || device.membershipId !== peek.membershipId) {
        // Audited as the child's own account, under its most recent student grant (kept even when revoked).
        const [child] = await tx.select({ userId: s.membership.userId, grantId: s.roleGrant.id }).from(s.membership)
          .innerJoin(s.roleGrant, and(eq(s.roleGrant.tenantId, s.membership.tenantId), eq(s.roleGrant.membershipId, s.membership.id), eq(s.roleGrant.role, "student")))
          .where(and(eq(s.membership.tenantId, device.tenantId), eq(s.membership.id, device.membershipId))).orderBy(desc(s.roleGrant.createdAt)).limit(1);
        if (child) await audit(tx, { tenantId: device.tenantId, userId: child.userId, membershipId: device.membershipId, roleGrantId: child.grantId, mode: "student" },
          "device.resume-refused", device.studentId, "child_device", device.id);
        return { kind: "refused" };
      }
      if (device.tokenHash !== tokenHash) {
        // The token the last resume replaced: inside its 60 seconds it gets the current session again, without another rotation.
        if (!device.previousValidUntil || device.previousValidUntil.getTime() <= now() || !device.sessionId) return { kind: "stale" };
        const [current] = await tx.select({ token: s.session.token, expiresAt: s.session.expiresAt }).from(s.session)
          .where(and(eq(s.session.id, device.sessionId), eq(s.session.userId, standing.identity.userId), gt(s.session.expiresAt, new Date(now()))));
        return current ? { kind: "current", session: { token: current.token, expiresAt: current.expiresAt.getTime() } } : { kind: "stale" };
      }
      const session = await newSession(tx, standing.identity.userId, standing.until);
      const rotated = newDeviceToken();
      // The guard keeps the replaced token and session as the previous ones for 60 seconds; the session before those is deleted (0070).
      await tx.update(s.childDevice).set({ tokenHash: rotated.hash, sessionId: session.id, lastUsedAt: new Date(now()) })
        .where(and(eq(s.childDevice.tenantId, device.tenantId), eq(s.childDevice.id, device.id), isNull(s.childDevice.revokedAt)));
      return { kind: "rotated", session, rotated, until: standing.until };
    });
    // Only a token that matches no device counts against the caps.
    if (outcome.kind !== "unknown") await tried.release();
    if (outcome.kind === "rotated") return { ok: true, cookies: [await sessionCookie(resolved.origin, outcome.session.token, outcome.session.expiresAt), ...deviceCookie(resolved.origin, outcome.rotated.token, outcome.until)] };
    if (outcome.kind === "current") return { ok: true, cookies: [await sessionCookie(resolved.origin, outcome.session.token, outcome.session.expiresAt)] };
    return { ok: false, cookies: outcome.kind === "refused" ? clearCookies(resolved.origin) : [] };
  }

  /** POST /api/device/forget, the first step of Sign out on the child's device: removes this device (its session goes with it) and clears its cookies. */
  async function forget(request: AccessRequest & { method?: string }): Promise<DeviceCookies> {
    const resolved = await input.resolveHost(request);
    requireCookieMutation(request, resolved.origin);
    const token = deviceTokenOf(request, resolved.origin);
    if (token) await withTenantTransaction(input.db, resolved, async tx => {
      const [device] = await tx.update(s.childDevice).set({ revokedAt: new Date(now()) })
        .where(and(eq(s.childDevice.tenantId, resolved.tenantId), or(eq(s.childDevice.tokenHash, hashDeviceToken(token)), eq(s.childDevice.previousTokenHash, hashDeviceToken(token))), isNull(s.childDevice.revokedAt)))
        .returning({ id: s.childDevice.id, studentId: s.childDevice.studentId, membershipId: s.childDevice.membershipId, tenantId: s.childDevice.tenantId });
      if (!device) return;
      const [child] = await tx.select({ userId: s.membership.userId, grantId: s.roleGrant.id }).from(s.membership)
        .innerJoin(s.roleGrant, and(eq(s.roleGrant.tenantId, s.membership.tenantId), eq(s.roleGrant.membershipId, s.membership.id), eq(s.roleGrant.role, "student")))
        .where(and(eq(s.membership.tenantId, device.tenantId), eq(s.membership.id, device.membershipId))).orderBy(desc(s.roleGrant.createdAt)).limit(1);
      if (child) await audit(tx, { tenantId: device.tenantId, userId: child.userId, membershipId: device.membershipId, roleGrantId: child.grantId, mode: "student" },
        "device.remove", device.studentId, "child_device", device.id);
    });
    // The session cookie stays for Sign out to end whatever session is left (the device's own is already gone with the device).
    return clearCookies(resolved.origin, false);
  }

  /**
   * Sign out (POST /api/auth/sign-out) on a device: the device holding this session is removed too, so "Sign out" on the child's device ends it
   * even from a page that never sees the /api/device cookie. Nothing happens for any other session.
   */
  async function endSessionDevice(request: AccessRequest): Promise<void> {
    const headers = new Headers(request.headers); headers.delete("authorization");
    const proof = await input.auth.api.getSession({ headers, query: { disableCookieCache: true, disableRefresh: true } }).catch(() => null);
    if (!proof || !isDeviceAccountAddress(proof.user.email)) return;
    const resolved = await input.resolveHost(request);
    await withTenantTransaction(input.db, resolved, async tx => {
      const [device] = await tx.update(s.childDevice).set({ revokedAt: new Date(now()) })
        .where(and(eq(s.childDevice.tenantId, resolved.tenantId), or(eq(s.childDevice.sessionId, proof.session.id), eq(s.childDevice.previousSessionId, proof.session.id)), isNull(s.childDevice.revokedAt)))
        .returning({ id: s.childDevice.id, studentId: s.childDevice.studentId, membershipId: s.childDevice.membershipId });
      if (!device) return;
      const [grant] = await tx.select({ id: s.roleGrant.id }).from(s.roleGrant).where(and(eq(s.roleGrant.tenantId, resolved.tenantId), eq(s.roleGrant.membershipId, device.membershipId),
        eq(s.roleGrant.role, "student"))).orderBy(desc(s.roleGrant.createdAt)).limit(1);
      if (grant) await audit(tx, { tenantId: resolved.tenantId, userId: proof.user.id, membershipId: device.membershipId, roleGrantId: grant.id, mode: "student" },
        "device.remove", device.studentId, "child_device", device.id);
    });
  }

  /** GET /api/child-devices/self: whether this session is a child's device account, and the child's first name for the Account page. */
  async function self(request: AccessRequest) {
    return input.access.withVerifiedIdentity(request, { intent: "read" }, async (tx, identity) => {
      if (!isReservedAddress(identity.email) || !identity.membership) return { device: false as const, name: null };
      const [row] = await tx.select({ firstName: s.student.firstName }).from(s.studentIdentity)
        .innerJoin(s.roleGrant, and(eq(s.roleGrant.tenantId, s.studentIdentity.tenantId), eq(s.roleGrant.id, s.studentIdentity.roleGrantId)))
        .innerJoin(s.student, and(eq(s.student.tenantId, s.studentIdentity.tenantId), eq(s.student.id, s.studentIdentity.studentId)))
        .where(and(eq(s.studentIdentity.tenantId, identity.tenantId), eq(s.roleGrant.membershipId, identity.membership.id), isNull(s.studentIdentity.revokedAt), isNull(s.roleGrant.revokedAt))).limit(1);
      return { device: true as const, name: row?.firstName ?? null };
    });
  }

  return Object.freeze({ issue, list, remove, check, redeem, resume, forget, endSessionDevice, self, clearCookies });
}
export type DeviceService = ReturnType<typeof createDeviceService>;
