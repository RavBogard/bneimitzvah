import "server-only";
import type { PgQueryResultHKT } from "drizzle-orm/pg-core";
import { AccessDenied } from "../access/errors";
import type { AccessTransaction } from "../access/types";
import { clearWeeklyGuideCorrection, readWeeklyGuideCorrection, saveWeeklyGuideCorrection, type CorrectionWriter } from "../data/weekly-guide-correction";
import { weeklyGuideFor, weeklyGuideServed, withHook } from "../public-reading/weekly-guide";
import { lockRabbi } from "../study-guides/authority";
import { weeklyReadingSlug, weeklyStudyDraft, weeklyStudyFullGuide, weeklyStudyGuide, type WeeklyStudyGuide } from "../../lib/readings/weekly-sources";
import { parseSourceRef } from "../../lib/readings/shelf";
import { SCOPES } from "./oauth";
import type { Tool, ToolContext } from "./tools";

/**
 * Correcting a weekly guide through Claude (Daniel, 2026-12-19: "a Claude tool to correct a weekly guide's notes and sources"; a review of
 * weekly guides on the Guides page stays declined, so the "Written by Claude ... not yet reviewed" label is unchanged). The weekly home's
 * guides are repository files; a congregation's saved correction of one portion replaces its file there, while it passes the files' own
 * validator. Admin only, as the portion summary tools: reading needs the read consent, saving and clearing need the study consent and the
 * rabbi present (a saved correction is public at once), under a live admin connection whose grant is re-locked in the transaction. Nothing
 * these tools return names a membership or an address.
 */
