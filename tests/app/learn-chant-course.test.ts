import { describe, expect, it } from "vitest";
import { lessonById } from "../../src/lib/learn/course";
import { buildChantLesson, buildChantReturn, CHANT_EXTRA_REFS, CHANT_ORDER, CHANT_SESSION_EXTRA_REFS, chantHref, chantReturnAvailable, nextChantLesson } from "../../src/lib/learn/chant-course";
import { completeLesson, emptyProgress } from "../../src/lib/learn/progress";
import type { FamilyId } from "../../src/lib/trope/chart-catalog";
import type { AnalysedVerse } from "../../src/lib/learn/verse";

const verse = (ref: string, units = 5): AnalysedVerse => Object.freeze({ ref, kind: "torah", book: ref.split(" ")[0], units: Object.freeze(Array.from({ length: units }, (_, index) => {
  const family: FamilyId = index === 2 ? "etnachta" : index === units - 1 ? "sof-pasuk" : "zakef";
  const trope = (["mercha", "tipcha", "etnachta", "tipcha", "silluq"] as const)[index] ?? null;
  return Object.freeze({ index, text: `word-${index}`, words: [index, index] as const, family, phrase: index < 3 ? 0 : 1, trope, accents: [], legarmeh: false });
})), phrases: Object.freeze([{ index: 0, family: "etnachta" as const, units: [0, 2] as const }, { index: 1, family: "sof-pasuk" as const, units: [3, units - 1] as const }]), wordCount: units,
  final: false, endsRecording: false, wordReady: true, hebrew: {} as AnalysedVerse["hebrew"], passage: null,
});

describe("guided Torah chanting", () => {
  it("starts on the ending, then moves through the rest, a whole verse and new words", () => {
    const lesson = lessonById("torah-sof-pasuk")!;
    const verses = new Map(["torah:Exodus 25:8", "torah:Genesis 42:26"].map(ref => {
      const name = ref.slice("torah:".length); return [ref, verse(name)];
    }));
    const session = buildChantLesson(lesson, verses);
    expect(session?.steps.map(step => [step.verse.ref, step.words, step.mode])).toEqual([
      ["Exodus 25:8", [3, 4], "echo"], ["Exodus 25:8", [0, 2], "echo"], ["Exodus 25:8", [0, 4], "join"], ["Genesis 42:26", [3, 4], "try"],
    ]);
  });

  it("keeps the held-out return verse out of a live session while including it in the public course pack", () => {
    expect(CHANT_EXTRA_REFS).toContain("Numbers 33:5");
    expect(CHANT_SESSION_EXTRA_REFS).not.toContain("Numbers 33:5");
  });

  it("fails closed when a curated live phrase no longer has its expected trope pattern", () => {
    const lesson = lessonById("torah-sof-pasuk")!, original = verse("Exodus 25:8");
    const altered = Object.freeze({ ...original, units: Object.freeze([...original.units.slice(0, 3), Object.freeze({ ...original.units[3], trope: "mercha" as const }), original.units[4]]) });
    const verses = new Map([["torah:Exodus 25:8", altered as AnalysedVerse], ["torah:Genesis 42:26", verse("Genesis 42:26")]]);
    expect(buildChantLesson(lesson, verses)).toBeNull();
  });

  it("offers the held-out ending only after three local calendar days", () => {
    const finished = completeLesson(emptyProgress(), lessonById("torah-sof-pasuk")!, Date.UTC(2026, 11, 19));
    expect(chantReturnAvailable(finished, Date.UTC(2026, 11, 21))).toBe(false);
    expect(chantReturnAvailable(finished, Date.UTC(2026, 11, 22))).toBe(true);
    const verses = new Map(["Exodus 25:8", "Numbers 33:5"].map(ref => [`torah:${ref}`, verse(ref)]));
    expect(buildChantReturn(verses)?.id).toBe("return");
  });

  it("keeps established lesson ids and progress while making the guided sequence its own route", () => {
    expect(CHANT_ORDER[0]).toBe("torah-sof-pasuk");
    expect(chantHref("torah-sof-pasuk")).toBe("/learn/chant?lesson=torah-sof-pasuk");
    const progress = completeLesson(emptyProgress(), lessonById("torah-sof-pasuk")!, Date.UTC(2026, 11, 19));
    expect(nextChantLesson(progress)?.id).toBe("torah-etnachta");
  });
});
