// CHECKs, unique keys and triggers that the database enforces on its own, as the migration owner, on a fully migrated database.
// Moved here from the per-migration tests (0012 to 0059) when those were replaced by database-catalogue.test.ts; each block names
// the migration that introduced the rule. Row security as portal_runtime lives in the *-database tests and tests/postgres.
import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { afterEach, describe, expect, it } from "vitest";
import { migratedPglite } from "../helpers/migrated-pglite";

const opened: PGlite[] = [];
afterEach(async () => { await Promise.all(opened.splice(0).map(client => client.close())); });
const fresh = async () => { const client = await migratedPglite(); opened.push(client); return client; };
const code = async (operation: PromiseLike<unknown>) => { try { await operation; return "accepted"; } catch (error) { return String((error as { code?: string }).code); } };
const email = (name: string) => [name, "example.test"].join("@");

async function person(client: PGlite, user: string, role?: string, tenant = "crc") {
  const member = randomUUID(), grant = randomUUID();
  await client.query("insert into \"user\"(id,name,email,email_verified) values($1,'Synthetic person',$2,true)", [user, email(user)]);
  await client.query("insert into membership(id,tenant_id,user_id) values($1,$2,$3)", [member, tenant, user]);
  if (role) await client.query("insert into role_grant(id,tenant_id,membership_id,role) values($1,$2,$3,$4)", [grant, tenant, member, role]);
  return { member, grant };
}

describe("the student row", () => {
  it("0012: a child has a parent contact and no own email, an adult the reverse, and nothing blank", async () => {
    const client = await fresh();
    const insert = (kind: unknown, parent: unknown, own: unknown) => client.query("insert into student (tenant_id,first_name,last_name,ceremony_date,student_kind,parent_email,own_email) values ('crc','Synthetic','New','2027-01-02',$1,$2,$3)", [kind, parent, own]);
    for (const [kind, parent, own] of [["child", null, null], ["child", null, email("child")], ["adult", null, null], ["adult", email("parent"), null], ["adult", null, " "], ["adult", " ", email("adult")], ["other", email("parent"), email("adult")]])
      expect(await code(insert(kind, parent, own)), `${kind} ${parent} ${own}`).toBe("23514");
    await insert("adult", null, email("adult")); await insert("child", email("parent"), null);
    expect((await client.query("select student_kind, revision from student order by student_kind")).rows).toEqual([{ student_kind: "adult", revision: 1 }, { student_kind: "child", revision: 1 }]);
  });

  it("0013: the service slot is one of morning, havdalah or unknown, and never null", async () => {
    const client = await fresh();
    await client.query("insert into student (tenant_id,first_name,last_name,ceremony_date,parent_email) values ('crc','Synthetic','Existing','2027-01-02',$1)", [email("parent")]);
    expect((await client.query("select service_slot from student")).rows).toEqual([{ service_slot: "unknown" }]);
    for (const slot of [null, "friday", "", "Morning"]) expect(await code(client.query("update student set service_slot=$1", [slot]))).toBe(slot === null ? "23502" : "23514");
    for (const slot of ["morning", "havdalah", "unknown"]) await client.query("update student set service_slot=$1", [slot]);
  });

  it("0019: the intake metadata is a closed version-1 shape, and the Hebrew name and second contact are never blank", async () => {
    const client = await fresh();
    await client.query("insert into student (tenant_id,first_name,last_name,ceremony_date,parent_email) values ('crc','Synthetic','Existing','2027-01-02',$1)", [email("parent")]);
    expect((await client.query("select hebrew_name,second_parent_email,import_metadata from student")).rows).toEqual([{ hebrew_name: null, second_parent_email: null, import_metadata: null }]);
    const metadata = { version: 1, parent1Name: null, householdPhone: null, parent2Name: null, parashahLabel: "Synthetic", tutorName: null, tutorMatch: null, adminNotes: "Synthetic note" };
    await client.query("update student set hebrew_name=$1,second_parent_email=$2,import_metadata=$3", ["שֵׁם", email("second"), metadata]);
    for (const bad of [[], { ...metadata, extra: true }, { ...metadata, version: 2 }, { ...metadata, adminNotes: "x".repeat(4097) }, { ...metadata, tutorMatch: { status: "matched" } },
      { ...metadata, tutorMatch: { status: "unmatched", grantId: "00000000-0000-0000-0000-000000000001" } }, { ...metadata, parent2Name: 17 }])
      expect(await code(client.query("update student set import_metadata=$1", [bad])), JSON.stringify(bad)).toBe("23514");
    for (const field of ["hebrew_name", "second_parent_email"]) expect(await code(client.query(`update student set ${field}=$1`, [" "]))).toBe("23514");
  });
});