const closed = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const reading = { type: "string", maxLength: 80, pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$", description: "A regular weekly Torah portion's slug, e.g. \"vayera\" or \"matot-masei\"." };
const MAX_GUIDE_BYTES = 200 * 1024;
const notWeekly = { ok: false, code: "not-a-weekly-portion", hint: "That is not a regular weekly Torah portion: use a portion's slug, such as \"vayera\" or \"matot-masei\"." };

/** The rabbi for one call: a live admin connection whose admin grant is re-locked, bound to the consented revision, in the same transaction. */
function asRabbi<Q extends PgQueryResultHKT, T>(ctx: ToolContext<Q>, intent: "read" | "data-write", action: (writer: CorrectionWriter, tx: AccessTransaction<Q>, alive: () => void) => Promise<T>): Promise<T> {
  return ctx.mcp.withLive(ctx.actor, intent, async (tx, actor, alive) => {
    if (actor.role !== "admin") throw new AccessDenied(403);
    if (intent !== "read" && actor.unattended) throw new AccessDenied(403);
    const rabbi = await lockRabbi(tx, actor.tenantId, actor.membershipId, { roleGrantId: actor.roleGrantId, roleGrantRevision: actor.roleGrantRevision, authorityRevision: actor.authorityRevision });
    const check = () => { alive(); if (ctx.signal.aborted) throw new AccessDenied(401); };
    check();
    const result = await action(Object.freeze({ tenantId: actor.tenantId, userId: rabbi.userId, membershipId: rabbi.membershipId, roleGrantId: rabbi.roleGrantId }), tx, check);
    check();
    return result;
  });
}
/** Admins only; writes need the study consent and the rabbi present. Refused before any work. */
function refusal(ctx: { actor: ToolContext<PgQueryResultHKT>["actor"] }, write: boolean) {
  if (ctx.actor.role !== "admin") throw new AccessDenied(403);
  if (write && !ctx.actor.scopes.has(SCOPES.study)) throw new AccessDenied(403);
  if (write && ctx.actor.unattended) return { ok: false, code: "attended-only", hint: "Correcting a weekly guide is the rabbi's own act, in a conversation: a scheduled routine cannot do it." };
  return null;
}

/** A plain reason a guide fails the files' validator (weeklyStudyFullGuide decides; this only explains). */
function problem(slug: string, value: unknown): string {
  const shape = weeklyStudyGuide(value);
  if (!shape) return "The guide is { hook, overview, aliyot, highlights } and nothing else (hook may be left out): hook is one plain line of at most 300 characters; overview is plain text (paragraphs allowed) of at most 20000 characters; aliyot is exactly seven plain lines; each highlight has only verse, ref, kind (Commentary, Midrash, Talmud, Hasidic or Modern), title, note and, where Sefaria has no English, translation, each plain text within its limit.";
  if (shape.highlights.length < 10 || shape.highlights.length > 15) return `A weekly guide has ten to fifteen highlights; this one has ${shape.highlights.length}.`;
  for (const [index, highlight] of shape.highlights.entries()) {
    const n = index + 1;
    if (!highlight.note) return `Highlight ${n} has no note; every highlight needs one.`;
    if (parseSourceRef(highlight.ref) !== highlight.ref) return `Highlight ${n}'s ref is not a source reference in the form the reader opens (as Sefaria writes it, e.g. "Rashi on Genesis 18:1:1").`;
    if (!weeklyStudyDraft(slug, { overview: shape.overview, aliyot: shape.aliyot, highlights: [highlight] })) return `Highlight ${n}'s verse is not one verse of this portion's Torah reading (e.g. "Genesis 18:1").`;
  }
  return "The highlights must be in the order of the verses they are read with.";
}
const view = (served: { guide: WeeklyStudyGuide; source: "correction" | "repository" }, savedAt: Date | null) =>
  ({ source: served.source, ...served.source === "correction" && savedAt ? { savedAt: savedAt.toISOString() } : {}, guide: served.guide });

export function createWeeklyGuideTools<Q extends PgQueryResultHKT>(): readonly Tool<Q>[] {
  return Object.freeze([
    {
      name: "get_weekly_guide", roles: ["admin"], scope: SCOPES.read, annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      description: "The guide the weekly home (This week) shows for one regular Torah portion: { hook (one sentence under the portion's name on the home), overview, aliyot (seven lines), highlights (ten to fifteen sources, each { verse, ref, kind, title, note, translation? }) }, and source: \"repository\" for the portal's own file or \"correction\" for a correction saved here with save_weekly_guide (with savedAt). A saved correction that no longer passes the checks is not shown; the file is, and source says so.",
      inputSchema: closed({ reading }, ["reading"]),
      handler: async (input, ctx) => {
        const denied = refusal(ctx, false); if (denied) return denied;
        const slug = input.reading;
        if (!weeklyReadingSlug(slug)) return notWeekly;
        const stored = await asRabbi(ctx, "read", (writer, tx) => readWeeklyGuideCorrection(tx, writer.tenantId, slug));
        const served = weeklyGuideServed(slug, stored?.guide ?? null);
        if (!served) return notWeekly;
        return { ok: true, reading: slug, ...view(served, stored?.savedAt ?? null), ...stored && served.source === "repository" ? { note: "A saved correction exists but no longer passes the checks, so the portal's file is shown. Save a corrected guide again, or clear it." } : {} };
      },
    },
    {
      name: "save_weekly_guide", roles: ["admin"], scope: SCOPES.study, attendedOnly: true, deadlineMs: 30_000,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
      description: "Correct one portion's weekly guide: guide is the whole guide (start from get_weekly_guide and change only what is wrong: the hook, a note, a title, a source or its verse; a guide sent without a hook keeps the portal file's hook). It replaces the portal's file for this congregation on the weekly home for everyone, within about ten minutes, still labeled as written by Claude and not yet reviewed. Checked exactly as the portal's files are: an optional hook of one plain line, an overview, exactly seven aliyah lines, ten to fifteen highlights in verse order, each with a note, a ref that is a real source reference and a verse in this portion; anything else is refused with the reason and nothing is saved. Never store licensed text: no English verse translation (it is licensed), and translation only for Claude's own English of a source where Sefaria has none, as in the files. Only when the rabbi asks for the correction in this conversation; show the rabbi what changes first. Never from a scheduled routine.",
      inputSchema: closed({ reading, guide: { type: "object", description: "The whole guide: { hook, overview, aliyot, highlights }." } }, ["reading", "guide"]),
      handler: async (input, ctx) => {
        const denied = refusal(ctx, true); if (denied) return denied;
        const slug = input.reading;
        if (!weeklyReadingSlug(slug)) return notWeekly;
        const checked = weeklyStudyFullGuide(slug, input.guide);
        if (!checked) return { ok: false, code: "invalid", hint: `${problem(slug, input.guide)} Nothing was saved.` };
        // A guide sent without a hook keeps the portal file's hook, so a correction of a note never drops the line under the portion's name on the home.
        const guide = withHook(checked, weeklyGuideFor(slug));
        // Well under the table's 256 KiB check and the reader's 256 KiB answer limit, so a saved guide always stores and always loads.
        if (Buffer.byteLength(JSON.stringify(guide)) > MAX_GUIDE_BYTES) return { ok: false, code: "too-large", hint: `The guide is longer than ${MAX_GUIDE_BYTES / 1024} KiB; shorten the overview or the notes. Nothing was saved.` };
        const savedAt = await asRabbi(ctx, "data-write", (writer, tx, alive) => { alive(); return saveWeeklyGuideCorrection(tx, writer, slug, guide); });
        return { ok: true, reading: slug, source: "correction", savedAt: savedAt.toISOString(), next: "The weekly home shows this correction to everyone within about ten minutes. clear_weekly_guide_correction goes back to the portal's file." };
      },
    },
    {
      name: "clear_weekly_guide_correction", roles: ["admin"], scope: SCOPES.study, attendedOnly: true,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
      description: "Remove the correction saved for one portion's weekly guide, so the weekly home shows the portal's own file again (within about ten minutes). Only when the rabbi asks. Never from a scheduled routine.",
      inputSchema: closed({ reading }, ["reading"]),
      handler: async (input, ctx) => {
        const denied = refusal(ctx, true); if (denied) return denied;
        const slug = input.reading;
        if (!weeklyReadingSlug(slug)) return notWeekly;
        const cleared = await asRabbi(ctx, "data-write", (writer, tx, alive) => { alive(); return clearWeeklyGuideCorrection(tx, writer, slug); });
        return cleared ? { ok: true, reading: slug, source: "repository", cleared: true } : { ok: true, reading: slug, source: "repository", cleared: false, note: "There was no saved correction; the portal's file was already shown." };
      },
    },
  ] satisfies Tool<Q>[]);
}
