import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import raw from "../../src/lib/learn/lessons.json";
import { COURSE, lessonById, melodyOfRef, referenceLessonById, TROPE_IDS, validateCourse, type TropeId } from "../../src/lib/learn/course";
import { buildChantLesson, buildChantReturn, CHANT_HELD_OUT_REFS, CHANT_RETURNS, CHANT_TRACKS, chantCourseRefs, chantHref, chantLessonById, chantPlanSteps, chantReturnAvailable,
  chantReturnVerses, chantSessionVerses, chantTrackHref, chantTrackOf, nextChantLesson, type ChantLesson } from "../../src/lib/learn/chant-course";
import { completeLesson, emptyProgress, parseProgress, serializeProgress } from "../../src/lib/learn/progress";
import { SHERMET_PILOT_RECORDINGS } from "../../src/server/shermet-audio/collection-metadata";
import { getPublishedShermetTiming } from "../../src/server/shermet-audio/timing-catalog";
import type { AnalysedVerse, VerseUnit } from "../../src/lib/learn/verse";
import type { FamilyId } from "../../src/lib/trope/chart-catalog";

vi.mock("server-only", () => ({}));
const own = vi.hoisted(() => ({ value: { status: "none" } as unknown }));
vi.mock("../../src/components/learn/own-reading", async importOriginal => ({ ...await importOriginal<typeof import("../../src/components/learn/own-reading")>(), useOwnReading: () => own.value }));
const player = vi.hoisted(() => ({ stop: () => undefined }));
vi.mock("../../src/components/learn/services", async importOriginal => ({ ...await importOriginal<typeof import("../../src/components/learn/services")>(),
  useLearnServices: () => ({ player }), usePlayerState: () => ({ id: null, status: "idle", seconds: 0, part: 0 }) }));
vi.mock("../../src/components/learn/word-card", () => ({ useWordCard: () => null }));
const { CourseHome } = await import("../../src/components/learn/home");
const { ChantSession } = await import("../../src/components/learn/chant-session");

/** An invented verse whose units carry the given marks, one phrase of `family` over the whole range (synthetic: no scripture). */
function verse(ref: string, tropes: readonly (TropeId | null)[], options: { family?: FamilyId; wordReady?: boolean; phrases?: { family: FamilyId; units: [number, number] }[] } = {}): AnalysedVerse {
  const phrases = options.phrases ?? [{ family: options.family ?? "sof-pasuk", units: [0, tropes.length - 1] as [number, number] }];
  const phraseOf = (index: number) => phrases.findIndex(row => row.units[0] <= index && index <= row.units[1]);
  return Object.freeze({ ref, kind: melodyOfRef(ref), book: ref.replace(/ \d+:\d+$/, ""), wordCount: tropes.length, final: false, endsRecording: null, wordReady: options.wordReady ?? true,
    hebrew: {} as AnalysedVerse["hebrew"], passage: null,
    units: Object.freeze(tropes.map((trope, index): VerseUnit => Object.freeze({ index, text: `word-${index}`, words: [index, index] as const, family: phrases[phraseOf(index)].family, phrase: phraseOf(index), trope, accents: [], legarmeh: false }))),
    phrases: Object.freeze(phrases.map((row, index) => Object.freeze({ index, family: row.family, units: Object.freeze(row.units) as readonly [number, number] }))) });
}

