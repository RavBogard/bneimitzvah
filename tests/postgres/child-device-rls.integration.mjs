import { readFile } from "node:fs/promises";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { disposableConfig, query } from "./disposable.mjs";

// A child's device sign-in (migration 0070) against real PostgreSQL with a real restricted login (NOBYPASSRLS, through portal_runtime): both
// tables forced and tenant-isolated, the column grants, the guards on issuing and redeeming, and the cascades that end a device and its session.
// Every refusal has a positive control beside it. Its own database, opt-in only. Synthetic values only.
const hash = () => createHash("sha256").update(randomUUID()).digest("hex");
async function begin(client, tenant) {
  await query(client, "BEGIN");
  if (tenant !== undefined) await query(client, "SELECT set_config('app.tenant_id', $1, true)", [tenant]);
}
async function rejects(client, text, values, code) {
  await query(client, "SAVEPOINT probe");
  await assert.rejects(query(client, text, values), { code }, text);
  await query(client, "ROLLBACK TO SAVEPOINT probe");
}

test("real PostgreSQL: device codes and devices are tenant-isolated, column-granted and guarded, and end with the student, identity and membership", { timeout: 120000 }, async t => {
  const config = disposableConfig();
  const suffix = randomBytes(6).toString("hex"), database = `portal_device_${suffix}`, login = `portal_device_${suffix}`, password = randomBytes(32).toString("hex");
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
    pool = new pg.Pool({ ...config, database, user: login, password, max: 1 });
    const checkout = async () => { const client = await pool.connect(); await query(client, "SET ROLE portal_runtime"); return client; };

    await query(owner, "INSERT INTO tenant (id,name,product_name) VALUES ('test-other','Synthetic other','Synthetic')");
    const person = async (key, tenant, role, email = `device-${key}-${suffix}@example.test`) => {
      const user = `device-${key}-${suffix}`, member = randomUUID(), grant = randomUUID();
      await query(owner, 'INSERT INTO "user" (id,name,email,email_verified) VALUES ($1,\'Synthetic person\',$2,true)', [user, email]);
      await query(owner, "INSERT INTO membership (id,tenant_id,user_id) VALUES ($1,$2,$3)", [member, tenant, user]);
      await query(owner, "INSERT INTO role_grant (id,tenant_id,membership_id,role) VALUES ($1,$2,$3,$4)", [grant, tenant, member, role]);
      return { user, member, grant };
    };
    const student = async (tenant, last, kind = "child") => (await query(owner, kind === "child"
      ? "INSERT INTO student (tenant_id,first_name,last_name,ceremony_date,parent_email) VALUES ($1,'Synthetic',$2,'2027-01-02','family@example.test') RETURNING id"
      : "INSERT INTO student (tenant_id,first_name,last_name,ceremony_date,student_kind,own_email) VALUES ($1,'Synthetic',$2,'2027-01-02','adult','adult@example.test') RETURNING id", [tenant, last])).rows[0].id;
    const child = await student("crc", "Child"), other = await student("crc", "Other"), adult = await student("crc", "Adult", "adult"), foreign = await student("test-other", "Foreign");
    const admin = await person("admin", "crc", "admin"), parent = await person("parent", "crc", "parent"), tutor = await person("tutor", "crc", "tutor");
    const stranger = await person("stranger", "crc", "parent"), foreignAdmin = await person("foreign-admin", "test-other", "admin");
    const kid = await person("kid", "crc", "student", ["child-" + randomBytes(16).toString("hex"), "device.invalid"].join("@"));
    await query(owner, "INSERT INTO guardian (tenant_id,student_id,parent_grant_id,link_provenance) VALUES ('crc',$1,$2,'synthetic')", [child, parent.grant]);
    const link = (await query(owner, "INSERT INTO tutor_student (tenant_id,student_id,tutor_grant_id) VALUES ('crc',$1,$2) RETURNING id", [child, tutor.grant])).rows[0].id;
    const identity = (await query(owner, "INSERT INTO student_identity (tenant_id,student_id,role_grant_id) VALUES ('crc',$1,$2) RETURNING id", [child, kid.grant])).rows[0].id;
    const insertCode = (client, tenant, studentId, issuer, role) => query(client, `INSERT INTO child_device_code (tenant_id,student_id,code_hash,issuer_membership_id,issuer_role,expires_at)
      VALUES ($1,$2,$3,$4,$5,now() + interval '1 year') RETURNING id, expires_at - created_at AS lifetime, redeemed_at, revoked_at`, [tenant, studentId, hash(), issuer, role]);
    const session = async () => {
      const id = randomBytes(16).toString("hex").slice(0, 32).replace(/[^A-Za-z0-9]/g, "a");
      await query(owner, "INSERT INTO session (id,expires_at,token,created_at,updated_at,user_id) VALUES ($1,now() + interval '1 day',$2,now(),now(),$3)", [id, randomBytes(16).toString("hex"), kid.user]);
      return id;
    };
    const sessionLive = async id => (await query(owner, "SELECT 1 FROM session WHERE id = $1", [id])).rows.length === 1;
    const sessionEnds = async id => (await query(owner, "SELECT expires_at FROM session WHERE id = $1", [id])).rows[0]?.expires_at.getTime();

    await t.test("both tables are forced and tenant-isolated, with column grants only and nothing for PUBLIC; the functions pin search_path", async () => {
      for (const table of ["child_device_code", "child_device"]) {
        const [row] = (await query(owner, "SELECT c.relrowsecurity, c.relforcerowsecurity, pg_get_userbyid(c.relowner) AS owner FROM pg_class c WHERE c.relname = $1", [table])).rows;
        assert.equal(row.relrowsecurity, true); assert.equal(row.relforcerowsecurity, true); assert.notEqual(row.owner, "portal_runtime"); assert.notEqual(row.owner, login);
        assert.deepEqual((await query(owner, "SELECT policyname, cmd, roles::text[] AS roles FROM pg_policies WHERE tablename = $1", [table])).rows, [{ policyname: "tenant_isolation", cmd: "ALL", roles: ["portal_runtime"] }]);
        assert.deepEqual((await query(owner, "SELECT privilege_type FROM information_schema.table_privileges WHERE grantee IN ('portal_runtime','PUBLIC') AND table_name = $1", [table])).rows, []);
      }
      const columns = async (table, privilege) => (await query(owner, "SELECT column_name FROM information_schema.column_privileges WHERE grantee='portal_runtime' AND privilege_type=$2 AND table_name=$1 ORDER BY column_name", [table, privilege])).rows.map(r => r.column_name);
      assert.deepEqual(await columns("child_device_code", "INSERT"), ["code_hash", "expires_at", "issuer_membership_id", "issuer_role", "student_id", "tenant_id"]);
      assert.deepEqual(await columns("child_device_code", "UPDATE"), ["redeemed_at", "revoked_at"]);
      assert.deepEqual(await columns("child_device", "INSERT"), ["code_id", "issuer_membership_id", "label", "membership_id", "session_id", "student_id", "tenant_id", "token_hash"]);
      assert.deepEqual(await columns("child_device", "UPDATE"), ["last_used_at", "revoked_at", "session_id", "token_hash"]);
      // The previous token, session and grace end are readable but set only by the guard.
      for (const column of ["previous_token_hash", "previous_session_id", "previous_valid_until"]) assert.ok((await columns("child_device", "SELECT")).includes(column), column);
      const functions = (await query(owner, `SELECT p.proname, p.proconfig, has_function_privilege('public', p.oid, 'EXECUTE') AS public_execute FROM pg_proc p
        WHERE p.proname IN ('portal_child_device_code_guard','portal_child_device_guard','portal_child_device_session_end','portal_child_device_cascade') ORDER BY p.proname`)).rows;
      assert.equal(functions.length, 4);
      // Migration 0072 added pg_temp, searched last.
      for (const fn of functions) { assert.deepEqual(fn.proconfig, ["search_path=pg_catalog, public, pg_temp"], fn.proname); assert.equal(fn.public_execute, false, fn.proname); }
      const known = (await query(owner, "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'audit_action_known'")).rows[0].def;
      for (const action of ["device.issue", "device.redeem", "device.resume-refused", "device.remove"]) assert.match(known, new RegExp(action.replace(".", "\\.")));
    });

    await t.test("issuing: an admin, the child's parent and the child's tutor only, for an enabled child, with the database's own 15 minutes", async () => {
      const client = await checkout();
      try {
        await begin(client, "crc");
        for (const [issuer, role] of [[admin.member, "admin"], [parent.member, "parent"], [tutor.member, "tutor"]]) {
          const [row] = (await insertCode(client, "crc", child, issuer, role)).rows;
          assert.deepEqual([row.lifetime.minutes, row.redeemed_at, row.revoked_at], [15, null, null], role);
        }
        // A parent of another family, a role the issuer does not hold, an adult record, another congregation's tenant id (the guard runs before
        // the policy's check and, under this congregation's context, finds no such student).
        await rejects(client, "INSERT INTO child_device_code (tenant_id,student_id,code_hash,issuer_membership_id,issuer_role,expires_at) VALUES ('crc',$1,$2,$3,'parent',now())", [child, hash(), stranger.member], "23514");
        await rejects(client, "INSERT INTO child_device_code (tenant_id,student_id,code_hash,issuer_membership_id,issuer_role,expires_at) VALUES ('crc',$1,$2,$3,'admin',now())", [child, hash(), parent.member], "23514");
        await rejects(client, "INSERT INTO child_device_code (tenant_id,student_id,code_hash,issuer_membership_id,issuer_role,expires_at) VALUES ('crc',$1,$2,$3,'parent',now())", [other, hash(), parent.member], "23514");
        await rejects(client, "INSERT INTO child_device_code (tenant_id,student_id,code_hash,issuer_membership_id,issuer_role,expires_at) VALUES ('crc',$1,$2,$3,'admin',now())", [adult, hash(), admin.member], "23514");
        await rejects(client, "INSERT INTO child_device_code (tenant_id,student_id,code_hash,issuer_membership_id,issuer_role,expires_at) VALUES ('test-other',$1,$2,$3,'admin',now())", [foreign, hash(), foreignAdmin.member], "23514");
        await rejects(client, "INSERT INTO child_device_code (tenant_id,student_id,code_hash,issuer_membership_id,issuer_role,expires_at) VALUES ('crc',$1,'not-a-hash',$2,'admin',now())", [child, admin.member], "23514");
        await rejects(client, "INSERT INTO child_device_code (tenant_id,student_id,code_hash,issuer_membership_id,issuer_role,expires_at,created_at) VALUES ('crc',$1,$2,$3,'admin',now(),now())", [child, hash(), admin.member], "42501");
        for (const statement of ["DELETE FROM child_device_code", "TRUNCATE child_device_code", "UPDATE child_device_code SET expires_at = now()", "UPDATE child_device_code SET code_hash = code_hash"])
          await rejects(client, statement, [], "42501");
        await query(client, "ROLLBACK");
        // A tutor whose link was revoked issues nothing; another congregation sees none of these rows.
        await query(owner, "UPDATE tutor_student SET revoked_at = now() WHERE id = $1", [link]);
        await begin(client, "crc");
        await rejects(client, "INSERT INTO child_device_code (tenant_id,student_id,code_hash,issuer_membership_id,issuer_role,expires_at) VALUES ('crc',$1,$2,$3,'tutor',now())", [child, hash(), tutor.member], "23514");
        await query(client, "ROLLBACK");
        await query(owner, "UPDATE tutor_student SET revoked_at = NULL WHERE id = $1", [link]).catch(() => undefined);
      } finally { await client.query("ROLLBACK").catch(() => undefined); client.release(); }
    });

    await t.test("redeeming: once, before expiry; a device only from a redeemed code for the child's live identity; removing it deletes its session", async () => {
      const client = await checkout();
      try {
        await begin(client, "crc");
        const code = (await insertCode(client, "crc", child, admin.member, "admin")).rows[0].id;
        // A device from an unredeemed code is refused.
        const sessionId = await session();
        const device = `INSERT INTO child_device (tenant_id,student_id,membership_id,code_id,issuer_membership_id,token_hash,session_id,label) VALUES ('crc',$1,$2,$3,$4,$5,$6,'iPad') RETURNING id`;
        await rejects(client, device, [child, kid.member, code, admin.member, hash(), sessionId], "23514");
        await query(client, "UPDATE child_device_code SET redeemed_at = now() WHERE id = $1", [code]);
        await rejects(client, "UPDATE child_device_code SET redeemed_at = clock_timestamp() WHERE id = $1", [code], "23514");
        await rejects(client, "UPDATE child_device_code SET revoked_at = clock_timestamp() WHERE id = $1", [code], "23514");
        // Not for another membership, not with a label outside the list, not with a malformed token hash.
        await rejects(client, device, [child, parent.member, code, admin.member, hash(), sessionId], "23514");
        await rejects(client, device.replace("'iPad'", "'Evil'"), [child, kid.member, code, admin.member, hash(), sessionId], "23514");
        await rejects(client, device, [child, kid.member, code, admin.member, "short", sessionId], "23514");
        const id = (await query(client, device, [child, kid.member, code, admin.member, hash(), sessionId])).rows[0].id;
        await query(client, "COMMIT");
        assert.equal(await sessionLive(sessionId), true);
        // Another congregation's transaction sees and changes nothing.
        await begin(client, "test-other");
        assert.equal((await query(client, "SELECT count(*)::int AS n FROM child_device")).rows[0].n, 0);
        assert.equal((await query(client, "UPDATE child_device SET revoked_at = now() RETURNING id")).rows.length, 0);
        await query(client, "ROLLBACK");
        assert.equal(await sessionLive(sessionId), true);
        // A rotation keeps the replaced token and session as the previous ones for 60 seconds (the replaced session ends with the grace);
        // the runtime cannot write the previous columns; the next rotation deletes the session replaced before; removing the device
        // deletes both sessions it holds; a removed device never changes again.
        const next = await session(), firstToken = (await query(owner, "SELECT token_hash FROM child_device WHERE id = $1", [id])).rows[0].token_hash;
        await begin(client, "crc");
        await query(client, "UPDATE child_device SET session_id = $2, token_hash = $3 WHERE id = $1", [id, next, hash()]);
        await query(client, "COMMIT");
        const rotated = (await query(owner, "SELECT previous_token_hash, previous_session_id, previous_valid_until, now() AS at FROM child_device WHERE id = $1", [id])).rows[0];
        assert.equal(rotated.previous_token_hash, firstToken); assert.equal(rotated.previous_session_id, sessionId);
        assert.ok(rotated.previous_valid_until.getTime() - rotated.at.getTime() <= 60_000 && rotated.previous_valid_until.getTime() > rotated.at.getTime());
        assert.equal(await sessionLive(sessionId), true); assert.ok(await sessionEnds(sessionId) <= rotated.previous_valid_until.getTime());
        assert.equal(await sessionLive(next), true);
        await begin(client, "crc");
        await rejects(client, "UPDATE child_device SET previous_token_hash = $2 WHERE id = $1", [id, hash()], "42501");
        await rejects(client, "UPDATE child_device SET previous_valid_until = now() + interval '1 day' WHERE id = $1", [id], "42501");
        // A write that keeps the token keeps the previous columns as they were.
        await query(client, "UPDATE child_device SET last_used_at = now() WHERE id = $1", [id]);
        await query(client, "COMMIT");
        assert.equal((await query(owner, "SELECT previous_token_hash FROM child_device WHERE id = $1", [id])).rows[0].previous_token_hash, firstToken);
        const third = await session();
        await begin(client, "crc");
        await query(client, "UPDATE child_device SET session_id = $2, token_hash = $3 WHERE id = $1", [id, third, hash()]);
        await query(client, "COMMIT");
        assert.equal(await sessionLive(sessionId), false); assert.equal(await sessionLive(next), true); assert.equal(await sessionLive(third), true);
        await begin(client, "crc");
        await rejects(client, "UPDATE child_device SET label = 'Mac' WHERE id = $1", [id], "42501");
        await rejects(client, "DELETE FROM child_device WHERE id = $1", [id], "42501");
        await query(client, "UPDATE child_device SET revoked_at = now() WHERE id = $1", [id]);
        await rejects(client, "UPDATE child_device SET revoked_at = NULL WHERE id = $1", [id], "23514");
        await query(client, "COMMIT");
        assert.equal(await sessionLive(next), false); assert.equal(await sessionLive(third), false);
        // An expired code is never redeemed, even by the table owner.
        const stale = (await query(owner, "INSERT INTO child_device_code (tenant_id,student_id,code_hash,issuer_membership_id,issuer_role,expires_at) VALUES ('crc',$1,$2,$3,'admin',now()) RETURNING id", [child, hash(), admin.member])).rows[0].id;
        await query(owner, "ALTER TABLE child_device_code DISABLE TRIGGER child_device_code_guard");
        try { await query(owner, "UPDATE child_device_code SET created_at = now() - interval '20 minutes', expires_at = now() - interval '5 minutes' WHERE id = $1", [stale]); }
        finally { await query(owner, "ALTER TABLE child_device_code ENABLE TRIGGER child_device_code_guard"); }
        await assert.rejects(query(owner, "UPDATE child_device_code SET redeemed_at = now() WHERE id = $1", [stale]), { code: "23514" });
      } finally { await client.query("ROLLBACK").catch(() => undefined); client.release(); }
    });

    await t.test("disabling the student, revoking the identity or the student grant, or disabling the membership ends every live device and its session", async () => {
      const client = await checkout();
      const live = async () => {
        await begin(client, "crc");
        const code = (await insertCode(client, "crc", child, parent.member, "parent")).rows[0].id;
        await query(client, "UPDATE child_device_code SET redeemed_at = now() WHERE id = $1", [code]);
        const sessionId = await session();
        await query(client, "INSERT INTO child_device (tenant_id,student_id,membership_id,code_id,issuer_membership_id,token_hash,session_id,label) VALUES ('crc',$1,$2,$3,$4,$5,$6,'iPhone')", [child, kid.member, code, parent.member, hash(), sessionId]);
        const pending = (await insertCode(client, "crc", child, parent.member, "parent")).rows[0].id;
        await query(client, "COMMIT");
        return { sessionId, pending };
      };
      const state = async () => (await query(owner, "SELECT count(*) FILTER (WHERE revoked_at IS NULL)::int AS live FROM child_device")).rows[0].live;
      let currentIdentity = identity;
      // The change is made by the runtime in a tenant transaction, as the portal or Claude would make it; where the runtime holds no grant on
      // that column, by the owner (the cascade is the same trigger either way).
      const change = async (text, values) => {
        await begin(client, "crc");
        await query(client, "SAVEPOINT change");
        try { await query(client, text, values); await query(client, "COMMIT"); }
        catch (error) {
          if (error.code !== "42501") throw error;
          await query(client, "ROLLBACK");
          await query(owner, text, values);
        }
      };
      try {
        for (const label of ["student", "membership", "identity", "grant"]) {
          const { sessionId, pending } = await live();
          assert.equal(await state(), 1, label);
          if (label === "student") await change("UPDATE student SET disabled_at = now() WHERE id = $1", [child]);
          if (label === "membership") await change("UPDATE membership SET disabled_at = now() WHERE id = $1", [kid.member]);
          if (label === "identity") await change("UPDATE student_identity SET revoked_at = now() WHERE id = $1", [currentIdentity]);
          if (label === "grant") await change("UPDATE role_grant SET revoked_at = now() WHERE id = $1", [kid.grant]);
          assert.equal(await state(), 0, label);
          assert.equal(await sessionLive(sessionId), false, label);
          if (label === "student") assert.notEqual((await query(owner, "SELECT revoked_at FROM child_device_code WHERE id = $1", [pending])).rows[0].revoked_at, null);
          if (label === "student") await query(owner, "UPDATE student SET disabled_at = NULL WHERE id = $1", [child]);
          if (label === "membership") await query(owner, "UPDATE membership SET disabled_at = NULL WHERE id = $1", [kid.member]);
          if (label === "identity") {
            // A revoked identity stays revoked: the next round links a fresh student grant (one live per role) and identity for the same account.
            await query(owner, "UPDATE role_grant SET revoked_at = now() WHERE id = $1", [kid.grant]);
            kid.grant = randomUUID();
            await query(owner, "INSERT INTO role_grant (id,tenant_id,membership_id,role) VALUES ($1,'crc',$2,'student')", [kid.grant, kid.member]);
            currentIdentity = (await query(owner, "INSERT INTO student_identity (tenant_id,student_id,role_grant_id) VALUES ('crc',$1,$2) RETURNING id", [child, kid.grant])).rows[0].id;
          }
        }
      } finally { await client.query("ROLLBACK").catch(() => undefined); client.release(); }
    });

    await t.test("as the runtime in a tenant transaction: revoking a guardian link or unassigning the issuing tutor ends that person's devices; admin devices and a ceremony's tutor ending stay", async () => {
      const client = await checkout();
      // A second child with its own device account, links and devices, so the earlier and later tests keep theirs.
      const second = await student("crc", "Second"), kid2 = await person("kid2", "crc", "student", ["child-" + randomBytes(16).toString("hex"), "device.invalid"].join("@"));
      await query(owner, "INSERT INTO student_identity (tenant_id,student_id,role_grant_id) VALUES ('crc',$1,$2)", [second, kid2.grant]);
      const parent2 = await person("parent2", "crc", "parent"), tutor2 = await person("tutor2", "crc", "tutor"), tutor3 = await person("tutor3", "crc", "tutor");
      const guardianLink = (await query(owner, "INSERT INTO guardian (tenant_id,student_id,parent_grant_id,link_provenance) VALUES ('crc',$1,$2,'synthetic') RETURNING id", [second, parent2.grant])).rows[0].id;
      const tutorLink = (await query(owner, "INSERT INTO tutor_student (tenant_id,student_id,tutor_grant_id) VALUES ('crc',$1,$2) RETURNING id", [second, tutor2.grant])).rows[0].id;
      const ceremonyLink = (await query(owner, "INSERT INTO tutor_student (tenant_id,student_id,tutor_grant_id) VALUES ('crc',$1,$2) RETURNING id", [second, tutor3.grant])).rows[0].id;
      const deviceSession = async () => {
        const id = randomBytes(16).toString("hex");
        await query(owner, "INSERT INTO session (id,expires_at,token,created_at,updated_at,user_id) VALUES ($1,now() + interval '1 day',$2,now(),now(),$3)", [id, randomBytes(16).toString("hex"), kid2.user]);
        return id;
      };
      const issued = async (issuer, role) => {
        await begin(client, "crc");
        const code = (await insertCode(client, "crc", second, issuer.member, role)).rows[0].id;
        await query(client, "UPDATE child_device_code SET redeemed_at = now() WHERE id = $1", [code]);
        const sessionId = await deviceSession();
        const id = (await query(client, "INSERT INTO child_device (tenant_id,student_id,membership_id,code_id,issuer_membership_id,token_hash,session_id,label) VALUES ('crc',$1,$2,$3,$4,$5,$6,'iPhone') RETURNING id", [second, kid2.member, code, issuer.member, hash(), sessionId])).rows[0].id;
        await query(client, "COMMIT");
        return { id, sessionId };
      };
      const revoked = async device => (await query(owner, "SELECT revoked_at FROM child_device WHERE id = $1", [device.id])).rows[0].revoked_at !== null;
      const asRuntime = async (text, values) => { await begin(client, "crc"); await query(client, text, values); await query(client, "COMMIT"); };
      try {
        const byParent = await issued(parent2, "parent"), byTutor = await issued(tutor2, "tutor"), byCeremonyTutor = await issued(tutor3, "tutor"), byAdmin = await issued(admin, "admin");
        assert.deepEqual([await revoked(byParent), await revoked(byTutor), await revoked(byCeremonyTutor), await revoked(byAdmin)], [false, false, false, false]);
        await asRuntime("UPDATE guardian SET revoked_at = now() WHERE id = $1", [guardianLink]);
        assert.equal(await revoked(byParent), true); assert.equal(await sessionLive(byParent.sessionId), false);
        assert.deepEqual([await revoked(byTutor), await revoked(byCeremonyTutor), await revoked(byAdmin)], [false, false, false]);
        await asRuntime("UPDATE tutor_student SET revoked_at = now() WHERE id = $1", [tutorLink]);
        assert.equal(await revoked(byTutor), true); assert.equal(await sessionLive(byTutor.sessionId), false);
        assert.deepEqual([await revoked(byCeremonyTutor), await revoked(byAdmin)], [false, false]);
        // Marking the ceremony done as the portal does, in one transaction: the tutor's assignment ends, then the ceremony-done row (0049's
        // policy wants no live assignment). The deferred trigger sees the row at commit and leaves the device.
        await begin(client, "crc");
        await query(client, "UPDATE tutor_student SET revoked_at = now() WHERE id = $1", [ceremonyLink]);
        await query(client, "SELECT set_config('app.ceremony_done_actor', $1, true)", [admin.grant]);
        await query(client, "INSERT INTO student_ceremony_done (tenant_id, student_id, set_by_grant_id) VALUES ('crc', $1, $2)", [second, admin.grant]);
        await query(client, "SELECT set_config('app.ceremony_done_actor', '', true)");
        await query(client, "COMMIT");
        assert.equal(await revoked(byCeremonyTutor), false); assert.equal(await sessionLive(byCeremonyTutor.sessionId), true);
        // That tutor's grant revoked later ends it; the admin's device stays through all of it.
        await query(owner, "UPDATE role_grant SET revoked_at = now() WHERE id = $1", [tutor3.grant]);
        assert.equal(await revoked(byCeremonyTutor), true);
        assert.equal(await revoked(byAdmin), false); assert.equal(await sessionLive(byAdmin.sessionId), true);
      } finally { await client.query("ROLLBACK").catch(() => undefined); client.release(); }
    });

    await t.test("the down script undoes 0070 and leaves student disable and identity revoke working; the audit check stays wider while device audit rows exist", async () => {
      const script = await readFile(new URL("../../scripts/sql/0070_child_device_down.sql", import.meta.url), "utf8");
      await query(owner, "BEGIN");
      try {
        const audited = (await query(owner, "SELECT count(*)::int AS n FROM audit_event WHERE action LIKE 'device.%'")).rows[0].n;
        const childSession = await session();
        const adultSession = randomBytes(16).toString("hex");
        await query(owner, "INSERT INTO session (id,expires_at,token,created_at,updated_at,user_id) VALUES ($1,now() + interval '1 day',$2,now(),now(),$3)", [adultSession, randomBytes(16).toString("hex"), parent.user]);
        await owner.query(script);
        // Every child device account's session is gone; nobody else's is touched.
        assert.equal(await sessionLive(childSession), false);
        assert.equal((await query(owner, "SELECT count(*)::int AS n FROM session WHERE user_id = $1", [kid.user])).rows[0].n, 0);
        assert.equal(await sessionLive(adultSession), true);
        for (const name of ["child_device", "child_device_code"]) assert.equal((await query(owner, "SELECT to_regclass($1) AS r", [name])).rows[0].r, null);
        assert.equal((await query(owner, "SELECT count(*)::int AS n FROM pg_trigger WHERE tgname LIKE 'child_device%'")).rows[0].n, 0);
        assert.equal((await query(owner, "SELECT count(*)::int AS n FROM pg_proc WHERE proname LIKE 'portal_child_device%'")).rows[0].n, 0);
        const check = (await query(owner, "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'audit_action_known'")).rows[0].def;
        assert.equal(check.includes("device.issue"), audited > 0);
        // The tables the triggers were on still change.
        await query(owner, "UPDATE student SET disabled_at = now() WHERE id = $1", [child]);
        await query(owner, "UPDATE student_identity SET revoked_at = now() WHERE student_id = $1 AND revoked_at IS NULL", [child]);
        // And so do the ones 0072's triggers were on.
        await query(owner, "UPDATE guardian SET revoked_at = now() WHERE parent_grant_id = $1 AND revoked_at IS NULL", [parent.grant]);
        await query(owner, "UPDATE role_grant SET revoked_at = now() WHERE id = $1", [parent.grant]);
        await query(owner, "UPDATE membership SET disabled_at = now() WHERE id = $1", [parent.member]);
        await query(owner, "UPDATE student SET student_kind = 'adult', own_email = 'adult@example.test' WHERE id = $1", [child]);
      } finally { await query(owner, "ROLLBACK"); }
    });
  } finally {
    await pool?.end();
    await owner?.end();
    if (createdDatabase) await query(anchor, `DROP DATABASE "${database}"`);
    if (createdRole) await query(anchor, `DROP ROLE "${login}"`);
    await anchor.end();
  }
});
