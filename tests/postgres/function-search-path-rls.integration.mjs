import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { disposableConfig, query } from "./disposable.mjs";

// Migration 0072: every function in public searches pg_temp last, and the runtime may not create temporary tables. The case that mattered
// is portal_practice_reader_sees, behind the assigned_tutor_reader policies: a temporary table named tutor_student, searched first, could
// have assigned a tutor to any student in the congregation. Real PostgreSQL, a real restricted login, its own database. Synthetic rows only.
const doc = JSON.stringify({ schema: "learn-progress/v1", lessons: {}, cards: {} });
// student_learning's assigned_tutor_reader policy is portal_practice_reader_sees alone (0062); course_progress and student_learning_legacy
// reach the same function.

test("real PostgreSQL: a temporary table cannot widen what an assigned tutor reads, and the runtime cannot make one", { timeout: 90000 }, async t => {
  const config = disposableConfig();
  const suffix = randomBytes(6).toString("hex"), database = `portal_search_path_${suffix}`, login = `portal_search_path_${suffix}`, password = randomBytes(32).toString("hex");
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

    const person = async role => {
      const user = `search-path-${role}-${randomBytes(4).toString("hex")}`, member = randomUUID(), grant = randomUUID();
      await query(owner, 'INSERT INTO "user" (id,name,email,email_verified) VALUES ($1,\'Synthetic person\',$2,true)', [user, `${user}@example.test`]);
      await query(owner, "INSERT INTO membership (id,tenant_id,user_id) VALUES ($1,'crc',$2)", [member, user]);
      await query(owner, "INSERT INTO role_grant (id,tenant_id,membership_id,role) VALUES ($1,'crc',$2,$3)", [grant, member, role]);
      return { user, member, grant };
    };
    const tutor = await person("tutor");
    const learner = async last => {
      const id = (await query(owner, "INSERT INTO student (tenant_id,first_name,last_name,ceremony_date,parent_email) VALUES ('crc','Synthetic',$1,'2027-01-02','family@example.test') RETURNING id", [last])).rows[0].id;
      await query(owner, "INSERT INTO student_learning (tenant_id,student_id,kind,document) VALUES ('crc',$1,'learn',$2::jsonb)", [id, doc]);
      return { id };
    };
    const assigned = await learner("Assigned"), other = await learner("Other");
    await query(owner, "INSERT INTO tutor_student (tenant_id,student_id,tutor_grant_id) VALUES ('crc',$1,$2)", [assigned.id, tutor.grant]);
    const readable = async client => {
      await query(client, "SELECT set_config('app.tenant_id', 'crc', true)");
      await query(client, "SELECT set_config('app.practice_reader', $1, true)", [tutor.grant]);
      return (await query(client, "SELECT student_id FROM student_learning ORDER BY student_id")).rows.map(row => row.student_id);
    };
    // A temporary tutor_student assigning the tutor to the other student, readable by the runtime, made in the owner's session (the runtime
    // itself may not make one), then the rest of the transaction runs as portal_runtime.
    const shadow = async () => {
      await query(owner, "CREATE TEMP TABLE tutor_student ON COMMIT DROP AS SELECT * FROM public.tutor_student WHERE false");
      await query(owner, "INSERT INTO pg_temp.tutor_student (id,tenant_id,student_id,tutor_grant_id) VALUES ($1,'crc',$2,$3)", [randomUUID(), other.id, tutor.grant]);
      await query(owner, "GRANT SELECT ON pg_temp.tutor_student TO portal_runtime");
      await query(owner, "SET LOCAL ROLE portal_runtime");
    };

    await t.test("every function in public pins pg_catalog, public, pg_temp", async () => {
      const unpinned = (await query(owner, `SELECT p.proname FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
        AND NOT ('search_path=pg_catalog, public, pg_temp' = ANY (coalesce(p.proconfig, '{}'))) ORDER BY 1`)).rows;
      assert.deepEqual(unpinned, []);
    });

    await t.test("the runtime login has no TEMPORARY or CREATE on the database and no CREATE on schema public, and cannot make a temporary table", async () => {
      const [row] = (await query(owner, `SELECT has_database_privilege($1, current_database(), 'TEMPORARY') AS temp, has_database_privilege($1, current_database(), 'CREATE') AS "create",
        has_schema_privilege($1, 'public', 'CREATE') AS schema`, [login])).rows;
      assert.deepEqual(row, { temp: false, create: false, schema: false });
      const client = await checkout();
      try {
        await assert.rejects(query(client, "CREATE TEMP TABLE tutor_student (id uuid)"), { code: "42501" });
        await assert.rejects(query(client, "CREATE TABLE public.tutor_student_copy (id uuid)"), { code: "42501" });
        await query(client, "RESET ROLE");
        await assert.rejects(query(client, "CREATE TEMP TABLE tutor_student (id uuid)"), { code: "42501" });
      } finally { client.release(); }
    });

    await t.test("the assigned tutor reads the assigned student's progress only, with or without a temporary tutor_student", async () => {
      const client = await checkout();
      try {
        await query(client, "BEGIN");
        assert.deepEqual(await readable(client), [assigned.id]);
        await query(client, "ROLLBACK");
      } finally { client.release(); }
      await query(owner, "BEGIN");
      try {
        await shadow();
        assert.equal((await query(owner, "SELECT count(*)::int AS n FROM tutor_student")).rows[0].n, 1, "the unqualified name finds the temporary table");
        assert.deepEqual(await readable(owner), [assigned.id]);
      } finally { await query(owner, "ROLLBACK"); }
    });

    await t.test("the same shadow does change the answer when the function's path is reset, so the case above is a real one", async () => {
      await query(owner, "BEGIN");
      try {
        await query(owner, "ALTER FUNCTION public.portal_practice_reader_sees(text, uuid) RESET search_path");
        await shadow();
        await query(owner, "SET LOCAL search_path = public");
        // The temporary table replaces the real one: the tutor now reads the other student, and no longer the assigned one.
        assert.deepEqual(await readable(owner), [other.id]);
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
