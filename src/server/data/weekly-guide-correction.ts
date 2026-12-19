import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { AccessTransaction } from "../access/types";
import type { WeeklyStudyGuide } from "../../lib/readings/weekly-sources";
import * as s from "../db/index";

/**
 * A congregation's correction of one weekly portion's guide (migration 0068). Reads never select saved_by (the runtime cannot), so
 * nothing read here can name who saved it. The writer is the rabbi as lockRabbi re-established it inside the same transaction.
 */
export type CorrectionWriter = Readonly<{ tenantId: string; userId: string; membershipId: string; roleGrantId: string }>;
const c = s.weeklyGuideCorrection;

/** The stored correction for one portion, unvalidated (the caller validates before serving), with when it was saved; null when none. */
export async function readWeeklyGuideCorrection<Q extends PgQueryResultHKT>(tx: AccessTransaction<Q>, tenantId: string, readingKey: string) {
  const [row] = await tx.select({ guide: c.guide, savedAt: c.savedAt }).from(c).where(and(eq(c.tenantId, tenantId), eq(c.readingKey, readingKey))).limit(1);
  return row ? { guide: row.guide as unknown, savedAt: row.savedAt } : null;
}

async function audit<Q extends PgQueryResultHKT>(tx: AccessTransaction<Q>, writer: CorrectionWriter, action: "weekly-guide.correct" | "weekly-guide.clear", readingKey: string) {
  await tx.insert(s.auditEvent).values({ tenantId: writer.tenantId, actorUserId: writer.userId, actorMembershipId: writer.membershipId, roleGrantId: writer.roleGrantId,
    mode: "admin", action, targetType: "weekly_guide_correction", targetId: readingKey, requestId: randomUUID() });
}

/** Saves the whole validated guide as this portion's correction (replacing any earlier one), audited; the database stamps the instant. */
export async function saveWeeklyGuideCorrection<Q extends PgQueryResultHKT>(tx: AccessTransaction<Q>, writer: CorrectionWriter, readingKey: string, guide: WeeklyStudyGuide) {
  const [row] = await tx.insert(c).values({ tenantId: writer.tenantId, readingKey, guide, savedBy: writer.membershipId })
    .onConflictDoUpdate({ target: [c.tenantId, c.readingKey], set: { guide, savedBy: writer.membershipId, savedAt: sql`now()` } })
    .returning({ savedAt: c.savedAt });
  await audit(tx, writer, "weekly-guide.correct", readingKey);
  return row.savedAt;
}

/** Removes this portion's correction, so the repository file is served again; false (and no audit) when there was none. */
export async function clearWeeklyGuideCorrection<Q extends PgQueryResultHKT>(tx: AccessTransaction<Q>, writer: CorrectionWriter, readingKey: string) {
  const removed = await tx.delete(c).where(and(eq(c.tenantId, writer.tenantId), eq(c.readingKey, readingKey))).returning({ readingKey: c.readingKey });
  if (!removed.length) return false;
  await audit(tx, writer, "weekly-guide.clear", readingKey);
  return true;
}
