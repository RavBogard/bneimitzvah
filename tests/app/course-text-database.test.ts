import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { sql } from "drizzle-orm";
import { afterEach, expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { accessFixture } from "./access-fixture";
import { withTenantTransaction } from "../../src/server/db/runtime";
import { readCourseText, serviceTextOf, CourseTextUnavailable } from "../../src/server/service-course/text";
import { courseTextIdentity } from "../../src/server/service-course/public-feed";
import { feedBytes, syntheticBuild, syntheticFeedValue, syntheticPins } from "../helpers/course-text";

// The service course's public text (2.0 SC2, A4 6.2 Migration B), on the page-views database test's model.
const TABLES = ["course_text_catalog", "course_text_lifecycle"];
const opened: { client: { close(): Promise<void> } }[] = [];
afterEach(async () => { await Promise.all(opened.splice(0).map(f => f.client.close())); });

type Row = { tenant?: string; volume?: string; identity?: string; bytes?: Uint8Array; pins?: Record<string, unknown> };
const insertCatalog = (client: PGlite, row: Row = {}) => {
  const build = syntheticBuild(), pins = row.pins ?? build.pins, volume = row.volume ?? "shabbat-shacharit";
  return client.query("insert into course_text_catalog(tenant_id,volume,identity,feed_bytes,pins) values($1,$2,$3,$4,$5) returning id",
    [row.tenant ?? "crc", volume, row.identity ?? courseTextIdentity({ volume, feedSha256: String(pins.feedSha256) }), row.bytes ?? build.bytes, JSON.stringify(pins)]);
};

test("the database refuses a licensed lane, a licensed or legacy volume, a -LICENSED source, dist-app and any pin it does not know", async () => {
  const client = new PGlite();
  try {
    await migrate(drizzle(client), { migrationsFolder: "src/server/db/migrations" });
    const pins = syntheticBuild().pins as unknown as Record<string, unknown>;
    for (const bad of [{ pins: { ...pins, lane: "licensed" } }, { volume: "legacy-beit-mitzvah", pins: { ...pins, volume: "legacy-beit-mitzvah", artifactName: "legacy-beit-mitzvah-aaaaaaa" } },
      { volume: "crc-rh-morning", pins: { ...pins, volume: "crc-rh-morning", artifactName: "crc-rh-morning-aaaaaaa" } }, { pins: { ...pins, sourceGitSha: "aaaaaaa-LICENSED" } },
      { pins: { ...pins, artifactName: "dist-app" } }, { pins: { ...pins, volume: "shabbat-maariv" } }, { pins: { ...pins, extra: "x" } }, { pins: (({ lane: _l, ...rest }) => rest)(pins) },
      { identity: "not-a-hash" }, { bytes: new Uint8Array(0) }, { tenant: "no-such-congregation" }, { volume: "Shabbat Shacharit" }]) {
      await expect(insertCatalog(client, bad as Row), JSON.stringify(bad).slice(0, 120)).rejects.toThrow();
    }
    const [{ id }] = (await insertCatalog(client)).rows as { id: string }[];
    await expect(insertCatalog(client)).rejects.toThrow(); // one row per build per volume
    // The lifecycle must name the catalog's own volume; one active per congregation and volume; the catalog never changes.
    await expect(client.query("insert into course_text_lifecycle(tenant_id,catalog_id,volume,state) values('crc',$1,'shabbat-maariv','active')", [id])).rejects.toThrow();
    await expect(client.query("insert into course_text_lifecycle(tenant_id,catalog_id,volume,state) values('crc',$1,'legacy-beit-mitzvah','active')", [id])).rejects.toThrow();
    await client.query("insert into course_text_lifecycle(tenant_id,catalog_id,volume,state) values('crc',$1,'shabbat-shacharit','active')", [id]);
    await expect(client.query("update course_text_catalog set volume = 'legacy-beit-mitzvah'")).rejects.toThrow();
    await expect(client.query("update course_text_catalog set feed_bytes = '\\x00'")).rejects.toThrow();
    await expect(client.query("delete from course_text_catalog")).rejects.toThrow();
    await expect(client.query("update course_text_lifecycle set catalog_id = gen_random_uuid()")).rejects.toThrow();
    await expect(client.query("update course_text_lifecycle set state = 'withdrawn'")).rejects.toThrow(); // revision must advance
    await client.query("update course_text_lifecycle set state = 'withdrawn', revision = revision + 1");
  } finally { await client.close(); }
});

async function sqlState(operation: PromiseLike<unknown>) {
  try { await operation; return "accepted"; } catch (error) {
    let value = error as { code?: unknown; cause?: unknown } | undefined;
    for (let depth = 0; value && depth < 4; depth++, value = value.cause as typeof value) if (typeof value.code === "string" && /^[A-Z0-9]{5}$/.test(value.code)) return value.code;
    return "unknown";
  }
}

test("as portal_runtime: the congregation reads its own active pinned build, nothing else, and can change nothing", async () => {
  const f = await accessFixture(); opened.push(f);
  type Tx = Parameters<Parameters<typeof withTenantTransaction>[2]>[0];
  const as = <T>(tenant: string, action: (tx: Tx) => Promise<T>) => withTenantTransaction(f.db, { tenantId: tenant }, action);
  const build = syntheticBuild();
  await f.owner(async () => {
    const [{ id }] = (await insertCatalog(f.client)).rows as { id: string }[];
    await f.client.query("insert into course_text_lifecycle(tenant_id,catalog_id,volume,state) values('crc',$1,'shabbat-shacharit','active')", [id]);
  });
  const feed = await as("crc", tx => readCourseText(tx, "crc", build.pins));
  expect(serviceTextOf(feed, "shma.the-shma@shabbat-shacharit").lines).toHaveLength(2);
  expect(() => serviceTextOf(feed, "torah.mi-shebeirach-healing@shabbat-shacharit")).toThrow(CourseTextUnavailable);
  // Another congregation, or a transaction for one congregation asking for another, sees no build.
  await expect(as("other", tx => readCourseText(tx, "other", build.pins))).rejects.toMatchObject({ code: "unavailable" });
  await expect(as("other", tx => readCourseText(tx, "crc", build.pins))).rejects.toMatchObject({ code: "unavailable" });
  // The code pin is the authority: the real pin does not match a synthetic row, so nothing is shown.
  await expect(as("crc", tx => readCourseText(tx, "crc"))).rejects.toMatchObject({ code: "unavailable" });
  await expect(as("crc", tx => readCourseText(tx, "crc", { ...build.pins, artifactRunId: "2" }))).rejects.toMatchObject({ code: "unavailable" });
  // The runtime may only read.
  for (const statement of ["insert into course_text_catalog(tenant_id,volume,identity,feed_bytes,pins) select tenant_id,volume,identity,feed_bytes,pins from course_text_catalog",
    "update course_text_catalog set identity = identity", "delete from course_text_catalog", "update course_text_lifecycle set state = 'withdrawn', revision = revision + 1",
    "delete from course_text_lifecycle", "truncate course_text_catalog"]) {
    expect(await sqlState(as("crc", tx => tx.execute(sql.raw(statement)))), statement).toBe("42501");
  }
  // A row whose bytes are not its pinned hash is never shown, even with matching pins.
  const other = feedBytes({ ...syntheticFeedValue(), title: "Synthetic changed" }), changed = syntheticPins(other);
  await f.owner(async () => {
    await f.client.query("update course_text_lifecycle set state = 'superseded', revision = revision + 1 where tenant_id = 'crc'");
    const [{ id }] = (await insertCatalog(f.client, { bytes: build.bytes, pins: changed as unknown as Record<string, unknown> })).rows as { id: string }[];
    await f.client.query("insert into course_text_lifecycle(tenant_id,catalog_id,volume,state) values('crc',$1,'shabbat-shacharit','active')", [id]);
  });
  await expect(as("crc", tx => readCourseText(tx, "crc", changed))).rejects.toMatchObject({ code: "unavailable" });
  await expect(as("crc", tx => readCourseText(tx, "crc", build.pins))).rejects.toMatchObject({ code: "unavailable" });
});
