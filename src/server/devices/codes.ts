import { createHash, randomBytes, randomInt } from "node:crypto";

/**
 * A child's one-time device code (Daniel 2026-12-20): ten characters from an alphabet without look-alikes (no 0, O, 1, I or L), shown
 * in two groups of five. 31^10 is about 8 x 10^14 codes; a code lives 15 minutes, works once, and wrong tries are capped per network
 * and per congregation, so guessing is not a way in. Only the SHA-256 hash is stored.
 */
export const DEVICE_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const DEVICE_CODE_LENGTH = 10;
export const DEVICE_CODE_LIFETIME_MS = 15 * 60_000;
/** At most this many codes an hour for one student. */
export const DEVICE_CODES_PER_HOUR = 5;
const CODE_SHAPE = new RegExp(`^[${DEVICE_CODE_ALPHABET}]{${DEVICE_CODE_LENGTH}}$`);

export function newDeviceCode(): string {
  let code = "";
  for (let index = 0; index < DEVICE_CODE_LENGTH; index++) code += DEVICE_CODE_ALPHABET[randomInt(DEVICE_CODE_ALPHABET.length)];
  return code;
}

/** "ABCDE FGHJK": the code as people read it. */
export function formatDeviceCode(code: string): string {
  return `${code.slice(0, 5)} ${code.slice(5)}`;
}

/**
 * The code as typed: case, spaces and hyphens do not matter (a QR's fragment carries it bare). Anything else that is not exactly ten
 * characters of the alphabet answers null; the caller still runs the same lookup with a hash that matches nothing.
 */
export function normalizeDeviceCode(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const code = value.replace(/[\s-]+/g, "").toUpperCase();
  return CODE_SHAPE.test(code) ? code : null;
}

export function hashDeviceCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

/** A hash no code has, for the lookup a malformed code still makes, so every failure takes the same path. */
export function unmatchableCodeHash(): string {
  return createHash("sha256").update(`unmatchable:${randomBytes(32).toString("hex")}`).digest("hex");
}

/** The device token kept in the browser's /api/device cookie: 32 random bytes; only its SHA-256 hash is stored. */
export function newDeviceToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashDeviceToken(token) };
}
export const DEVICE_TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;
export function hashDeviceToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
/** A Better Auth-shaped id or session token: 32 characters of [A-Za-z0-9]. */
export function newAuthId(): string {
  let value = "";
  for (let index = 0; index < 32; index++) value += BASE62[randomInt(BASE62.length)];
  return value;
}

/**
 * The last moment a child's device may hold or regain a session: the end of the ceremony date plus 30 days. It is computed from the
 * student's current ceremony date at every resume, so a moved date moves the end. The day ends at 12:00 UTC the next day, which is
 * after midnight in every United States time zone, so the 30th day is never cut short.
 */
export function deviceWindowEnd(ceremonyDate: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ceremonyDate);
  if (!match) return 0;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + 31, 12);
}

/** A coarse kind of device from its user agent, from a closed list; the agent itself is never stored. */
export function deviceLabel(userAgent: string | null): "iPhone" | "iPad" | "Android phone" | "Android tablet" | "Mac" | "Windows computer" | "Chromebook" | "Linux computer" | "Device" {
  const agent = typeof userAgent === "string" ? userAgent.slice(0, 512) : "";
  if (/iPhone|iPod/.test(agent)) return "iPhone";
  if (/iPad/.test(agent)) return "iPad";
  if (/Android/.test(agent)) return /Mobile/.test(agent) ? "Android phone" : "Android tablet";
  if (/CrOS/.test(agent)) return "Chromebook";
  // iPadOS asks for desktop pages with a Mac agent; a touch Mac is still called a Mac here.
  if (/Macintosh|Mac OS X/.test(agent)) return "Mac";
  if (/Windows/.test(agent)) return "Windows computer";
  if (/Linux/.test(agent)) return "Linux computer";
  return "Device";
}
