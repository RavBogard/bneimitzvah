import { expect, test } from "vitest";
import { parseReadAddress, readAddress } from "../../src/components/portal/public-reading/urls";
import { homeStepOf } from "../../src/components/portal/public-reading/week-home";
import { parsePrintAddress, printAddress, PRINT_PATH } from "../../src/lib/print/print-address";
import { DEFAULT_FORMAT } from "../../src/lib/print/sheet-format";
import { MAX_PRINTED_STARS, parseStarParams, printableStarred, starredHighlights, starEntries } from "../../src/lib/print/starred";
import { allPortions, SINGLE_PORTIONS } from "../../src/lib/readings/all-portions";
import type { WeeklyStudyHighlight } from "../../src/lib/readings/weekly-sources";

// The weekly home's links (2026-12-19): the passage in the address, the starred sources in the print address and All portions. Synthetic values only:
// verse references, invented citations and invented text runs; no licensed text.
const week = { mode: "week", date: "2026-10-31", kind: null } as const;

test("a passage link: one canonical Torah ref, written only on Reading, read back in canonical form, anything else ignored", () => {
  const address = readAddress(week, { study: true, step: "reading", passage: "Genesis 18:30-19:3" });
  expect(address).toBe("/read?date=2026-10-31&lens=study&step=reading&passage=Genesis+18%3A30-19%3A3");
  expect(parseReadAddress(address.slice(5))).toMatchObject({ target: week, study: true, step: "reading", passage: "Genesis 18:30-19:3" });
  // Not on another step, not for a haftarah, and not when it is not a passage.
  expect(readAddress(week, { study: true, step: "sources", passage: "Genesis 18:30-19:3" })).not.toContain("passage=");
  expect(readAddress({ ...week, kind: "haftarah" }, { study: true, step: "reading", passage: "Genesis 18:30-19:3" })).not.toContain("passage=");
  expect(readAddress(week, { study: true, step: "reading", passage: "Genesis 99:1" })).not.toContain("passage=");
  for (const bad of ["Genesis 99:1", "Isaiah 54:1-5", "", "x".repeat(400), "Genesis 18:1-5&passage=Genesis 18:6"])
    expect(parseReadAddress(`?date=2026-10-31&passage=${encodeURIComponent(bad)}`).passage, bad).toBeUndefined();
  expect(parseReadAddress("?date=2026-10-31&passage=Genesis+18:1-5&passage=Genesis+18:6").passage).toBeUndefined();
  expect(parseReadAddress("?date=2026-10-31&kind=haftarah&passage=Genesis+18:1-5").passage).toBeUndefined();
  // A link opens Reading; the step it names wins.
  expect(homeStepOf({ verse: null, passage: "Genesis 18:1-5" })).toBe("reading");
  expect(homeStepOf({ verse: null, passage: "Genesis 18:1-5", step: "sources" })).toBe("sources");
  expect(homeStepOf({ verse: null })).toBe("overview");
});

test("print with starred sources: the default address is unchanged; stars ride only on a dated Torah passage, deduplicated, well formed and capped", () => {
  const passage = { mode: "ref", ref: "Genesis 18:30-19:3", kind: "torah", readingDate: "2026-10-31" } as const;
  const plain = printAddress(passage);
  expect(plain).toBe(`${PRINT_PATH}?ref=Genesis+18%3A30-19%3A3&kind=torah&readingDate=2026-10-31`);
  expect(printAddress(passage, DEFAULT_FORMAT, { stars: [] })).toBe(plain);
  expect(parsePrintAddress(plain.slice(PRINT_PATH.length)).stars).toEqual([]);
  const starred = printAddress(passage, DEFAULT_FORMAT, { stars: ["Genesis Rabbah 48:9", "Sanhedrin 89b", "Genesis Rabbah 48:9"] });
  expect(starred.startsWith(plain)).toBe(true);
  expect(parsePrintAddress(starred.slice(PRINT_PATH.length))).toMatchObject({ target: passage, stars: ["Genesis Rabbah 48:9", "Sanhedrin 89b"] });
  // No stars without the date, on a haftarah, or on a Shabbat's whole reading.
  expect(printAddress({ ...passage, readingDate: undefined }, DEFAULT_FORMAT, { stars: ["Sanhedrin 89b"] })).not.toContain("star=");
  expect(parsePrintAddress("?ref=Isaiah+54%3A1-5&kind=haftarah&readingDate=2026-10-31&star=Sanhedrin+89b").stars).toEqual([]);
  expect(parsePrintAddress("?date=2026-10-31&star=Sanhedrin+89b").stars).toEqual([]);
  // Malformed citations are dropped; no more than the cap.
  expect(parseStarParams(new URLSearchParams([["star", "<script>"], ["star", "https://example.test/x 1"], ["star", " Sanhedrin 89b"], ["star", "Sanhedrin 89b"]]))).toEqual(["Sanhedrin 89b"]);
  const many = Array.from({ length: 40 }, (_, i) => `Synthetic Work ${i + 1}:1`);
  expect(parseStarParams(new URLSearchParams(many.map(ref => ["star", ref])))).toHaveLength(MAX_PRINTED_STARS);
  expect(starEntries(many)).toHaveLength(MAX_PRINTED_STARS);
});

