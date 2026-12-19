import "server-only";
import { AccessDenied } from "../access/errors";
import { PublicReadingUnavailable, type PublicKind, type PublicPassage, type PublicReadingService } from "../public-reading/service";
import { canonicalReadingRef, READING_REF_LIMITS } from "../../lib/readings/reading-ref";
import { HttpBoundaryError, type JsonValue } from "./responses";
import { recordFailure } from "../logging/failure";
import { publicShabbat } from "../../lib/readings/public-shabbat";
import { studyPageView, wordAidsView, wordDetailsView } from "./portal";
import { parseCommentaryChapter } from "../../lib/readings/commentary";
import { CommentaryUnavailable, type CommentaryReader } from "../study/commentary";
import { TranslationsUnavailable, type TranslationsReader } from "../study/translations";
import { parseCompareVerse } from "../../lib/readings/compare";
import { parseSourceRef, type ShelfAnswer } from "../../lib/readings/shelf";
import { SourceTextUnavailable, type SourceTextReader } from "../study/source-text";
import { SourceMetadataUnavailable } from "../study/sources/metadata";
import { plainProductName, webManifest } from "../../lib/offline/manifest";
import { publicDiscussionsAnswer, type PublicDiscussionsRead } from "../discussions/public";
import { versesFor } from "../discussions/validation";
import type { PinnedSourceReader } from "../study/source-text";
import { namedReading } from "../../lib/readings/named-readings";
import { EVENING_TEXT_UNITS, SERVICE_TEXT_UNITS } from "../../lib/service-course/course";
import { EVENING_TEXT_BUILD, EVENING_UNIT, SERVICE_TEXT_BUILD, type ServiceText } from "../../lib/service-course/text";
import { CourseTextUnavailable } from "../service-course/text";
import { REFUSED_COURSE_UNIT } from "../service-course/pin";
import type { ApprovedPortionSummary } from "../../lib/portion-summary/credit";
import { weeklyReadingSlug } from "../../lib/readings/weekly-sources";
import { weeklyGuideServed } from "../public-reading/weekly-guide";

/**
 * Signed-out reading routes. A strict allowlist under /api/public/: GET only, a
 * closed canonical query, no body. Handlers never read cookies or Authorization,
 * never resolve a session and never set a cookie; the only tenant fact used is
 * the exact host mapping, which must be CRC. Responses are the same for every
 * caller, so the CDN may keep them. No audio bytes are served here: PocketTorah
 * clips stay on the existing content-addressed /reference-audio/short-v1 route.
 * A passage is a Shabbat date or a canonical reading ref (reading-ref.ts), checked before any
 * runtime opens. Every response asks search engines not to index.
 */
export type PublicRuntime = Readonly<{
  /** Exact host → tenant; refuses (404) anything that is not CRC. Reads tenant_host only. */
  resolveTenant(request: Request): Promise<void>;
  reading: PublicReadingService;
  /** One registered commentary on one Torah or Nevi'im chapter, from public transport only. */
  commentary: CommentaryReader;
  /** Compare: one verse's English translations and its Targum, from public transport only. */
  translations: TranslationsReader;
  /** More on this verse: Sefaria's links for one verse, grouped and curated (public transport only). */
  shelf(verse: string, signal?: AbortSignal): Promise<ShelfAnswer>;
  /** One shelf item's text in Sefaria's default editions. */
  source: SourceTextReader;
  /** The congregation's product name, from the one shared reader (data/product-name.ts), for the shelf's change line. */
  productName(): Promise<string>;
  /** Curated discussions (1.7 M6): published rows anchored in these verses, read through curated_discussion_public only, with the names their credits need. */
  discussions(verses: readonly string[]): Promise<PublicDiscussionsRead>;
  /** One Sefaria passage in one pinned edition (the Study lens's source reader, pinned), for a discussion's source text. */
  pinnedSource: PinnedSourceReader;
  /**
   * The service course (2.0 SC2): one unit of the congregation's pinned PUBLIC build of its public volume, as lines of Hebrew
   * with their transliteration and English. Never the licensed Beit Mitzvah catalog, which this runtime cannot read at all.
   */
  serviceText(unit: string): Promise<ServiceText>;
  /**
   * The evening and Havdalah lessons (2.0 SC7): one Saturday-evening unit of the congregation's own Beit Mitzvah siddur, pinned, as
   * lines with the book's attribution. CRC only: any other congregation is refused before the database (MISSION, amended 2026-10-25).
   */
  eveningText(unit: string): Promise<ServiceText>;
  /** The parashah's approved portion summary (1.9 N6), read through portion_summary_public only; null when none is approved. */
  portionSummary(reading: string): Promise<ApprovedPortionSummary | null>;
  /** The congregation's rabbi as its settings name them, for the weekly home's "not yet reviewed by" label. */
  rabbiName(): Promise<string>;
  /** The congregation's saved correction of one weekly portion's guide (migration 0068), unvalidated, or null; never who saved it. */
  weeklyGuideCorrection(reading: string): Promise<unknown>;
}>;
export type PublicRuntimeScope = (action: (runtime: PublicRuntime) => Promise<Response>) => Promise<Response>;

