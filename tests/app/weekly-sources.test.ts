import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { readdirSync, readFileSync } from "node:fs";
import drafts from "../../src/server/guide-admin/weekly-drafts.json";
import { WEEKLY_GUIDE_FILES } from "../../src/server/guide-admin/weekly";
import { WEEKLY_SOURCE_KINDS, weeklyReadingSlug, weeklyStudyCatalog, weeklyStudyDraft, weeklyStudyFullGuide, weeklyStudyGuide } from "../../src/lib/readings/weekly-sources";
import { canonicalReadingRef } from "../../src/lib/readings/reading-ref";
import { handlePublicReadingRequest, type PublicRuntime } from "../../src/server/http/public-reading";
import { parseWeeklyGuide, readWeekPassage, readWeekStars, rememberWeekPassage, rememberWeekStars, WEEK_STARS_KEY, weeklyGuidePath } from "../../src/components/portal/public-reading/week-api";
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

// A fuller guide re-anchored to Vayera, with invented words only: ten sources in verse order, each with a note, one with its own translation.
const fullerVerses = ["Genesis 18:1", "Genesis 18:2", "Genesis 18:14", "Genesis 18:25", "Genesis 19:1", "Genesis 19:26", "Genesis 21:1", "Genesis 21:17", "Genesis 22:1", "Genesis 22:12"];
const fuller = {
  overview: "A synthetic first paragraph.\n\nA synthetic second paragraph.",
  aliyot: Array.from({ length: 7 }, (_, index) => `Synthetic paragraph for aliyah ${index + 1}, a few invented sentences long.`),
  highlights: fullerVerses.map((verse, index) => ({ verse, ref: `Rashi on ${verse}:1`, kind: WEEKLY_SOURCE_KINDS[index % 5], title: `Synthetic title ${index + 1}`, note: `Synthetic note ${index + 1}.`,
    ...index === 3 ? { translation: "Synthetic translation, invented for the test." } : {} })),
};

