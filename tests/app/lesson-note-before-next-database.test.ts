import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterEach, expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { accessFixture } from "./access-fixture";
import { withTenantTransaction } from "../../src/server/db/runtime";

// Release 1.9 N12: the optional "Before next time" line, migration 0045 on lesson_log. Synthetic text only.
// One column on the note's own table: the same forced tenant_isolation policy and table grants, so the same readers.
const TABLE = "lesson_log";
const opened: { client: { close(): Promise<void> } }[] = [];
afterEach(async () => { await Promise.all(opened.splice(0).map(f => f.client.close())); });

async function sqlState(operation: PromiseLike<unknown>) {
  try { await operation; return "accepted"; } catch (error) {
    let value = error as { code?: unknown; cause?: unknown } | undefined;
    for (let depth = 0; value && depth < 4; depth++, value = value.cause as typeof value) if (typeof value.code === "string" && /^[A-Z0-9]{5}$/.test(value.code)) return value.code;
    return "unknown";
  }
}

test("as portal_runtime the CHECK holds the line to 1024 bytes of non-blank text, a tombstone keeps none, and another congregation sees no line", async () => {
  const f = await accessFixture(); opened.push(f);
  const student = f.students[0].id, entry = randomUUID();
  type Tx = Parameters<Parameters<typeof withTenantTransaction>[2]>[0];
  const as = <T>(tenant: string, action: (tx: Tx) => Promise<T>) => withTenantTransaction(f.db, { tenantId: tenant }, action);
  const state = (tenant: string, statement: ReturnType<typeof sql>) => sqlState(as(tenant, tx => tx.execute(statement)));
  const insert = (id: string, next: string | null) => sql`insert into lesson_log(tenant_id,student_id,entry_id,creator_membership_id,creator_user_id,lesson_date,summary,version,before_next)
    values('crc',${student},${id},${f.multiMember.id},${f.identities.multi.id},'2026-10-16','Synthetic lesson',1,${next})`;
  // Blank is held as the summary's own CHECK holds it (spaces); the application also refuses every other blank.
  for (const bad of ["", "   ", "x".repeat(1025), "א".repeat(513)]) expect(await state("crc", insert(randomUUID(), bad)), `${bad.length}`).toBe("23514");
  expect(await state("crc", insert(randomUUID(), "x".repeat(1024)))).toBe("accepted");
  expect(await state("crc", insert(randomUUID(), "א".repeat(512)))).toBe("accepted");
  expect(await state("crc", insert(entry, "When I get home from school, I will chant verse one twice."))).toBe("accepted");
  // The runtime may change the line on a live note, as it may the summary, and only through the version rule.
  expect(await state("crc", sql`update lesson_log set before_next = 'When it is Sunday, I will review the blessing.', version = 2 where entry_id = ${entry}`)).toBe("accepted");
  expect(await state("crc", sql`update lesson_log set before_next = ${"x".repeat(1025)}, version = 3 where entry_id = ${entry}`)).toBe("23514");
  // A tombstone clears the line with the summary; one that keeps it is refused.
  expect(await state("crc", sql`update lesson_log set summary = '', deleted = true, version = 3 where entry_id = ${entry}`)).toBe("23514");
  expect(await state("crc", sql`update lesson_log set summary = '', before_next = null, deleted = true, version = 3 where entry_id = ${entry}`)).toBe("accepted");
  // Another congregation reads no row of this one, so no line.
  expect(await as("other", async tx => ((await tx.execute(sql`select count(*)::int as n from lesson_log where before_next is not null`)) as unknown as { rows: { n: number }[] }).rows)).toEqual([{ n: 0 }]);
  expect(await as("crc", async tx => ((await tx.execute(sql`select count(*)::int as n from lesson_log where before_next is not null`)) as unknown as { rows: { n: number }[] }).rows)).toEqual([{ n: 2 }]);
});
