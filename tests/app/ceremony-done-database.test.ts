import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterEach, expect, test, vi } from "vitest";
import { migratedPglite } from "../helpers/migrated-pglite";
vi.mock("server-only", () => ({}));
import { accessFixture } from "./access-fixture";
import { withTenantTransaction } from "../../src/server/db/runtime";

// Release 1.9 N21, "Ceremony done": migration 0049. Forced row security; only a live admin grant named in app.ceremony_done_actor
// writes; setting needs no live tutor row; a live state refuses new tutor rows; a reversal restores nothing and is final.
const TAG = "0049_ceremony_done", TABLE = "student_ceremony_done";
const opened: { client: { close(): Promise<void> } }[] = [];
afterEach(async () => { await Promise.all(opened.splice(0).map(f => f.client.close())); });

test("as the owner: a tutor grant cannot set it, the trigger refuses delete, identity changes and a second change, a live state refuses a new tutor, and a reversal is final", async () => {
  const client = await migratedPglite();
  try {
    const member = randomUUID(), grant = randomUUID(), tutorMember = randomUUID(), tutorGrant = randomUUID();
    await client.query("insert into \"user\"(id,name,email,email_verified) values('done-admin','Synthetic admin',$1,true),('done-tutor','Synthetic tutor',$2,true)", [["done-admin", "example.test"].join("@"), ["done-tutor", "example.test"].join("@")]);
    await client.query("insert into membership(id,tenant_id,user_id) values($1,'crc','done-admin'),($2,'crc','done-tutor')", [member, tutorMember]);
    await client.query("insert into role_grant(id,tenant_id,membership_id,role) values($1,'crc',$2,'admin'),($3,'crc',$4,'tutor')", [grant, member, tutorGrant, tutorMember]);
    const [student] = (await client.query<{ id: string }>("insert into student(tenant_id,first_name,last_name,ceremony_date,parent_email) values('crc','Synthetic','Learner','2027-01-02','family@example.test') returning id")).rows;
    await client.query("insert into tutor_student(tenant_id,student_id,tutor_grant_id) values('crc',$1,$2)", [student.id, tutorGrant]);
    for (const action of ["ceremony-done.set", "ceremony-done.reverse"])
      await client.query("insert into audit_event(tenant_id,actor_user_id,actor_membership_id,mode,acting_student_id,role_grant_id,action,target_type,target_id,request_id) values('crc','done-admin',$1,'admin',$2,$3,$4,'student',$6,$5)", [member, student.id, grant, action, randomUUID(), student.id]);
    await expect(client.query("insert into audit_event(tenant_id,actor_user_id,actor_membership_id,mode,role_grant_id,action,target_type,target_id,request_id) values('crc','done-admin',$1,'admin',$2,'ceremony-done.delete','student','x',$3)", [member, grant, randomUUID()])).rejects.toThrow();
    // As the owner: a tutor grant cannot be the setter (typed foreign key); the trigger refuses delete, identity changes and a
    // second change; a live state refuses a new tutor row; a reversed row restores none.
    await expect(client.query(`insert into ${TABLE}(tenant_id,student_id,set_by_grant_id,set_by_role) values('crc',$1,$2,'tutor')`, [student.id, tutorGrant])).rejects.toThrow();
    await expect(client.query(`insert into ${TABLE}(tenant_id,student_id,set_by_grant_id) values('crc',$1,$2)`, [student.id, tutorGrant])).rejects.toThrow();
    const [row] = (await client.query<{ id: string }>(`insert into ${TABLE}(tenant_id,student_id,set_by_grant_id) values('crc',$1,$2) returning id`, [student.id, grant])).rows;
    await expect(client.query(`insert into ${TABLE}(tenant_id,student_id,set_by_grant_id) values('crc',$1,$2)`, [student.id, grant])).rejects.toThrow();
    await client.query("update tutor_student set revoked_at = now()");
    await expect(client.query("insert into tutor_student(tenant_id,student_id,tutor_grant_id) values('crc',$1,$2)", [student.id, tutorGrant])).rejects.toThrow(/ceremony done/);
    await expect(client.query(`delete from ${TABLE}`)).rejects.toThrow();
    await expect(client.query(`update ${TABLE} set student_id = student_id, set_at = now() - interval '1 day'`)).rejects.toThrow();
    await client.query(`update ${TABLE} set reversed_by_grant_id = $1, reversed_by_role = 'admin' where id = $2`, [grant, row.id]);
    const [reversed] = (await client.query<{ reversed_at: Date | null }>(`select reversed_at from ${TABLE} where id = $1`, [row.id])).rows;
    expect(reversed.reversed_at).not.toBeNull();
    await expect(client.query(`update ${TABLE} set reversed_by_role = 'admin' where id = $1`, [row.id])).rejects.toThrow();
    expect((await client.query("select count(*)::int as n from tutor_student where revoked_at is null")).rows).toEqual([{ n: 0 }]);
    await client.query("insert into tutor_student(tenant_id,student_id,tutor_grant_id) values('crc',$1,$2)", [student.id, tutorGrant]);
  } finally { await client.close(); }
});

