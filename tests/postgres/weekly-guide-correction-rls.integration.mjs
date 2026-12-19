import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { disposableConfig, query } from "./disposable.mjs";

// Weekly guide corrections (migration 0068): the tenant_isolation policy, the column grants that keep the saver unreadable, and the admin-only
// guard, against real PostgreSQL with a real restricted login. Synthetic guides only. Its own database, opt-in only.
const SAVE = "INSERT INTO weekly_guide_correction (tenant_id, reading_key, guide, saved_by) VALUES ($1, $2, $3, $4) ON CONFLICT (tenant_id, reading_key) DO UPDATE SET guide = $3, saved_by = $4, saved_at = now()";

async function inTenant(pool, tenant, work) {
  const client = await pool.connect();
  try {
    await query(client, "SET ROLE portal_runtime");
    await query(client, "BEGIN");
    await query(client, "SELECT set_config('app.tenant_id', $1, true)", [tenant]);
    const result = await work(client);
    await query(client, "COMMIT");
    return result;
  } catch (error) { await query(client, "ROLLBACK").catch(() => undefined); throw error; }
  finally { client.release(); }
}

test("real PostgreSQL: each congregation reads and writes only its own corrections, never reads who saved one, and only a live admin saves", { timeout: 90000 }, async t => {
  const config = disposableConfig();
  const suffix = randomBytes(6).toString("hex"), database = `portal_weekly_${suffix}`, login = `portal_weekly_${suffix}`, password = randomBytes(32).toString("hex");
  const anchor = new pg.Client(config);
  let owner, pool, createdDatabase = false, createdRole = false;
  try {
    try { await anchor.connect(); } catch { throw new Error("Postgres gate connection failed"); }
    await query(anchor, `CREATE DATABASE "${database}"`); createdDatabase = true;
    owner = new pg.Client({ ...config, database });
    await owner.connect();
    try { await migrate(drizzle(owner), { migrationsFolder: fileURLToPath(new URL("../../src/server/db/migrations", import.meta.url)) }); }
    catch { throw new Error("Postgres gate migration failed; raw details withheld"); }
    await query(owner, `CREATE ROLE "${login}" LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '${password}'`); createdRole = true;
    await query(owner, `GRANT portal_runtime TO "${login}"`);
    await query(owner, "INSERT INTO tenant (id,name,product_name) VALUES ('test-other','Synthetic other','Synthetic')");
    const people = {};
    for (const [key, tenant, role] of [["rabbi", "crc", "admin"], ["tutor", "crc", "tutor"], ["away", "test-other", "admin"]]) {
      const user = `weekly-${key}-${suffix}`, member = randomUUID();
      await query(owner, "INSERT INTO \"user\"(id,name,email,email_verified) VALUES ($1,'Synthetic',$2,true)", [user, [user, "example.test"].join("@")]);
      await query(owner, "INSERT INTO membership(id,tenant_id,user_id) VALUES ($1,$2,$3)", [member, tenant, user]);
      await query(owner, "INSERT INTO role_grant(tenant_id,membership_id,role) VALUES ($1,$2,$3)", [tenant, member, role]);
      people[key] = member;
    }
    pool = new pg.Pool({ ...config, database, user: login, password, max: 4 });

    await t.test("the table is forced, owned by the migration role, with one tenant_isolation policy; saved_by is never readable", async () => {
      const [row] = (await query(owner, "SELECT c.relrowsecurity, c.relforcerowsecurity, pg_get_userbyid(c.relowner) AS owner FROM pg_class c WHERE c.relname = 'weekly_guide_correction'")).rows;
      assert.equal(row.relrowsecurity, true); assert.equal(row.relforcerowsecurity, true); assert.notEqual(row.owner, "portal_runtime"); assert.notEqual(row.owner, login);
      assert.deepEqual((await query(owner, "SELECT policyname, cmd, roles::text[] AS roles FROM pg_policies WHERE tablename = 'weekly_guide_correction'")).rows, [{ policyname: "tenant_isolation", cmd: "ALL", roles: ["portal_runtime"] }]);
      assert.deepEqual((await query(owner, "SELECT privilege_type FROM information_schema.table_privileges WHERE grantee='portal_runtime' AND table_name='weekly_guide_correction' ORDER BY privilege_type")).rows.map(r => r.privilege_type), ["DELETE", "INSERT"]);
      assert.deepEqual((await query(owner, "SELECT column_name FROM information_schema.column_privileges WHERE grantee='portal_runtime' AND privilege_type='SELECT' AND table_name='weekly_guide_correction' ORDER BY column_name")).rows.map(r => r.column_name), ["guide", "reading_key", "saved_at", "tenant_id"]);
    });

    await t.test("a live admin saves and re-saves one row per portion; a tutor cannot save; the instant is the database's", async () => {
      await inTenant(pool, "crc", client => query(client, SAVE, ["crc", "vayera", JSON.stringify({ overview: "Synthetic one." }), people.rabbi]));
      await inTenant(pool, "crc", client => query(client, SAVE, ["crc", "vayera", JSON.stringify({ overview: "Synthetic two." }), people.rabbi]));
      await inTenant(pool, "test-other", client => query(client, SAVE, ["test-other", "vayera", JSON.stringify({ overview: "Synthetic away." }), people.away]));
      assert.deepEqual((await query(owner, "SELECT tenant_id, guide->>'overview' AS overview FROM weekly_guide_correction ORDER BY tenant_id")).rows,
        [{ tenant_id: "crc", overview: "Synthetic two." }, { tenant_id: "test-other", overview: "Synthetic away." }]);
      await assert.rejects(inTenant(pool, "crc", client => query(client, SAVE, ["crc", "noach", "{}", people.tutor])), { code: "23514" });
      await assert.rejects(inTenant(pool, "crc", client => query(client, SAVE, ["crc", "noach", "[]", people.rabbi])), { code: "23514" });
    });

    await t.test("a transaction bound to one congregation cannot read, write, rename or delete another's, and cannot read who saved", async () => {
      assert.deepEqual(await inTenant(pool, "crc", async client => (await query(client, "SELECT tenant_id, reading_key FROM weekly_guide_correction")).rows), [{ tenant_id: "crc", reading_key: "vayera" }]);
      assert.deepEqual(await inTenant(pool, "nobody", async client => (await query(client, "SELECT count(*)::int AS n FROM weekly_guide_correction")).rows), [{ n: 0 }]);
      await assert.rejects(inTenant(pool, "crc", client => query(client, "SELECT saved_by FROM weekly_guide_correction")), { code: "42501" });
      // Refused by the guard (it cannot see the other congregation's grant) or by the policy, whichever runs first.
      await assert.rejects(inTenant(pool, "crc", client => query(client, SAVE, ["test-other", "noach", "{}", people.away])), error => /^(42501|23514)$/.test(error.code));
      for (const text of ["UPDATE weekly_guide_correction SET reading_key = 'noach'", "UPDATE weekly_guide_correction SET tenant_id = 'test-other'", "TRUNCATE weekly_guide_correction"])
        await assert.rejects(inTenant(pool, "crc", client => query(client, text)), { code: "42501" }, text);
      await inTenant(pool, "crc", client => query(client, "DELETE FROM weekly_guide_correction WHERE tenant_id = 'test-other'"));
      assert.equal((await query(owner, "SELECT count(*)::int AS n FROM weekly_guide_correction WHERE tenant_id = 'test-other'")).rows[0].n, 1);
      await inTenant(pool, "crc", client => query(client, "DELETE FROM weekly_guide_correction WHERE reading_key = 'vayera'"));
      assert.deepEqual((await query(owner, "SELECT tenant_id FROM weekly_guide_correction")).rows, [{ tenant_id: "test-other" }]);
    });
  } finally {
    await pool?.end();
    await owner?.end();
    if (createdDatabase) await query(anchor, `DROP DATABASE "${database}"`);
    if (createdRole) await query(anchor, `DROP ROLE "${login}"`);
    await anchor.end();
  }
});
