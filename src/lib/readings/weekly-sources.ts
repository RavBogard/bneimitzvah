import { NAMED_READINGS } from "./named-readings";
import { canonicalReadingRef } from "./reading-ref";
import { parseSourceRef } from "./shelf";

/** The kinds a weekly source can be, in the order the Sources step's filter lists them. */
export const WEEKLY_SOURCE_KINDS = Object.freeze(["Commentary", "Midrash", "Talmud", "Hasidic", "Modern"] as const);
export type WeeklySourceKind = (typeof WEEKLY_SOURCE_KINDS)[number];
/**
 * One chosen source. `note` (the fuller portion files) says in a sentence or two what the text says and why it matters; `translation` is present
 * only where Sefaria has no English: Claude's own English of the segment, shown labeled as not yet reviewed.
 */
export type WeeklyStudyHighlight = Readonly<{ verse: string; ref: string; kind: WeeklySourceKind; title: string; note?: string; translation?: string }>;
/**
 * `hook` (2026-12-20, the home): one plain sentence saying what happens in the portion, shown under the portion's name on the home. The fuller
 * files carry one; the thin drafts and a correction saved before hooks existed have none, and no hook means no line.
 */
export type WeeklyStudyGuide = Readonly<{ hook?: string; overview: string; aliyot: readonly string[]; highlights: readonly WeeklyStudyHighlight[] }>;
/** A hook is one line of plain text of at most this many characters (thirty words of the guide's plain voice fit well within it). */
export const WEEKLY_HOOK_MAX = 300;

const regularReadings = new Set(NAMED_READINGS.filter(reading => reading.group === "parashah" && reading.slug !== "vezot-haberakhah").map(reading => reading.slug));
/** Plain text with no control characters; `paragraphs` also allows the line breaks between paragraphs. */
const text = (value: unknown, maximum: number, paragraphs = false) => typeof value === "string" && value.length > 0 && value.length <= maximum
  && !(paragraphs ? /[\x00-\x09\x0b-\x1f\x7f]/ : /[\x00-\x1f\x7f]/).test(value);
const HIGHLIGHT_KEYS = new Set(["verse", "ref", "kind", "title", "note", "translation"]);
const record = (value: unknown): Record<string, unknown> | null => value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;

/** The catalog is deliberately limited to regular portions; festival readings do not borrow a weekly draft. */
export const weeklyReadingSlug = (value: unknown): value is string => typeof value === "string" && regularReadings.has(value);

/** Reject malformed catalog entries and untrusted HTTP responses before either reaches the Study UI. */
export function weeklyStudyGuide(value: unknown): WeeklyStudyGuide | null {
  const guide = record(value);
  if (!guide || Object.keys(guide).length !== ("hook" in guide ? 4 : 3) || "hook" in guide && !text(guide.hook, WEEKLY_HOOK_MAX) || !text(guide.overview, 20_000, true) || !Array.isArray(guide.aliyot) || guide.aliyot.length !== 7
    || !guide.aliyot.every(line => text(line, 4_000)) || !Array.isArray(guide.highlights) || guide.highlights.length > 24) return null;
  const highlights: WeeklyStudyHighlight[] = [];
  for (const raw of guide.highlights) {
    const highlight = record(raw);
    if (!highlight || Object.keys(highlight).some(key => !HIGHLIGHT_KEYS.has(key)) || !text(highlight.verse, 120) || !text(highlight.ref, 240) || !text(highlight.title, 1_000)
      || !WEEKLY_SOURCE_KINDS.includes(highlight.kind as WeeklySourceKind) || "note" in highlight && !text(highlight.note, 1_500)
      || "translation" in highlight && !text(highlight.translation, 8_000, true)) return null;
    highlights.push(Object.freeze({ verse: highlight.verse as string, ref: highlight.ref as string, kind: highlight.kind as WeeklySourceKind, title: highlight.title as string,
      ...typeof highlight.note === "string" ? { note: highlight.note } : {}, ...typeof highlight.translation === "string" ? { translation: highlight.translation } : {} }));
  }
  return Object.freeze({ ...typeof guide.hook === "string" ? { hook: guide.hook } : {}, overview: guide.overview as string, aliyot: Object.freeze((guide.aliyot as unknown[]).map(line => line as string)), highlights: Object.freeze(highlights) });
}

/** Every verse of a regular portion's Torah reading, in order. */
function portionVerses(slug: string): readonly string[] | null {
  const portion = NAMED_READINGS.find(candidate => candidate.slug === slug)?.passages.find(passage => passage.kind === "torah");
  return (portion && canonicalReadingRef(portion.ref, "torah")?.verses) ?? null;
}

/** A catalog entry additionally has to point at a source and at one Torah verse in its named portion. */
export function weeklyStudyDraft(slug: unknown, value: unknown): WeeklyStudyGuide | null {
  if (!weeklyReadingSlug(slug)) return null;
  const guide = weeklyStudyGuide(value), verses = portionVerses(slug);
  if (!guide || !verses) return null;
  for (const highlight of guide.highlights) {
    const anchor = canonicalReadingRef(highlight.verse, "torah");
    if (parseSourceRef(highlight.ref) !== highlight.ref || !anchor || anchor.verses.length !== 1 || !verses.includes(anchor.verses[0])) return null;
  }
  return guide;
}

/**
 * A fuller portion file (`src/server/guide-admin/weekly/<slug>.json`): a draft whose every source carries its note, ten to fifteen sources,
 * in the order of the verses they are read with.
 */
export function weeklyStudyFullGuide(slug: unknown, value: unknown): WeeklyStudyGuide | null {
  const guide = weeklyStudyDraft(slug, value);
  if (!guide || guide.highlights.length < 10 || guide.highlights.length > 15 || guide.highlights.some(highlight => !highlight.note)) return null;
  const verses = portionVerses(slug as string) ?? [], positions = guide.highlights.map(highlight => verses.indexOf(canonicalReadingRef(highlight.verse, "torah")!.verses[0]));
  return positions.every((position, index) => index === 0 || position >= positions[index - 1]) ? guide : null;
}

/**
 * The pre-authored catalog is complete only when it covers every regular weekly portion except Simchat Torah's Vezot Haberakhah. A fuller file
 * for a portion (`fuller`, by slug) replaces that portion's entry; any malformed fuller file makes the whole catalog invalid.
 */
export function weeklyStudyCatalog(value: unknown, fuller: Readonly<Record<string, unknown>> = {}): Readonly<Record<string, WeeklyStudyGuide>> | null {
  const catalog = record(value);
  if (!catalog) return null;
  const keys = Object.keys(catalog).sort(), expected = [...regularReadings].sort();
  if (keys.length !== expected.length || keys.some((key, index) => key !== expected[index])) return null;
  const result: Record<string, WeeklyStudyGuide> = Object.create(null);
  for (const slug of Object.keys(fuller)) {
    const guide = weeklyStudyFullGuide(slug, fuller[slug]);
    if (!guide) return null;
    result[slug] = guide;
  }
  for (const slug of expected) {
    const guide = weeklyStudyDraft(slug, catalog[slug]);
    if (!guide) return null;
    result[slug] ??= guide;
  }
  return Object.freeze(result);
}
