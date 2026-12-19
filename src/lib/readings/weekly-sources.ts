import { NAMED_READINGS } from "./named-readings";
import { canonicalReadingRef } from "./reading-ref";
import { parseSourceRef } from "./shelf";

export type WeeklyStudyHighlight = Readonly<{ verse: string; ref: string; kind: "Commentary" | "Midrash" | "Talmud"; title: string }>;
export type WeeklyStudyGuide = Readonly<{ overview: string; aliyot: readonly string[]; highlights: readonly WeeklyStudyHighlight[] }>;

const regularReadings = new Set(NAMED_READINGS.filter(reading => reading.group === "parashah" && reading.slug !== "vezot-haberakhah").map(reading => reading.slug));
const text = (value: unknown, maximum: number) => typeof value === "string" && value.length > 0 && value.length <= maximum && !/[\x00-\x1f\x7f]/.test(value);
const record = (value: unknown): Record<string, unknown> | null => value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;

/** The catalog is deliberately limited to regular portions; festival readings do not borrow a weekly draft. */
export const weeklyReadingSlug = (value: unknown): value is string => typeof value === "string" && regularReadings.has(value);

/** Reject malformed catalog entries and untrusted HTTP responses before either reaches the Study UI. */
export function weeklyStudyGuide(value: unknown): WeeklyStudyGuide | null {
  const guide = record(value);
  if (!guide || Object.keys(guide).length !== 3 || !text(guide.overview, 20_000) || !Array.isArray(guide.aliyot) || guide.aliyot.length !== 7
    || !guide.aliyot.every(line => text(line, 4_000)) || !Array.isArray(guide.highlights) || guide.highlights.length > 24) return null;
  const highlights: WeeklyStudyHighlight[] = [];
  for (const raw of guide.highlights) {
    const highlight = record(raw);
    if (!highlight || Object.keys(highlight).length !== 4 || !text(highlight.verse, 120) || !text(highlight.ref, 240) || !text(highlight.title, 1_000)
      || (highlight.kind !== "Commentary" && highlight.kind !== "Midrash" && highlight.kind !== "Talmud")) return null;
    highlights.push(Object.freeze({ verse: highlight.verse as string, ref: highlight.ref as string, kind: highlight.kind, title: highlight.title as string }));
  }
  return Object.freeze({ overview: guide.overview as string, aliyot: Object.freeze((guide.aliyot as unknown[]).map(line => line as string)), highlights: Object.freeze(highlights) });
}

/** A catalog entry additionally has to point at a source and at one Torah verse in its named portion. */
export function weeklyStudyDraft(slug: unknown, value: unknown): WeeklyStudyGuide | null {
  if (!weeklyReadingSlug(slug)) return null;
  const guide = weeklyStudyGuide(value), reading = NAMED_READINGS.find(candidate => candidate.slug === slug);
  const portion = reading?.passages.find(passage => passage.kind === "torah");
  const verses = portion && canonicalReadingRef(portion.ref, "torah")?.verses;
  if (!guide || !verses) return null;
  for (const highlight of guide.highlights) {
    const anchor = canonicalReadingRef(highlight.verse, "torah");
    if (parseSourceRef(highlight.ref) !== highlight.ref || !anchor || anchor.verses.length !== 1 || !verses.includes(anchor.verses[0])) return null;
  }
  return guide;
}

/** The pre-authored catalog is complete only when it covers every regular weekly portion except Simchat Torah's Vezot Haberakhah. */
export function weeklyStudyCatalog(value: unknown): Readonly<Record<string, WeeklyStudyGuide>> | null {
  const catalog = record(value);
  if (!catalog) return null;
  const keys = Object.keys(catalog).sort(), expected = [...regularReadings].sort();
  if (keys.length !== expected.length || keys.some((key, index) => key !== expected[index])) return null;
  const result: Record<string, WeeklyStudyGuide> = Object.create(null);
  for (const slug of expected) {
    const guide = weeklyStudyDraft(slug, catalog[slug]);
    if (!guide) return null;
    result[slug] = guide;
  }
  return Object.freeze(result);
}
