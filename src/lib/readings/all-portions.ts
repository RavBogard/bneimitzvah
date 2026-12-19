import { NAMED_READINGS, type NamedReading } from "./named-readings";
import type { CalendarRow } from "./calendar";
import { normalizeName } from "./find-reading";

/**
 * "All portions" on the weekly home (Daniel, 2026-12-19): the 54 portions in Torah order, grouped by book, each with the next Shabbat it is
 * read on, alone or as half of a double portion, from the public calendar the Find a reading field already uses. Pure: the calendar is passed in.
 */
export type PortionEntry = Readonly<{ slug: string; name: string;
  /** The next Shabbat on or after today this portion is read, alone or in its double; null when the calendar does not reach it (Vezot Haberakhah is read on a festival). */
  next: string | null;
  /** The double portion it is read in on that date, else null. */
  readAs: string | null }>;
export type PortionBook = Readonly<{ book: string; portions: readonly PortionEntry[] }>;

const parashiyot = NAMED_READINGS.filter(reading => reading.group === "parashah");
/** A double portion is named for its two halves: its slug is theirs joined by a hyphen. */
const doubles: readonly (readonly [NamedReading, readonly string[]])[] = parashiyot.flatMap(reading => {
  for (const first of parashiyot) {
    if (first === reading || !reading.slug.startsWith(`${first.slug}-`)) continue;
    const second = parashiyot.find(row => row !== first && row !== reading && row.slug === reading.slug.slice(first.slug.length + 1));
    if (second) return [[reading, [first.slug, second.slug]] as const];
  }
  return [];
});
const doubleSlugs = new Set(doubles.map(([reading]) => reading.slug));
/** The 54 portions, in Torah order. */
export const SINGLE_PORTIONS: readonly NamedReading[] = Object.freeze(parashiyot.filter(reading => !doubleSlugs.has(reading.slug)));
const bookOf = (reading: NamedReading) => /^([A-Za-z]+)/.exec(reading.passages.find(row => row.kind === "torah")?.ref ?? "")?.[1] ?? "";

export function allPortions(rows: readonly CalendarRow[], today: string): readonly PortionBook[] {
  const ahead = rows.filter(row => row.date >= today && row.name !== null);
  const books: { book: string; portions: PortionEntry[] }[] = [];
  for (const reading of SINGLE_PORTIONS) {
    const names = new Map<string, string | null>([[normalizeName(reading.name), null], ...doubles.filter(([, halves]) => halves.includes(reading.slug)).map(([pair]) => [normalizeName(pair.name), pair.name] as const)]);
    const found = ahead.find(row => names.has(normalizeName(row.name!)));
    const entry: PortionEntry = Object.freeze({ slug: reading.slug, name: reading.name, next: found?.date ?? null, readAs: found ? names.get(normalizeName(found.name!)) ?? null : null });
    const book = bookOf(reading), last = books.at(-1);
    if (last && last.book === book) last.portions.push(entry); else books.push({ book, portions: [entry] });
  }
  return Object.freeze(books.map(row => Object.freeze({ book: row.book, portions: Object.freeze(row.portions) })));
}
