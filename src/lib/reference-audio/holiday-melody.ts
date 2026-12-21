import { parseRange } from "../readings/leyning.mjs";

/**
 * Cantor Shermet's holiday melodies (Daniel 2026-12-21: a student assigned a High Holiday, festival or Megillah reading hears the
 * matching holiday recording in the reader). Only the melodies her library actually has are named; there is no festival or fast melody
 * in it, so none is offered. The verse-level mapping is generated metadata (scripts/shermet-holiday-melodies.mjs); this module only
 * decides which melody a verse of a reading calls for, and that is decided by the reading's occasion, never by the verses alone:
 * Genesis 22 on Rosh Hashanah is the High Holiday melody, Genesis 22 in Vayera is the ordinary one.
 */
export const HOLIDAY_MELODIES = Object.freeze(["high-holiday", "megillah-esther", "megillah-ruth", "megillah-song", "eicha"] as const);
export type HolidayMelody = (typeof HOLIDAY_MELODIES)[number];
export const isHolidayMelody = (value: unknown): value is HolidayMelody => typeof value === "string" && (HOLIDAY_MELODIES as readonly string[]).includes(value);

/** What the reader says beside the credit when this melody is playing. */
export const HOLIDAY_MELODY_LABEL: Readonly<Record<HolidayMelody, string>> = Object.freeze({
  "high-holiday": "High Holiday melody", "megillah-esther": "Megillah melody", "megillah-ruth": "Megillah melody", "megillah-song": "Megillah melody", eicha: "Eicha melody",
});

/**
 * The occasions whose Torah reading is chanted in the High Holiday melody, as reading slugs: the named-readings catalog's slug, an
 * assignment's reading key and the slug of the calendar's reading name all agree (reading-key.ts).
 */
const HIGH_HOLIDAY_OCCASIONS: ReadonlySet<string> = new Set(["rosh-hashana-i", "rosh-hashana-ii", "yom-kippur", "yom-kippur-mincha"]);
/** A Megillah is always chanted in its own melody, whatever the day; it has no ordinary recording. */
const MEGILLAH_BOOKS: Readonly<Record<string, HolidayMelody>> = Object.freeze({ Esther: "megillah-esther", Ruth: "megillah-ruth", "Song of Songs": "megillah-song", Lamentations: "eicha" });

/** Is this a reading slug whose occasion chooses a holiday melody for its Torah verses? */
export const holidayOccasion = (occasion: unknown): occasion is string => typeof occasion === "string" && HIGH_HOLIDAY_OCCASIONS.has(occasion);

/** A calendar reading's name ("Rosh Hashana II") as the slug the catalog and assignments use, by reading-key.ts's own rule. */
export function occasionSlug(name: unknown): string | null {
  if (typeof name !== "string" || name.length > 160) return null;
  const slug = name.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return slug || null;
}

/** The melody one verse of a reading calls for on its occasion, or null for the ordinary melody. */
export function holidayMelodyFor(occasion: string | null | undefined, ref: string): HolidayMelody | null {
  const range = parseRange(ref);
  if (!range) return null;
  const megillah = MEGILLAH_BOOKS[range.book];
  if (megillah) return megillah;
  return occasion && HIGH_HOLIDAY_OCCASIONS.has(occasion) ? "high-holiday" : null;
}

/** The holiday recordings a copy offers, by melody: what /api/shermet-audio/catalog lists under `holiday`. Empty when recordings are off. */
export type HolidayRecordings = ReadonlyMap<HolidayMelody, ReadonlySet<string>>;
export const NO_HOLIDAY_RECORDINGS: HolidayRecordings = new Map();

/** The catalog's `holiday` list, `[{ melody, ref }]`; anything malformed gives no holiday recordings at all. */
export function parseHolidayRecordings(value: unknown): HolidayRecordings {
  if (!Array.isArray(value) || value.length > 5000) return NO_HOLIDAY_RECORDINGS;
  const out = new Map<HolidayMelody, Set<string>>();
  for (const row of value) {
    if (!row || typeof row !== "object" || Object.keys(row).sort().join() !== "melody,ref") return NO_HOLIDAY_RECORDINGS;
    const { melody, ref } = row as { melody: unknown; ref: unknown };
    if (!isHolidayMelody(melody) || typeof ref !== "string" || ref.length > 100 || !parseRange(ref)) return NO_HOLIDAY_RECORDINGS;
    let refs = out.get(melody);
    if (!refs) out.set(melody, refs = new Set());
    refs.add(ref);
  }
  return out;
}

/** The melody the reader plays first for this verse: the occasion's holiday melody when a recording of it covers the verse, else null. */
export function holidayRecordingFor(occasion: string | null | undefined, ref: string, recordings: HolidayRecordings): HolidayMelody | null {
  const melody = holidayMelodyFor(occasion, ref);
  return melody && recordings.get(melody)?.has(ref) ? melody : null;
}

/** The audio route for one verse in a holiday melody; the ordinary recording's address has no `melody`. */
export const holidayAudioPath = (ref: string, melody: HolidayMelody) => `/api/shermet-audio?${new URLSearchParams({ ref, melody })}`;
