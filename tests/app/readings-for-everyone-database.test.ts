import { randomUUID } from "node:crypto";
import { expect, test, vi } from "vitest";
import { migratedPglite } from "../helpers/migrated-pglite";
vi.mock("server-only", () => ({}));

// Readings for everyone (Daniel, 2026-10-27), migration 0054: the learner_claim table (one tutor at a time per learner, revoked whole),
// a link request's target student, two audit actions, and the saved layer's two read-only policies (staff_read on each saved table for
// the one learner named by app.saved_viewer; directory_read on saved_reading alone while app.saved_directory is 'on'). The owner_only
// policies of 0036 are untouched. Nothing existing changes, and it replays.
const TAG = "0054_readings_for_everyone", TABLE = "learner_claim", SAVED = ["saved_reading", "saved_verse_mark", "saved_verse_work", "starred_comment"];

test("a link request names a student of its own congregation, a learner has one live claim at a time, revoked whole, and the saved viewer and directory settings open reads only", async () => {
  const client = await migratedPglite();
  try {
    // Synthetic people: a learner with a shelf, a second member with a shelf, a rabbi who is also a tutor, and a learner in another congregation.
    await client.query("insert into tenant(id,name,product_name) values('other','Synthetic other','Synthetic')");
    const people: Record<string, { user: string; member: string }> = {};
    for (const [key, tenantId] of [["learner", "crc"], ["second", "crc"], ["rabbi", "crc"], ["away", "other"]] as const) {
      const user = `claim-${key}`, member = randomUUID();
      await client.query("insert into \"user\"(id,name,email,email_verified) values($1,'Synthetic person',$2,true)", [user, [user, "example.test"].join("@")]);
      await client.query("insert into membership(id,tenant_id,user_id) values($1,$2,$3)", [member, tenantId, user]);
      people[key] = { user, member };
    }
    const adminGrant = randomUUID(), tutorGrant = randomUUID(), parentGrant = randomUUID(), awayTutor = randomUUID();
    await client.query("insert into role_grant(id,tenant_id,membership_id,role) values($1,'crc',$2,'admin'),($3,'crc',$2,'tutor'),($4,'crc',$5,'parent'),($6,'other',$7,'tutor')",
      [adminGrant, people.rabbi.member, tutorGrant, parentGrant, people.second.member, awayTutor, people.away.member]);
    const [student] = (await client.query<{ id: string }>("insert into student(tenant_id,first_name,last_name,ceremony_date,parent_email) values('crc','Synthetic','Claimed','2027-01-02','family@example.test') returning id")).rows;
    const [awayStudent] = (await client.query<{ id: string }>("insert into student(tenant_id,first_name,last_name,ceremony_date,parent_email) values('other','Synthetic','Away','2027-01-02','family@example.test') returning id")).rows;
    const [link] = (await client.query<{ id: string }>("insert into tutor_student(tenant_id,student_id,tutor_grant_id) values('crc',$1,$2) returning id", [student.id, tutorGrant])).rows;
    const readings: Record<string, string> = {};
    for (const key of ["learner", "second"] as const) {
      const { user, member } = people[key];
      readings[key] = (await client.query<{ id: string }>("insert into saved_reading(tenant_id,membership_id,user_id,name,kind,ranges,verse_count) values('crc',$1,$2,'Synthetic','torah','Genesis 1:1-3',3) returning id", [member, user])).rows[0].id;
      await client.query("insert into saved_verse_work(tenant_id,membership_id,saved_reading_id,verse_ref,stream,text,version) values('crc',$1,$2,'Genesis 1:1','note','private',1)", [member, readings[key]]);
      await client.query("insert into saved_verse_mark(tenant_id,membership_id,saved_reading_id,verse_ref,state,version) values('crc',$1,$2,'Genesis 1:1','working',1)", [member, readings[key]]);
      await client.query("insert into starred_comment(tenant_id,membership_id,user_id,work,verse_ref,comment_index) values('crc',$1,$2,'rashi','Genesis 1:1',1)", [member, user]);
    }
    await client.query("insert into account_request(tenant_id,user_id,display_name) values('crc',$1,'Synthetic asker')", [people.learner.user]);
    const audit = (action: string) => client.query("insert into audit_event(tenant_id,actor_user_id,actor_membership_id,mode,role_grant_id,action,target_type,target_id,request_id) values('crc',$1,$2,'tutor',$3,$4,'learner_claim',$5,$6)",
      [people.rabbi.user, people.rabbi.member, tutorGrant, action, randomUUID(), randomUUID()]);
    await audit("tutor.assign");
    // The link request's target: empty for a request made before, a student of this congregation only.
    expect((await client.query("select student_id from account_request")).rows).toEqual([{ student_id: null }]);
    await expect(client.query("update account_request set student_id = $1", [awayStudent.id])).rejects.toThrow();
    await client.query("update account_request set student_id = $1", [student.id]);
    await audit("learner.claim"); await audit("learner.unclaim");
    await expect(audit("learner.unknown")).rejects.toThrow();

    // The claim's own rules, as the owner: a tutor grant only, one live claim per learner, a whole revocation, nothing rewritten.
    const claim = (learner: string, grant: string, tenantId = "crc", linkId: string | null = null) => client.query<{ id: string }>(`insert into ${TABLE}(tenant_id,learner_membership_id,tutor_grant_id,tutor_link_id) values($1,$2,$3,$4) returning id`, [tenantId, learner, grant, linkId]);
    await expect(claim(people.learner.member, parentGrant)).rejects.toThrow();
    await expect(claim(people.learner.member, adminGrant)).rejects.toThrow();
    await expect(claim(people.away.member, tutorGrant)).rejects.toThrow();
    await expect(claim(people.learner.member, awayTutor)).rejects.toThrow();
    const first = (await claim(people.learner.member, tutorGrant, "crc", link.id)).rows[0].id;
    await expect(claim(people.learner.member, tutorGrant)).rejects.toThrow();
    await expect(client.query(`update ${TABLE} set revoked_at = now() where id = $1`, [first])).rejects.toThrow();
    await expect(client.query(`update ${TABLE} set revoked_at = now(), revoked_by = 'rabbi', revoked_by_membership_id = $2 where id = $1`, [first, people.rabbi.member])).rejects.toThrow();
    await expect(client.query(`update ${TABLE} set learner_membership_id = $2 where id = $1`, [first, people.second.member])).rejects.toThrow();
    await client.query(`update ${TABLE} set revoked_at = now(), revoked_by = 'learner', revoked_by_membership_id = $2 where id = $1`, [first, people.learner.member]);
    const second = (await claim(people.learner.member, tutorGrant)).rows[0].id;
    expect(second).not.toBe(first);

    // As portal_runtime: the tenant scopes claims; the viewer and directory settings open reads only, and nothing without them.
    await client.exec("CREATE ROLE claim_login LOGIN; GRANT portal_runtime TO claim_login; SET SESSION AUTHORIZATION claim_login; SET ROLE portal_runtime");
    const set = (name: string, value: string | null) => client.query("select set_config($1, $2, false)", [name, value ?? ""]);
    const count = async (table: string) => (await client.query<{ n: number }>(`select count(*)::int as n from ${table}`)).rows[0].n;
    await set("app.tenant_id", "crc");
    expect(await count(TABLE)).toBe(2);
    await expect(client.query(`delete from ${TABLE}`)).rejects.toThrow();
    await expect(client.query(`update ${TABLE} set tutor_grant_id = $1`, [awayTutor])).rejects.toThrow();
    await client.query(`update ${TABLE} set revoked_at = now(), revoked_by = 'tutor', revoked_by_membership_id = $2 where id = $1`, [second, people.rabbi.member]);
    await expect(claim(people.learner.member, tutorGrant, "other")).rejects.toThrow();
    await claim(people.learner.member, tutorGrant);
    await set("app.tenant_id", "other");
    expect(await count(TABLE)).toBe(0);
    await set("app.tenant_id", "crc");
    for (const table of SAVED) expect(await count(table), table).toBe(0);
    await set("app.saved_viewer", people.learner.member);
    for (const table of SAVED) expect(await count(table), table).toBe(1);
    expect((await client.query("select id from saved_reading")).rows).toEqual([{ id: readings.learner }]);
    await expect(client.query("insert into saved_reading(tenant_id,membership_id,user_id,name,kind,ranges,verse_count) values('crc',$1,$2,'X','torah','Genesis 1:1',1)", [people.learner.member, people.learner.user])).rejects.toThrow();
    expect((await client.query("update saved_reading set name = 'Taken'")).affectedRows ?? 0).toBe(0);
    expect((await client.query("delete from saved_reading")).affectedRows ?? 0).toBe(0);
    expect((await client.query("update saved_verse_mark set state = 'got-it'")).affectedRows ?? 0).toBe(0);
    await set("app.saved_viewer", people.away.member);
    for (const table of SAVED) expect(await count(table), table).toBe(0);
    await set("app.saved_viewer", null);
    await set("app.saved_directory", "on");
    expect(await count("saved_reading")).toBe(2);
    for (const table of ["saved_verse_mark", "saved_verse_work", "starred_comment"]) expect(await count(table), table).toBe(0);
    await expect(client.query("insert into saved_reading(tenant_id,membership_id,user_id,name,kind,ranges,verse_count) values('crc',$1,$2,'X','torah','Genesis 1:1',1)", [people.learner.member, people.learner.user])).rejects.toThrow();
    await set("app.saved_directory", "off");
    expect(await count("saved_reading")).toBe(0);
    await set("app.saved_directory", "on"); await set("app.tenant_id", "other");
    expect(await count("saved_reading")).toBe(0);
  } finally { await client.close(); }
});
