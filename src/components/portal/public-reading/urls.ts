import type { StudyKind } from "../workspace/study/api";
import { canonicalReadingRef, joinReadingRef } from "../../../lib/readings/reading-ref";
import { parseCeremonyDate } from "../../../lib/readings/ranges";
import { returnAddress } from "../../../lib/site/return-address";
import { namedReading } from "../../../lib/readings/named-readings";
import { isSaturday, shabbatOnOrAfter } from "../../../lib/readings/public-shabbat";
import { isPortionPick, type PortionPick } from "../../../lib/print/portions";

/**
 * Every signed-out reading URL, in one place: the /api/public requests the reader makes (and the 1.5
 * offline packer will make, byte for byte), and the /read page addresses people share.
 *
 * A passage is named by a Shabbat (`{ by: "date" }`, the weekly page) or by a canonical reading ref
 * (`{ by: "ref" }`, "Any reading"). The query keys and their order are the server's closed keysets.
 */
export type ReadingSelector = Readonly<{ by: "date"; date: string }> | Readonly<{ by: "ref"; ref: string; kind: StudyKind }>;
const query = (entries: [string, string][]) => new URLSearchParams(entries).toString();
function named(selector: ReadingSelector, kind: StudyKind): [string, string][] {
  if (selector.by === "date") return [["date", selector.date], ["kind", kind]];
  if (selector.kind !== kind) throw new Error("A ref names one kind of passage");
  return [["ref", selector.ref], ["kind", kind]];
}
export const publicReadingPath = (selector: ReadingSelector) =>
  `/api/public/reading?${query(selector.by === "date" ? [["date", selector.date]] : [["ref", selector.ref], ["kind", selector.kind]])}`;
export const publicTextPath = (selector: ReadingSelector, kind: StudyKind, offset: number) => `/api/public/text?${query([...named(selector, kind), ["offset", String(offset)]])}`;
export const publicWordAidsPath = (selector: ReadingSelector, kind: StudyKind, verse: number) => `/api/public/word-aids?${query([...named(selector, kind), ["verse", String(verse)]])}`;
export const publicWordDetailsPath = (selector: ReadingSelector, kind: StudyKind, verse: number, word: number) =>
  `/api/public/word-details?${query([...named(selector, kind), ["verse", String(verse)], ["word", String(word)]])}`;
export const publicShortPath = (selector: ReadingSelector, kind: StudyKind, offset: number) => `/api/public/reference/short?${query([...named(selector, kind), ["offset", String(offset)]])}`;
/** Stable identity of a selector, for cache and page keys. */
export const selectorKey = (selector: ReadingSelector) => selector.by === "date" ? `date:${selector.date}` : `ref:${selector.kind}:${selector.ref}`;

/**
 * The /read page address. One of:
 * - `/read` (this week) or `/read?date=YYYY-MM-DD` (another Shabbat), optionally `&kind=haftarah`;
 * - `/read?reading=<slug>` (a named reading from the catalog), optionally `&passage=<n>` (1-based);
 * - `/read?ref=<canonical ref>&kind=torah|haftarah` (any passage);
 * - `/read?saved=<id>` (a member's own saved reading: its passage comes from the member's account, never the address), or
 *   `/read?saved=<id>&learner=<membershipId>` (that learner's reading as the tutor who claims them, or the rabbi, reads it, read-only; plan D7).
 *   A `learner` without `saved` means nothing and is dropped.
 * A `ref` address may add `&readingDate=YYYY-MM-DD` (the preparation date, on any day of the week).
 * A `ref` address may add `&mark=<canonical ref>`: the verses of a selection, marked in the whole portion it came from (1.7).
 * Any of them may add `&verse=<n>` (1-based, within the passage shown: that verse opens selected, in the
 * player when recordings are on).
 * A Shabbat's Torah may add `&pick=` (release 1.9 N3), the words /print takes: `triennial`, `aliyah-1` to `aliyah-7` or `maftir`
 * (`full`, the whole portion, is left out). An aliyah or the maftir opens on that section; the triennial opens that reading.
 * Any of them may add `&step=overview|sources|read|chant`, the tab of the one reading page (2026-12-19, the whole-site rethink); without it the
 * page opens on its default tab. A Shabbat's Torah on Read may add `&passage=<canonical Torah ref>`, the verses chosen (a link to the passage;
 * the page checks it lies inside that week's portion).
 * Old addresses keep working: `lens=lein` is Chant; `lens=study` is the default tab, or Read with a verse, an aliyah, a passage or a selection
 * coming back from sign-in; `step=reading` is Read; and with no lens and no step, a verse, an aliyah or a selection (the Lein reader's deep
 * links) is Chant.
 */
