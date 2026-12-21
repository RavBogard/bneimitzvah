import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterEach, expect, test, vi } from "vitest";
import { migratedPglite } from "../helpers/migrated-pglite";
vi.mock("server-only", () => ({}));
import { accessFixture } from "./access-fixture";
import { withTenantTransaction } from "../../src/server/db/runtime";

// Release 2.0 SC5: the per-part finished mark (A4 9), migration 0048. Staff-readable as ruled, insert-only, forced row security:
// a restrictive tenant_isolation policy, one SELECT policy for the ruled readers and one INSERT policy for the student alone.
const TAG = "0048_service_part_finished", TABLE = "service_part_finished";
const opened: { client: { close(): Promise<void> } }[] = [];
afterEach(async () => { await Promise.all(opened.splice(0).map(f => f.client.close())); });

test("as the owner: a finished mark is a known lesson, once per student and lesson, in the student's own congregation, and never changed or removed", async () => {
  const client = await migratedPglite();
  try {
    const member = randomUUID(), grant = randomUUID();
    await client.query("insert into \"user\"(id,name,email,email_verified) values('finished-existing','Synthetic learner',$1,true)", [["finished-existing", "example.test"].join("@")]);
    await client.query("insert into membership(id,tenant_id,user_id) values($1,'crc','finished-existing')", [member]);
    await client.query("insert into role_grant(id,tenant_id,membership_id,role) values($1,'crc',$2,'student')", [grant, member]);
    const [student] = (await client.query<{ id: string }>("insert into student(tenant_id,first_name,last_name,ceremony_date,parent_email) values('crc','Synthetic','Learner','2027-01-02','family@example.test') returning id")).rows;
    await client.query("insert into audit_event(tenant_id,actor_user_id,actor_membership_id,mode,role_grant_id,action,target_type,target_id,request_id) values('crc','finished-existing',$1,'student',$2,'service-plan.set','service-plan','x',$3)", [member, grant, randomUUID()]);
    await client.query("insert into service_course_progress(tenant_id,membership_id,user_id,progress) values('crc',$1,'finished-existing',$2::jsonb)", [member, JSON.stringify({ schema: "service-course-progress/v1", lessons: { shma: { done: "2026-10-20T10:00:00.000Z" } }, cards: {} })]);
    // The new audit action is accepted; an unknown one still is not.
    await client.query("insert into audit_event(tenant_id,actor_user_id,actor_membership_id,mode,acting_student_id,role_grant_id,action,target_type,target_id,request_id) values('crc','finished-existing',$1,'student',$2,$3,'service-part.finish','service-part','shma',$4)", [member, student.id, grant, randomUUID()]);
    await expect(client.query("insert into audit_event(tenant_id,actor_user_id,actor_membership_id,mode,role_grant_id,action,target_type,target_id,request_id) values('crc','finished-existing',$1,'student',$2,'service-part.unfinish','service-part','x',$3)", [member, grant, randomUUID()])).rejects.toThrow();
    // The owner can neither change nor remove a mark: insert-only by trigger as well as by grant.
    await client.query(`insert into ${TABLE}(tenant_id,student_id,lesson_id) values('crc',$1,'shma')`, [student.id]);
    await expect(client.query(`update ${TABLE} set finished_at = now()`)).rejects.toThrow();
    await expect(client.query(`delete from ${TABLE}`)).rejects.toThrow();
    for (const bad of ["shma@bm-shacharit", "Shma", "", "-x", "a".repeat(65)]) await expect(client.query(`insert into ${TABLE}(tenant_id,student_id,lesson_id) values('crc',$1,$2)`, [student.id, bad]), bad).rejects.toThrow();
    await expect(client.query(`insert into ${TABLE}(tenant_id,student_id,lesson_id) values('crc',$1,'shma')`, [student.id])).rejects.toThrow();
    await expect(client.query(`insert into ${TABLE}(tenant_id,student_id,lesson_id) values('other',$1,'vahavta')`, [student.id])).rejects.toThrow();
  } finally { await client.close(); }
});

