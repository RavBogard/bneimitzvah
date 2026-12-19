import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WeeklySources } from "../../src/components/portal/public-reading/weekly-sources";
import { NAMED_READINGS } from "../../src/lib/readings/named-readings";
import { WEEKLY_SOURCES, weeklySource } from "../../src/lib/readings/weekly-sources";

describe("weekly sources", () => {
  it("covers every regular parashah, including combined portions, with safe Chabad URLs", () => {
    const parashiyot = NAMED_READINGS.filter(reading => reading.group === "parashah");
    expect(Object.keys(WEEKLY_SOURCES).sort()).toEqual(parashiyot.map(reading => reading.slug).sort());
    for (const source of Object.values(WEEKLY_SOURCES)) for (const href of Object.values(source)) {
      const url = new URL(href);
      expect(url.protocol).toBe("https:");
      expect(url.hostname).toBe("www.chabad.org");
      expect(url.pathname).toMatch(/^\/parshah\/article_cdo\/aid\/\d+\/jewish\//);
    }
  });

  it("renders compact external links without a remote request and stays absent for an invalid slug", () => {
    const markup = renderToStaticMarkup(createElement(WeeklySources, { slug: "bereshit" }));
    expect(markup).toContain("On Chabad.org");
    expect(markup).toContain("In a nutshell");
    expect(markup).toContain("Aliyah summary");
    expect(markup).toContain('target="_blank"');
    expect(markup).toContain('rel="noreferrer"');
    expect(markup).toContain('referrerPolicy="no-referrer"');
    expect(markup).toContain("opens in a new tab");
    expect(renderToStaticMarkup(createElement(WeeklySources, { slug: "not-a-reading" }))).toBe("");
    expect(weeklySource("not-a-reading")).toBeNull();
    expect(weeklySource("constructor")).toBeNull();
    expect(weeklySource("toString")).toBeNull();
    expect(JSON.stringify(WEEKLY_SOURCES)).not.toContain("Texts-Summaries");
  });
});