export type ReadTarget = Readonly<{ mode: "week"; date: string | null; kind: StudyKind | null }>
  | Readonly<{ mode: "named"; slug: string; passage: number }>
  | Readonly<{ mode: "ref"; ref: string; kind: StudyKind; mark?: string; readingDate?: string }>
  | Readonly<{ mode: "saved"; id: string; learner?: string }>;
/** The four tabs of the one reading page, in order. */
export type ReadTab = "overview" | "sources" | "read" | "chant";
export const READ_TABS: readonly ReadTab[] = Object.freeze(["overview", "sources", "read", "chant"]);
export const isReadTab = (value: unknown): value is ReadTab => value === "overview" || value === "sources" || value === "read" || value === "chant";
/** `step`: the tab the address names, directly or through an old address; absent, the page opens on its default tab. */
export type ReadAddress = Readonly<{ target: ReadTarget | null; verse: number | null; step?: ReadTab; pick?: PortionPick; passage?: string }>;
/** The weekly home's chosen verses in the address: one canonical Torah ref, else nothing (a value that is not one is ignored). */
export const WEEK_PASSAGE_PARAM = "passage";
export function weekPassageParam(value: string | null): string | null {
  if (value === null || value.length > 200) return null;
  return canonicalReadingRef(value, "torah")?.ref ?? null;
}
export const READ_VERSE_MAX = 1000;

const SAVED_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const kindOf = (value: string | null): StudyKind | null => value === "torah" || value === "haftarah" ? value : null;
const positive = (value: string | null, max: number): number | null => value !== null && /^[1-9]\d{0,3}$/.test(value) && Number(value) <= max ? Number(value) : null;

function validReadingDate(value: unknown): string | undefined {
  try { return parseCeremonyDate(value); } catch { return undefined; }
}

/** Reads a /read query. `target` is null when the address names something that cannot be opened. */
export function parseReadAddress(search: string): ReadAddress {
  let params: URLSearchParams;
  try { params = new URLSearchParams(search); } catch { return { target: null, verse: null }; }
  const verse = positive(params.get("verse"), READ_VERSE_MAX);
  const slug = params.get("reading"), ref = params.get("ref"), saved = params.get("saved");
  if (saved !== null) {
    const learner = params.get("learner");
    return { target: SAVED_ID.test(saved) ? { mode: "saved", id: saved.toLowerCase(), ...learner !== null && SAVED_ID.test(learner) ? { learner: learner.toLowerCase() } : {} } : null, verse, ...tabOf(params, verse !== null) };
  }
  if (slug !== null) {
    const reading = namedReading(slug), passage = params.get("passage") === null ? 1 : positive(params.get("passage"), 64);
    return { target: reading && passage !== null && passage <= reading.passages.length ? { mode: "named", slug: reading.slug, passage } : null, verse, ...tabOf(params, verse !== null) };
  }
  if (ref !== null) {
    const kind = kindOf(params.get("kind")), canonical = kind && canonicalReadingRef(ref, kind);
    // The marked selection must itself be a valid passage of the same kind inside this one; anything else is simply not marked.
    const markParam = params.get("mark"), marked = canonical && markParam !== null ? canonicalReadingRef(markParam, canonical.kind) : null;
    const inside = canonical && marked && marked.verses.every(item => canonical.verses.includes(item));
    const dates = params.getAll("readingDate");
    const readingDate = dates.length === 1 ? validReadingDate(dates[0]) : undefined;
    return { target: canonical ? { mode: "ref", ref: canonical.ref, kind: canonical.kind, ...readingDate ? { readingDate } : {}, ...inside ? { mark: marked.ref } : {} } : null, verse, ...tabOf(params, verse !== null) };
  }
  const date = params.get("date");
  let shabbat: string | null = null;
  if (date !== null && /^\d{4}-\d{2}-\d{2}$/.test(date)) { try { shabbat = isSaturday(date) ? date : shabbatOnOrAfter(date); } catch { shabbat = null; } }
  const kind = kindOf(params.get("kind")), pick = params.get("pick"), passages = params.getAll(WEEK_PASSAGE_PARAM);
  const passage = kind !== "haftarah" && passages.length === 1 ? weekPassageParam(passages[0]) : null;
  const picked = kind !== "haftarah" && isPortionPick(pick) && pick !== "full" ? pick : null;
  // Only a Shabbat's Torah has aliyot; anything else carries no pick.
  return { target: { mode: "week", date: shabbat, kind }, verse, ...tabOf(params, verse !== null || picked !== null, passage !== null), ...picked ? { pick: picked } : {}, ...passage ? { passage } : {} };
}
/**
 * The tab an address names. `placed`: it names a verse or an aliyah; `chosen`: it carries a weekly passage link. An old address is read as it
 * was meant: Lein is Chant; Study opens Read where it named a place (the weekly home did), else the default tab; with neither lens nor step, a
 * place or a selection coming back from sign-in was the Lein reader's.
 */
