import { sql } from "drizzle-orm";
import { check, foreignKey, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { membership, tenant } from "./tenant-schema";

/**
 * A congregation's correction of one weekly portion's guide (Daniel, 2026-12-19: "a Claude tool to correct a weekly guide's notes and
 * sources"). The whole corrected guide, in the shape of src/server/guide-admin/weekly/<slug>.json, replaces that file's guide on the weekly
 * home for this congregation only, while it still passes the files' own validator; otherwise the file is served. One row per portion;
 * clearing deletes the row, so the file is served again. `saved_by` names a membership: the runtime may write it but never read it back
 * (migration 0068 grants SELECT on every other column only), so nothing served can name who saved it. Row security, grants and the
 * admin-only guard are hand-written in 0068.
 */
export const weeklyGuideCorrection = pgTable("weekly_guide_correction", {
  tenantId: text("tenant_id").notNull().references(() => tenant.id),
  readingKey: text("reading_key").notNull(),
  guide: jsonb("guide").notNull(),
  savedBy: uuid("saved_by").notNull(),
  savedAt: timestamp("saved_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [
  primaryKey({ name: "weekly_guide_correction_key", columns: [t.tenantId, t.readingKey] }),
  foreignKey({ name: "weekly_guide_correction_saver_fk", columns: [t.tenantId, t.savedBy], foreignColumns: [membership.tenantId, membership.id] }),
  check("weekly_guide_correction_reading_key", sql`octet_length(${t.readingKey}) <= 80 and ${t.readingKey} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
  check("weekly_guide_correction_guide", sql`jsonb_typeof(${t.guide}) = 'object' and octet_length(${t.guide}::text) <= 262144`),
  check("weekly_guide_correction_instant", sql`isfinite(${t.savedAt})`),
]);