describe("assignments, practice and recordings", () => {
  it("0014: aliyah starts are a nullable, flat, bounded text array on a Torah assignment only", async () => {
    const client = await fresh();
    const { member } = await person(client, "synthetic-aliyah");
    await client.query("insert into student (tenant_id,first_name,last_name,ceremony_date,parent_email) values ('crc','Synthetic','Aliyah','2027-01-02',$1)", [email("parent")]);
    await client.query("insert into assignment (tenant_id,student_id,kind,basis,ref,status,set_by_membership_id) select 'crc',id,'torah','custom','Genesis 1:1-3','confirmed',$1 from student", [member]);
    expect((await client.query("select aliyah_starts from assignment")).rows).toEqual([{ aliyah_starts: null }]);
    await client.query("update assignment set aliyah_starts=ARRAY[]::text[]");
    await client.query("update assignment set aliyah_starts=ARRAY['Genesis 1:2']::text[]");
    for (const statement of ["update assignment set kind='haftarah'", "update assignment set aliyah_starts=ARRAY[NULL]::text[]", "update assignment set aliyah_starts=ARRAY[['Genesis 1:2']]::text[]",
      "update assignment set aliyah_starts=array_fill('Genesis 1:2'::text,ARRAY[1000])", "update assignment set aliyah_starts='[0:0]={\"Genesis 1:2\"}'::text[]"])
      expect(await code(client.query(statement)), statement).not.toBe("accepted");
    await client.query("update assignment set aliyah_starts=null,kind='haftarah'");
  });

  it("0018: a ceremony's practice anniversary falls due at 06:00 UTC the day after", async () => {
    const client = await fresh();
    expect((await client.query("select portal_practice_anniversary_due('9999-12-31','10000-12-31 05:59:59.999+00') as before,portal_practice_anniversary_due('9999-12-31','10000-12-31 06:00:00+00') as after")).rows)
      .toEqual([{ before: false, after: true }]);
    expect((await client.query("select portal_practice_anniversary_due(date '9999-12-31',timestamptz '9999-12-31 23:59:59+00') as due")).rows).toEqual([{ due: false }]);
  });

  it("0020: a ceremony date moved into the past stages every recording for deletion, once, and rolls back with its transaction", async () => {
    const client = await fresh(), studentId = randomUUID();
    await client.query("insert into student(id,tenant_id,first_name,last_name,ceremony_date,parent_email) values ($1,'crc','Synthetic','Recording','2000-01-02',$2)", [studentId, email("parent")]);
    const recording = async (sha: string) => {
      const id = randomUUID();
      await client.query("insert into student_recording(id,tenant_id,student_id,asset_id,content_sha256,media_type,byte_length,duration_ms,state,revision,created_at) values ($1,'crc',$2,$3,$4,'audio/webm;codecs=opus',100,100,'private',1,clock_timestamp())", [id, studentId, randomUUID(), sha.repeat(64)]);
      return id;
    };
    const submittedId = await recording("a"), privateId = await recording("a");
    await client.query("update student_recording set state='submitted',revision=2,submitted_at=clock_timestamp() where id=$1", [submittedId]);
    const submission = (await client.query("select submitted_at from student_recording where id=$1", [submittedId])).rows;
    const state = async (id: string) => (await client.query("select state,revision,submitted_at is null as unsent from student_recording where id=$1", [id])).rows;
    await client.exec("begin");
    await client.query("update student set ceremony_date='9999-01-02',revision=revision+1 where id=$1", [studentId]);
    expect(await state(submittedId)).toEqual([{ state: "deleting", revision: 3, unsent: false }]);
    expect(await state(privateId)).toEqual([{ state: "deleting", revision: 2, unsent: true }]);
    await client.exec("rollback");
    expect(await state(submittedId)).toEqual([{ state: "submitted", revision: 2, unsent: false }]);
    expect(await state(privateId)).toEqual([{ state: "private", revision: 1, unsent: true }]);
    await client.query("update student set ceremony_date='9999-01-02',revision=revision+1 where id=$1", [studentId]);
    await client.query("update student set ceremony_date='9999-01-03',revision=revision+1 where id=$1", [studentId]);
    expect(await state(submittedId)).toEqual([{ state: "deleting", revision: 3, unsent: false }]);
    expect(await state(privateId)).toEqual([{ state: "deleting", revision: 2, unsent: true }]);
    expect((await client.query("select submitted_at from student_recording where id=$1", [submittedId])).rows).toEqual(submission);
    // The new-date branch on its own stages an otherwise future ceremony.
    const futurePrivate = await recording("b"), futureSubmitted = await recording("b");
    await client.query("update student_recording set state='submitted',revision=2,submitted_at=clock_timestamp() where id=$1", [futureSubmitted]);
    await client.query("update student set ceremony_date='2000-01-02',revision=revision+1 where id=$1", [studentId]);
    expect(await state(futurePrivate)).toEqual([{ state: "deleting", revision: 2, unsent: true }]);
    expect(await state(futureSubmitted)).toEqual([{ state: "deleting", revision: 3, unsent: false }]);
    expect((await client.query("select count(*)::int as audits from audit_event")).rows).toEqual([{ audits: 0 }]);
  });

  it("0021: a verse's source citations are a short, closed, plain list", async () => {
    const client = await fresh();
    const citation = { id: "a", ref: "Invented 1", indexTitle: "Invented", category: "Commentary", labels: { en: null, he: null } };
    const valid = async (value: unknown) => (await client.query<{ valid: boolean }>("select portal_source_citations_valid($1::jsonb) as valid", [JSON.stringify(value)])).rows[0].valid;
    expect(await valid([citation])).toBe(true);
    for (const bad of [[{ ...citation, text: "forbidden" }], [citation, citation], [{ ...citation, category: "<b>" }], [{ ...citation, labels: { en: null, he: null, extra: "x" } }],
      Array(33).fill(citation), [{ ...citation, indexTitle: "x".repeat(513) }]]) expect(await valid(bad), JSON.stringify(bad).slice(0, 80)).toBe(false);
  });
});

