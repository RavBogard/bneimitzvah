import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, smallint, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { tenant } from "./tenant-schema";

/**
 * One recorded failure (Daniel 2026-12-21: "failures are recorded and shown to the admin; no alert is sent"). Only what tells the admin
 * where and what kind: the instant, where it came from, the route pattern (never a full address or query), the error's class name, a
 * SQLSTATE or HTTP status where there is one, and the request id that joins it to the log line. No person, address, email, message text
 * or stack, and the shapes below refuse anything that could hold one. Rows older than 30 days are deleted by the daily practice-history
 * sweep. Row security, the insert guard and the column grants are hand-written in migration 0071.
 */
export const SITE_FAILURE_SOURCES = ["server", "browser", "job"] as const;
export type SiteFailureSource = typeof SITE_FAILURE_SOURCES[number];
export const siteFailure = pgTable("site_failure", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenant.id),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).defaultNow().notNull(),
  source: text("source").notNull(),
  route: text("route").notNull(),
  errorClass: text("error_class").notNull(),
  code: text("code"),
  status: smallint("status"),
  requestId: uuid("request_id"),
}, t => [
  unique("site_failure_tenant_id_key").on(t.tenantId, t.id),
  index("site_failure_recent").on(t.tenantId, t.occurredAt),
  check("site_failure_source", sql`${t.source} in ('server', 'browser', 'job')`),
  // A route pattern: a pathname of literal words, UUIDs or :redacted, never a query, fragment, address or token.
  check("site_failure_route", sql`octet_length(${t.route}) <= 200 and (${t.route} ~ '^(/[a-z0-9:._\\[\\]-]{0,64}){1,12}(/\\.\\.\\.)?$' or ${t.route} in ('[no-request]', '[unreadable]'))`),
  check("site_failure_class", sql`${t.errorClass} ~ '^[A-Za-z_$][A-Za-z0-9_$ ]{0,63}$'`),
  check("site_failure_code", sql`${t.code} is null or ${t.code} ~ '^[0-9A-Z]{5}$'`),
  check("site_failure_status", sql`${t.status} is null or ${t.status} between 100 and 599`),
]);

/** The scheduled jobs that record their runs: the three crons in vercel.json. */
export const SCHEDULED_JOBS = ["service-ecosystem-drain", "notifications-run", "practice-calendar-sweep"] as const;
export type ScheduledJob = typeof SCHEDULED_JOBS[number];
/** One run of a scheduled job: a row when it starts, finished and ok when it ends. Kept 30 days, like site_failure. */
export const scheduledJobRun = pgTable("scheduled_job_run", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenant.id),
  job: text("job").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  ok: boolean("ok"),
}, t => [
  unique("scheduled_job_run_tenant_id_key").on(t.tenantId, t.id),
  index("scheduled_job_run_recent").on(t.tenantId, t.job, t.startedAt),
  check("scheduled_job_run_job", sql`${t.job} in ('service-ecosystem-drain', 'notifications-run', 'practice-calendar-sweep')`),
  check("scheduled_job_run_end", sql`(${t.finishedAt} is null) = (${t.ok} is null)`),
]);
