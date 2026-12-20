import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { createAccessService } from "../access/service";
import * as schema from "../db";
import { CommentaryUnavailable, type CommentaryReader } from "./commentary";
import { SourceTextUnavailable, type SourceTextReader } from "./source-text";
import { TRANSLATION_MODEL, TRANSLATION_INSTRUCTIONS } from "./translation-gateway";

const LEASE_MS = 90_000;
const CRC_TENANT = "crc";

type PublicInput = Readonly<{ ref: string; index: number; edition: string }>;
type CommentaryInput = Readonly<{ work: string; verse: string; index: number; edition: string }>;
type Input = PublicInput | CommentaryInput;
type Identity = Readonly<{ tenantId: string; userId: string }>;
type QuotaPeriod = "request-minute" | "translation-minute" | "translation-day" | "site-day" | "site-month";
export type TranslationResult = Readonly<{ ok: true; text: string }> | Readonly<{ ok: false; error: "ineligible" | "in-progress" | "exhausted" | "unavailable" }>;

const cleanString = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 300 && value.trim() === value && value.isWellFormed() && !/[\u0000-\u001f\u007f]/.test(value);
const plainText = (value: unknown): value is string => typeof value === "string" && value.trim() === value && value.length > 0 && value.length <= 12_000 && value.isWellFormed() && !/[<>\u0000-\u001f\u007f]/.test(value);

export function translationInput(value: unknown): Input | null {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return null;
  const input = value as Record<string, unknown>, keys = Object.keys(input).sort().join(",");
  if (!Number.isInteger(input.index) || (input.index as number) < 0 || (input.index as number) >= ("work" in input ? 100 : 64) || !cleanString(input.edition)) return null;
  if (keys === "edition,index,ref" && cleanString(input.ref)) return Object.freeze({ ref: input.ref, index: input.index as number, edition: input.edition });
  if (keys === "edition,index,verse,work" && cleanString(input.work) && cleanString(input.verse)) return Object.freeze({ work: input.work, verse: input.verse, index: input.index as number, edition: input.edition });
  return null;
}

function runsText(value: unknown): string | null {
  if (!Array.isArray(value)) return null;
  const result = value.map(run => run && typeof run === "object" && typeof (run as { text?: unknown }).text === "string" ? (run as { text: string }).text : "").join("");
  return result.trim() ? result : null;
}

function publicSegment(source: Awaited<ReturnType<SourceTextReader>>, input: PublicInput): string | null {
  const row = source.segments[input.index];
  const edition = source.editions.find(candidate => candidate.language === "he" && candidate.title === input.edition);
  const text = row?.english === null && row.hebrew ? runsText(row.hebrew) : null;
  return edition && ["Public Domain", "PD", "CC0"].includes(edition.license) && text && Buffer.byteLength(text) <= 3000 && /[א-ת]/u.test(text) ? text : null;
}

function commentarySegment(chapter: Awaited<ReturnType<CommentaryReader>>, input: CommentaryInput): string | null {
  const match = /^(?:[A-Za-z ]+) ([1-9][0-9]*):([1-9][0-9]*)$/.exec(input.verse);
  if (!match) return null;
  const comment = chapter.verses[match[2]]?.comments[input.index];
  const edition = chapter.editions.find(candidate => candidate.language === "he" && candidate.title === input.edition);
  const text = comment?.english === null && comment.hebrew ? runsText(comment.hebrew) : null;
  return edition && ["Public Domain", "PD", "CC0"].includes(edition.license) && text && Buffer.byteLength(text) <= 3000 && /[א-ת]/u.test(text) ? text : null;
}

function chapterAddress(verse: string): string | null {
  const match = /^(.+ [1-9][0-9]*):[1-9][0-9]*$/.exec(verse);
  return match ? match[1] : null;
}

function sameIdentity(expected: Identity, received: Identity): boolean { return expected.tenantId === received.tenantId && expected.userId === received.userId && received.tenantId === CRC_TENANT; }
function digest(edition: string, text: string): string { return createHash("sha256").update(`${TRANSLATION_MODEL}\n${TRANSLATION_INSTRUCTIONS}\n${edition}\n${text}`).digest("hex"); }

type Execute = Readonly<{ execute(query: unknown): Promise<unknown> }>;
function returnedCount(result: unknown): number {
  const rows = Array.isArray(result) ? result : (result as { rows?: unknown[] })?.rows;
  if (!Array.isArray(rows) || rows.length > 1) throw new Error("Quota read failed");
  if (!rows.length) return 0;
  const count = rows[0]?.count;
  if (!Number.isSafeInteger(count) || count < 1) throw new Error("Invalid quota");
  return count;
}
async function quotaCount(tx: Execute, tenantId: string, subject: string, period: QuotaPeriod, bucket: string): Promise<number> {
  const result = await tx.execute(sql`select count from ai_translation_quota where tenant_id=${tenantId} and subject=${subject} and period=${period} and bucket=date_trunc(${bucket}, now() at time zone 'UTC')`);
  return returnedCount(result);
}
async function incrementQuota(tx: Execute, tenantId: string, subject: string, period: QuotaPeriod, bucket: string): Promise<void> {
  await tx.execute(sql`insert into ai_translation_quota (tenant_id,subject,period,bucket,count) values (${tenantId},${subject},${period},date_trunc(${bucket},now() at time zone 'UTC'),1) on conflict (tenant_id,subject,period,bucket) do update set count=ai_translation_quota.count+1`);
}