describe("the chant path's tracks", () => {
  it("names its tracks, every lesson a known lesson, with the haftarah track covering the haftarah families and its ending", () => {
    // Endings returns once its two held Torah lessons are released; until then its only lesson is the haftarah track's last.
    expect(CHANT_TRACKS.map(track => track.id)).toEqual(["torah", "haftarah", "signs"]);
    for (const track of CHANT_TRACKS) for (const id of track.lessons) { expect(lessonById(id), id).not.toBeNull(); expect(chantLessonById(id)?.id).toBe(id); expect(chantHref(id)).toBe(`/learn/chant?lesson=${id}`); }
    const haftarah = CHANT_TRACKS.find(track => track.id === "haftarah")!.lessons;
    for (const lesson of COURSE.lessons.filter(row => row.melody === "haftarah")) expect(haftarah, lesson.id).toContain(lesson.id);
    expect(haftarah.at(-1)).toBe("haftarah-sof-haftarah");
    expect(chantTrackOf("haftarah-sof-haftarah")).toBe("haftarah");
    expect(chantTrackHref("torah")).toBe("/learn/chant"); expect(chantTrackHref("haftarah")).toBe("/learn/chant?track=haftarah");
  });

  it("makes neither Torah nor haftarah a prerequisite of the other", () => {
    expect(nextChantLesson(emptyProgress(), "haftarah")?.id).toBe("haftarah-sof-pasuk");
    expect(nextChantLesson(emptyProgress(), "torah")?.id).toBe("torah-sof-pasuk");
    const afterHaftarah = completeLesson(emptyProgress(), lessonById("haftarah-sof-pasuk")!, Date.UTC(2026, 11, 21));
    expect(nextChantLesson(afterHaftarah, "haftarah")?.id).toBe("haftarah-etnachta");
    expect(nextChantLesson(afterHaftarah, "torah")?.id).toBe("torah-sof-pasuk");
  });

  it("keeps the rare signs and endings out of the reference course, its pages and its path, while progress records them", () => {
    const own = CHANT_TRACKS.filter(track => track.id === "signs" || track.id === "endings").flatMap(track => track.lessons).filter(id => !referenceLessonById(id));
    expect(own.length).toBeGreaterThanOrEqual(7);
    expect(COURSE.lessons).toHaveLength(24);
    for (const id of own) {
      expect(COURSE.units.some(unit => unit.lessons.includes(id))).toBe(false);
      const done = completeLesson(emptyProgress(), lessonById(id)!, Date.UTC(2026, 11, 21));
      expect(Object.keys(done.cards)).toEqual([]);
      // The same store and the same sync document: the stored text parses back with the lesson kept.
      expect(parseProgress(JSON.parse(serializeProgress(done)!))?.lessons[id]).toBeDefined();
    }
  });
});

describe("a held lesson", () => {
  const HELD = ["torah-sof-aliyah", "torah-sof-sefer"];
  const HELD_ONLY_REFS = ["Genesis 11:32", "Genesis 25:18", "Genesis 50:26"];
  it("waits on a listening check: no address, list, progress entry, plan step or pack knows it", () => {
    expect([...COURSE.heldChantLessons].sort()).toEqual(HELD);
    for (const id of HELD) {
      expect(lessonById(id), id).toBeNull(); expect(chantLessonById(id), id).toBeNull(); expect(chantTrackOf(id), id).toBeNull();
      expect(CHANT_TRACKS.some(track => track.lessons.includes(id)), id).toBe(false);
      expect(chantPlanSteps().some(step => step.lesson === id), id).toBe(false);
      expect(parseProgress({ schema: "learn-progress/v1", lessons: { [id]: { done: "2026-12-20T10:00:00.000Z" } }, cards: {} })?.lessons).toEqual({});
    }
    for (const ref of HELD_ONLY_REFS) expect(chantCourseRefs("torah"), ref).not.toContain(ref);
    own.value = { status: "none" };
    const html = renderToStaticMarkup(createElement(CourseHome));
    for (const id of HELD) expect(html, id).not.toContain(id);
    expect(html).not.toContain('data-chant-track="endings"');
  });
  it("is released by deleting its one held field", () => {
    const released = validateCourse({ ...raw, chantLessons: raw.chantLessons.map(row => { const { held: _held, ...rest } = row as typeof row & { held?: true }; return rest; }) });
    expect(released.heldChantLessons).toEqual([]);
    expect(released.chantLessons.map(lesson => lesson.id)).toEqual(expect.arrayContaining(HELD));
    expect(validateCourse(raw).heldChantLessons).toEqual(COURSE.heldChantLessons);
  });
});

