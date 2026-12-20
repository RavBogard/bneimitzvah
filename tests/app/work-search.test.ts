import { describe, expect, it } from "vitest";
import { matchesWork } from "../../src/lib/readings/work-search";

describe("work-name search", () => {
  it("matches English aliases and Hebrew marks without treating punctuation as syntax", () => {
    expect(matchesWork("Rashi", "רש״י", "רשי")).toBe(true);
    expect(matchesWork("Rashi", "רש״י", "רש״י")).toBe(true);
    expect(matchesWork("Ramban", "רמב״ן", "רמב'ן")).toBe(true);
    expect(matchesWork("Ibn Ezra", "אבן עזרא", "אבע")).toBe(true);
    expect(matchesWork("Rashi", "רש״י", "Rashi.*")).toBe(false);
    expect(matchesWork("toString", null, "to")).toBe(true);
  });
});
