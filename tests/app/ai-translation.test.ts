import { describe, expect, it } from "vitest";
import { canTranslateSegment, reusableTranslationLicense } from "../../src/lib/readings/ai-translation";

describe("AI translation eligibility", () => {
  it("allows only small, reusable Hebrew-only segments", () => {
    expect(reusableTranslationLicense("Public Domain")).toBe(true);
    expect(reusableTranslationLicense("CC0")).toBe(true);
    expect(reusableTranslationLicense("CC-BY")).toBe(false);
    expect(canTranslateSegment([{ text: "אָב" }], null, "CC0")).toBe(true);
    expect(canTranslateSegment([{ text: "אָב" }], [{ text: "Father" }], "CC0")).toBe(false);
    expect(canTranslateSegment([{ text: "א".repeat(3001) }], null, "Public Domain")).toBe(false);
  });
});