describe("fuller weekly guides", () => {
  it("accepts notes, a translation and the two new kinds, and keeps strict keys and lengths", () => {
    expect(weeklyStudyFullGuide("vayera", fuller)).toEqual(fuller);
    expect(weeklyStudyGuide(fuller)?.highlights[3].translation).toBeDefined();
    expect(weeklyStudyGuide({ ...fuller, highlights: [{ ...fuller.highlights[0], extra: "x" }] })).toBeNull();
    expect(weeklyStudyGuide({ ...fuller, highlights: [{ ...fuller.highlights[0], note: "" }] })).toBeNull();
    expect(weeklyStudyGuide({ ...fuller, highlights: [{ ...fuller.highlights[0], note: "x".repeat(1_501) }] })).toBeNull();
    expect(weeklyStudyGuide({ ...fuller, highlights: [{ ...fuller.highlights[0], translation: "x".repeat(8_001) }] })).toBeNull();
    expect(weeklyStudyGuide({ ...fuller, highlights: [{ ...fuller.highlights[0], note: "a\nb" }] })).toBeNull();
    expect(weeklyStudyGuide({ ...fuller, aliyot: [...fuller.aliyot.slice(0, 6), "a\nb"] })).toBeNull();
  });

  it("requires ten to fifteen sources, each with a note, in verse order and inside the portion", () => {
    expect(weeklyStudyFullGuide("vayera", { ...fuller, highlights: fuller.highlights.slice(0, 9) })).toBeNull();
    expect(weeklyStudyFullGuide("vayera", { ...fuller, highlights: [...fuller.highlights, ...fuller.highlights.slice(-6).map(row => ({ ...row, verse: "Genesis 22:12", ref: "Rashi on Genesis 22:12:1" }))] })).toBeNull();
    expect(weeklyStudyFullGuide("vayera", { ...fuller, highlights: [...fuller.highlights].reverse() })).toBeNull();
    const { note: _note, ...bare } = fuller.highlights[0];
    expect(weeklyStudyFullGuide("vayera", { ...fuller, highlights: [bare, ...fuller.highlights.slice(1)] })).toBeNull();
    expect(weeklyStudyFullGuide("noach", fuller)).toBeNull();
  });

  it("replaces a portion's thin draft in the catalog, and a malformed fuller file invalidates the catalog", () => {
    const catalog = weeklyStudyCatalog(drafts, { vayera: fuller });
    expect(catalog?.vayera).toEqual(fuller);
    expect(catalog?.noach).toEqual(weeklyStudyCatalog(drafts)?.noach);
    expect(weeklyStudyCatalog(drafts, { vayera: { ...fuller, aliyot: [] } })).toBeNull();
    expect(weeklyStudyCatalog(drafts, { "vezot-haberakhah": fuller })).toBeNull();
  });

  it("every file in guide-admin/weekly is listed and valid: seven aliyot and ten to fifteen single in-portion verses in order", () => {
    const directory = new URL("../../src/server/guide-admin/weekly/", import.meta.url);
    const files = readdirSync(directory).filter(name => name.endsWith(".json")).map(name => name.slice(0, -5)).sort();
    expect(files.length).toBeGreaterThan(0);
    expect(Object.keys(WEEKLY_GUIDE_FILES).sort()).toEqual(files);
    for (const slug of files) {
      const raw = readFileSync(new URL(`${slug}.json`, directory), "utf8");
      const guide = weeklyStudyFullGuide(slug, JSON.parse(raw));
      expect(guide, slug).not.toBeNull();
      expect(guide!.aliyot, slug).toHaveLength(7);
      expect(guide!.highlights.length, slug).toBeGreaterThanOrEqual(10);
      expect(guide!.highlights.length, slug).toBeLessThanOrEqual(15);
      for (const highlight of guide!.highlights) expect(canonicalReadingRef(highlight.verse, "torah")?.verses, `${slug} ${highlight.ref}`).toHaveLength(1);
    }
    expect(weeklyStudyCatalog(drafts, WEEKLY_GUIDE_FILES)).not.toBeNull();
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

describe("the week's stars on this device", () => {
  const withStorage = (run: (store: Map<string, string>) => void) => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); } } });
    try { run(store); } finally { vi.unstubAllGlobals(); }
  };
  const star = { ref: "Genesis Rabbah 48:9", verse: "Genesis 18:1" };

  it("keeps each Shabbat's stars for its portion, drops a week emptied of stars and keeps only the passage memory's weeks", () => withStorage(store => {
    rememberWeekStars("2026-10-31", "vayera", [star]);
    expect(readWeekStars("2026-10-31", "vayera")).toEqual([star]);
    expect(readWeekStars("2026-10-31", "noach")).toEqual([]);
    rememberWeekStars("2026-10-31", "vayera", []);
    expect(JSON.parse(store.get(WEEK_STARS_KEY)!)).toEqual({});
    for (let day = 1; day <= 8; day++) { rememberWeekStars(`2026-11-0${day}`, "vayera", [star]); rememberWeekPassage(`2026-11-0${day}`, "Genesis 18:1-5"); }
    expect(Object.keys(JSON.parse(store.get(WEEK_STARS_KEY)!))).toEqual(Object.keys(JSON.parse(store.get("crc-torah:week-passage/v1")!)));
    expect(readWeekStars("2026-11-01", "vayera")).toEqual([]);
    expect(readWeekPassage("2026-11-08")).toBe("Genesis 18:1-5");
  }));

  it("ignores corrupt or oversized data", () => withStorage(store => {
    for (const raw of ["not json", "[]", JSON.stringify({ "2026-10-31": { reading: "vayera", stars: [{ ...star, extra: 1 }] } }),
      JSON.stringify({ "2026-10-31": { reading: "vayera", stars: Array.from({ length: 25 }, (_, n) => ({ ref: `Rashi ${n}`, verse: "Genesis 18:1" })) } }),
      JSON.stringify({ "2026-10-31": { reading: "vayera", stars: [{ ref: "x".repeat(241), verse: "Genesis 18:1" }] } }),
      JSON.stringify({ "2026-10-31": { reading: "vayera", stars: [{ ref: "Rashi\u0000", verse: "Genesis 18:1" }] } }),
      JSON.stringify({ "not-a-date": { reading: "vayera", stars: [star] } })]) {
      store.set(WEEK_STARS_KEY, raw);
      expect(readWeekStars("2026-10-31", "vayera"), raw).toEqual([]);
    }
    // A corrupt week is dropped on the next write; the others stay.
    store.set(WEEK_STARS_KEY, JSON.stringify({ "2026-10-24": { reading: "lech-lecha", stars: [star] }, "2026-10-17": "junk" }));
    rememberWeekStars("2026-10-31", "vayera", [star]);
    expect(Object.keys(JSON.parse(store.get(WEEK_STARS_KEY)!)).sort()).toEqual(["2026-10-24", "2026-10-31"]);
  }));
});

// The home's one line under the portion's name (2026-12-20): every weekly guide file has a plain hook of at most 30 words, and every portion has its Hebrew name.
it("every weekly guide carries a plain hook of at most 30 words, and every portion has a pointed Hebrew name", async () => {
  const { PARASHAH_HEBREW } = await import("../../src/lib/readings/parashah-hebrew");
  const dir = new URL("../../src/server/guide-admin/weekly/", import.meta.url);
  const files = readdirSync(dir).filter(name => name.endsWith(".json"));
  expect(files).toHaveLength(60);
  for (const name of files) {
    const guide = JSON.parse(readFileSync(new URL(name, dir), "utf8"));
    expect(typeof guide.hook, name).toBe("string");
    expect(guide.hook.trim().split(/\s+/).length, name).toBeLessThanOrEqual(30);
    expect(guide.hook, name).not.toMatch(/[!?]|\bwe\b/i);
    expect(PARASHAH_HEBREW[name.replace(/\.json$/, "")], name).toMatch(/^[\u0590-\u05FF\s]+$/);
  }
});