/**
 * Each route lists the keysets it accepts; a query must match exactly one, in its order. A passage is
 * named by a Shabbat `date` (the weekly page) or, for "Any reading", by a canonical `ref` with its
 * `kind` (the 1.5 offline packer depends on these exact shapes).
 */
type Route = Readonly<{ kind: "reading" | "aliyot" | "text" | "word-aids" | "word-details" | "short" | "commentary" | "translations" | "related" | "source" | "manifest" | "calendar" | "discussions" | "service-text" | "evening-text" | "portion-summary" | "weekly-guide"; keysets: readonly (readonly string[])[] }>;
const exact: Readonly<Record<string, Route>> = Object.freeze({
  "/api/public/reading": { kind: "reading", keysets: [["date"], ["ref", "kind"]] },
  // The reader's print sheet (2026-10-23): a Shabbat's calendar aliyot, numbers and book names only.
  "/api/public/aliyot": { kind: "aliyot", keysets: [["date"]] },
  "/api/public/text": { kind: "text", keysets: [["date", "kind", "offset"], ["ref", "kind", "offset"]] },
  "/api/public/word-aids": { kind: "word-aids", keysets: [["date", "kind", "verse"], ["ref", "kind", "verse"]] },
  "/api/public/word-details": { kind: "word-details", keysets: [["date", "kind", "verse", "word"], ["ref", "kind", "verse", "word"]] },
  "/api/public/reference/short": { kind: "short", keysets: [["date", "kind", "offset"], ["ref", "kind", "offset"]] },
  "/api/public/commentary": { kind: "commentary", keysets: [["work", "chapter"]] },
  "/api/public/translations": { kind: "translations", keysets: [["verse"]] },
  "/api/public/related": { kind: "related", keysets: [["verse"]] },
  "/api/public/source": { kind: "source", keysets: [["ref"]] },
  // The installable app's manifest (1.5 A1): no query at all.
  "/api/public/manifest": { kind: "manifest", keysets: [[]] },
  // The calendar (Readings for everyone B1): the next fifteen months of Shabbatot with each week's name, no query.
  "/api/public/calendar": { kind: "calendar", keysets: [[]] },
  // Curated discussions (1.7 M6): a named reading from the list, or a canonical passage with its kind.
  "/api/public/discussions": { kind: "discussions", keysets: [["reading"], ["ref", "kind"]] },
  // The service course's Read step (2.0 SC2): one public unit the course names, by its stable id.
  "/api/public/service-text": { kind: "service-text", keysets: [["unit", "build"]] },
  // The evening lessons' Read step (2.0 SC7): one Saturday-evening unit of the CRC siddur an evening lesson names, by its stable id.
  "/api/public/evening-text": { kind: "evening-text", keysets: [["unit", "build"]] },
  // A parashah's approved portion summary (1.9 N6): a parashah slug from the list, nothing else.
  "/api/public/portion-summary": { kind: "portion-summary", keysets: [["reading"]] },
  // The weekly home (Daniel, 2026-12-19): a regular weekly portion's overview, aliyah lines and source picks, written by Claude and labeled as not yet reviewed.
  "/api/public/weekly-guide": { kind: "weekly-guide", keysets: [["reading"]] },
});
/** Longest decoded value per key; a `ref` is bounded by READING_REF_LIMITS.chars, everything else by 80. */
const valueLimit = (key: string) => key === "ref" ? READING_REF_LIMITS.chars : 80; // a source ref is bounded tighter (256 bytes) by its own check
function route(pathname: string): Route | null {
  return Object.hasOwn(exact, pathname) ? exact[pathname] : null;
}
/** The exact public allowlist, for the dispatcher and the isolated browser server. */
export const publicReadingRouteMethods = (pathname: string): readonly string[] | null => route(pathname) ? ["GET"] : null;
export const isPublicReadingPath = (pathname: string) => pathname === "/api/public" || pathname.startsWith("/api/public/");

