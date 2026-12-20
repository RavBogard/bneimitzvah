import type { AuthDestination } from "./sign-in-boundary";
import { returnAddress } from "../../lib/site/return-address";
export const roleNames = { student: "Student", parent: "Parent", tutor: "Tutor", admin: "Rabbi / admin" } as const;
export type Role = keyof typeof roleNames;
/** What each role is for, as the app words it beside the role's name. */
export const roleTasks: Record<Role, string> = { student: "your assigned reading", parent: "your child’s preparation and practice", tutor: "the students you teach", admin: "students, people and setup" };
/** `saved`: the account keeps its own saved readings; `approver`: it may approve account requests (Release 1.4). */
export type SessionSummary = Readonly<{ membershipAvailable: boolean; roles: readonly Role[]; saved: boolean; approver: boolean; sessionBinding: string }>;
/**
 * What the home's door names (Readings for everyone E3), from GET /api/session/door: the student's pinned reading and how many verses they have got,
 * a parent's first child, a tutor's nearest student (names and ceremony dates only), and how many readings the person keeps.
 */
export type SessionDoor = Readonly<{ pinned: Readonly<{ name: string; date: string; got: number; total: number }> | null; child: Readonly<{ name: string; date: string }> | null;
  nearest: Readonly<{ name: string; date: string }> | null; count: number }>;
export type InvitationReview = Readonly<{ role: "student" | "parent" | "tutor"; student: { firstName: string; lastName: string } | null; expiresAt: string; reviewBinding: string }>;

export class PortalRequestError extends Error {
  constructor(readonly status: number) { super("Portal request unavailable"); }
}
const unavailable = (): never => { throw new PortalRequestError(503); };
function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== keys.length || Object.keys(value).some(key => !keys.includes(key))) return unavailable();
  return value as Record<string, unknown>;
}
function role(value: unknown): Role {
  if (typeof value !== "string" || !Object.hasOwn(roleNames, value)) return unavailable();
  return value as Role;
}
/**
 * The session summary, with the first sign-in's membership made (plan D1): a summary with no membership is answered by one
 * POST /api/session/begin, whose summary is used instead, so a fresh sign-in has its shelf before any page decides what to
 * show. A refusal of that POST (signed out, disabled) is the caller's to handle; any other failure keeps the first summary.
 * `request` is the caller's own requestPortal binding, so a page's test harness that replaces it is honoured here too.
 */