describe("a stored document an older or newer bundle wrote", () => {
  it("opens with more lessons than this bundle knows, up to a fixed ceiling, dropping only the unknown ones", () => {
    const lessons = Object.fromEntries([...COURSE.lessons.map(row => row.id), ...Array.from({ length: 40 }, (_, n) => `later-lesson-${n}`)].map(id => [id, { done: "2026-12-20T10:00:00.000Z" }]));
    expect(Object.keys(parseProgress({ schema: "learn-progress/v1", lessons, cards: {} })!.lessons)).toHaveLength(COURSE.lessons.length);
  });
});

describe("every guided step's verse", () => {
  const recordings = new Map(SHERMET_PILOT_RECORDINGS.map(row => [row.ref, row]));
  it("has Cantor Shermet's recording, and word timing wherever a step cuts by word", async () => {
    for (const step of chantPlanSteps()) {
      expect(recordings.get(step.ref)?.kind, `${step.lesson} ${step.ref}`).toBe(melodyOfRef(step.ref));
      const timing = await getPublishedShermetTiming(step.ref);
      // Genesis 1:1 predates this check: its word timing is PocketTorah's, chosen at run time when Shermet has none.
      if (step.wholeVerse || step.ref === "Genesis 1:1") continue;
      expect(timing, `${step.lesson} ${step.ref} timing`).not.toBeNull();
      // Units never outnumber the timeline's reading words, so a range inside the timing is the most a step can ask for.
      expect(step.words[1], `${step.lesson} ${step.ref} range`).toBeLessThan(timing!.wordCount);
    }
  });
  it("of a whole-verse step has a recording and no word timing today, so the screen says so instead of cutting", async () => {
    const whole = chantPlanSteps().filter(step => step.wholeVerse);
    expect(whole.map(step => step.ref)).toEqual(["Numbers 35:5", "Numbers 35:5"]);
    expect(await getPublishedShermetTiming("Numbers 35:5")).toBeNull();
  });
  it("teaches, between the tracks, every sign the engine parses", () => {
    const taught = new Set<TropeId>([...chantPlanSteps().flatMap(step => step.tropes ?? []),
      ...CHANT_TRACKS.flatMap(track => track.lessons).flatMap(id => lessonById(id)!.examples.flatMap(example => example.tropes ?? []))]);
    expect(TROPE_IDS.filter(id => !taught.has(id))).toEqual([]);
  });
  it("travels in the offline course pack of its own melody, held-out verses included", () => {
    for (const step of chantPlanSteps()) expect(chantCourseRefs(melodyOfRef(step.ref)), step.ref).toContain(step.ref);
  });
});

describe("the held-out return verses", () => {
  it("stay out of every lesson session until their return", () => {
    expect(CHANT_HELD_OUT_REFS).toEqual(expect.arrayContaining(["Numbers 33:5", "Hosea 2:3"]));
    for (const track of CHANT_TRACKS) for (const id of track.lessons) {
      const lesson = lessonById(id)!, loaded = [...chantSessionVerses(lesson).map(row => row.ref), ...lesson.examples.map(example => example.ref)];
      for (const ref of CHANT_HELD_OUT_REFS) expect(loaded, `${id} ${ref}`).not.toContain(ref);
    }
  });
  it("open the haftarah return three local days after the haftarah ending, independently of the Torah one", () => {
    const finished = completeLesson(emptyProgress(), lessonById("haftarah-sof-pasuk")!, Date.UTC(2026, 11, 19));
    expect(chantReturnAvailable(finished, Date.UTC(2026, 11, 21), "return-haftarah")).toBe(false);
    expect(chantReturnAvailable(finished, Date.UTC(2026, 11, 22), "return-haftarah")).toBe(true);
    expect(chantReturnAvailable(finished, Date.UTC(2026, 11, 22), "return")).toBe(false);
    const verses = new Map(chantReturnVerses("return-haftarah").map(row => [`${row.kind}:${row.ref}`, verse(row.ref, ["mercha", "tipcha", "etnachta", "tipcha", "silluq"],
      { phrases: [{ family: "etnachta", units: [0, 2] }, { family: "sof-pasuk", units: [3, 4] }] })]));
    expect(buildChantReturn(verses, "return-haftarah")?.steps.map(step => step.verse.ref)).toEqual(["Hosea 2:3", "Isaiah 40:1"]);
    expect(CHANT_RETURNS).toEqual(["return", "return-haftarah"]);
  });
});