const common = { "x-robots-tag": "noindex, nofollow", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" } as const;
const messages = { 400: "invalid-request", 404: "not-found", 405: "method-not-allowed", 503: "unavailable" } as const;
function failure(status: keyof typeof messages): Response {
  const headers = new Headers({ ...common, "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "vercel-cdn-cache-control": "no-store" });
  if (status === 405) headers.set("allow", "GET");
  return new Response(JSON.stringify({ error: messages[status] }), { status, headers });
}
/** 404 for an answer that cannot change soon: briefly cacheable, unlike every other failure. */
function definiteNotFound(): Response {
  return new Response(JSON.stringify({ error: messages[404] }), { status: 404, headers: { ...common, "content-type": "application/json; charset=utf-8",
    "cache-control": "public, max-age=300", "vercel-cdn-cache-control": "public, s-maxage=3600" } });
}
/**
 * What a complete, pinned answer may keep (2.0 F1): the browser an hour, and the CDN may serve it stale for a day while it asks again.
 * The platform firewall's /api/public/ rate limit counts every request that reaches the edge, a CDN hit included; only a browser
 * that already holds the answer never sends one. So the answers that cannot change under a reader (a verse page, a word, a pinned
 * commentary edition, a translation set, a source text) are kept longer in the browser than the five minutes everything else gets,
 * and a repeat read of the same page, lesson or chapter costs the limiter nothing.
 */
const KEPT = { browser: 3600, stale: 86400 } as const;
/**
 * The CDN tag on every evening text answer (2.0 SC7): withdrawing the siddur book, or moving its pin, purges every cached answer at
 * once by this tag (Vercel's invalidate-by-tag), rather than waiting out the day the CDN may keep them.
 */
export const EVENING_CACHE_TAG = "evening-text";
type Kept = typeof KEPT | undefined;
function json(value: JsonValue, cdnSeconds: number, kept?: Kept): Response {
  const body = JSON.stringify(value);
  if (Buffer.byteLength(body) > 2 * 1024 * 1024) return failure(503);
  return new Response(body, { status: 200, headers: { ...common, "content-type": "application/json; charset=utf-8",
    "cache-control": `public, max-age=${kept ? kept.browser : 300}`,
    "vercel-cdn-cache-control": `public, s-maxage=${cdnSeconds}${kept ? `, stale-while-revalidate=${kept.stale}` : ""}` } });
}
function statusOf(error: unknown): keyof typeof messages {
  try {
    if (error instanceof PublicReadingUnavailable) return error.code === "not-found" ? 404 : error.code === "invalid-request" ? 400 : 503;
    if (error instanceof CommentaryUnavailable) return error.code === "invalid-request" ? 400 : 503;
    if (error instanceof TranslationsUnavailable) return error.code === "invalid-request" ? 400 : 503;
    if (error instanceof SourceTextUnavailable) return error.code === "invalid-request" ? 400 : error.code === "not-found" || error.code === "unsupported" ? 404 : 503;
    if (error instanceof SourceMetadataUnavailable) return 503;
    if (error instanceof CourseTextUnavailable) return error.code === "not-found" ? 404 : 503;
    if (error instanceof HttpBoundaryError) return error.status === 404 ? 404 : error.status === 405 ? 405 : 400;
    if (error instanceof AccessDenied) return 404;
  } catch { /* Hostile accessors never shape a response. */ }
  return 503;
}
/** One accepted keyset, every key present once, nothing else, in that fixed order: one URL per resource. */
function canonical(url: URL, keysets: readonly (readonly string[])[]): Record<string, string> {
  const values: Record<string, string> = Object.create(null);
  const seen = [...url.searchParams.keys()];
  const keys = keysets.find(set => seen.length === set.length && seen.every((key, i) => key === set[i]));
  if (!keys) throw new HttpBoundaryError();
  for (const key of keys) {
    const value = url.searchParams.get(key);
    if (value === null || value.length > valueLimit(key) || /[\u0000-\u001f\u007f]/.test(value)) throw new HttpBoundaryError();
    values[key] = value;
  }
  const rebuilt = new URLSearchParams(keys.map(key => [key, values[key]])).toString();
  if (url.search !== (rebuilt ? `?${rebuilt}` : "")) throw new HttpBoundaryError();
  return values;
}
const kindOf = (value: string): PublicKind => { if (value !== "torah" && value !== "haftarah") throw new HttpBoundaryError(); return value; };
/** The passage shape both reading forms serve (`PublicPassage`), so the 1.5 packer and the page parse one thing. */
const passageView = (value: PublicPassage): JsonValue => ({ kind: value.kind, ranges: [...value.ranges], verseCount: value.verseCount,
  pages: value.pages.map(page => ({ offset: page.offset, first: page.first, last: page.last })) });
/** The key that named the passage, echoed in the body in the position `date` always had. */
const selector = (query: Record<string, string>): { date: string } | { ref: string } => query.ref !== undefined ? { ref: query.ref } : { date: query.date };
const count = (value: string): number => { if (!/^(?:0|[1-9]\d{0,3})$/.test(value)) throw new HttpBoundaryError(); return Number(value); };

export async function handlePublicReadingRequest(request: Request, withPublic: PublicRuntimeScope): Promise<Response> {
  try {
    if (request.url.length > 2048) return failure(400);
    const url = new URL(request.url), selected = route(url.pathname);
    if (!selected) return failure(404);
    if (request.method !== "GET") return failure(405);
    // The page never sends Authorization or Range; refusing them keeps every answer CDN-cacheable.
    if (url.username || url.password || url.hash || request.headers.has("transfer-encoding") || request.headers.has("authorization")
      || request.headers.has("range") || request.headers.has("if-range") || request.headers.has("content-length") && request.headers.get("content-length") !== "0") return failure(400);
    const query = canonical(url, selected.keysets), signal = request.signal;
    // Any slug that is not a regular weekly portion (a festival, Vezot Haberakhah, or no reading at all) has no guide, and never will under this deploy.
    if (selected.kind === "weekly-guide" && !weeklyReadingSlug(query.reading)) return definiteNotFound();
    // Cheap checks first: a bad date, ref, kind, number, work or chapter never opens the database.
    // Every route but commentary and translations is keyed by a date or a ref, and those always check it.
    if (query.date !== undefined && publicShabbat(query.date) === null || selected.kind === "commentary" && parseCommentaryChapter(query.work, query.chapter) === null
      || (selected.kind === "translations" || selected.kind === "related") && parseCompareVerse(query.verse) === null
      || selected.kind === "source" && parseSourceRef(query.ref) === null
      || query.reading !== undefined && namedReading(query.reading) === null
      // A unit the course does not name, or the mixed Mi Shebeirach under any name, never opens the database (A2 discrepancy 13).
      || selected.kind === "service-text" && (!SERVICE_TEXT_UNITS.has(query.unit) || REFUSED_COURSE_UNIT.test(query.unit) || query.build !== SERVICE_TEXT_BUILD)
      // The same for the evening: only a unit an evening lesson names, of the pinned siddur build, never the Mi Shebeirach.
      || selected.kind === "evening-text" && (!EVENING_TEXT_UNITS.has(query.unit) || !EVENING_UNIT.test(query.unit) || REFUSED_COURSE_UNIT.test(query.unit) || query.build !== EVENING_TEXT_BUILD)
      || selected.kind === "portion-summary" && namedReading(query.reading)?.group !== "parashah"
      || query.kind !== undefined && query.kind !== "torah" && query.kind !== "haftarah"
      || query.ref !== undefined && selected.kind !== "source" && canonicalReadingRef(query.ref, query.kind) === null
      || [query.offset, selected.kind === "translations" || selected.kind === "related" ? undefined : query.verse, query.word].some(value => value !== undefined && !/^(?:0|[1-9]\d{0,3})$/.test(value))) return failure(400);
    const ref = query.ref;
    return await withPublic(async runtime => {
      try {
        await runtime.resolveTenant(request);
        const reading = runtime.reading;
        switch (selected.kind) {
          case "reading": {
            if (ref !== undefined) {
              // Computed locally from the canonical ref: the same passage shape and paging as a week's.
              const named = reading.readingByRef(kindOf(query.kind), ref);
              return json({ ref: named.ref, kind: named.kind, passage: passageView(named.passage), listening: { pocketTorah: named.listening.pocketTorah } }, 3600);
            }
            const week = await reading.week(query.date, signal);
            return json({ date: week.date, parashah: week.parashah, torah: week.torah && passageView(week.torah), haftarah: week.haftarah && passageView(week.haftarah),
              fetchedAt: week.fetchedAt, listening: { pocketTorah: week.listening.pocketTorah } }, 3600);
          }
          case "aliyot": {
            const portions = await reading.portions(query.date, signal);
            return json({ date: portions.date, parashah: portions.parashah, full: portions.full.map(row => ({ n: row.n, ref: row.ref })),
              triennial: portions.triennial && { year: portions.triennial.year, aliyot: portions.triennial.aliyot.map(row => ({ n: row.n, ref: row.ref })) } }, 3600);
          }
          // Every page body below is the weekly one with `ref` in place of `date`.
          case "text": {
            const kind = kindOf(query.kind), offset = count(query.offset);
            const page = ref !== undefined ? await reading.textByRef(kind, ref, offset, signal) : await reading.text(kind, query.date, offset, signal);
            return json({ kind: query.kind, ...selector(query), ...studyPageView(page) }, 86400, KEPT);
          }
          case "word-aids": {
            const kind = kindOf(query.kind), verse = count(query.verse);
            const aids = ref !== undefined ? await reading.wordAidsByRef(kind, ref, verse, signal) : await reading.wordAids(kind, query.date, verse, signal);
            return json({ kind: query.kind, ...selector(query), verse: Number(query.verse), wordAids: wordAidsView(aids) }, 86400, KEPT);
          }
          case "word-details": {
            const kind = kindOf(query.kind), verse = count(query.verse), word = count(query.word);
            const details = ref !== undefined ? await reading.wordDetailsByRef(kind, ref, verse, word, signal) : await reading.wordDetails(kind, query.date, verse, word, signal);
            const body = { kind: query.kind, ...selector(query), verse: Number(query.verse), wordDetails: wordDetailsView(details) };
            return json(body, 86400, KEPT);
          }
          case "short": {
            const kind = kindOf(query.kind), offset = count(query.offset);
            const page = ref !== undefined ? await reading.shortReferencesByRef(kind, ref, offset, signal) : await reading.shortReferences(kind, query.date, offset, signal);
            return json({ kind: query.kind, ...selector(query), page: { offset: page.offset, nextOffset: page.nextOffset, totalVerses: page.totalVerses,
              references: page.references as unknown as JsonValue[] } }, 86400, KEPT);
          }
          case "commentary": {
            // A pinned edition does not change: the CDN may keep a chapter for thirty days. A chapter Sefaria says it has
            // no text for is kept a day; an answer with no edition at all may be a momentary gap upstream, so an hour only.
            const chapter = await runtime.commentary(query.work, query.chapter, signal);
            return json({ work: chapter.work, chapter: chapter.chapter, verses: chapter.verses as unknown as JsonValue, editions: chapter.editions as unknown as JsonValue[] },
              chapter.editions.length ? 2592000 : chapter.absent ? 86400 : 3600, chapter.editions.length ? KEPT : undefined);
          }
          case "translations": {
            // Thirty days when both halves answered; an hour when one side was missing, so it is asked again soon.
            const result = await runtime.translations(query.verse, signal);
            return json(result.answer as unknown as JsonValue, result.complete ? 2592000 : 3600, result.complete ? KEPT : undefined);
          }
          case "related": {
            // The shelf is selected and ordered by code, so a deploy can change it, and this route has no deploy-keyed URL (one URL per verse):
            // the CDN keeps it an hour, never longer, so an answer from before a deploy is gone within the hour (it was a week, and served stale).
            // With the name its change line needs ("Selected and ordered by {productName}", the CC BY note of changes).
            const shelf = await runtime.shelf(query.verse, signal), productName = await runtime.productName();
            return json({ ...shelf, productName } as unknown as JsonValue, 3600);
          }
          case "portion-summary": {
            // The same answer signed in or out (no session is ever read here): the approved revision with its credit, or
            // null. A draft is never in it. A withdrawal or a new approval reaches every cache within about ten minutes.
            const summary = await runtime.portionSummary(query.reading);
            return new Response(JSON.stringify({ reading: query.reading, summary }), { status: 200, headers: { ...common, "content-type": "application/json; charset=utf-8",
              "cache-control": "public, max-age=60", "vercel-cdn-cache-control": "public, s-maxage=300, stale-while-revalidate=60" } });
          }
          case "weekly-guide": {
            // The same answer for every caller (no session is read): the congregation's saved correction of the guide when it still passes the
            // files' validator, else the repository file, and never who saved it. A correction reaches every cache within about ten minutes.
            // The weekly home never depends on the correction lookup: if it fails (the table not there yet, the database away), the file is served.
            let correction: unknown = null;
            try { correction = await runtime.weeklyGuideCorrection(query.reading); } catch (error) { recordFailure(error, "public-reading/weekly-guide-correction"); }
            const served = weeklyGuideServed(query.reading, correction);
            if (!served) return definiteNotFound();
            return json({ reading: query.reading, rabbiName: await runtime.rabbiName(), guide: served.guide as unknown as JsonValue }, 300);
          }
          case "discussions": {
            // The same answer signed in or out (no session is ever read here). Published only, never a curator. A discussion
            // changes when the rabbi revises or withdraws it, so the CDN keeps five minutes and may serve stale while it asks
            // again; an answer missing any source's text is kept a minute only.
            const verses = query.reading !== undefined ? versesFor({ reading: namedReading(query.reading)! }) : versesFor({ ref: query.ref, kind: kindOf(query.kind) });
            if (!verses.length) return failure(400);
            const read = await runtime.discussions(verses);
            const { discussions, complete, truncated } = await publicDiscussionsAnswer(read, verses, runtime.pinnedSource, signal);
            const body = JSON.stringify({ ...(query.reading !== undefined ? { reading: query.reading } : { ref: query.ref, kind: query.kind }),
              productName: read.productName || null, ...read.rabbiName ? { rabbiName: read.rabbiName } : {}, discussions, complete, truncated });
            if (Buffer.byteLength(body) > 2 * 1024 * 1024) return failure(503);
            return new Response(body, { status: 200, headers: { ...common, "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60",
              "vercel-cdn-cache-control": complete ? "public, s-maxage=300, stale-while-revalidate=3600" : "public, s-maxage=60, stale-while-revalidate=60" } });
          }
          case "calendar": {
            const answer = await reading.calendar(signal);
            return json({ today: answer.today, rows: answer.rows.map(row => ({ date: row.date, name: row.name, kind: row.kind })) }, 86400, KEPT);
          }
          case "manifest": {
            const name = plainProductName(await runtime.productName());
            if (!name) return failure(503);
            return new Response(JSON.stringify(webManifest(name)), { status: 200, headers: { ...common, "content-type": "application/manifest+json; charset=utf-8",
              "cache-control": "public, max-age=300", "vercel-cdn-cache-control": "public, s-maxage=3600" } });
          }
          case "service-text": {
            // A pinned public build does not change under a reader: kept like a verse page (F1). A build the congregation has not
            // stored, or one that fails its pin, is a 503 with no-store, so nothing but the pinned public text is ever kept.
            const answer = await runtime.serviceText(query.unit);
            if (answer.unit !== query.unit || REFUSED_COURSE_UNIT.test(answer.unit) || !("licence" in answer.credit)) return failure(503);
            return json({ unit: answer.unit, volume: answer.volume, credit: { title: answer.credit.title, licence: answer.credit.licence },
              lines: answer.lines.map(line => ({ he: line.he, ...(line.tr !== undefined ? { tr: line.tr } : {}), ...(line.en !== undefined ? { en: line.en } : {}) })) }, 86400, KEPT);
          }
          case "evening-text": {
            // Daniel, 2026-10-25: anyone on the CRC site may read it, but only a signed-in CRC person may keep it on the device. So the
            // browser is told to keep nothing (no-store: no HTTP cache, and the worker stores nothing at runtime); the installed app keeps
            // it only through the signed-in owner pack (src/lib/offline). The CDN, which holds it for this host only, may keep it a day.
            const answer = await runtime.eveningText(query.unit);
            if (answer.unit !== query.unit || REFUSED_COURSE_UNIT.test(answer.unit) || !("attribution" in answer.credit)) return failure(503);
            const body = JSON.stringify({ unit: answer.unit, volume: answer.volume, credit: { title: answer.credit.title, attribution: answer.credit.attribution },
              lines: answer.lines.map(line => ({ he: line.he, ...(line.tr !== undefined ? { tr: line.tr } : {}), ...(line.en !== undefined ? { en: line.en } : {}) })) });
            if (Buffer.byteLength(body) > 2 * 1024 * 1024) return failure(503);
            return new Response(body, { status: 200, headers: { ...common, "content-type": "application/json; charset=utf-8", "cache-control": "no-store",
              "vercel-cdn-cache-control": "public, s-maxage=86400, stale-while-revalidate=86400", "vercel-cache-tag": EVENING_CACHE_TAG } });
          }
          case "source": {
            let text;
            try { text = await runtime.source(query.ref, signal); }
            catch (error) {
              // A definite "this page will never show that" (Sefaria's own "no text", or a text too deep, large or
              // renamed) is kept an hour, so repeated requests for it stop at the CDN; any other failure is not kept.
              if (error instanceof SourceTextUnavailable && error.code === "unsupported") return definiteNotFound();
              throw error;
            }
            return json(text as unknown as JsonValue, 2592000, KEPT);
          }
        }
      } catch (error) { return failure(failureStatus(error, "public-reading/handler")); }
    });
  } catch (error) { return failure(failureStatus(error, "public-reading/boundary")); }
}
/** statusOf, writing the failure line (server-side only) when the answer is the unexpected 503. */
function failureStatus(error: unknown, site: string): keyof typeof messages {
  const status = statusOf(error);
  if (status === 503) recordFailure(error, site, 503);
  return status;
}
