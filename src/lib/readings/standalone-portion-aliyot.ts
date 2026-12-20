import type { SectionRow } from "./sections";

/**
 * Aliyot for named portions that the CRC calendar currently exposes only as a
 * combined reading. Source: https://www.hebcal.com/sedrot/matot,
 * https://www.hebcal.com/sedrot/masei, https://www.hebcal.com/sedrot/nitzavim,
 * and https://www.hebcal.com/sedrot/vayeilech (checked 2026-12-20).
 * These have no inferred Shabbat date and never apply to a combined portion.
 */
const STANDALONE: Readonly<Record<string, readonly SectionRow[]>> = Object.freeze({
  matot: Object.freeze([
    { n: "1", ref: "Numbers 30:2-17" }, { n: "2", ref: "Numbers 31:1-12" }, { n: "3", ref: "Numbers 31:13-24" }, { n: "4", ref: "Numbers 31:25-41" },
    { n: "5", ref: "Numbers 31:42-54" }, { n: "6", ref: "Numbers 32:1-19" }, { n: "7", ref: "Numbers 32:20-42" }, { n: "M", ref: "Numbers 32:39-42" },
  ]),
  masei: Object.freeze([
    { n: "1", ref: "Numbers 33:1-10" }, { n: "2", ref: "Numbers 33:11-49" }, { n: "3", ref: "Numbers 33:50-34:15" }, { n: "4", ref: "Numbers 34:16-29" },
    { n: "5", ref: "Numbers 35:1-8" }, { n: "6", ref: "Numbers 35:9-34" }, { n: "7", ref: "Numbers 36:1-13" }, { n: "M", ref: "Numbers 36:11-13" },
  ]),
  nitzavim: Object.freeze([
    { n: "1", ref: "Deuteronomy 29:9-11" }, { n: "2", ref: "Deuteronomy 29:12-14" }, { n: "3", ref: "Deuteronomy 29:15-28" }, { n: "4", ref: "Deuteronomy 30:1-6" },
    { n: "5", ref: "Deuteronomy 30:7-10" }, { n: "6", ref: "Deuteronomy 30:11-14" }, { n: "7", ref: "Deuteronomy 30:15-20" }, { n: "M", ref: "Deuteronomy 30:15-20" },
  ]),
  vayeilech: Object.freeze([
    { n: "1", ref: "Deuteronomy 31:1-3" }, { n: "2", ref: "Deuteronomy 31:4-6" }, { n: "3", ref: "Deuteronomy 31:7-9" }, { n: "4", ref: "Deuteronomy 31:10-13" },
    { n: "5", ref: "Deuteronomy 31:14-19" }, { n: "6", ref: "Deuteronomy 31:20-24" }, { n: "7", ref: "Deuteronomy 31:25-30" }, { n: "M", ref: "Deuteronomy 31:28-30" },
  ]),
});

/** Aliyot only for an exact named standalone portion; combined readings deliberately return null. */
export function standalonePortionAliyot(slug: string): readonly SectionRow[] | null { return Object.hasOwn(STANDALONE, slug) ? STANDALONE[slug]! : null; }