export function createTranslationService<Q extends PgQueryResultHKT>(input: Readonly<{ access: Pick<ReturnType<typeof createAccessService<Q>>, "withVerifiedIdentity">; source: SourceTextReader; commentary: CommentaryReader; enabled: boolean; subject(userId: string): string; gateway(text: string, signal: AbortSignal): Promise<string> }>) {
  return Object.freeze({ async translate(request: Request, raw: unknown): Promise<TranslationResult> {
    const supplied = translationInput(raw);
    if (!supplied) return { ok: false, error: "ineligible" };
    if (!input.enabled) return { ok: false, error: "unavailable" };
    const first = await input.access.withVerifiedIdentity(request, { intent: "data-write", mutation: true }, async (tx, identity) => {
      if (identity.tenantId !== CRC_TENANT) return null;
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${identity.tenantId}),0)`);
      const subject = input.subject(identity.userId);
      if (await quotaCount(tx, identity.tenantId, subject, "request-minute", "minute") >= 20) return null;
      await incrementQuota(tx, identity.tenantId, subject, "request-minute", "minute");
      return Object.freeze({ tenantId: identity.tenantId, userId: identity.userId });
    });
    if (!first) return { ok: false, error: "exhausted" };
    let hebrew: string | null;
    try {
      if ("ref" in supplied) hebrew = publicSegment(await input.source(supplied.ref, request.signal), supplied);
      else { const chapter = chapterAddress(supplied.verse); hebrew = chapter ? commentarySegment(await input.commentary(supplied.work, chapter, request.signal), supplied) : null; }
    } catch (error) { return { ok: false, error: (error instanceof SourceTextUnavailable || error instanceof CommentaryUnavailable) && error.code !== "upstream" ? "ineligible" : "unavailable" }; }
    if (!hebrew) return { ok: false, error: "ineligible" };
    const key = digest(supplied.edition, hebrew), leaseToken = randomBytes(32).toString("hex"), leaseUntil = new Date(Date.now() + LEASE_MS);
    const reservation = await input.access.withVerifiedIdentity(request, { intent: "data-write", mutation: true }, async (tx, identity) => {
      if (!sameIdentity(first, identity)) return { kind: "gone" as const };
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${identity.tenantId}),0)`);
      const old = await tx.select().from(schema.aiTranslation).where(and(eq(schema.aiTranslation.tenantId, identity.tenantId), eq(schema.aiTranslation.digest, key)));
      if (old[0]?.text) return { kind: "cached" as const, text: old[0].text };
      if (old[0]?.leaseUntil && old[0].leaseUntil > new Date()) return { kind: "busy" as const };
      const subject = input.subject(identity.userId);
      const limits: readonly [QuotaPeriod, string, string, number][] = [["translation-minute", subject, "minute", 4], ["translation-day", subject, "day", 15], ["site-day", "site", "day", 60], ["site-month", "site", "month", 500]];
      for (const [period, quotaSubject, bucket, limit] of limits) if (await quotaCount(tx, identity.tenantId, quotaSubject, period, bucket) >= limit) return { kind: "cap" as const };
      for (const [period, quotaSubject, bucket] of limits) await incrementQuota(tx, identity.tenantId, quotaSubject, period, bucket);
      if (old[0]) await tx.update(schema.aiTranslation).set({ leaseToken, leaseUntil, updatedAt: new Date() }).where(and(eq(schema.aiTranslation.tenantId, identity.tenantId), eq(schema.aiTranslation.digest, key)));
      else await tx.insert(schema.aiTranslation).values({ tenantId: identity.tenantId, digest: key, leaseToken, leaseUntil });
      return { kind: "go" as const };
    });
    if (reservation.kind === "cached") return { ok: true, text: reservation.text };
    if (reservation.kind === "busy") return { ok: false, error: "in-progress" };
    if (reservation.kind !== "go") return { ok: false, error: reservation.kind === "cap" ? "exhausted" : "unavailable" };
    // A timeout or disconnect can still be billed. Keep its reservation charged and
    // let the short lease expire, so repeated retries cannot create unlimited calls.
    let translated: string;
    try { translated = await input.gateway(hebrew, request.signal); } catch { return { ok: false, error: "unavailable" }; }
    if (!plainText(translated)) return { ok: false, error: "unavailable" };
    return input.access.withVerifiedIdentity(request, { intent: "data-write", mutation: true }, async (tx, identity) => {
      if (!sameIdentity(first, identity)) return { ok: false, error: "unavailable" };
      const old = await tx.select().from(schema.aiTranslation).where(and(eq(schema.aiTranslation.tenantId, identity.tenantId), eq(schema.aiTranslation.digest, key)));
      if (!old[0] || old[0].leaseToken !== leaseToken || old[0].leaseUntil?.getTime() !== leaseUntil.getTime()) return { ok: false, error: "unavailable" };
      const saved = await tx.update(schema.aiTranslation).set({ text: translated, leaseToken: null, leaseUntil: null, updatedAt: new Date() }).where(and(eq(schema.aiTranslation.tenantId, identity.tenantId), eq(schema.aiTranslation.digest, key), eq(schema.aiTranslation.leaseToken, leaseToken))).returning({ digest: schema.aiTranslation.digest });
      if (saved.length !== 1) return { ok: false, error: "unavailable" };
      return { ok: true, text: translated };
    });
  } });
}
