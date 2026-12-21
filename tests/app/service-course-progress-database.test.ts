import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { sql } from "drizzle-orm";
import { afterEach, expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { accessFixture } from "./access-fixture";
import { withTenantTransaction } from "../../src/server/db/runtime";

// Release 2.0 SC4: the service course's signed-in progress, a copy of Learn to lein's 0037 (course-progress-database.test.ts)
// with its own table and owner setting (A4 6.2, migration A).
const TABLE = "service_course_progress";
const opened: { client: { close(): Promise<void> } }[] = [];
afterEach(async () => { await Promise.all(opened.splice(0).map(f => f.client.close())); });
const doc = (extra: Record<string, unknown> = {}) => JSON.stringify({ schema: "service-course-progress/v1", lessons: {}, cards: {}, ...extra });

test("the document checks refuse what is not a service-course-progress/v1 outline, or is too large, and the key holds one document per member", async () => {
  const client = new PGlite();
  try {
    await migrate(drizzle(client), { migrationsFolder: "src/server/db/migrations" });
    await client.query("insert into \"user\"(id,name,email,email_verified) values('course-check','Synthetic',$1,true)", [["course-check", "example.test"].join("@")]);
    const member = randomUUID(); await client.query("insert into membership(id,tenant_id,user_id) values($1,'crc','course-check')", [member]);
    const insert = (progress: string, version = 1) => client.query("insert into service_course_progress(tenant_id,membership_id,user_id,progress,version) values('crc',$1,'course-check',$2::jsonb,$3)", [member, progress, version]);
    for (const bad of ["[]", "\"x\"", JSON.stringify({ schema: "learn-progress/v1", lessons: {}, cards: {} }), JSON.stringify({ schema: "service-course-progress/v2", lessons: {}, cards: {} }), JSON.stringify({ schema: "service-course-progress/v1", lessons: [], cards: {} }),
      JSON.stringify({ schema: "service-course-progress/v1", lessons: {} }), doc({ padding: "x".repeat(100_000) })]) await expect(insert(bad), bad.slice(0, 60)).rejects.toThrow();
    await expect(insert(doc(), 0)).rejects.toThrow();
    await insert(doc());
    await expect(insert(doc())).rejects.toThrow();
    // The member FK carries the user: a row cannot name another person's user id.
    await expect(client.query("insert into service_course_progress(tenant_id,membership_id,user_id,progress) values('crc',$1,'someone-else',$2::jsonb)", [randomUUID(), doc()])).rejects.toThrow();
  } finally { await client.close(); }
});

async function sqlState(operation: PromiseLike<unknown>) {
  try { await operation; return "accepted"; } catch (error) {
    let value = error as { code?: unknown; cause?: unknown } | undefined;
    for (let depth = 0; value && depth < 4; depth++, value = value.cause as typeof value) if (typeof value.code === "string" && /^[A-Z0-9]{5}$/.test(value.code)) return value.code;
    return "unknown";
  }
}

test("row security as portal_runtime: no owner sees nothing, one owner never reaches another's document, and a garbage owner fails closed", async () => {
  const f = await accessFixture(); opened.push(f);
  const A = f.learnerMember, B = f.adminMember;
  await f.owner(async () => {
    for (const [member, user] of [[A.id, f.identities.learner.id], [B.id, f.identities.admin.id]] as const)
      await f.client.query("insert into service_course_progress(tenant_id,membership_id,user_id,progress) values('crc',$1,$2,$3::jsonb)", [member, user, doc()]);
  });
  type Tx = Parameters<Parameters<typeof withTenantTransaction>[2]>[0];
  type Result = { rows: Record<string, unknown>[]; affectedRows?: number };
  const run = async (tx: Tx, statement: ReturnType<typeof sql>) => (await tx.execute(statement)) as unknown as Result;
  const as = <T>(tenant: string, owner: string | null, action: (tx: Tx) => Promise<T>) =>
    withTenantTransaction(f.db, { tenantId: tenant }, async tx => { if (owner !== null) await tx.execute(sql`select set_config('app.service_course_owner', ${owner}, true)`); return action(tx); });
  const count = async (tx: Tx) => Number((await run(tx, sql`select count(*)::int as n from service_course_progress`)).rows[0].n);
  const affected = (tenant: string, owner: string | null, statement: ReturnType<typeof sql>) => as(tenant, owner, async tx => (await run(tx, statement)).affectedRows ?? 0);
  // The tenant alone (every staff, MCP, cron and Sheet path), the saved layer's owner and Learn to lein's owner setting see nothing and write nothing.
  for (const owner of [null, ""]) {
    expect(await as("crc", owner, count)).toBe(0);
    expect(await sqlState(as("crc", owner, tx => tx.execute(sql`insert into service_course_progress(tenant_id,membership_id,user_id,progress) values('crc',${f.multiMember.id},${f.identities.multi.id},${doc()}::jsonb)`)))).toBe("42501");
    expect(await affected("crc", owner, sql`update service_course_progress set version = version + 1`)).toBe(0);
  }
  for (const setting of ["app.saved_owner", "app.course_owner"])
    expect(await withTenantTransaction(f.db, { tenantId: "crc" }, async tx => { await tx.execute(sql`select set_config(${setting}, ${A.id}, true)`); return count(tx); })).toBe(0);
  // Each owner sees exactly their own document, and cannot touch the other's.
  expect(await as("crc", A.id, count)).toBe(1);
  expect(await as("crc", A.id, async tx => (await run(tx, sql`select membership_id from service_course_progress`)).rows.map(r => r.membership_id))).toEqual([A.id]);
  expect(await affected("crc", A.id, sql`update service_course_progress set version = version + 1 where membership_id = ${B.id}`)).toBe(0);
  expect(await sqlState(as("crc", A.id, tx => tx.execute(sql`insert into service_course_progress(tenant_id,membership_id,user_id,progress) values('crc',${B.id},${f.identities.admin.id},${doc()}::jsonb)`)))).toBe("42501");
  // Ownership never changes, nothing is deleted, nothing truncated.
  for (const statement of ["update service_course_progress set membership_id = membership_id", "update service_course_progress set tenant_id = tenant_id", "update service_course_progress set user_id = user_id",
    "update service_course_progress set created_at = created_at", "delete from service_course_progress", "truncate service_course_progress"])
    expect(await sqlState(as("crc", A.id, tx => tx.execute(sql.raw(statement)))), statement).toBe("42501");
  for (const garbage of ["not-a-uuid", `${A.id}' or true --`]) expect(await sqlState(as("crc", garbage, count))).toBe("22P02");
  expect(await as("other", A.id, count)).toBe(0);
  expect(await affected("crc", A.id, sql`update service_course_progress set progress = ${doc({ lessons: {} })}::jsonb, version = version + 1`)).toBe(1);
  expect(await as("crc", null, async tx => (await run(tx, sql`select coalesce(current_setting('app.service_course_owner', true), '') as v`)).rows[0].v)).toBe("");
});
