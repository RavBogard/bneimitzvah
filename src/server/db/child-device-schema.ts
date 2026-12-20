import { sql } from "drizzle-orm";
import { check, foreignKey, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { membership, role, student, tenant } from "./tenant-schema";

/**
 * A child's one-time device code (Daniel 2026-12-20; docs/superpowers/specs/2026-12-20-child-device-sign-in-design.md). An admin, the
 * child's linked parent or the child's assigned tutor issues it for one student; it works once, within 15 minutes. Only the SHA-256 hash
 * of the code is stored, never the code. Issuing another code for the student revokes the unredeemed ones. Row security, column grants and
 * the issuer guard are hand-written in migration 0070.
 */
export const childDeviceCode = pgTable("child_device_code", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenant.id),
  studentId: uuid("student_id").notNull(),
  codeHash: text("code_hash").notNull(),
  issuerMembershipId: uuid("issuer_membership_id").notNull(),
  issuerRole: role("issuer_role").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  redeemedAt: timestamp("redeemed_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
}, t => [
  unique("child_device_code_tenant_id_key").on(t.tenantId, t.id),
  unique("child_device_code_hash_key").on(t.tenantId, t.codeHash),
  foreignKey({ name: "child_device_code_student_fk", columns: [t.tenantId, t.studentId], foreignColumns: [student.tenantId, student.id] }),
  foreignKey({ name: "child_device_code_issuer_fk", columns: [t.tenantId, t.issuerMembershipId], foreignColumns: [membership.tenantId, membership.id] }),
  check("child_device_code_hash_shape", sql`${t.codeHash} ~ '^[a-f0-9]{64}$'`),
  check("child_device_code_issuer_role", sql`${t.issuerRole} in ('admin', 'parent', 'tutor')`),
  check("child_device_code_lifetime", sql`${t.expiresAt} > ${t.createdAt} and ${t.expiresAt} <= ${t.createdAt} + interval '15 minutes'`),
  check("child_device_code_one_end", sql`${t.redeemedAt} is null or ${t.revokedAt} is null`),
]);

/** The device labels the redeem route may store: a coarse kind of device from its user agent, never the agent itself. */
export const CHILD_DEVICE_LABELS = ["iPhone", "iPad", "Android phone", "Android tablet", "Mac", "Windows computer", "Chromebook", "Linux computer", "Device"] as const;
export type ChildDeviceLabel = typeof CHILD_DEVICE_LABELS[number];

/**
 * A device signed in as a child by a redeemed code: the child's membership (a reserved-address account that cannot receive mail), a hash
 * of the device token the browser keeps in a cookie scoped to /api/device, and the Better Auth session the device holds now. Removing a
 * device sets revoked_at, and a trigger deletes its session in the same transaction (migration 0070).
 */
export const childDevice = pgTable("child_device", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenant.id),
  studentId: uuid("student_id").notNull(),
  membershipId: uuid("membership_id").notNull(),
  codeId: uuid("code_id").notNull(),
  issuerMembershipId: uuid("issuer_membership_id").notNull(),
  tokenHash: text("token_hash").notNull(),
  sessionId: text("session_id"),
  /**
   * The token and session a resume just replaced, kept for 60 seconds (set by migration 0070's trigger, never by the runtime) so a second tab
   * whose resume raced the first is answered with the current session instead of signing the device out.
   */
  previousTokenHash: text("previous_token_hash"),
  previousSessionId: text("previous_session_id"),
  previousValidUntil: timestamp("previous_valid_until", { withTimezone: true }),
  label: text("label").$type<ChildDeviceLabel>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }).defaultNow().notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
}, t => [
  unique("child_device_tenant_id_key").on(t.tenantId, t.id),
  unique("child_device_token_key").on(t.tenantId, t.tokenHash),
  uniqueIndex("child_device_code_once_key").on(t.tenantId, t.codeId),
  uniqueIndex("child_device_previous_token_key").on(t.tenantId, t.previousTokenHash).where(sql`${t.previousTokenHash} is not null`),
  foreignKey({ name: "child_device_student_fk", columns: [t.tenantId, t.studentId], foreignColumns: [student.tenantId, student.id] }),
  foreignKey({ name: "child_device_membership_fk", columns: [t.tenantId, t.membershipId], foreignColumns: [membership.tenantId, membership.id] }),
  foreignKey({ name: "child_device_issuer_fk", columns: [t.tenantId, t.issuerMembershipId], foreignColumns: [membership.tenantId, membership.id] }),
  foreignKey({ name: "child_device_code_fk", columns: [t.tenantId, t.codeId], foreignColumns: [childDeviceCode.tenantId, childDeviceCode.id] }),
  check("child_device_token_shape", sql`${t.tokenHash} ~ '^[a-f0-9]{64}$'`),
  check("child_device_label_known", sql`${t.label} in ('iPhone', 'iPad', 'Android phone', 'Android tablet', 'Mac', 'Windows computer', 'Chromebook', 'Linux computer', 'Device')`),
  check("child_device_session_shape", sql`${t.sessionId} is null or ${t.sessionId} ~ '^[A-Za-z0-9]{32}$'`),
  check("child_device_previous_shape", sql`(${t.previousTokenHash} is null and ${t.previousSessionId} is null and ${t.previousValidUntil} is null)
    or (${t.previousTokenHash} ~ '^[a-f0-9]{64}$' and ${t.previousValidUntil} is not null and (${t.previousSessionId} is null or ${t.previousSessionId} ~ '^[A-Za-z0-9]{32}$'))`),
]);
