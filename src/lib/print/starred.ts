import type { CommentaryComment, CommentaryRun } from "../readings/commentary";
import { parseSourceRef } from "../readings/shelf";
import type { WeeklyStudyHighlight } from "../readings/weekly-sources";
import { isPrintableLicense, translationParagraphs } from "./appendix";
import type { SheetShow } from "./sheet-format";

/**
 * "Print with starred sources" (Daniel, 2026-12-19: a handout of one's own bookmarks; nothing is built, saved or shared in the app). The stars live
 * on the device, so the weekly home names the starred sources' citations in the print address (`star=`, repeated, in portion order); the sheet
 * prints only those that are sources of that Shabbat's weekly guide, at most 24, after the verses. Pure: the page fetches the guide and each text.
 */
export const STAR_PARAM = "star";
export const MAX_PRINTED_STARS = 24;

/** The address's starred citations: well-formed Sefaria citations only, without repeats, at most 24 (anything else is left out). */
export function parseStarParams(params: URLSearchParams): readonly string[] {
  const out: string[] = [];
  for (const raw of params.getAll(STAR_PARAM).slice(0, MAX_PRINTED_STARS * 4)) {
    const ref = parseSourceRef(raw);
    if (ref && !out.includes(ref)) out.push(ref);
    if (out.length === MAX_PRINTED_STARS) break;
  }
  return Object.freeze(out);
}
/** The address entries for the starred citations, the same rules as reading them back. */
export function starEntries(refs: readonly string[]): [string, string][] {
  return parseStarParams(new URLSearchParams(refs.map(ref => [STAR_PARAM, ref]))).map(ref => [STAR_PARAM, ref]);
}

/**
 * Which of the guide's sources print: those the address names, read with a verse of this reading (`verses`, the Shabbat's portion), in the
 * guide's portion order (by verse, then as the guide lists them), one per citation.
 */
export function starredHighlights(highlights: readonly WeeklyStudyHighlight[], refs: readonly string[], verses: readonly string[]): readonly WeeklyStudyHighlight[] {
  const wanted = new Set(refs.slice(0, MAX_PRINTED_STARS)), seen = new Set<string>();
  return Object.freeze(highlights.map((item, at) => ({ item, at, verse: verses.indexOf(item.verse) }))
    .filter(row => row.verse >= 0 && wanted.has(row.item.ref))
    .sort((a, b) => a.verse - b.verse || a.at - b.at)
    .filter(row => !seen.has(row.item.ref) && Boolean(seen.add(row.item.ref)))
    .map(row => row.item));
}

/** A source's text as the public source route answers it: its segments and the editions served for each language. */
export type StarredText = Readonly<{ segments: readonly CommentaryComment[]; editions: readonly Readonly<{ language: "he" | "en"; license: string; credit: string }>[] }>;
/** One printed starred source: what it is, its title and note, its text and the credits for what prints. */
export type StarredPrint = Readonly<{ ref: string; verse: string; kind: string; title: string; note: readonly (readonly CommentaryRun[])[];
  comments: readonly Readonly<{ hebrew: readonly CommentaryRun[] | null; english: readonly CommentaryRun[] | null }>[]; credits: readonly string[] }>;

/**
 * What one starred source prints. Its kind, citation, title and note always print (they are the guide's own words). Sefaria's text prints
 * each language only when its edition's licence passes the sheet's filter (appendix.ts), with that edition's credit; a text that did not
 * load, or whose editions may not print, leaves the source's heading and note. Where the guide carries Claude's own English, that prints
 * under the Hebrew with the guide's translation label as its credit. The languages follow the sheet (a Hebrew-only sheet prints Hebrew alone
 * where there is Hebrew to print).
 */
export function printableStarred(item: WeeklyStudyHighlight, text: StarredText | null, show: SheetShow, translationLabel: string): StarredPrint {
  const printable = (text?.editions ?? []).filter(edition => isPrintableLicense(edition.license));
  const hebrewOk = printable.some(edition => edition.language === "he"), englishOk = !item.translation && printable.some(edition => edition.language === "en");
  const wantHebrew = show !== "english", wantEnglish = show !== "hebrew" && show !== "tikkun";
  const segments = (text?.segments ?? []).map(segment => ({ hebrew: hebrewOk ? segment.hebrew : null, english: englishOk ? segment.english : null })).filter(segment => segment.hebrew || segment.english);
  const anyHebrew = segments.some(segment => segment.hebrew), translation = item.translation ? translationParagraphs(item.translation) : [];
  const anyEnglish = segments.some(segment => segment.english) || translation.length > 0;
  // A language the sheet leaves out still prints when it is all the source has.
  const hebrew = wantHebrew || !anyEnglish, english = wantEnglish || !anyHebrew;
  const comments = [
    ...segments.map(segment => ({ hebrew: hebrew ? segment.hebrew : null, english: english ? segment.english : null })).filter(segment => segment.hebrew || segment.english),
    ...english ? translation.map(runs => ({ hebrew: null, english: runs })) : [],
  ];
  const credits = [
    ...printable.filter(edition => comments.some(comment => edition.language === "he" ? comment.hebrew : comment.english)).map(edition => edition.credit),
    ...english && translation.length ? [translationLabel] : [],
  ];
  return Object.freeze({ ref: item.ref, verse: item.verse, kind: item.kind, title: item.title, note: item.note ? translationParagraphs(item.note) : [],
    comments: Object.freeze(comments), credits: Object.freeze([...new Set(credits)]) });
}