describe("a step without word timing", () => {
  const lesson = lessonById("torah-karnei-farah")!;
  const tropes: (TropeId | null)[] = ["gershayim", "munach", "revia", "munach", "yerach-ben-yomo", "karnei-farah", "telisha-ketana", "silluq"];
  const phrases: { family: FamilyId; units: [number, number] }[] = [{ family: "azla", units: [0, 0] }, { family: "revia", units: [1, 2] }, { family: "pazer", units: [3, 5] }, { family: "telisha-ketana", units: [6, 6] }, { family: "sof-pasuk", units: [7, 7] }];
  it("plays the whole recording for a rare sign, and refuses a lesson that needs word timing", () => {
    const session = buildChantLesson(lesson, new Map([["torah:Numbers 35:5", verse("Numbers 35:5", tropes, { phrases, wordReady: false })]]));
    expect(session?.steps.map(step => [step.audio, step.words])).toEqual([["verse", [3, 5]], ["verse", [3, 5]]]);
    const timed = buildChantLesson(lesson, new Map([["torah:Numbers 35:5", verse("Numbers 35:5", tropes, { phrases, wordReady: true })]]));
    expect(timed?.steps.every(step => step.audio === "words")).toBe(true);
    const shalshelet = lessonById("torah-shalshelet")!, untimed = new Map(["Genesis 24:12", "Genesis 19:16"].map(ref => [`torah:${ref}`, verse(ref, ["shalshelet", "kadma", "geresh", "silluq"],
      { wordReady: false, phrases: [{ family: "segol", units: [0, 0] }, { family: "azla", units: [1, 2] }, { family: "sof-pasuk", units: [3, 3] }] })]));
    expect(buildChantLesson(shalshelet, untimed)).toBeNull();
  });
  it("shows the whole verse with its recording and the plain note, and no word-by-word tools", () => {
    const session = buildChantLesson(lesson, new Map([["torah:Numbers 35:5", verse("Numbers 35:5", tropes, { phrases, wordReady: false })]])) as ChantLesson;
    const html = renderToStaticMarkup(createElement(ChantSession, { session, onFinish: () => undefined }));
    expect(html).toContain('data-testid="chant-whole-verse"'); expect(html).toContain("/api/shermet-audio?ref=Numbers+35%3A5");
    expect(html).toContain('data-testid="chant-no-timing"'); expect(html).not.toContain('data-testid="chant-repair"');
    expect(html.match(/data-unit=/g)?.length).toBe(tropes.length);
  });
});

describe("Learn's front page", () => {
  const render = (value: unknown) => { own.value = value; return renderToStaticMarkup(createElement(CourseHome)); };
  const reading = (kind: "torah" | "haftarah", verses: string[]) => ({ id: "22222222-2222-4222-8222-222222222222", kind, verses, ranges: verses, needsReview: false });
  it("links each chant track from the chant card, and lists every track's lessons behind its labeled button", () => {
    const html = render({ status: "none" });
    for (const track of CHANT_TRACKS) expect(html).toContain(`href="${chantTrackHref(track.id).replace(/&/g, "&amp;")}" data-chant-track="${track.id}"`);
    const lessons = html.slice(html.indexOf('data-more="lessons"'), html.indexOf('data-card="prepare"'));
    for (const id of CHANT_TRACKS.flatMap(track => track.lessons)) expect(lessons, id).toContain(`href="/learn/chant?lesson=${id}"`);
  });
  it("starts a haftarah student on the haftarah track and everyone else on the Torah track", () => {
    expect(render({ status: "none" })).toContain('data-chant-next="torah-sof-pasuk"');
    expect(render({ status: "ready", torah: null, haftarah: reading("haftarah", ["Isaiah 40:1"]) })).toContain('data-chant-next="haftarah-sof-pasuk"');
  });
});
