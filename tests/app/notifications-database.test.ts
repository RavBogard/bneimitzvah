import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { sql } from "drizzle-orm";
import { afterEach, expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { accessFixture } from "./access-fixture";
import { withTenantTransaction } from "../../src/server/db/runtime";
import * as s from "../../src/server/db/index";
import { validateSettings } from "../../src/server/settings/validation";

const opened: { client: { close(): Promise<void> } }[] = [];
afterEach(async () => { await Promise.all(opened.splice(0).map(f => f.client.close())); });

test("the replaced settings check keeps every earlier rule and agrees with the TypeScript validator on notifications", async () => {
  const client = new PGlite();
  try {
    await migrate(drizzle(client), { migrationsFolder: "src/server/db/migrations" });
    const valid = async (body: unknown) => (await client.query<{ valid: boolean }>("select portal_tenant_settings_valid($1::jsonb) as valid", [JSON.stringify(body)])).rows[0].valid;
    for (const body of [{}, { rabbiDisplayName: "Rabbi Daniel" }, { notifications: { tutorDraft: true } }, { notifications: { weeklyDigest: false, digestWeekday: 0 } },
      { notifications: { tutorDraft: true, weeklyDigest: true, studentReminder: true, digestWeekday: 6 }, services: { morning: { label: "Morning", start: "10:00" } } }]) {
      expect(await valid(body)).toBe(true); expect(validateSettings(body).ok).toBe(true);
    }
    for (const body of [{ notifications: {} }, { notifications: { tutorDraft: "true" } }, { notifications: { digestWeekday: 7 } }, { notifications: { digestWeekday: 1.5 } },
      { notifications: { digestWeekday: "1" } }, { notifications: { digestWeekday: -1 } }, { notifications: { recordings: true } }, { notifications: [] }, { notifications: null },
      { services: {} }, { rabbiDisplayName: "x".repeat(81) }, { unknown: 1 }]) {
      expect(await valid(body)).toBe(false); expect(validateSettings(body).ok).toBe(false);
    }
  } finally { await client.close(); }
});

test("row security: another congregation sees and writes nothing, and the runtime cannot rewrite who, what or when, or delete", async () => {
  const f = await accessFixture(); opened.push(f);
  const row = { tenantId: "crc", membershipId: f.multiMember.id, userId: f.identities.multi.id, roleGrantId: f.parentGrant.id, role: "parent" as const, kind: "weekly-digest" as const, periodKey: "2026-10-25", studentId: null, status: "sending" as const, attempts: 1 };
  const [inserted] = await withTenantTransaction(f.db, { tenantId: "crc" }, tx => tx.insert(s.notificationDelivery).values(row).returning());
  await withTenantTransaction(f.db, { tenantId: "crc" }, tx => tx.insert(s.notificationPreference).values({ tenantId: "crc", membershipId: f.multiMember.id, userId: f.identities.multi.id, kind: "weekly-digest", enabled: false, updatedVia: "web" }));
  // The same period cannot be claimed twice.
  expect(await withTenantTransaction(f.db, { tenantId: "crc" }, tx => tx.insert(s.notificationDelivery).values(row).onConflictDoNothing().returning())).toEqual([]);
  expect(await withTenantTransaction(f.db, { tenantId: "other" }, async tx => [await tx.select().from(s.notificationDelivery), await tx.select().from(s.notificationPreference)])).toEqual([[], []]);
  await expect(withTenantTransaction(f.db, { tenantId: "other" }, tx => tx.insert(s.notificationDelivery).values({ ...row, periodKey: "2026-11-01" }))).rejects.toThrow();
  await expect(withTenantTransaction(f.db, { tenantId: "other" }, tx => tx.insert(s.notificationPreference).values({ tenantId: "crc", membershipId: f.multiMember.id, userId: f.identities.multi.id, kind: "tutor-draft", enabled: false, updatedVia: "web" }))).rejects.toThrow();
  expect(await withTenantTransaction(f.db, { tenantId: "other" }, tx => tx.update(s.notificationDelivery).set({ status: "sent" }).returning())).toEqual([]);
  for (const forbidden of [sql`update notification_delivery set kind = 'practice-reminder'`, sql`update notification_delivery set period_key = '2026-11-01'`, sql`update notification_delivery set membership_id = membership_id`,
    sql`delete from notification_delivery`, sql`update notification_preference set kind = 'tutor-draft'`, sql`update notification_preference set membership_id = membership_id`, sql`delete from notification_preference`])
    await expect(withTenantTransaction(f.db, { tenantId: "crc" }, tx => tx.execute(forbidden))).rejects.toThrow();
  expect(await withTenantTransaction(f.db, { tenantId: "crc" }, tx => tx.update(s.notificationDelivery).set({ status: "sent", finishedAt: new Date() }).returning({ id: s.notificationDelivery.id }))).toEqual([{ id: inserted.id }]);
  // Shapes the ledger refuses: a draft notice to a parent, a digest tied to a student, an unknown status.
  for (const bad of [{ ...row, kind: "tutor-draft" as const, periodKey: `${f.students[0].id}:2026-10-25`, studentId: f.students[0].id }, { ...row, periodKey: "2026-10-26", studentId: f.students[0].id },
    { ...row, periodKey: "2026-10-27", status: "queued" as never }, { ...row, periodKey: "next week" }])
    await expect(withTenantTransaction(f.db, { tenantId: "crc" }, tx => tx.insert(s.notificationDelivery).values(bad))).rejects.toThrow();
});
