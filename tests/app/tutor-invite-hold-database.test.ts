import { createHash, randomUUID } from "node:crypto";
import { expect, test, vi } from "vitest";
import { migratedPglite } from "../helpers/migrated-pglite";
vi.mock("server-only", () => ({}));

// Students held for a tutor invitation (Daniel, 2026-10-26), migration 0053: one new table, insert-only, forced row security with a
// restrictive tenant_isolation, one SELECT policy and one INSERT policy tied to a live admin grant, a live tutor invitation and an
// enabled student. Nothing existing changes.
const TAG = "0053_tutor_invite_hold", TABLE = "tutor_invite_hold";

test("as portal_runtime: only the named live admin grant holds a live tutor invitation for an enabled student of its own congregation, once, and a hold never changes", async () => {
  const client = await migratedPglite();
  try {
    const adminMember = randomUUID(), adminGrant = randomUUID(), tutorGrant = randomUUID();
    await client.query("insert into \"user\"(id,name,email,email_verified) values('hold-admin','Synthetic rabbi',$1,true)", [["hold-admin", "example.test"].join("@")]);
    await client.query("insert into membership(id,tenant_id,user_id) values($1,'crc','hold-admin')", [adminMember]);
    await client.query("insert into role_grant(id,tenant_id,membership_id,role) values($1,'crc',$2,'admin')", [adminGrant, adminMember]);
    await client.query("insert into role_grant(id,tenant_id,membership_id,role) values($1,'crc',$2,'tutor')", [tutorGrant, adminMember]);
    const [student] = (await client.query<{ id: string }>("insert into student(tenant_id,first_name,last_name,ceremony_date,parent_email) values('crc','Synthetic','Held','2027-01-02','family@example.test') returning id")).rows;
    const [disabled] = (await client.query<{ id: string }>("insert into student(tenant_id,first_name,last_name,ceremony_date,parent_email,disabled_at) values('crc','Synthetic','Gone','2027-01-02','family@example.test',now()) returning id")).rows;
    const invite = async (role: string, extra = "") => (await client.query<{ id: string }>(`insert into invite(tenant_id,token_hash,email,role,student_id,inviter_membership_id,expires_at${extra ? "," + extra.split("=")[0] : ""})
      values('crc',$1,'tutor@example.test',$2,$3,$4,now() + interval '7 days'${extra ? "," + extra.split("=")[1] : ""}) returning id`, [createHash("sha256").update(randomUUID()).digest("hex"), role, role === "tutor" ? null : student.id, adminMember])).rows[0].id;
    const liveInvite = await invite("tutor"), revokedInvite = await invite("tutor", "revoked_at=now()"), parentInvite = await invite("parent");
    const expiredInvite = (await client.query<{ id: string }>(`insert into invite(tenant_id,token_hash,email,role,inviter_membership_id,created_at,expires_at)
      values('crc',$1,'tutor@example.test','tutor',$2,now() - interval '10 days',now() - interval '1 day') returning id`, [createHash("sha256").update(randomUUID()).digest("hex"), adminMember])).rows[0].id;
    // As portal_runtime: the policy admits a live admin grant, a live tutor invitation and an enabled student in its own tenant only.
    await client.exec("CREATE ROLE hold_login LOGIN; GRANT portal_runtime TO hold_login; SET SESSION AUTHORIZATION hold_login; SET ROLE portal_runtime");
    const hold = async (tenant: string, inviteId: string, studentId: string, grantId: string, holder: string | null = grantId) => {
      await client.query("select set_config('app.tenant_id', $1, false)", [tenant]);
      await client.query("select set_config('app.tutor_hold_actor', $1, false)", [holder ?? ""]);
      try { await client.query(`insert into ${TABLE}(tenant_id,invite_id,student_id,held_by_grant_id) values($1,$2,$3,$4)`, [tenant, inviteId, studentId, grantId]); return "ok"; } catch { return "refused"; }
    };
    expect(await hold("crc", liveInvite, student.id, tutorGrant)).toBe("refused");
    // The writer must be the grant the session named: unset, or naming another grant, is refused.
    expect(await hold("crc", liveInvite, student.id, adminGrant, null)).toBe("refused");
    expect(await hold("crc", liveInvite, student.id, adminGrant, tutorGrant)).toBe("refused");
    expect(await hold("crc", revokedInvite, student.id, adminGrant)).toBe("refused");
    expect(await hold("crc", expiredInvite, student.id, adminGrant)).toBe("refused");
    expect(await hold("crc", parentInvite, student.id, adminGrant)).toBe("refused");
    expect(await hold("crc", liveInvite, disabled.id, adminGrant)).toBe("refused");
    expect(await hold("other", liveInvite, student.id, adminGrant)).toBe("refused");
    expect(await hold("crc", liveInvite, student.id, adminGrant)).toBe("ok");
    expect(await hold("crc", liveInvite, student.id, adminGrant)).toBe("refused");
    await expect(client.query(`update ${TABLE} set student_id = $1`, [disabled.id])).rejects.toThrow();
    await expect(client.query(`delete from ${TABLE}`)).rejects.toThrow();
    expect((await client.query(`select count(*)::int as n from ${TABLE}`)).rows).toEqual([{ n: 1 }]);
    await client.query("select set_config('app.tenant_id', 'other', false)");
    expect((await client.query(`select count(*)::int as n from ${TABLE}`)).rows).toEqual([{ n: 0 }]);
  } finally { await client.close(); }
});