describe("people and invitations", () => {
  it("0035: CRC's product is CRC Torah", async () => {
    const client = await fresh();
    expect((await client.query("select id, product_name from tenant")).rows).toEqual([{ id: "crc", product_name: "CRC Torah" }]);
  });

  it("0051: a copied invitation is one whose delivery was attempted, and invite.copy is an audit action", async () => {
    const client = await fresh();
    const { member, grant } = await person(client, "copy-admin", "admin");
    const hash = () => randomUUID().replace(/-/g, "").repeat(2);
    const invite = (status: string, attempted: boolean) => client.query(`insert into invite(tenant_id,token_hash,email,role,inviter_membership_id,expires_at,delivery_status,delivery_attempted_at)
      values('crc',$1,$2,'tutor',$3,now() + interval '3 days',$4,$5)`, [hash(), email("tutor-copy"), member, status, attempted ? new Date() : null]);
    const audit = (action: string) => client.query("insert into audit_event(tenant_id,actor_user_id,actor_membership_id,mode,role_grant_id,action,target_type,target_id,request_id) values('crc','copy-admin',$1,'admin',$2,$3,'invitation',$4,$5)",
      [member, grant, action, randomUUID(), randomUUID()]);
    await invite("sent", true); await invite("copied", true); await audit("invite.issue"); await audit("invite.copy");
    for (const [status, attempted] of [["copied", false], ["pending", true], ["unknown", true]] as const) expect(await code(invite(status, attempted)), status).not.toBe("accepted");
    expect(await code(audit("invite.unknown"))).not.toBe("accepted");
  });

  it("0059: a learner may have several tutors, one live claim per tutor, and a revoked claim may be made again", async () => {
    const client = await fresh();
    const learner = await person(client, "multi-tutor-0"), first = await person(client, "multi-tutor-1", "tutor"), second = await person(client, "multi-tutor-2", "tutor");
    const claim = (grant: string) => client.query("insert into learner_claim(tenant_id,learner_membership_id,tutor_grant_id) values('crc',$1,$2)", [learner.member, grant]);
    await claim(first.grant); await claim(second.grant);
    expect(await code(claim(first.grant))).toBe("23505");
    await client.query("update learner_claim set revoked_at = now(), revoked_by = 'learner', revoked_by_membership_id = $1 where tutor_grant_id = $2", [learner.member, first.grant]);
    await claim(first.grant);
    expect((await client.query("select count(*)::integer as count from learner_claim where revoked_at is null")).rows[0]).toEqual({ count: 2 });
  });
});