function tabOf(params: URLSearchParams, placed: boolean, chosen = false): { step?: ReadTab } {
  const step = params.get("step"), lens = params.get("lens"), choosing = params.get("save") === "1" && params.has("choose");
  if (isReadTab(step)) return { step };
  if (step === "reading") return { step: "read" };
  if (lens === "lein") return { step: "chant" };
  if (lens === "study") return placed || chosen || choosing ? { step: "read" } : {};
  if (chosen) return { step: "read" };
  return placed || choosing ? { step: "chant" } : {};
}

/** The shareable address of a target; this week with nothing chosen, on its default tab, is plain /read. `step` is written as given: a page leaves
 * out its own default tab. */
export function readAddress(target: ReadTarget, options: { today?: string | null; verse?: number | null; pick?: PortionPick | null; step?: ReadTab; passage?: string | null } = {}): string {
  const entries: [string, string][] = [];
  if (target.mode === "week") {
    if (target.date && target.date !== options.today) entries.push(["date", target.date]);
    if (target.kind === "haftarah") entries.push(["kind", "haftarah"]);
    else if (options.pick && options.pick !== "full") entries.push(["pick", options.pick]);
  } else if (target.mode === "named") {
    entries.push(["reading", target.slug]);
    if (target.passage !== 1) entries.push(["passage", String(target.passage)]);
  } else if (target.mode === "saved") { entries.push(["saved", target.id]); if (target.learner) entries.push(["learner", target.learner]); }
  else {
    entries.push(["ref", target.ref], ["kind", target.kind]);
    const readingDate = validReadingDate(target.readingDate);
    if (readingDate) entries.push(["readingDate", readingDate]);
    if (target.mark) entries.push(["mark", target.mark]);
  }
  if (options.verse) entries.push(["verse", String(options.verse)]);
  if (options.step) entries.push(["step", options.step]);
  // The passage belongs to Read: written only there, and only as a canonical Torah ref.
  const passage = target.mode === "week" && target.kind !== "haftarah" && options.step === "read" ? weekPassageParam(options.passage ?? null) : null;
  if (passage) entries.push([WEEK_PASSAGE_PARAM, passage]);
  return entries.length ? `/read?${query(entries)}` : "/read";
}

/** Copy only the public passage and the date its owner chose to share. */
export function sharePassagePath(ranges: string, kind: StudyKind, date?: string): string | null {
  const canonical = canonicalReadingRef(ranges, kind);
  return canonical && readAddress({ mode: "ref", ref: canonical.ref, kind: canonical.kind, readingDate: date });
}

/**
 * Coming back from "Sign in to save" (release 1.9 N20). The way back to the reader adds `save=1`, and, for a selection
 * from Choose verses, `choose=<ranges>`, to the reading's own address: the reader then opens choosing with those verses
 * and offers Save at once. Both are read once and left out of the address the page writes back; the verses are checked
 * again against the passage on screen, so anything else is simply not chosen.
 */
export type SaveReturn = Readonly<{ choose: readonly string[] | null; offer: boolean }>;
const CHOSEN = /^[A-Za-z0-9 :;,.-]{1,1000}$/;
export function parseSaveReturn(search: string): SaveReturn {
  let params: URLSearchParams;
  try { params = new URLSearchParams(search); } catch { return { choose: null, offer: false }; }
  const offer = params.getAll("save").length === 1 && params.get("save") === "1", chosen = params.getAll("choose");
  const choose = offer && chosen.length === 1 && CHOSEN.test(chosen[0]) ? chosen[0].split("; ").filter(Boolean) : null;
  return { choose: choose?.length ? choose : null, offer };
}
/** A reading's address with the save offer (and a selection's verses) added, for the way back from sign-in. */
export function saveReturnAddress(address: string, ranges?: readonly string[]): string {
  const mark = address.indexOf("?"), path = mark === -1 ? address : address.slice(0, mark), params = new URLSearchParams(mark === -1 ? "" : address.slice(mark + 1));
  params.delete("save"); params.delete("choose");
  if (ranges?.length) params.set("choose", ranges.join("; "));
  params.set("save", "1");
  const back = `${path}?${params.toString()}`;
  if (path !== "/read" || returnAddress(back)) return back;

  // Long custom passages can otherwise contain the same verses in both ref and choose.
  // Return to the exact selection with its own Save offer, inside the existing sign-in limit.
  const { target, step } = parseReadAddress(address.slice(path.length));
  if (target?.mode !== "ref") return back;
  const ref = ranges?.length ? joinReadingRef(ranges) : target.ref;
  const compact = sharePassagePath(ref, target.kind, target.readingDate);
  if (!compact) return back;
  const compactTab = step ? `${compact}&step=${step}&save=1` : null;
  return returnAddress(compactTab) ?? `${compact}&save=1`;
}
/** The public calendar: no query at all (a closed keyset of none). */
export const publicCalendarPath = () => "/api/public/calendar";
