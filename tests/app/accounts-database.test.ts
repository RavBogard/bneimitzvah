import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { expect, test } from "vitest";

const actions = (value: string) => [...value.matchAll(/'([a-z.-]+)'/g)].map(m => m[1]);
async function sqlState(operation: PromiseLike<unknown>) {
  try { await operation; return "accepted"; } catch (error) {
    let value = error as { code?: unknown; cause?: unknown } | undefined;
    for (let depth = 0; value && depth < 4; depth++, value = value.cause as typeof value) if (typeof value.code === "string" && /^[A-Z0-9]{5}$/.test(value.code)) return value.code;
    return "unknown";
  }
}

test("the account checks refuse spoofing characters, bad shapes and changes to identity, and a revocation is final", async () => {
  const client = new PGlite();
  try {
    await migrate(drizzle(client), { migrationsFolder: "src/server/db/migrations" });
    const admin = randomUUID(), tutor = randomUUID(), adminGrant = randomUUID(), tutorGrant = randomUUID(), adminTutor = randomUUID();
    for (const [id, user] of [[admin, "chk-admin"], [tutor, "chk-tutor"]]) {
      await client.query("insert into \"user\"(id,name,email,email_verified) values($1,'Synthetic',$2,true)", [user, `${user}@example.test`]);
      await client.query("insert into membership(id,tenant_id,user_id) values($1,'crc',$2)", [id, user]);
    }
    await client.query("insert into role_grant(id,tenant_id,membership_id,role) values($1,'crc',$2,'admin'),($3,'crc',$2,'tutor'),($4,'crc',$5,'tutor')", [adminGrant, admin, adminTutor, tutorGrant, tutor]);
    const request = (name: string, purpose: string | null = null, user = "chk-tutor") => client.query("insert into account_request(tenant_id,user_id,display_name,purpose) values('crc',$1,$2,$3) returning id", [user, name, purpose]);
    for (const [name, purpose] of [["Ruth bat Naomi", null], ["רות", "Learning to lein"], ["x".repeat(80), "y".repeat(500)]] as const) { await request(name, purpose); await client.query("delete from account_request"); }
    for (const [name, purpose] of [["", null], [" Padded", null], ["x".repeat(81), null], ["A\u202eB", null], ["A\u2066B", null], ["A\u2028B", null], ["Tab\tName", null], ["Name", "Line\nbreak"], ["Name", ""], ["Name", "z".repeat(501)], ["Name", "A\u202dB"], ["\u3164", null], ["A\u200bB", null], ["A\ufeffB", null], ["A\u00adB", null], ["A\u{e0041}B", null]] as const)
      expect(await sqlState(request(name, purpose)), JSON.stringify([name, purpose])).toBe("23514");
    const [{ id: requestId }] = (await request("Requester")).rows as { id: string }[];
    expect(await sqlState(client.query("insert into account_request(tenant_id,user_id,display_name) values('crc','chk-tutor','Again')"))).toBe("23505");
    for (const statement of ["update account_request set display_name = 'Other'", "update account_request set user_id = 'chk-admin'", "update account_request set purpose = 'Other'"])
      expect(await sqlState(client.query(statement)), statement).toBe("23514");
    expect(await sqlState(client.query("update account_request set notify_status = 'sent'"))).toBe("23514");
    expect(await sqlState(client.query("update account_request set notify_status = 'sent', notify_attempted_at = now() where id = $1", [requestId]))).toBe("accepted");
    for (const statement of ["update account_request set notify_status = 'pending', notify_attempted_at = null", "update account_request set notify_attempted_at = now() + interval '1 day'", "update account_request set notify_status = 'failed'"])
      expect(await sqlState(client.query(statement)), statement).toBe("23514");
    // Members: once per membership while active; identity fixed; ended once and for good.
    const member = async () => (await client.query<{ id: string }>("insert into tenant_member(tenant_id,membership_id,user_id,display_name,approved_by_membership_id) values('crc',$1,'chk-tutor','Requester',$2) returning id", [tutor, admin])).rows[0].id;
    const first = await member();
    expect(await sqlState(member())).toBe("23505");
    for (const statement of ["update tenant_member set display_name = 'X'", "update tenant_member set membership_id = membership_id::text::uuid, user_id = 'chk-admin'", "update tenant_member set approved_by_membership_id = membership_id"])
      expect(await sqlState(client.query(statement)), statement).not.toBe("accepted");
    expect(await sqlState(client.query("update tenant_member set revoked_at = now()"))).toBe("23514");
    await client.query("update tenant_member set revoked_at = now(), revoked_by_membership_id = $1", [admin]);
    expect(await sqlState(client.query("update tenant_member set revoked_at = null, revoked_by_membership_id = null"))).toBe("23514");
    expect(await sqlState(client.query("update tenant_member set revoked_at = now() + interval '1 day'"))).toBe("23514");
    expect(await sqlState(client.query("update tenant_member set revoked_by_membership_id = $1", [tutor]))).toBe("23514");
    expect(await member()).not.toBe(first);
    // Approvers: a tutor grant of that very membership, never an admin grant or another member's grant.
    const designate = (membershipId: string, grantId: string) => client.query("insert into account_approver(tenant_id,membership_id,tutor_grant_id,designated_by_membership_id) values('crc',$1,$2,$3)", [membershipId, grantId, admin]);
    expect(await sqlState(designate(tutor, adminGrant))).toBe("23503");
    expect(await sqlState(designate(admin, tutorGrant))).toBe("23503");
    expect(await sqlState(designate(tutor, tutorGrant))).toBe("accepted");
    expect(await sqlState(designate(tutor, tutorGrant))).toBe("23505");
    expect(await sqlState(client.query("update account_approver set tutor_grant_id = $1", [adminTutor]))).not.toBe("accepted");
    expect(await sqlState(client.query("insert into account_approver(tenant_id,membership_id,tutor_grant_id,role,designated_by_membership_id) values('crc',$1,$2,'admin',$1)", [admin, adminGrant]))).toBe("23514");
    expect(await sqlState(client.query("insert into invitation_throttle(tenant_id,scope,key,bucket_start,count) values('crc','account-mail',$1,0,1)", ["b".repeat(64)]))).toBe("accepted");
    expect(await sqlState(client.query("insert into invitation_throttle(tenant_id,scope,key,bucket_start,count) values('crc','accounts',$1,0,1)", ["c".repeat(64)]))).toBe("23514");
  } finally { await client.close(); }
});