const item = (verse: string, ref: string, extra: Partial<WeeklyStudyHighlight> = {}): WeeklyStudyHighlight => ({ verse, ref, kind: "Midrash", title: `Title ${ref}`, note: "A **synthetic** note.", ...extra });
test("only the guide's own sources for this reading print, in portion order, one per citation", () => {
  const guide = [item("Genesis 22:1", "Synthetic C 1:1"), item("Genesis 18:1", "Synthetic A 1:1"), item("Genesis 18:1", "Synthetic B 1:1"), item("Exodus 1:1", "Synthetic D 1:1"), item("Genesis 19:1", "Synthetic A 1:1")];
  const verses = ["Genesis 18:1", "Genesis 19:1", "Genesis 22:1"];
  expect(starredHighlights(guide, ["Synthetic C 1:1", "Synthetic A 1:1", "Synthetic D 1:1", "Not In The Guide 1:1"], verses).map(row => [row.verse, row.ref]))
    .toEqual([["Genesis 18:1", "Synthetic A 1:1"], ["Genesis 22:1", "Synthetic C 1:1"]]);
});

test("a starred source prints only licensed editions with their credits, and Claude's own English with the translation label", () => {
  const he = { language: "he" as const, license: "Public Domain", credit: "Synthetic Hebrew (Public Domain)" }, en = { language: "en" as const, license: "", credit: "Synthetic English (no licence)" };
  const text = { segments: [{ hebrew: [{ text: "אָב גַּד" }], english: [{ text: "Synthetic English." }] }], editions: [he, en] };
  const plain = printableStarred(item("Genesis 18:1", "Synthetic A 1:1"), text, "both", "Synthetic label");
  expect(plain.comments).toEqual([{ hebrew: [{ text: "אָב גַּד" }], english: null }]);
  expect(plain.credits).toEqual([he.credit]);
  expect(plain.note).toEqual([[{ text: "A " }, { text: "synthetic", bold: true }, { text: " note." }]]);
  const translated = printableStarred(item("Genesis 18:1", "Synthetic A 1:1", { translation: "A synthetic translation." }), text, "both", "Synthetic label");
  expect(translated.comments).toEqual([{ hebrew: [{ text: "אָב גַּד" }], english: null }, { hebrew: null, english: [{ text: "A synthetic translation." }] }]);
  expect(translated.credits).toEqual([he.credit, "Synthetic label"]);
  // A Hebrew-only sheet leaves the translation out; a text that did not load leaves the heading and note.
  expect(printableStarred(item("Genesis 18:1", "Synthetic A 1:1", { translation: "A synthetic translation." }), text, "hebrew", "Synthetic label").credits).toEqual([he.credit]);
  const missing = printableStarred(item("Genesis 18:1", "Synthetic A 1:1"), null, "both", "Synthetic label");
  expect(missing).toMatchObject({ comments: [], credits: [], title: "Title Synthetic A 1:1" });
});

test("All portions: the 54 portions in five books, each with the next Shabbat it is read, alone or in its double", () => {
  expect(SINGLE_PORTIONS).toHaveLength(54);
  const rows = [
    { date: "2026-10-24", name: "Noach", kind: "regular" as const }, { date: "2026-10-31", name: "Lech-Lecha", kind: "regular" as const },
    { date: "2027-03-06", name: "Vayakhel-Pekudei", kind: "regular" as const }, { date: "2027-10-23", name: "Noach", kind: "regular" as const },
  ];
  const books = allPortions(rows, "2026-10-25");
  expect(books.map(row => row.book)).toEqual(["Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy"]);
  expect(books.flatMap(row => row.portions)).toHaveLength(54);
  const find = (slug: string) => books.flatMap(row => row.portions).find(row => row.slug === slug)!;
  expect(find("noach")).toMatchObject({ next: "2027-10-23", readAs: null });
  expect(find("lech-lecha")).toMatchObject({ next: "2026-10-31", readAs: null });
  expect(find("pekudei")).toMatchObject({ next: "2027-03-06", readAs: "Vayakhel-Pekudei" });
  expect(find("vezot-haberakhah")).toMatchObject({ next: null });
});
