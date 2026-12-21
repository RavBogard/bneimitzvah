import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { and, eq, sql } from "drizzle-orm";
import { afterEach, expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { accessFixture } from "./access-fixture";
import { withTenantTransaction } from "../../src/server/db/runtime";
import * as s from "../../src/server/db/index";

// Release 1.7 M3b: a member's own preferred commentaries and reading settings, on the 0036 saved layer's owner binding.
const TABLE = "account_preference";
const opened: { client: { close(): Promise<void> } }[] = [];
afterEach(async () => { await Promise.all(opened.splice(0).map(f => f.client.close())); });
const doc = (extra: Record<string, unknown> = {}) => JSON.stringify({ version: 1, ...extra });

test("the CHECKs refuse anything but a small version-1 document of allow-listed fields and values, and the key holds one document per member", async () => {
  const client = new PGlite();
  try {
    await migrate(drizzle(client), { migrationsFolder: "src/server/db/migrations" });
    await client.query("insert into \"user\"(id,name,email,email_verified) values('prefs-check','Synthetic',$1,true)", [["prefs-check", "example.test"].join("@")]);
    const member = randomUUID(); await client.query("insert into membership(id,tenant_id,user_id) values($1,'crc','prefs-check')", [member]);
    const insert = (preferences: string, revision = 1) => client.query("insert into account_preference(tenant_id,membership_id,user_id,preferences,revision) values('crc',$1,'prefs-check',$2::jsonb,$3)", [member, preferences, revision]);
    for (const bad of ["[]", "\"x\"", "1", "{}", JSON.stringify({ version: 2 }), JSON.stringify({ version: "1" }), doc({ note: "free text" }), doc({ works: "rashi" }), doc({ works: {} }),
      doc({ works: ["a", "b", "c", "d"] }), doc({ works: [1] }), doc({ works: ["Rashi"] }), doc({ works: ["x".repeat(40)] }), doc({ works: [null] }), doc({ colors: "yes" }), doc({ colors: null }),
      doc({ studyEnglish: 1 }), doc({ translation: [] }), doc({ size: "giant" }), doc({ size: 2 }), doc({ size: null }), doc({ tikkunView: "on" }), doc({ tikkunView: true })]) {
      await expect(insert(bad), bad.slice(0, 60)).rejects.toThrow();
    }
    await expect(insert(doc(), 0)).rejects.toThrow();
    await insert(doc({ works: ["rashi", "womens"], studyEnglish: false, colors: false, translation: true, size: "huge", tikkunView: "only" }));
    await expect(insert(doc())).rejects.toThrow();
    // Every commentary off is a choice the table keeps.
    await client.query("update account_preference set preferences = $1::jsonb, revision = 2 where membership_id = $2", [doc({ works: [] }), member]);
    expect((await client.query("select preferences from account_preference")).rows).toEqual([{ preferences: { version: 1, works: [] } }]);
    // The member FK carries the user: a row cannot name another person's user id.
    await expect(client.query("insert into account_preference(tenant_id,membership_id,user_id,preferences) values('crc',$1,'someone-else',$2::jsonb)", [randomUUID(), doc()])).rejects.toThrow();
  } finally { await client.close(); }
});

async function sqlState(operation: PromiseLike<unknown>) {
  try { await operation; return "accepted"; } catch (error) {
    let value = error as { code?: unknown; cause?: unknown } | undefined;
    for (let depth = 0; value && depth < 4; depth++, value = value.cause as typeof value) if (typeof value.code === "string" && /^[A-Z0-9]{5}$/.test(value.code)) return value.code;
    return "unknown";
  }
}

test("row security as portal_runtime: no owner (every staff path) sees nothing, one owner never reaches another member's or another congregation's document, and a garbage owner fails closed", async () => {
  const f = await accessFixture(); opened.push(f);
  const A = f.multiMember, B = f.adminMember;
  const otherTenant = await f.owner(async () => (await f.db.select().from(s.membership).where(and(eq(s.membership.tenantId, "other"), eq(s.membership.userId, f.identities.multi.id))))[0]);
  await f.owner(async () => {
    for (const [tenant, member, user] of [["crc", A.id, f.identities.multi.id], ["crc", B.id, f.identities.admin.id], ["other", otherTenant.id, f.identities.multi.id]] as const)
      await f.client.query("insert into account_preference(tenant_id,membership_id,user_id,preferences) values($1,$2,$3,$4::jsonb)", [tenant, member, user, doc({ colors: false })]);
  });
  type Tx = Parameters<Parameters<typeof withTenantTransaction>[2]>[0];
  type Result = { rows: Record<string, unknown>[]; affectedRows?: number };
  const run = async (tx: Tx, statement: ReturnType<typeof sql>) => (await tx.execute(statement)) as unknown as Result;
  const as = <T>(tenant: string, owner: string | null, action: (tx: Tx) => Promise<T>, setting = "app.saved_owner") =>
    withTenantTransaction(f.db, { tenantId: tenant }, async tx => { if (owner !== null) await tx.execute(sql`select set_config(${setting}, ${owner}, true)`); return action(tx); });
  const count = async (tx: Tx) => Number((await run(tx, sql`select count(*)::int as n from account_preference`)).rows[0].n);
  const affected = (tenant: string, owner: string | null, statement: ReturnType<typeof sql>) => as(tenant, owner, async tx => (await run(tx, statement)).affectedRows ?? 0);
  // The tenant alone (every staff, admin, MCP, cron and Sheet path) sees nothing and writes nothing, in either congregation.
  for (const tenant of ["crc", "other"]) for (const owner of [null, ""]) {
    expect(await as(tenant, owner, count)).toBe(0);
    expect(await sqlState(as(tenant, owner, tx => tx.execute(sql`insert into account_preference(tenant_id,membership_id,user_id,preferences) values('crc',${f.learnerMember.id},${f.identities.learner.id},${doc()}::jsonb)`)))).toBe("42501");
    expect(await affected(tenant, owner, sql`update account_preference set revision = revision + 1`)).toBe(0);
  }
  // Learn to lein's owner setting is a different binding and reaches nothing here.
  expect(await as("crc", A.id, count, "app.course_owner")).toBe(0);
  // Each owner sees exactly their own document, and cannot read, change or create the other's (staff included: B is an admin).
  expect(await as("crc", A.id, count)).toBe(1);
  expect(await as("crc", A.id, async tx => (await run(tx, sql`select membership_id from account_preference`)).rows.map(r => r.membership_id))).toEqual([A.id]);
  expect(await as("crc", B.id, async tx => (await run(tx, sql`select membership_id from account_preference`)).rows.map(r => r.membership_id))).toEqual([B.id]);
  expect(await affected("crc", B.id, sql`update account_preference set preferences = ${doc({ colors: true })}::jsonb where membership_id = ${A.id}`)).toBe(0);
  expect(await affected("crc", A.id, sql`update account_preference set revision = revision + 1 where membership_id = ${B.id}`)).toBe(0);
  expect(await sqlState(as("crc", A.id, tx => tx.execute(sql`insert into account_preference(tenant_id,membership_id,user_id,preferences) values('crc',${f.learnerMember.id},${f.identities.learner.id},${doc()}::jsonb)`)))).toBe("42501");
  // Across congregations: the same person's other-congregation membership is a different owner, and neither tenant reaches the other's row.
  expect(await as("crc", otherTenant.id, count)).toBe(0);
  expect(await as("other", A.id, count)).toBe(0);
  expect(await as("other", otherTenant.id, count)).toBe(1);
  expect(await sqlState(as("crc", otherTenant.id, tx => tx.execute(sql`insert into account_preference(tenant_id,membership_id,user_id,preferences) values('other',${otherTenant.id},${f.identities.multi.id},${doc()}::jsonb)`)))).toBe("42501");
  // Ownership never changes, nothing is deleted, nothing truncated.
  for (const statement of ["update account_preference set membership_id = membership_id", "update account_preference set tenant_id = tenant_id", "update account_preference set user_id = user_id",
    "update account_preference set created_at = created_at", "delete from account_preference", "truncate account_preference"])
    expect(await sqlState(as("crc", A.id, tx => tx.execute(sql.raw(statement)))), statement).toBe("42501");
  for (const garbage of ["not-a-uuid", `${A.id}' or true --`]) expect(await sqlState(as("crc", garbage, count))).toBe("22P02");
  expect(await affected("crc", A.id, sql`update account_preference set preferences = ${doc({ colors: true })}::jsonb, revision = revision + 1`)).toBe(1);
  // The CHECKs hold for the runtime too.
  expect(await sqlState(as("crc", A.id, tx => tx.execute(sql`update account_preference set preferences = ${doc({ note: "x" })}::jsonb`)))).toBe("23514");
  expect(await as("crc", null, async tx => (await run(tx, sql`select coalesce(current_setting('app.saved_owner', true), '') as v`)).rows[0].v)).toBe("");
});
