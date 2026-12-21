import { afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { like } from "drizzle-orm";
import * as s from "../../src/server/db/index";
import { admitRequest, REQUEST_LIMITS, sweepRequestLimits } from "../../src/server/data/request-limits";
import { createHttpDispatcher } from "../../src/server/http/dispatch";
import { portalRoutesFixture } from "./portal-routes-fixture";
import { honoreeFixture } from "./honoree-fixture";
import { closeMcpFixtures, mcpFixture } from "./mcp-fixture";

// Request caps (2026-12-21): signed-in writes per account, the portal MCP per connection and per account, and the honoree guest
// page per network. Each is a fixed window on the sign-in SDK's own rate_limit table. Counters are pushed to the cap directly
// rather than by hundreds of requests.
const closers: (() => Promise<void>)[] = [];
afterEach(async () => { vi.restoreAllMocks(); for (const close of closers.splice(0)) await close(); await closeMcpFixtures(); });

async function limited(response: Response) {
  expect(response.status).toBe(429);
  expect(response.headers.get("retry-after")).toBe("60");
  expect(response.headers.get("cache-control")).toContain("no-store");
  const body = await response.json();
  expect(typeof (body.message ?? body.error?.message)).toBe("string");
}

it("counts in a fixed window, atomically, and starts again in the next window", async () => {
  const f = await portalRoutesFixture(); closers.push(() => f.client.close());
  const limit = { name: "synthetic-test", max: 3, windowMs: 60_000 }, at = 1_800_000_000_000;
  const answers = await Promise.all([0, 1, 2, 3, 4].map(() => admitRequest(f.db, limit, "subject-a", at)));
  expect(answers.filter(Boolean)).toHaveLength(3);
  expect(await admitRequest(f.db, limit, "subject-b", at)).toBe(true);
  expect(await admitRequest(f.db, limit, "subject-a", at + 60_000)).toBe(true);
  const keys = (await f.db.select({ key: s.rateLimit.key }).from(s.rateLimit).where(like(s.rateLimit.key, "portal:synthetic-test:%"))).map(row => row.key).sort();
  expect(keys).toEqual(["portal:synthetic-test:subject-a", "portal:synthetic-test:subject-b"]);
  // Refused requests do not count: the window's count stops one past the cap.
  for (let i = 0; i < 5; i++) expect(await admitRequest(f.db, limit, "subject-c", at)).toBe(i < 3);
  const [row] = await f.db.select({ count: s.rateLimit.count }).from(s.rateLimit).where(like(s.rateLimit.key, "portal:synthetic-test:subject-c"));
  expect(row.count).toBe(4);
});

it("sweeps rate_limit rows whose window is over a day old, the sign-in SDK's too, and keeps current ones", async () => {
  const f = await portalRoutesFixture(); closers.push(() => f.client.close());
  const limit = { name: "synthetic-sweep", max: 3, windowMs: 60_000 }, at = 1_800_000_000_000;
  await admitRequest(f.db, limit, "old", at - 2 * 86_400_000);
  await admitRequest(f.db, limit, "new", at - 60_000);
  await f.db.insert(s.rateLimit).values({ id: "synthetic-sdk-row", key: "203.0.113.9/sign-in", count: 1, lastRequest: at - 3 * 86_400_000 });
  expect(await sweepRequestLimits(f.db, at)).toBeGreaterThanOrEqual(2);
  const keys = (await f.db.select({ key: s.rateLimit.key }).from(s.rateLimit)).map(row => row.key);
  expect(keys).toContain("portal:synthetic-sweep:new");
  expect(keys).not.toContain("portal:synthetic-sweep:old");
  expect(keys).not.toContain("203.0.113.9/sign-in");
});

it("caps an account's signed-in writes with a 429 and a plain message, and leaves its reads and other accounts alone", async () => {
  const f = await portalRoutesFixture(); closers.push(() => f.client.close());
  const dispatch = createHttpDispatcher(async action => action(f.runtime));
  const binding = (await f.runtime.portal.sessionSummary(f.request("/api/session", { who: "admin" }))).sessionBinding;
  const options = { who: "admin" as const, headers: { "X-Session-Binding": binding } };
  const write = () => dispatch(f.request("/api/profile/name", { ...options, body: { name: "Synthetic Name", expectedRevision: 0 } }));
  // Fill the admin's window to the cap: the next write is refused before any work, and nothing is written.
  for (let i = 0; i < 3; i++) await admitRequest(f.db, REQUEST_LIMITS.accountWrites, f.identities.admin.id);
  await f.db.update(s.rateLimit).set({ count: REQUEST_LIMITS.accountWrites.max }).where(like(s.rateLimit.key, `portal:account-writes:${f.identities.admin.id}`));
  await limited(await write());
  expect((await dispatch(f.request("/api/profile/name", options))).status).toBe(200);
  const learner = await f.runtime.portal.sessionSummary(f.request("/api/session", { who: "learner" }));
  expect((await dispatch(f.request("/api/profile/name", { who: "learner", headers: { "X-Session-Binding": learner.sessionBinding }, body: { name: "Other Name", expectedRevision: 0 } }))).status).toBe(200);
  // The next window starts afresh.
  await f.db.update(s.rateLimit).set({ lastRequest: 0 }).where(like(s.rateLimit.key, `portal:account-writes:${f.identities.admin.id}`));
  expect((await write()).status).toBe(200);
});

it("caps the honoree guest page per network, an IPv6 address by its /64, from the platform's address header only", async () => {
  const f = await honoreeFixture(); closers.push(() => f.client.close());
  const issued = await f.issue(), origin = "http://localhost:3000";
  const dispatch = createHttpDispatcher(action => action({ ...f.runtime, honoree: f.honoree }));
  const read = (address: string, extra: Record<string, string> = {}) => dispatch(new Request(origin + "/api/honoree/read", { method: "POST",
    headers: { origin, "content-type": "application/json", "x-vercel-forwarded-for": address, ...extra }, body: JSON.stringify({ token: issued.token }) }));
  const probe = (address: string) => ({ headers: new Headers({ "x-vercel-forwarded-for": address }) }) as Request;
  for (let i = 0; i < REQUEST_LIMITS.honoreeNetwork.max; i++) expect(await f.honoree.admitGuest(probe("2001:db8:1:2::5"))).toBe(true);
  // Another address in the same /64 is the same network; a client's own x-forwarded-for changes nothing.
  await limited(await read("2001:db8:1:2:ffff::9", { "x-forwarded-for": "198.51.100.7" }));
  expect((await read("2001:db8:1:3::5")).status).toBe(200);
  expect((await read("198.51.100.7")).status).toBe(200);
  // Only HMACs of networks are stored, never an address.
  const keys = (await f.owner(() => f.db.select({ key: s.rateLimit.key }).from(s.rateLimit).where(like(s.rateLimit.key, "portal:honoree-network:%")))).map(row => row.key);
  expect(keys.length).toBe(3);
  for (const key of keys) expect(key).toMatch(/^portal:honoree-network:[a-f0-9]{64}$/);
  // Off the platform (no platform header) the cap is skipped, never one shared bucket: a client's own x-forwarded-for is not read.
  for (let i = 0; i < REQUEST_LIMITS.honoreeNetwork.max + 2; i++) expect(await f.honoree.admitGuest({ headers: new Headers({ "x-forwarded-for": "198.51.100.7" }) } as Request)).toBe(true);
  expect((await f.owner(() => f.db.select({ key: s.rateLimit.key }).from(s.rateLimit).where(like(s.rateLimit.key, "portal:honoree-network:%")))).length).toBe(3);
});

it("caps the portal MCP per connection and per account with a 429 before the request is read", async () => {
  const t = await mcpFixture();
  await t.google("admin");
  const tokens = await t.connect("admin");
  expect((await t.rpc(tokens.access_token, "tools/list")).status).toBe(200);
  const rows = () => t.f.owner(() => t.f.db.select().from(s.rateLimit).where(like(s.rateLimit.key, "portal:mcp-%")));
  const [connection] = (await rows()).filter(row => row.key.startsWith("portal:mcp-connection:"));
  const [account] = (await rows()).filter(row => row.key.startsWith("portal:mcp-account:"));
  expect(connection && account).toBeTruthy();
  await t.f.owner(() => t.f.db.update(s.rateLimit).set({ count: REQUEST_LIMITS.mcpConnection.max }).where(like(s.rateLimit.key, connection.key)));
  const refused = await t.rpc(tokens.access_token, "tools/list");
  expect(refused.status).toBe(429); expect(refused.headers.get("retry-after")).toBe("60");
  await t.f.owner(() => t.f.db.update(s.rateLimit).set({ count: 0 }).where(like(s.rateLimit.key, connection.key)));
  expect((await t.rpc(tokens.access_token, "tools/list")).status).toBe(200);
  await t.f.owner(() => t.f.db.update(s.rateLimit).set({ count: REQUEST_LIMITS.mcpAccount.max }).where(like(s.rateLimit.key, account.key)));
  expect((await t.rpc(tokens.access_token, "tools/list")).status).toBe(429);
});