async function sqlState(operation: PromiseLike<unknown>) {
  try { await operation; return "accepted"; } catch (error) {
    let value = error as { code?: unknown; cause?: unknown } | undefined;
    for (let depth = 0; value && depth < 4; depth++, value = value.cause as typeof value) if (typeof value.code === "string" && /^[A-Z0-9]{5}$/.test(value.code)) return value.code;
    return "unknown";
  }
}

test("row security as portal_runtime: only a live admin grant of this congregation sets or reverses it, never a tutor, parent or student", async () => {
  const f = await accessFixture(); opened.push(f);
  const [own, sibling, , other] = f.students;
  type Tx = Parameters<Parameters<typeof withTenantTransaction>[2]>[0];
  const as = <T>(tenant: string, actor: string | null, action: (tx: Tx) => Promise<T>) => withTenantTransaction(f.db, { tenantId: tenant }, async tx => {
    if (actor !== null) await tx.execute(sql`select set_config('app.ceremony_done_actor', ${actor}, true)`);
    return action(tx);
  });
  const insert = (actor: string | null, studentId: string, setBy: string, tenant = "crc") => sqlState(as(tenant, actor, tx => tx.execute(sql`insert into student_ceremony_done(tenant_id,student_id,set_by_grant_id) values(${tenant},${studentId},${setBy})`)));
  const reverse = (actor: string | null, by: string) => as("crc", actor, async tx => (await tx.execute(sql`update student_ceremony_done set reversed_by_grant_id = ${by}, reversed_by_role = 'admin' where reversed_at is null returning id`) as unknown as { rows: unknown[] }).rows.length);
  const live = (tenant = "crc") => as(tenant, null, async tx => (await tx.execute(sql`select student_id from student_ceremony_done where reversed_at is null`) as unknown as { rows: { student_id: string }[] }).rows.map(r => r.student_id));

  // Nobody but a live admin grant named as the actor, and naming itself as the setter, may insert.
  for (const actor of [null, "", f.tutorGrant.id, f.parentGrant.id, f.learnerGrant.id]) expect(await insert(actor, sibling.id, actor || f.adminGrant.id), `${actor}`).toBe("42501");
  for (const grant of [f.tutorGrant.id, f.parentGrant.id, f.learnerGrant.id]) expect(await insert(grant, sibling.id, grant), grant).toBe("42501");
  expect(await insert(`${f.adminGrant.id}' or true --`, sibling.id, f.adminGrant.id)).toBe("22P02");
  // Another congregation: neither its student from here, nor this congregation's student from there.
  expect(await insert(f.adminGrant.id, other.id, f.adminGrant.id)).not.toBe("accepted");
  expect(await insert(f.adminGrant.id, sibling.id, f.adminGrant.id, "other")).toBe("42501");
  // While a live tutor row is left the insert is refused: the tutor rows end first, in the same transaction.
  expect(await insert(f.adminGrant.id, own.id, f.adminGrant.id)).toBe("42501");
  expect(await sqlState(as("crc", f.adminGrant.id, async tx => {
    await tx.execute(sql`update tutor_student set revoked_at = now() where student_id = ${own.id} and revoked_at is null`);
    await tx.execute(sql`insert into student_ceremony_done(tenant_id,student_id,set_by_grant_id) values('crc',${own.id},${f.adminGrant.id})`);
  }))).toBe("accepted");
  expect(await sqlState(as("crc", f.adminGrant.id, tx => tx.execute(sql`insert into student_ceremony_done(tenant_id,student_id,set_by_grant_id,set_at) values('crc',${sibling.id},${f.adminGrant.id},now())`)))).toBe("42501");
  // Every reader of the tenant sees the state; another congregation sees none of it.
  expect(await live()).toEqual([own.id]);
  expect(await live("other")).toEqual([]);
  // No new tutor row while it is live, through any path.
  expect(await sqlState(as("crc", null, tx => tx.execute(sql`insert into tutor_student(tenant_id,student_id,tutor_grant_id) values('crc',${own.id},${f.tutorGrant.id})`)))).toBe("23514");
  // Reversal: never by a tutor, parent, student or no actor; nobody deletes or truncates.
  for (const actor of [null, f.tutorGrant.id, f.parentGrant.id, f.learnerGrant.id]) expect(await sqlState(reverse(actor, actor ?? f.adminGrant.id)), `${actor}`).toBe("42501");
  for (const statement of ["delete from student_ceremony_done", "truncate student_ceremony_done", "update student_ceremony_done set reversed_at = now()", "update student_ceremony_done set student_id = student_id"])
    expect(await sqlState(as("crc", f.adminGrant.id, tx => tx.execute(sql.raw(statement)))), statement).toBe("42501");
  expect(await reverse(f.adminGrant.id, f.adminGrant.id)).toBe(1);
  expect(await live()).toEqual([]);
  // The reversal restored no tutor row; a reversed row never changes again.
  expect(await as("crc", null, async tx => (await tx.execute(sql`select count(*)::int as n from tutor_student where student_id = ${own.id} and revoked_at is null`) as unknown as { rows: { n: number }[] }).rows[0].n)).toBe(0);
  expect(await reverse(f.adminGrant.id, f.adminGrant.id)).toBe(0);
  // A revoked admin grant writes nothing.
  await f.owner(() => f.client.query("update role_grant set revoked_at = now() where id = $1", [f.adminGrant.id]));
  expect(await insert(f.adminGrant.id, sibling.id, f.adminGrant.id)).toBe("42501");
});
