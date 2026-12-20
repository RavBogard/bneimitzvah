import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("paper scheme", () => {
  it("resets every printed page to light ink and paper, not only the weekly reader", () => {
    const css = readFileSync("src/app/week-scheme.css", "utf8");
    expect(css).toMatch(/@media print[\s\S]*:root \{/);
    expect(css).toMatch(/color-scheme: light/);
    expect(css).toMatch(/html, body \{ background: #fff !important; color: #13202f; \}/);
    expect(css).not.toContain(":root:has([data-week-home])");
  });
});
