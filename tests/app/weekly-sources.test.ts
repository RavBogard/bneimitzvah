import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import drafts from "../../src/server/guide-admin/weekly-drafts.json";
import { weeklyReadingSlug, weeklyStudyCatalog, weeklyStudyDraft, weeklyStudyGuide } from "../../src/lib/readings/weekly-sources";
import { handlePublicReadingRequest, type PublicRuntime } from "../../src/server/http/public-reading";
import { parseWeeklyGuide, weeklyGuidePath } from "../../src/components/portal/public-reading/week-api";
import { unavailableExtras } from "../helpers/translations";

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

describe("the public weekly guide route", () => {
  const runtime = { resolveTenant: async () => undefined, reading: (async () => { throw new Error("unused"); }) as unknown as PublicRuntime["reading"],
    commentary: (async () => { throw new Error("unused"); }) as unknown as PublicRuntime["commentary"], ...unavailableExtras } as PublicRuntime;
  const ask = (path: string, init?: RequestInit) => handlePublicReadingRequest(new Request(`https://beitmitzvah.centralreform.org${path}`, init), action => action(runtime));

  it("answers a regular portion to every caller with the guide and the rabbi's name, cacheable at the edge", async () => {
    const response = await ask(weeklyGuidePath("vayera"));
    expect(response.status).toBe(200);
    expect(response.headers.get("vercel-cdn-cache-control")).toMatch(/s-maxage=\d+/);
    const body = await response.json();
    expect(parseWeeklyGuide(body, "vayera").guide.aliyot).toHaveLength(7);
    expect(body).toMatchObject({ reading: "vayera", rabbiName: "Rabbi Synthetic" });
    expect(body.guide.aliyot).toHaveLength(7);
  });

  it("is a cacheable not-found for anything that is not a regular weekly portion, and refuses other keys and methods", async () => {
    for (const slug of ["purim", "vezot-haberakhah", "constructor", "no-such-portion"]) {
      const response = await ask(weeklyGuidePath(slug));
      expect(response.status, slug).toBe(404);
      expect(response.headers.get("vercel-cdn-cache-control"), slug).toMatch(/s-maxage=\d+/);
    }
    expect((await ask("/api/public/weekly-guide?reading=vayera&reading=noach")).status).toBe(400);
    expect((await ask("/api/public/weekly-guide?reading=vayera&extra=1")).status).toBe(400);
    expect((await ask("/api/public/weekly-guide")).status).toBe(400);
    expect((await ask(weeklyGuidePath("vayera"), { method: "POST" })).status).toBe(405);
  });
});