async function sqlState(operation: PromiseLike<unknown>) {
  try { await operation; return "accepted"; } catch (error) {
    let value = error as { code?: unknown; cause?: unknown } | undefined;
    for (let depth = 0; value && depth < 4; depth++, value = value.cause as typeof value) if (typeof value.code === "string" && /^[A-Z0-9]{5}$/.test(value.code)) return value.code;
    return "unknown";
  }
}

test("row security as portal_runtime: each ruled reader sees exactly their own students' marks, positive controls included, and only the student writes", async () => {
  const f = await accessFixture(); opened.push(f);
  const [own, sibling, unrelated, other] = f.students;
  // A live child-practice context for the parent (multi) acting as Sibling A, and one for Sibling B.
  const contexts = await f.owner(async () => {
    for (const [student, lesson] of [[own, "shma"], [own, "vahavta"], [sibling, "shma"], [unrelated, "shma"], [other, "shma"]] as const)
      await f.client.query("insert into service_part_finished(tenant_id,student_id,lesson_id) values($1,$2,$3)", [student.tenantId, student.id, lesson]);
    const out: string[] = [];
    // The third has already expired (expiry is immutable once written, so it is written expired).
    for (const [index, student, guardian, created, expires] of [[0, own, 0, "0 seconds", "1 hour"], [1, sibling, 1, "0 seconds", "1 hour"], [2, own, 0, "2 hours", "-1 hour"]] as const) {
      const [row] = (await f.client.query<{ id: string }>(`insert into practice_context(tenant_id,token_hash,auth_session_id,actor_user_id,actor_membership_id,role_grant_id,role,mode,acting_student_id,guardian_id,authority_revision,created_at,expires_at)
        values('crc',$1,$2,$3,$4,$5,'parent','child-practice',$6,$7,1,now() - $8::interval,now() + $9::interval) returning id`, [createHash("sha256").update(`synthetic-${index}-${randomUUID()}`).digest("hex"), f.identities.multi.sessionId, f.identities.multi.id, f.multiMember.id, f.parentGrant.id, student.id, f.guardians[guardian].id, created, expires])).rows;
      out.push(row.id);
    }
    return out;
  });
  type Tx = Parameters<Parameters<typeof withTenantTransaction>[2]>[0];
  type Result = { rows: Record<string, unknown>[]; affectedRows?: number };
  const run = async (tx: Tx, statement: ReturnType<typeof sql>) => (await tx.execute(statement)) as unknown as Result;
  const as = <T>(tenant: string, reader: string | null, context: string | null, action: (tx: Tx) => Promise<T>) => withTenantTransaction(f.db, { tenantId: tenant }, async tx => {
    if (reader !== null) await tx.execute(sql`select set_config('app.service_part_reader', ${reader}, true)`);
    if (context !== null) await tx.execute(sql`select set_config('app.service_part_context', ${context}, true)`);
    return action(tx);
  });
  const seen = (tenant: string, reader: string | null, context: string | null = null) => as(tenant, reader, context, async tx =>
    (await run(tx, sql`select student_id, lesson_id from service_part_finished order by student_id, lesson_id`)).rows.map(r => `${r.student_id === own.id ? "own" : r.student_id === sibling.id ? "sibling" : "else"}:${r.lesson_id}`).sort());
  const insert = (reader: string | null, studentId: string, lesson: string, tenant = "crc") => sqlState(as(tenant, reader, null, tx => tx.execute(sql`insert into service_part_finished(tenant_id,student_id,lesson_id) values(${tenant},${studentId},${lesson})`)));

  // No reader (every staff list, MCP, cron, Sheet and notification path) sees nothing; a garbage reader fails closed.
  for (const reader of [null, ""]) expect(await seen("crc", reader)).toEqual([]);
  for (const garbage of ["not-a-uuid", `${f.adminGrant.id}' or true --`]) expect(await sqlState(seen("crc", garbage))).toBe("22P02");
  // Admin (rabbis are admins): every student of this congregation, never another congregation's.
  expect(await seen("crc", f.adminGrant.id)).toEqual(["else:shma", "own:shma", "own:vahavta", "sibling:shma"]);
  expect(await seen("other", f.adminGrant.id)).toEqual([]);
  // The tutor with a live tutor_student row sees that one student only (positive control), and nothing once the row is revoked.
  expect(await seen("crc", f.tutorGrant.id)).toEqual(["own:shma", "own:vahavta"]);
  // The student sees their own marks only.
  expect(await seen("crc", f.learnerGrant.id)).toEqual(["own:shma", "own:vahavta"]);
  // The parent grant in parent view (no context) sees nothing; in child practice, only the child the context names.
  expect(await seen("crc", f.parentGrant.id)).toEqual([]);
  expect(await seen("crc", f.parentGrant.id, contexts[0])).toEqual(["own:shma", "own:vahavta"]);
  expect(await seen("crc", f.parentGrant.id, contexts[1])).toEqual(["sibling:shma"]);
  // A context is not a reader of its own: under another grant (the tutor's, the admin's) it adds nothing.
  expect(await seen("crc", f.tutorGrant.id, contexts[1])).toEqual(["own:shma", "own:vahavta"]);
  expect(await seen("crc", null, contexts[0])).toEqual([]);

  // Only the student writes, and only for their own student; nobody updates or deletes.
  expect(await insert(f.learnerGrant.id, own.id, "torah-before")).toBe("accepted");
  for (const [reader, student] of [[f.learnerGrant.id, sibling.id], [f.adminGrant.id, own.id], [f.tutorGrant.id, own.id], [f.parentGrant.id, own.id], [null, own.id]] as const)
    expect(await insert(reader, student, "torah-after"), `${reader}`).toBe("42501");
  expect(await insert(f.learnerGrant.id, own.id, "torah-after", "other")).toBe("42501");
  expect(await sqlState(as("crc", f.learnerGrant.id, null, tx => tx.execute(sql`insert into service_part_finished(tenant_id,student_id,lesson_id,finished_at) values('crc',${own.id},'haftarah-before',now())`)))).toBe("42501");
  for (const statement of ["update service_part_finished set finished_at = now()", "update service_part_finished set lesson_id = lesson_id", "delete from service_part_finished", "truncate service_part_finished"])
    expect(await sqlState(as("crc", f.adminGrant.id, null, tx => tx.execute(sql.raw(statement)))), statement).toBe("42501");

  // Revocations take effect at once: the tutor link, the parent's context, the student's link, a disabled student, a disabled membership.
  await f.owner(() => f.client.query("update tutor_student set revoked_at = now() where id = $1", [f.tutorLink.id]));
  expect(await seen("crc", f.tutorGrant.id)).toEqual([]);
  await f.owner(() => f.client.query("update practice_context set revoked_at = now() where id = $1", [contexts[0]]));
  expect(await seen("crc", f.parentGrant.id, contexts[0])).toEqual([]);
  expect(await seen("crc", f.parentGrant.id, contexts[2])).toEqual([]);
  await f.owner(() => f.client.query("update guardian set practice_enabled = false where id = $1", [f.guardians[1].id]));
  expect(await seen("crc", f.parentGrant.id, contexts[1])).toEqual([]);
  await f.owner(() => f.client.query("update student_identity set revoked_at = now() where id = $1", [f.learnerLink.id]));
  expect(await seen("crc", f.learnerGrant.id)).toEqual([]);
  expect(await insert(f.learnerGrant.id, own.id, "haftarah-after")).toBe("42501");
  await f.owner(() => f.client.query("update role_grant set revoked_at = now() where id = $1", [f.adminGrant.id]));
  expect(await seen("crc", f.adminGrant.id)).toEqual([]);
  expect(await as("crc", null, null, async tx => (await run(tx, sql`select coalesce(current_setting('app.service_part_reader', true), '') as v`)).rows[0].v)).toBe("");
});
