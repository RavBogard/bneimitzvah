import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterEach, expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { accessFixture } from "./access-fixture";
import { withTenantTransaction } from "../../src/server/db/runtime";
import { readApprovedPortionSummary } from "../../src/server/portion-summary/public";

// Release 1.9 N6: portion summaries (decision 4, "Claude drafts, you approve"), migration 0044. Synthetic text only.
const TABLE = "portion_summary", VIEW = "portion_summary_public";
const DIGEST = "b".repeat(64);
const OUTLINE = Array.from({ length: 7 }, (_, i) => `Synthetic aliyah ${i + 1} line.`);
const opened: { client: { close(): Promise<void> } }[] = [];
afterEach(async () => { await Promise.all(opened.splice(0).map(f => f.client.close())); });

async function sqlState(operation: PromiseLike<unknown>) {
  try { await operation; return "accepted"; } catch (error) {
    let value = error as { code?: unknown; cause?: unknown } | undefined;
    for (let depth = 0; value && depth < 4; depth++, value = value.cause as typeof value) if (typeof value.code === "string" && /^[A-Z0-9]{5}$/.test(value.code)) return value.code;
    return "unknown";
  }
}

test("as portal_runtime: a draft is never public, only a live admin grant approves, words never change, withdrawn is final and nothing is deleted", async () => {
  const f = await accessFixture(); opened.push(f);
  const other = await f.owner(async () => (await f.client.query<{ id: string }>("select id from membership where tenant_id='other' limit 1")).rows[0].id);
  // The other congregation's rabbi: an admin there, nothing at CRC. A second CRC admin, later disabled.
  const otherGrant = randomUUID(), second = { user: "summary-second", member: randomUUID(), grant: randomUUID() };
  await f.owner(async () => {
    await f.client.query("insert into role_grant(id,tenant_id,membership_id,role) values($1,'other',$2,'admin')", [otherGrant, other]);
    await f.client.query("insert into \"user\"(id,name,email,email_verified) values($1,'Synthetic',$2,true)", [second.user, [second.user, "example.test"].join("@")]);
    await f.client.query("insert into membership(id,tenant_id,user_id) values($1,'crc',$2)", [second.member, second.user]);
    await f.client.query("insert into role_grant(id,tenant_id,membership_id,role) values($1,'crc',$2,'admin')", [second.grant, second.member]);
  });
  type Tx = Parameters<Parameters<typeof withTenantTransaction>[2]>[0];
  type Result = { rows: Record<string, unknown>[] };
  const as = <T>(tenant: string, action: (tx: Tx) => Promise<T>) => withTenantTransaction(f.db, { tenantId: tenant }, action);
  const rows = (tenant: string, statement: string) => as(tenant, async tx => ((await tx.execute(sql.raw(statement))) as unknown as Result).rows);
  const state = (tenant: string, statement: string) => sqlState(as(tenant, tx => tx.execute(sql.raw(statement))));
  const outline = `array[${OUTLINE.map(line => `'${line}'`).join(",")}]::text[]`;
  const draft = (tenant: string, reading: string, revision: number, member: string, summary = "A synthetic summary.") =>
    `insert into portion_summary(tenant_id,reading_key,revision,status,summary,outline,drafted_by,mutation_id,request_digest) values('${tenant}','${reading}',${revision},'draft','${summary}',${outline},'${member}','${randomUUID()}','${DIGEST}')`;
  const CREDIT = "Rabbi Daniel Bogard";
  const approve = (reading: string, revision: number, member: string, grant: string, extra = "", credit = CREDIT) =>
    `update portion_summary set status='approved', approved_by='${member}', approved_grant_id='${grant}', approved_role='admin', approved_at=now(), credit='${credit}'${extra} where reading_key='${reading}' and revision=${revision}`;
  // The database's credit is the tenant's own column: none until an operator sets it, then exactly that text; other congregations have none.
  expect(await rows("crc", "select public.portal_portion_summary_credit('crc') as crc")).toEqual([{ crc: null }]);
  expect(await state("crc", "update tenant set summary_credit='Someone Else' where id='crc'")).toBe("42501"); // the runtime role cannot set it
  await f.owner(async () => { await f.client.query("update tenant set summary_credit=$1 where id='crc'", [CREDIT]); });
  expect(await rows("crc", "select public.portal_portion_summary_credit('crc') as crc")).toEqual([{ crc: CREDIT }]);
  expect(await rows("other", "select public.portal_portion_summary_credit('other') as other")).toEqual([{ other: null }]);
  const admin = f.adminMember.id, grant = f.adminGrant.id;

  expect(await state("crc", draft("crc", "vayera", 1, admin))).toBe("accepted");
  expect(await state("other", draft("other", "bereshit", 1, other))).toBe("accepted");
  // The draft is in the table for the tenant's own staff tools, never in the public view or the public read.
  expect(await rows("crc", "select reading_key, revision, status from portion_summary")).toEqual([{ reading_key: "vayera", revision: 1, status: "draft" }]);
  expect(await rows("crc", "select * from portion_summary_public")).toEqual([]);
  expect(await as("crc", tx => readApprovedPortionSummary(tx as never, "crc", "vayera"))).toBeNull();
  // A tenant cannot read or write another's rows.
  expect(await rows("other", "select tenant_id from portion_summary")).toEqual([{ tenant_id: "other" }]);
  expect(await state("crc", draft("other", "noach", 1, other))).toMatch(/^(42501|23514)$/);

  // A draft starts as a draft at the next revision, with no approval; content is plain and bounded.
  expect(await state("crc", draft("crc", "vayera", 3, admin))).toBe("23514");
  expect(await state("crc", draft("crc", "vayera", 1, admin))).toBe("23514");
  expect(await state("crc", `insert into portion_summary(tenant_id,reading_key,revision,status,summary,outline,drafted_by,mutation_id,request_digest) values('crc','noach',1,'approved','Synthetic.',${outline},'${admin}','${randomUUID()}','${DIGEST}')`)).toBe("23514");
  expect(await state("crc", draft("crc", "noach", 1, admin, "<b>Synthetic</b>"))).toBe("23514");
  expect(await state("crc", `insert into portion_summary(tenant_id,reading_key,revision,status,summary,outline,drafted_by,mutation_id,request_digest) values('crc','noach',1,'draft','Synthetic.',array['One','Two']::text[],'${admin}','${randomUUID()}','${DIGEST}')`)).toBe("23514");
  expect(await state("crc", `insert into portion_summary(tenant_id,reading_key,revision,status,summary,outline,drafted_by,mutation_id,request_digest) values('crc','noach',1,'draft','Synthetic.',array['1','2','3','4','5','6','<b>7</b>']::text[],'${admin}','${randomUUID()}','${DIGEST}')`)).toBe("23514");

  // Only a live admin grant approves: a tutor's or parent's grant, someone else's grant, or a revoked grant is refused.
  expect(await state("crc", approve("vayera", 1, f.multiMember.id, f.tutorGrant.id))).toMatch(/^(23503|23514)$/);
  expect(await state("crc", approve("vayera", 1, f.multiMember.id, f.parentGrant.id))).toMatch(/^(23503|23514)$/);
  expect(await state("crc", approve("vayera", 1, f.multiMember.id, grant))).toMatch(/^(23503|23514)$/);
  expect(await state("crc", `update portion_summary set status='approved', approved_by='${f.multiMember.id}', approved_grant_id='${f.tutorGrant.id}', approved_role='tutor', approved_at=now(), credit='Synthetic Credit' where reading_key='vayera'`)).toMatch(/^(23503|23514)$/);
  expect(await state("crc", approve("vayera", 1, admin, grant, ", approved_at = now() - interval '1 day'").replace(", approved_at=now()", ""))).toBe("23514");
  // The credit is exactly the congregation's: a hand-picked one is refused, even under the rabbi's own live grant.
  expect(await state("crc", approve("vayera", 1, admin, grant, "", "Someone Else"))).toBe("23514");
  // A disabled membership approves nothing, even with a live admin grant.
  await f.owner(() => f.client.query("update membership set disabled_at = now() where id = $1", [second.member]));
  expect(await state("crc", approve("vayera", 1, second.member, second.grant))).toBe("23514");
  // Only a live admin drafts: never a tutor, parent or student, nor a disabled membership.
  for (const member of [f.multiMember.id, f.learnerMember.id, second.member]) expect(await state("crc", draft("crc", "noach", 1, member)), member).toBe("23514");
  // Another congregation's admin can neither see nor approve nor withdraw a CRC revision, even as a raw UPDATE under its own setting.
  for (const statement of [approve("vayera", 1, other, otherGrant), "update portion_summary set status='withdrawn', withdrawn_at=now() where reading_key='vayera'"])
    expect(await rows("other", `${statement} returning reading_key`), statement).toEqual([]);
  expect(await rows("crc", "select status from portion_summary")).toEqual([{ status: "draft" }]);
  // Naming a CRC row while running as the other congregation is refused outright.
  expect(await state("other", `update portion_summary set status='approved', approved_by='${other}', approved_grant_id='${otherGrant}', approved_role='admin', approved_at=now(), credit='${CREDIT}', tenant_id='crc'`)).toMatch(/^(42501|23514)$/);
  // And with no configured credit, that congregation cannot approve its own revision at all.
  expect(await state("other", approve("bereshit", 1, other, otherGrant, "", CREDIT))).toBe("23514");
  // Approval and content change never ride together, and the drafter never changes.
  expect(await state("crc", approve("vayera", 1, admin, grant).replace(" where", ", summary='Changed.' where"))).toBe("42501");
  expect(await state("crc", "update portion_summary set summary='Changed.'")).toBe("42501");
  expect(await state("crc", `update portion_summary set drafted_by='${admin}'`)).toBe("42501");
  // The membership and grant ids are never readable back.
  for (const statement of ["select drafted_by from portion_summary", "select approved_by from portion_summary", "select approved_grant_id from portion_summary", "select * from portion_summary"])
    expect(await state("crc", statement), statement).toBe("42501");
  // Nothing is ever deleted or truncated.
  for (const statement of ["delete from portion_summary", "truncate portion_summary"]) expect(await state("crc", statement), statement).toBe("42501");

  // The rabbi approves: the public view and the public read show it with its credit, and nothing names a person.
  expect(await state("crc", approve("vayera", 1, admin, grant))).toBe("accepted");
  expect(await rows("crc", "select reading_key, revision, credit from portion_summary_public")).toEqual([{ reading_key: "vayera", revision: 1, credit: CREDIT }]);
  const shown = await as("crc", tx => readApprovedPortionSummary(tx as never, "crc", "vayera"));
  expect(shown).toMatchObject({ reading: "vayera", revision: 1, summary: "A synthetic summary.", credit: CREDIT, outline: OUTLINE.map((line, i) => ({ aliyah: i + 1, line })) });
  expect(JSON.stringify(shown)).not.toContain(admin);
  expect(await rows("other", "select * from portion_summary_public")).toEqual([]);
  // At most one approved revision per parashah; approved never returns to draft; a re-approval is refused.
  expect(await state("crc", draft("crc", "vayera", 2, admin, "A second synthetic summary."))).toBe("accepted");
  expect(await state("crc", approve("vayera", 2, admin, grant))).toBe("23505");
  expect(await state("crc", "update portion_summary set status='draft', approved_by=null, approved_grant_id=null, approved_role=null, approved_at=null, credit=null where revision=1")).toBe("23514");
  // A withdrawal keeps the approval and is stamped now; then the view is empty, and withdrawn is final.
  expect(await state("crc", "update portion_summary set status='withdrawn', withdrawn_at=now(), credit='Other Credit' where revision=1")).toBe("23514");
  expect(await state("crc", "update portion_summary set status='withdrawn', withdrawn_at=now() - interval '1 hour' where revision=1")).toBe("23514");
  expect(await state("crc", "update portion_summary set status='withdrawn', withdrawn_at=now() where revision=1")).toBe("accepted");
  expect(await rows("crc", "select * from portion_summary_public")).toEqual([]);
  expect(await as("crc", tx => readApprovedPortionSummary(tx as never, "crc", "vayera"))).toBeNull();
  expect(await state("crc", approve("vayera", 1, admin, grant))).toBe("23514");
  expect(await state("crc", approve("vayera", 2, admin, grant))).toBe("accepted");
  // A revoked admin grant approves nothing more (the trigger checks the grant is live, not only that it exists).
  expect(await state("crc", draft("crc", "noach", 1, admin))).toBe("accepted");
  await f.owner(() => f.client.query("update role_grant set revoked_at = now() where id = $1", [grant]));
  expect(await state("crc", approve("noach", 1, admin, grant))).toBe("23514");
  expect(await state("crc", draft("crc", "noach", 2, admin))).toBe("23514");
  // Even the owner cannot delete or rewrite.
  for (const statement of ["delete from portion_summary", "update portion_summary set summary = 'Changed.'"])
    expect(await f.owner(() => sqlState(f.client.query(statement))), statement).toBe("23514");
});
