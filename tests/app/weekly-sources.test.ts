import { describe, expect, it } from "vitest";
import drafts from "../../src/server/guide-admin/weekly-drafts.json";
import { weeklyReadingSlug, weeklyStudyCatalog, weeklyStudyDraft, weeklyStudyGuide } from "../../src/lib/readings/weekly-sources";

const draft = {
  overview: "A concise original overview.",
  aliyot: Array.from({ length: 7 }, (_, index) => `Aliyah ${index + 1} in original words.`),
  highlights: [{ verse: "Genesis 18:1", ref: "Genesis Rabbah 48:9", kind: "Midrash", title: "Hospitality begins with attention" }],
};

describe("weekly study drafts", () => {
  it("accepts the closed, renderable draft shape for a regular portion", () => {
    expect(weeklyReadingSlug("vayera")).toBe(true);
    expect(weeklyReadingSlug("vezot-haberakhah")).toBe(false);
    expect(weeklyReadingSlug("constructor")).toBe(false);
    expect(weeklyStudyGuide(draft)).toEqual(draft);
    expect(weeklyStudyDraft("vayera", draft)).toEqual(draft);
  });

  it("covers the 60 regular weekly portions with in-portion anchors and parseable sources", () => {
    const catalog = weeklyStudyCatalog(drafts);
    expect(catalog).not.toBeNull();
    expect(Object.keys(catalog ?? {})).toHaveLength(60);
    expect(catalog).not.toHaveProperty("vezot-haberakhah");
    expect(new Set(Object.values(catalog ?? {}).flatMap(guide => guide.highlights.map(highlight => highlight.kind)))).toEqual(new Set(["Commentary", "Midrash", "Talmud"]));
  });

  it("rejects incomplete, oversized, or unrecognised source material", () => {
    expect(weeklyStudyGuide({ ...draft, aliyot: draft.aliyot.slice(0, 6) })).toBeNull();
    expect(weeklyStudyGuide({ ...draft, highlights: [{ ...draft.highlights[0], kind: "Essay" }] })).toBeNull();
    expect(weeklyStudyGuide({ ...draft, extra: true })).toBeNull();
    expect(weeklyStudyGuide({ ...draft, overview: "\u0000" })).toBeNull();
    expect(weeklyStudyDraft("vayera", { ...draft, highlights: [{ ...draft.highlights[0], verse: "Genesis 1:1" }] })).toBeNull();
    expect(weeklyStudyDraft("vayera", { ...draft, highlights: [{ ...draft.highlights[0], ref: "not a source" }] })).toBeNull();
  });
});
