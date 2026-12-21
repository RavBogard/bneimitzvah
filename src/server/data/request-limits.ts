import "server-only";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type { PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { AccessDatabase } from "../access/types";
import { rateLimit } from "../db/auth-schema";

/**
 * Request caps on the sign-in SDK's own database-backed limiter table (`rate_limit`, global, one row per key, counted in place), so
 * nothing new is installed or created. Each cap is a fixed window: the row holds the window's start in `last_request` and its count;
 * the first request of a new window sets the count back to 1. One upsert per request, atomic on the key's unique index, so a burst
 * of concurrent requests cannot slip past. The SDK's own keys are an address and a path; every key here starts with "portal:".
 *
 * Sizing (2026-12-21):
 * - Signed-in writes, per account: 600 in 10 minutes. Offline replay is a handful of requests whatever the gap: practice days go in
 *   batches of 31 (a 14-day offline window is one request) and course and preference progress each sync as one whole-state write.
 *   Ordinary use is at most a write every second or two (a verse mark, an autosave), so 600 in 10 minutes is about ten times that.
 * - The portal MCP: 300 a minute per connection and 600 a minute per account (an account may hold a few connections). A long roster
 *   or setup run calls one tool at a time, well under a request a second; an assistant that fans out a few calls at once stays under too.
 * - The honoree guest page, per network (the platform's client address, an IPv6 address by its /64): 120 in 10 minutes. A family
 *   opening links on one congregation Wi-Fi during a service stays far below it; tokens cannot be guessed, so it caps load, not guessing.
 *   Off the platform (no platform address header) the guest cap is skipped rather than putting every guest in one bucket.
 * - A refused request does not count: a window's count stops one past its cap.
 * - Rows older than a day are deleted by the daily practice sweep (sweepRequestLimits).
 */
export const REQUEST_LIMITS = Object.freeze({
  accountWrites: Object.freeze({ name: "account-writes", max: 600, windowMs: 10 * 60_000 }),
  mcpConnection: Object.freeze({ name: "mcp-connection", max: 300, windowMs: 60_000 }),
  mcpAccount: Object.freeze({ name: "mcp-account", max: 600, windowMs: 60_000 }),
  honoreeNetwork: Object.freeze({ name: "honoree-network", max: 120, windowMs: 10 * 60_000 }),
});
export type RequestLimit = Readonly<{ name: string; max: number; windowMs: number }>;

/** What a limited request is told: plain words, with the wait. */
export const LIMITED_MESSAGE = "Too many requests. Wait a few minutes, then try again.";

/**
 * Count one request against `limit` for `subject` (an opaque id or an HMAC, never an address or an email) and answer whether it is
 * within the cap. A refused request is not counted (the count stops at one past the cap), and the client stays limited until the window
 * ends.
 */
export async function admitRequest<Q extends PgQueryResultHKT>(db: AccessDatabase<Q>, limit: RequestLimit, subject: string, now = Date.now()): Promise<boolean> {
  const start = Math.floor(now / limit.windowMs) * limit.windowMs;
  const [row] = await db.insert(rateLimit).values({ id: randomUUID(), key: `portal:${limit.name}:${subject}`, count: 1, lastRequest: start })
    .onConflictDoUpdate({ target: rateLimit.key, set: {
      count: sql`case when ${rateLimit.lastRequest} = excluded.last_request then least(${rateLimit.count} + 1, ${limit.max + 1}) else 1 end`,
      lastRequest: sql`excluded.last_request`,
    } }).returning({ count: rateLimit.count });
  return Number(row?.count ?? Infinity) <= limit.max;
}

/**
 * The daily practice sweep's last step: deletes every rate_limit row, the sign-in SDK's and these, whose window started (or, for the
 * SDK's, whose last request came) over a day ago. No window here or in the SDK is longer than an hour. Returns how many went.
 */
export async function sweepRequestLimits<Q extends PgQueryResultHKT>(db: AccessDatabase<Q>, now = Date.now()): Promise<number> {
  const rows = await db.delete(rateLimit).where(sql`${rateLimit.lastRequest} < ${now - 86_400_000}`).returning({ id: rateLimit.id });
  return rows.length;
}
