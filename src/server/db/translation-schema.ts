import { sql } from "drizzle-orm";
import { check, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { tenant } from "./tenant-schema";

// Cache keys deliberately hash the exact public-domain segment, never a source ref or a reader identity.
export const aiTranslation = pgTable("ai_translation", { tenantId: text("tenant_id").notNull().references(() => tenant.id), digest: text("digest").notNull(), text: text("text"), leaseToken: text("lease_token"), leaseUntil: timestamp("lease_until", { withTimezone: true }), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(), updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull() }, t => [primaryKey({ name: "ai_translation_key", columns: [t.tenantId, t.digest] }), check("ai_translation_digest", sql`${t.digest} ~ '^[a-f0-9]{64}$'`), check("ai_translation_lease", sql`(${t.leaseToken} is null) = (${t.leaseUntil} is null) and (${t.leaseToken} is null or ${t.leaseToken} ~ '^[a-f0-9]{64}$')`)]);
/** Fixed buckets retain no request history or raw identity; `subject` is an HMAC, or the literal site. */
export const aiTranslationQuota = pgTable("ai_translation_quota", {
  tenantId: text("tenant_id").notNull().references(() => tenant.id), subject: text("subject").notNull(),
  period: text("period").notNull(), bucket: timestamp("bucket", { withTimezone: true }).notNull(), count: integer("count").notNull(),
}, t => [primaryKey({ name: "ai_translation_quota_key", columns: [t.tenantId, t.subject, t.period, t.bucket] }), check("ai_translation_quota_subject", sql`${t.subject} = 'site' or ${t.subject} ~ '^[a-f0-9]{64}$'`), check("ai_translation_quota_period", sql`${t.period} in ('request-minute','translation-minute','translation-day','site-day','site-month')`), check("ai_translation_quota_count", sql`${t.count} between 1 and 1000`)]);