export async function fetchSession(request: typeof requestPortal, signal?: AbortSignal): Promise<SessionSummary> {
  const first = parseSession(await request("/api/session", undefined, signal));
  if (first.membershipAvailable) return first;
  try { return parseSession(await request("/api/session/begin", {}, signal)); }
  catch (error) { if (error instanceof PortalRequestError && (error.status === 401 || error.status === 403)) throw error; return first; }
}
export function parseSession(value: unknown): SessionSummary {
  const row = record(value, ["membershipAvailable", "roles", "saved", "approver", "sessionBinding"]);
  if (typeof row.membershipAvailable !== "boolean" || !Array.isArray(row.roles) || row.roles.length > 4 || typeof row.saved !== "boolean" || typeof row.approver !== "boolean"
    || typeof row.sessionBinding !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(row.sessionBinding)) return unavailable();
  const roles = row.roles.map(role);
  // A saved layer and approving both need a membership; approving also needs an admin or tutor role. An approved member may hold no role at all.
  if (new Set(roles).size !== roles.length || (!row.membershipAvailable && (roles.length || row.saved || row.approver))
    || (row.approver && !roles.some(item => item === "admin" || item === "tutor"))) return unavailable();
  return { membershipAvailable: row.membershipAvailable, roles, saved: row.saved, approver: row.approver, sessionBinding: row.sessionBinding };
}
const plainName = (value: unknown) => typeof value === "string" && value.trim().length > 0 && value.length <= 240 && !/[\x00-\x1f\x7f]/.test(value);
const isoDate = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`));
const count = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 100_000;
function named(value: unknown): { name: string; date: string } | null {
  if (value === null) return null;
  const row = record(value, ["name", "date"]);
  if (!plainName(row.name) || !isoDate(row.date)) return unavailable();
  return { name: row.name as string, date: row.date as string };
}
export function parseDoor(value: unknown): SessionDoor {
  const row = record(value, ["pinned", "child", "nearest", "count"]);
  if (!count(row.count)) return unavailable();
  let pinned: SessionDoor["pinned"] = null;
  if (row.pinned !== null) {
    const item = record(row.pinned, ["name", "date", "got", "total"]);
    if (!plainName(item.name) || !isoDate(item.date) || !count(item.got) || !count(item.total) || (item.got as number) > (item.total as number)) return unavailable();
    pinned = { name: item.name as string, date: item.date as string, got: item.got as number, total: item.total as number };
  }
  return { pinned, child: named(row.child), nearest: named(row.nearest), count: row.count as number };
}
/** The door's facts, asked for once the home knows who is signed in; a failure leaves the door as it was (the door never blocks the page). */
export const fetchDoor = async (request: typeof requestPortal, signal?: AbortSignal): Promise<SessionDoor> => parseDoor(await request("/api/session/door", undefined, signal));
export function parseInvitation(value: unknown): InvitationReview {
  const row = record(value, ["role", "student", "expiresAt", "requiresConfirmation", "reviewBinding"]), intendedRole = role(row.role);
  if (intendedRole === "admin" || row.requiresConfirmation !== true || typeof row.expiresAt !== "string" || !Number.isFinite(Date.parse(row.expiresAt))
    || typeof row.reviewBinding !== "string" || !/^[1-9][0-9]{0,15}\.[A-Za-z0-9_-]{43}$/.test(row.reviewBinding)) return unavailable();
  let student = null;
  if (intendedRole === "tutor") { if (row.student !== null) return unavailable(); }
  else {
    const target = record(row.student, ["firstName", "lastName"]);
    for (const value of [target.firstName, target.lastName]) if (typeof value !== "string" || !value.trim() || value.length > 100 || /[\x00-\x1f\x7f]/.test(value)) return unavailable();
    student = { firstName: target.firstName as string, lastName: target.lastName as string };
  }
  return { role: intendedRole, student, expiresAt: row.expiresAt, reviewBinding: row.reviewBinding };
}
export type GoogleChallenge = Readonly<{ challengeId: string; nonce: string; csrfToken: string; clientId: string; expiresAt: number }>;
export function parseGoogleChallenge(value: unknown): GoogleChallenge {
  const row = record(value, ["challengeId", "nonce", "csrfToken", "clientId", "expiresAt"]);
  for (const key of ["challengeId", "nonce", "csrfToken"]) if (typeof row[key] !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(row[key] as string)) return unavailable();
  if (typeof row.clientId !== "string" || !/^[A-Za-z0-9._-]{1,256}$/.test(row.clientId) || !Number.isSafeInteger(row.expiresAt)
    || Number(row.expiresAt) <= Date.now() || Number(row.expiresAt) > Date.now() + 300_000) return unavailable();
  return row as GoogleChallenge;
}
export function parseAuthResult(value: unknown): AuthDestination {
  const row = record(value, ["ok", "next"]);
  if (row.ok !== true || (row.next !== "/" && row.next !== "/mine" && row.next !== "/invitations/accept" && row.next !== "/account")) return unavailable();
  return row.next;
}
/** The typed code's answer (N20): a fixed landing, or the return address this device sealed when it asked for the email. */
export function parseCodeResult(value: unknown): string {
  const row = record(value, ["ok", "next"]);
  if (row.ok !== true) return unavailable();
  if (row.next === "/" || row.next === "/mine" || row.next === "/invitations/accept" || row.next === "/account") return row.next;
  return returnAddress(row.next) ?? unavailable();
}
/** Redirect-mode Google: only Google's own authorization endpoint may be navigated to. */
export function parseGoogleRedirect(value: unknown): string {
  const row = record(value, ["url"]);
  if (typeof row.url !== "string" || row.url.length > 4096 || !row.url.startsWith("https://accounts.google.com/o/oauth2/v2/auth?")) return unavailable();
  try {
    const url = new URL(row.url);
    if (url.origin !== "https://accounts.google.com" || url.pathname !== "/o/oauth2/v2/auth" || url.username || url.password || url.hash) return unavailable();
    return url.href;
  } catch { return unavailable(); }
}
export function parseAcknowledgement(value: unknown, key: "requested" | "ok") {
  if (record(value, [key])[key] !== true) return unavailable();
}
export function parseAcceptance(value: unknown) {
  const row = record(value, ["inviteId", "role", "studentId"]), intendedRole = role(row.role);
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (intendedRole === "admin" || typeof row.inviteId !== "string" || !uuid.test(row.inviteId)
    || (intendedRole === "tutor" ? row.studentId !== null : typeof row.studentId !== "string" || !uuid.test(row.studentId))) return unavailable();
}

// A closed endpoint set prevents callers from turning this helper into an
// arbitrary fetch/redirect surface. No response diagnostics cross the boundary.
type Endpoint = "/api/profile/name" | `/api/profile/name?${string}` | "/api/profile/pronouns" | `/api/profile/pronouns?${string}` | "/api/session" | "/api/session/begin" | "/api/session/door" | "/api/auth/sign-in/social" | "/api/auth/google/challenge" | "/api/auth/google/redirect" | "/api/auth/sign-in/magic-link" | "/api/auth/sign-in/code" | "/api/auth/sign-out" | "/api/invitations/pending" | "/api/invitations/accept"
  | "/api/device/check" | "/api/device/redeem" | "/api/device/resume" | "/api/device/forget" | "/api/child-devices/self";
const endpoints = new Set<string>(["/api/profile/name", "/api/session", "/api/session/begin", "/api/session/door", "/api/auth/sign-in/social", "/api/auth/google/challenge", "/api/auth/google/redirect", "/api/auth/sign-in/magic-link", "/api/auth/sign-in/code", "/api/auth/sign-out", "/api/invitations/pending", "/api/invitations/accept",
  "/api/device/check", "/api/device/redeem", "/api/device/resume", "/api/device/forget", "/api/child-devices/self"]);

/**
 * A child's device (2026-12-20): the device token cookie is HttpOnly and reaches only /api/device; a plain `portal_device_hint=1`
 * cookie says one is there. When the session check answers 401 on such a device, one POST /api/device/resume (shared by every caller
 * at that moment, and taken in turn across this browser's tabs with a Web Lock where there is one) asks for a new session, and the check
 * is read once more. A tab that waited for the lock reads the session first, since another tab may have resumed already. A refused
 * resume is remembered here, so the signed-out page can say to ask for a new code.
 */
let deviceEnded = false, resuming: Promise<boolean> | null = null;
export const deviceSignInEnded = () => deviceEnded;
export const deviceHint = () => typeof document !== "undefined" && document.cookie.split(";").some(part => part.trim() === "portal_device_hint=1");
function resumeDevice(signal?: AbortSignal): Promise<boolean> {
  const run = async () => {
    try { await send("/api/session", undefined, signal); return true; } catch { /* Still signed out: resume below. */ }
    return send("/api/device/resume", {}, signal).then(() => true, (error: unknown) => {
      // "Ask for a new code" only when the server ended this device: it clears the hint cookie then, and leaves it for a token it does not know.
      if (error instanceof PortalRequestError && error.status === 401 && !deviceHint()) deviceEnded = true;
      return false;
    });
  };
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  resuming ??= (locks ? locks.request("portal-device-resume", run) : run()).finally(() => { resuming = null; });
  return resuming;
}
export async function requestPortal(endpoint: Endpoint, body?: Record<string, unknown>, signal?: AbortSignal, sessionBinding?: string): Promise<unknown> {
  try { return await send(endpoint, body, signal, sessionBinding); }
  catch (error) {
    if (!(endpoint === "/api/session" && body === undefined && error instanceof PortalRequestError && error.status === 401 && deviceHint())) throw error;
    if (!await resumeDevice(signal)) throw error;
    return send(endpoint, body, signal, sessionBinding);
  }
}
async function send(endpoint: Endpoint, body?: Record<string, unknown>, signal?: AbortSignal, sessionBinding?: string): Promise<unknown> {
  // Profile reads deliberately carry a subject query; writes use only the exact
  // private path. A query can never broaden the helper into another path/origin.
  const profileEndpoint = typeof endpoint === "string" && (body === undefined
    ? (endpoint.startsWith("/api/profile/pronouns?") || endpoint.startsWith("/api/profile/name?")) && !/[\x00-\x20#\\]/.test(endpoint)
    : endpoint === "/api/profile/pronouns");
  if (!endpoints.has(endpoint) && !profileEndpoint) return unavailable();
  const controller = new AbortController(), abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(abort, 12_000);
  try {
    const headers: Record<string, string> = { accept: "application/json" };
    if (body !== undefined) headers["content-type"] = "application/json";
    if (sessionBinding && (endpoint === "/api/profile/name" || endpoint.startsWith("/api/profile/name?"))) headers["X-Session-Binding"] = sessionBinding;
    const response = await fetch(endpoint, { method: body === undefined ? "GET" : "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
      referrerPolicy: "no-referrer", signal: controller.signal, headers,
      body: body === undefined ? undefined : JSON.stringify(body) });
    if (!response.ok) throw new PortalRequestError([400, 401, 403, 404, 409, 429, 503].includes(response.status) ? response.status : 503);
    if (!response.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return unavailable();
    // Known entry DTOs are small. Never buffer an arbitrary provider payload.
    const reader = response.body?.getReader();
    if (!reader) return unavailable();
    const chunks: Uint8Array[] = []; let size = 0;
    try {
      for (;;) {
        const next = await reader.read(); if (next.done) break;
        size += next.value.byteLength;
        if (size > 16_384) { await reader.cancel(); return unavailable(); }
        chunks.push(next.value);
      }
    } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch (error) { if (error instanceof PortalRequestError) throw error; return unavailable(); }
  finally { clearTimeout(timeout); signal?.removeEventListener("abort", abort); }
}
