import { expect, test } from "vitest";
import { TANAKH_VERSE_COUNTS } from "../../src/lib/readings/catalog";
import { namedReading } from "../../src/lib/readings/named-readings";
import { expandReadingRanges } from "../../src/lib/readings/ranges";
import { sectionsOf } from "../../src/lib/readings/sections";
import { standalonePortionAliyot } from "../../src/lib/readings/standalone-portion-aliyot";

for (const slug of ["matot", "masei", "nitzavim", "vayeilech"]) test(`${slug} fallback has seven aliyot and a maftir within its named portion`, () => {
  const ref = namedReading(slug)!.passages.find(row => row.kind === "torah")!.ref;
  const verses = expandReadingRanges(ref.split("; "), "torah", TANAKH_VERSE_COUNTS), rows = standalonePortionAliyot(slug)!;
  const sections = sectionsOf(rows, verses);
  expect(sections.map(section => section.n)).toEqual(["1", "2", "3", "4", "5", "6", "7", "M"]);
  expect(sections[0]).toMatchObject({ start: 0 });
  expect(sections.find(section => section.n === "7")!.end).toBe(verses.length);
  expect(sections.find(section => section.n === "M")!.end).toBe(verses.length);
});

test("does not lend standalone divisions to combined portions", () => {
  expect(standalonePortionAliyot("matot-masei")).toBeNull();
  expect(standalonePortionAliyot("nitzavim-vayeilech")).toBeNull();
});
