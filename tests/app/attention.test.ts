import { describe, expect, it } from "vitest";
import { ATTENTION_CATEGORIES, attentionCount } from "../../src/lib/readings/attention";

describe("TorahHeatMap attention counts", () => {
  it("keeps the known Bo leaders by their source kind", () => {
    expect(attentionCount("Exodus 12:2", "all")).toBe(589);
    expect(attentionCount("Exodus 12:15", "Commentary")).toBe(123);
    expect(attentionCount("Exodus 12:20", "Midrash")).toBe(227);
    expect(attentionCount("Exodus 13:13", "Talmud")).toBe(36);
  });
  it("covers Torah books while refusing unknown refs and categories", () => {
    expect(attentionCount("Genesis 1:1", "Rashi")).toBe(4);
    expect(attentionCount("Deuteronomy 34:12", "all")).toBe(214);
    expect(attentionCount("Isaiah 1:1", "all")).toBeNull();
    expect(attentionCount("Genesis 1:1", "Essay")).toBeNull();
    expect(ATTENTION_CATEGORIES).toContain("Chasidut");
  });
});
