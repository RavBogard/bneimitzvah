import { randomUUID } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { isolatedEnv } from "../helpers/isolatedEnv.mjs";
import { priorColumns } from "../helpers/prior-columns";

// Weekly guide corrections (Daniel 2026-12-19: "a Claude tool to correct a weekly guide's notes and sources"), migration 0068: one forced,
// tenant-isolated table whose saver the runtime cannot read back, and two audit actions. Nothing existing changes, and it replays.
const TAG = "0068_weekly_guide_correction", TABLE = "weekly_guide_correction";
const isolation_ = "(tenant_id = NULLIF(current_setting('app.tenant_id'::text, true), ''::text))";

test("0068 adds only the weekly guide correction table and two audit actions, forced and tenant-isolated, never reading back who saved, and replays", async () => {
  const isolation = await isolatedEnv(), client = new PGlite();
  try {
    const folder = "src/server/db/migrations", journal = JSON.parse(await readFile(join(folder, "meta/_journal.json"), "utf8"));
    const own = journal.entries.findIndex((e: { tag: string }) => e.tag === TAG);
    expect(journal.entries[own]).toMatchObject({ idx: own, tag: TAG });
    expect(journal.entries[own - 1]).toMatchObject({ tag: "0067_account_display_name" });
    expect(journal.entries[own].when).toBeGreaterThan(journal.entries[own - 1].when);
    const entries = journal.entries.slice(0, own), prior = join(isolation.home, "prior");
    await mkdir(join(prior, "meta"), { recursive: true }); await writeFile(join(prior, "meta/_journal.json"), JSON.stringify({ ...journal, entries }));
    for (const e of entries) await copyFile(join(folder, e.tag + ".sql"), join(prior, e.tag + ".sql"));
    const db = drizzle(client); await migrate(db, { migrationsFolder: prior });
    const member = randomUUID(), grant = randomUUID();
    await client.query("insert into \"user\"(id,name,email,email_verified) values('correction-rabbi','Synthetic',$1,true)", [["correction-rabbi", "example.test"].join("@")]);
    await client.query("insert into membership(id,tenant_id,user_id) values($1,'crc','correction-rabbi')", [member]);
    await client.query("insert into role_grant(id,tenant_id,membership_id,role) values($1,'crc',$2,'admin')", [grant, member]);
    const audit = (action: string) => client.query("insert into audit_event(tenant_id,actor_user_id,actor_membership_id,mode,role_grant_id,action,target_type,target_id,request_id) values('crc','correction-rabbi',$1,'admin',$2,$3,'weekly_guide_correction','vayera',$4)",
      [member, grant, action, randomUUID()]);
    await expect(audit("weekly-guide.correct")).rejects.toThrow();
    const tables = ["membership", "role_grant", "audit_event", "tenant"];
    const capture = async () => Object.fromEntries(await Promise.all(tables.map(async t => [t, (await client.query(`select * from ${t} order by 1`)).rows])));
    const policies = async () => (await client.query("select tablename, policyname, cmd, roles::text[] as roles, qual, with_check from pg_policies where tablename <> $1 order by 1, 2", [TABLE])).rows;
    const before = { rows: await capture(), policies: await policies() };
    // Test the exact 0067 -> 0068 transition. Later migrations add their own tables and policies.
    await copyFile(join(folder, TAG + ".sql"), join(prior, TAG + ".sql"));
    await writeFile(join(prior, "meta/_journal.json"), JSON.stringify({ ...journal, entries: journal.entries.slice(0, own + 1) }));
    await migrate(db, { migrationsFolder: prior }); await migrate(db, { migrationsFolder: prior });
    const after = await capture();
    for (const table of tables) expect(priorColumns(after[table], before.rows[table])).toEqual(before.rows[table]);
    expect(await policies()).toEqual(before.policies);
    await audit("weekly-guide.correct"); await audit("weekly-guide.clear");
    await expect(audit("weekly-guide.unknown")).rejects.toThrow();

    // The generated snapshot adds the one table and the two actions, and changes nothing else.
    const snapshots = (await readdir(join(folder, "meta"))).filter(name => /^\d{4}_snapshot\.json$/.test(name)).sort();
    const at = snapshots.indexOf("0068_snapshot.json");
    expect(snapshots[at - 1]).toBe("0067_snapshot.json");
    const previous = JSON.parse(await readFile(join(folder, "meta", snapshots[at - 1]), "utf8")), current = JSON.parse(await readFile(join(folder, "meta/0068_snapshot.json"), "utf8"));
    expect(current.prevId).toBe(previous.id);
    const actions = (value: string) => value.match(/'[^']+'/g)!.map(v => v.slice(1, -1));
    expect(actions(current.tables["public.audit_event"].checkConstraints.audit_action_known.value)).toEqual([...actions(previous.tables["public.audit_event"].checkConstraints.audit_action_known.value), "weekly-guide.correct", "weekly-guide.clear"]);
    const expected = structuredClone(previous.tables);
    expected[`public.${TABLE}`] = current.tables[`public.${TABLE}`];
    expected["public.audit_event"].checkConstraints.audit_action_known = current.tables["public.audit_event"].checkConstraints.audit_action_known;
    expect(current.tables).toEqual(expected);
    for (const key of ["enums", "schemas", "sequences", "roles", "policies", "views"]) expect(current[key]).toEqual(previous[key]);

    const text = await readFile(join(folder, `${TAG}.sql`), "utf8");
    expect(text).not.toContain("\r");
    expect(text).toMatch(/^[\x09\x0a\x20-\x7e]*$/);
    expect(text).not.toMatch(/DISABLE ROW LEVEL SECURITY|NO FORCE|SECURITY DEFINER/i);
    const grants = text.replace(/--[^\n]*/g, "").split(";").map(statement => statement.trim()).filter(statement => /^GRANT\b/i.test(statement));
    expect(grants).toHaveLength(3);
    for (const statement of grants) expect(statement).not.toMatch(/\b(ALL|TRUNCATE)\b/i);
    const rls = await client.query("select relname, relrowsecurity, relforcerowsecurity from pg_class where relname = $1 and relkind='r'", [TABLE]);
    expect(rls.rows).toEqual([{ relname: TABLE, relrowsecurity: true, relforcerowsecurity: true }]);
    const own_ = await client.query("select tablename, policyname, cmd, roles::text[] as roles, qual, with_check from pg_policies where tablename = $1", [TABLE]);
    expect(own_.rows).toEqual([{ tablename: TABLE, policyname: "tenant_isolation", cmd: "ALL", roles: ["portal_runtime"], qual: isolation_, with_check: isolation_ }]);
    const tableGrants = await client.query("select grantee, privilege_type from information_schema.table_privileges where grantee in ('portal_runtime','PUBLIC') and table_name = $1 order by 1, 2", [TABLE]);
    expect(tableGrants.rows).toEqual([{ grantee: "portal_runtime", privilege_type: "DELETE" }, { grantee: "portal_runtime", privilege_type: "INSERT" }]);
    const columnGrants = async (privilege: string) => (await client.query<{ column_name: string }>("select column_name from information_schema.column_privileges where grantee='portal_runtime' and table_name=$1 and privilege_type=$2 order by 1", [TABLE, privilege])).rows.map(r => r.column_name);
    expect(await columnGrants("SELECT")).toEqual(["guide", "reading_key", "saved_at", "tenant_id"]);
    expect(await columnGrants("UPDATE")).toEqual(["guide", "saved_at", "saved_by"]);
  } finally { await client.close(); await isolation.cleanup(); }
});
