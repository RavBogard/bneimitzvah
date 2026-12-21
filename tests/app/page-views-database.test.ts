import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { sql } from "drizzle-orm";
import { afterEach, expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { accessFixture } from "./access-fixture";
import { withTenantTransaction } from "../../src/server/db/runtime";
import { countPublicPageView } from "../../src/server/data/page-views";

// The public page-view counter (release 1.5, "path and day only"), on the course-progress database test's model.
const TABLE = "public_page_view_day";
const opened: { client: { close(): Promise<void> } }[] = [];
afterEach(async () => { await Promise.all(opened.splice(0).map(f => f.client.close())); });

test("the checks hold the path to a lowercase slash-and-hyphen shape, the count above zero and the key to one row per day and path", async () => {
  const client = new PGlite();
  try {
    await migrate(drizzle(client), { migrationsFolder: "src/server/db/migrations" });
    const insert = (path: string, views = 1, day = "2026-10-23", tenant = "crc") => client.query(`insert into ${TABLE}(tenant_id,day,path,views) values($1,$2,$3,$4)`, [tenant, day, path, views]);
    for (const bad of ["", "/", "read", "/Read", "/read?reading=noach", "/read#x", "/read/", "//read", "/read//noach", "/read/no ach", "/read/noach-", "/read/-noach", "/read/n.ach",
      "/read/%6eoach", "/learn/aé", `/${"a".repeat(96)}`]) await expect(insert(bad), JSON.stringify(bad)).rejects.toThrow();
    await expect(insert("/read", 0)).rejects.toThrow();
    await expect(insert("/read", -1)).rejects.toThrow();
    await expect(insert("/read", 1, "infinity")).rejects.toThrow();
    await expect(insert("/read", 1, "2026-10-23", "no-such-congregation")).rejects.toThrow();
    for (const good of ["/read", "/read/noach", "/read/any", "/learn/torah-zakef-gadol", "/trope-chart"]) await insert(good);
    await expect(insert("/read")).rejects.toThrow();
    await insert("/read", 1, "2026-10-24");
    await client.query("insert into tenant(id,name,product_name) values('other','Synthetic other','Synthetic')");
    await insert("/read", 1, "2026-10-23", "other");
  } finally { await client.close(); }
});

async function sqlState(operation: PromiseLike<unknown>) {
  try { await operation; return "accepted"; } catch (error) {
    let value = error as { code?: unknown; cause?: unknown } | undefined;
    for (let depth = 0; value && depth < 4; depth++, value = value.cause as typeof value) if (typeof value.code === "string" && /^[A-Z0-9]{5}$/.test(value.code)) return value.code;
    return "unknown";
  }
}

test("as portal_runtime: the upsert counts up atomically, each congregation sees only its own counts, and nothing can be deleted or rewritten", async () => {
  const f = await accessFixture(); opened.push(f);
  type Tx = Parameters<Parameters<typeof withTenantTransaction>[2]>[0];
  const as = <T>(tenant: string, action: (tx: Tx) => Promise<T>) => withTenantTransaction(f.db, { tenantId: tenant }, action);
  const rows = (tenant: string) => as(tenant, async tx => ((await tx.execute(sql`select tenant_id, day::text as day, path, views from public_page_view_day order by day, path`)) as unknown as { rows: unknown[] }).rows);
  await as("crc", tx => countPublicPageView(tx, "crc", "2026-10-23", "/read"));
  await as("crc", tx => countPublicPageView(tx, "crc", "2026-10-23", "/read"));
  // Concurrent views of one page on one day all land.
  await Promise.all(Array.from({ length: 5 }, () => as("crc", tx => countPublicPageView(tx, "crc", "2026-10-23", "/read/noach"))));
  await as("crc", tx => countPublicPageView(tx, "crc", "2026-10-24", "/read"));
  await as("other", tx => countPublicPageView(tx, "other", "2026-10-23", "/read"));
  expect(await rows("crc")).toEqual([
    { tenant_id: "crc", day: "2026-10-23", path: "/read", views: 2 }, { tenant_id: "crc", day: "2026-10-23", path: "/read/noach", views: 5 },
    { tenant_id: "crc", day: "2026-10-24", path: "/read", views: 1 }]);
  expect(await rows("other")).toEqual([{ tenant_id: "other", day: "2026-10-23", path: "/read", views: 1 }]);
  expect(await rows("nobody")).toEqual([]);
  // A transaction bound to one congregation can neither write nor bump another's count.
  expect(await sqlState(as("crc", tx => countPublicPageView(tx, "other", "2026-10-23", "/learn")))).toBe("42501");
  expect(await sqlState(as("crc", tx => countPublicPageView(tx, "other", "2026-10-23", "/read")))).toBe("42501");
  expect(await rows("other")).toEqual([{ tenant_id: "other", day: "2026-10-23", path: "/read", views: 1 }]);
  // Only the count is writable; nothing is deleted or truncated.
  for (const statement of ["update public_page_view_day set path = '/learn'", "update public_page_view_day set day = day + 1", "update public_page_view_day set tenant_id = tenant_id",
    "delete from public_page_view_day", "truncate public_page_view_day"]) expect(await sqlState(as("crc", tx => tx.execute(sql.raw(statement)))), statement).toBe("42501");
  // The data layer itself refuses a path outside the allow-list or a malformed day before any SQL.
  await expect(as("crc", tx => countPublicPageView(tx, "crc", "2026-10-23", "/read/not-a-reading"))).rejects.toThrow("Not a public page");
  await expect(as("crc", tx => countPublicPageView(tx, "crc", "23-10-2026", "/read"))).rejects.toThrow("Not a public page");
  // At the integer ceiling the count stays put instead of failing.
  await f.owner(async () => { await f.client.query("update public_page_view_day set views = 2147483647 where tenant_id = 'crc' and day = '2026-10-24'"); });
  await as("crc", tx => countPublicPageView(tx, "crc", "2026-10-24", "/read"));
  expect((await rows("crc")).at(-1)).toMatchObject({ views: 2147483647 });
});
