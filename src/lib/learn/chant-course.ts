import { exampleMatches, type AnalysedVerse } from "./verse";
import { lessonById, pathLessons, type Example, type Lesson, type TropeId } from "./course";
import { localDay, type Progress } from "./progress";

/** A small, sung task. The screen supplies human-recording playback for exactly this range. */
export type ChantStep = Readonly<{
  verse: AnalysedVerse;
  words: readonly [number, number];
  cue: string;
  mode: "echo" | "try" | "join" | "scroll";
}>;

/** A guided path still uses the established lesson ids, progress and review cards. */
export type ChantLesson = Readonly<{ id: string; title: string; steps: readonly ChantStep[] }>;

type StepPlan = Readonly<{ ref: string; words: readonly [number, number]; cue: string; mode: ChantStep["mode"]; addContext?: boolean; family?: string; tropes?: readonly TropeId[]; example?: Example }>;

export const CHANT_ORDER = Object.freeze([
  "torah-sof-pasuk", "torah-etnachta", "torah-first-verse", "torah-zakef", "torah-tevir", "torah-revia",
  "torah-azla", "torah-segol", "torah-telisha-ketana", "torah-pazer", "torah-zakef-gadol",
] as const);

export const chantLessonById = (id: string | null | undefined): Lesson | null => {
  const lesson = id ? lessonById(id) : null;
  return lesson?.melody === "torah" && CHANT_ORDER.includes(lesson.id as typeof CHANT_ORDER[number]) ? lesson : null;
};

/** The first unseen guided task. Existing catalogue completion remains valid. */
export function nextChantLesson(progress: Progress): Lesson | null {
  return CHANT_ORDER.map(id => lessonById(id)!).find(lesson => !progress.lessons[lesson.id]) ?? null;
}

export const chantHref = (lesson: Lesson | string | null | undefined) => {
  const id = typeof lesson === "string" ? lesson : lesson?.id;
  return id && chantLessonById(id) ? `/learn/chant?lesson=${encodeURIComponent(id)}` : "/learn/chant";
};

/** References that are deliberately outside lessons.json but need the same public text and timing pack. */
export const CHANT_EXTRA_REFS = Object.freeze(["Exodus 25:8", "Genesis 42:26", "Numbers 33:5"]);
/** The held-out return verse belongs in the offline pack, never in a session pool before that return. */
export const CHANT_SESSION_EXTRA_REFS = Object.freeze(["Exodus 25:8", "Genesis 42:26"]);

/** A reminder is available after three local calendar days. It never creates a course completion. */
export function chantReturnAvailable(progress: Progress, now: number): boolean {
  const completed = progress.lessons["torah-sof-pasuk"]?.done;
  if (!completed || !Number.isFinite(Date.parse(completed))) return false;
  const day = (value: number) => Date.parse(`${localDay(value)}T00:00:00Z`);
  return day(now) - day(Date.parse(completed)) >= 3 * 86_400_000;
}

const verseKey = (ref: string) => `torah:${ref}`;
const firstExample = (lesson: Lesson, index: number) => lesson.examples[index] ?? lesson.examples[0];
const CURATED_PAIRS: Readonly<Partial<Record<string, readonly [number, number]>>> = Object.freeze({
  "torah-zakef": [1, 3], "torah-tevir": [1, 2], "torah-revia": [2, 3], "torah-azla": [0, 1], "torah-segol": [0, 1],
  "torah-telisha-ketana": [0, 5], "torah-pazer": [1, 4], "torah-zakef-gadol": [0, 3],
});
const FAMILY_CUES: Readonly<Partial<Record<string, string>>> = Object.freeze({
  "torah-zakef": "Hear the lift and the drop on the last word. Let the phrase rest there.",
  "torah-tevir": "Listen for the dip on the last word and sing it back.",
  "torah-revia": "Follow the steps down on the last word.",
  "torah-azla": "Carry the first word straight up into the second.",
  "torah-segol": "Hear how the long turn leads to a short answer on the last word.",
  "torah-telisha-ketana": "Sing the quick turn. Keep moving into the next phrase.",
  "torah-pazer": "Stretch the rise and fall over one syllable.",
  "torah-zakef-gadol": "Sustain the high part, then let the word settle.",
});

function genericPlan(lesson: Lesson): StepPlan[] {
  const [modelAt, newWordsAt] = CURATED_PAIRS[lesson.id] ?? [0, 1];
  const model = firstExample(lesson, modelAt), newWords = firstExample(lesson, newWordsAt);
  return [
    { ref: model.ref, words: model.words, cue: FAMILY_CUES[lesson.id] ?? `Hear this ${lesson.title.toLowerCase()} phrase, then echo it in your own range.`, mode: "echo", example: model },
    { ref: newWords.ref, words: newWords.words, cue: "Read the Hebrew first. Try this new phrase, then listen to compare.", mode: "try", example: newWords },
    { ref: model.ref, words: model.words, cue: "Put the phrase back in its verse. Start at the phrase beside it and continue through both.", mode: "join", addContext: true },
  ];
}

function planFor(lesson: Lesson): StepPlan[] {
  if (lesson.id === "torah-sof-pasuk") return [
    { ref: "Exodus 25:8", words: [3, 4], cue: "On the first word, the little mark under the last syllable tells you where the tune turns. When the reader stops, sing both words back.", mode: "echo", family: "sof-pasuk", tropes: ["tipcha", "silluq"] },
    { ref: "Exodus 25:8", words: [0, 2], cue: "Hear the rest in the middle of the verse. Echo these words, then keep the ending in mind.", mode: "echo", family: "etnachta", tropes: ["mercha", "tipcha", "etnachta"] },
    { ref: "Exodus 25:8", words: [0, 4], cue: "Now connect the rest to the ending. Chant the whole verse without the reader leading.", mode: "join", tropes: ["mercha", "tipcha", "etnachta", "tipcha", "silluq"] },
    { ref: "Genesis 42:26", words: [3, 4], cue: "Same marks, shorter words. Try singing them before you listen.", mode: "try", family: "sof-pasuk", tropes: ["tipcha", "silluq"] },
  ];
  if (lesson.id === "torah-etnachta") return [
    { ref: "Exodus 25:8", words: [0, 2], cue: "This phrase rests without finishing. Hear it, then echo it.", mode: "echo", family: "etnachta", tropes: ["mercha", "tipcha", "etnachta"] },
    { ref: "Numbers 24:5", words: [0, 2], cue: "Find the rest in new words. Try the first half before you listen.", mode: "try", family: "etnachta", tropes: ["mercha", "tipcha", "etnachta"] },
    { ref: "Exodus 25:8", words: [0, 4], cue: "Sing across the rest and continue to the ending.", mode: "join" },
  ];
  if (lesson.id === "torah-first-verse") return [
    { ref: "Genesis 1:1", words: [0, 2], cue: "Hear the first phrase, then echo it in your own range.", mode: "echo" },
    { ref: "Genesis 1:1", words: [3, 6], cue: "Try the ending from the Hebrew before you listen.", mode: "try" },
    { ref: "Genesis 1:1", words: [0, 6], cue: "Connect both phrases and chant the verse without the reader leading.", mode: "join" },
    { ref: "Genesis 1:1", words: [0, 6], cue: "Use the tikkun after you have tried the pointed verse. Return to one word if you need help.", mode: "scroll" },
  ];
  return genericPlan(lesson);
}

const returnPlan = (): StepPlan[] => [
  { ref: "Numbers 33:5", words: [3, 4], cue: "Try this familiar ending on new words before you listen.", mode: "try", family: "sof-pasuk", tropes: ["tipcha", "silluq"] },
  { ref: "Exodus 25:8", words: [3, 4], cue: "Now compare it with the ending you practiced before.", mode: "echo", family: "sof-pasuk", tropes: ["tipcha", "silluq"] },
];

const matchingTropes = (verse: AnalysedVerse, words: readonly [number, number], expected: readonly TropeId[]) => verse.units.slice(words[0], words[1] + 1).map(unit => unit.trope).every((trope, index) => trope === expected[index]) && expected.length === words[1] - words[0] + 1;
const matchingFamily = (verse: AnalysedVerse, words: readonly [number, number], family: string) => verse.phrases.some(phrase => phrase.family === family && phrase.units[0] <= words[0] && phrase.units[1] >= words[1]);

/** Build a playable lesson only from verses whose current public recording has word timing. */
export function buildChantLesson(lesson: Lesson, verses: ReadonlyMap<string, AnalysedVerse>): ChantLesson | null {
  const steps: ChantStep[] = [];
  for (const row of planFor(lesson)) {
    const verse = verses.get(verseKey(row.ref));
    const phrase = verse?.phrases.find(candidate => candidate.units[0] <= row.words[0] && candidate.units[1] >= row.words[1]);
    const neighbour = row.addContext && verse && phrase ? verse.phrases[phrase.index + 1] ?? verse.phrases[phrase.index - 1] : null;
    const words: readonly [number, number] = neighbour && phrase ? [Math.min(phrase.units[0], neighbour.units[0]), Math.max(phrase.units[1], neighbour.units[1])] : row.words;
    if (!verse || !verse.wordReady || words[0] < 0 || words[1] >= verse.units.length || words[0] > words[1]
      || row.family && !matchingFamily(verse, words, row.family) || row.tropes && !matchingTropes(verse, words, row.tropes)
      || row.example && !exampleMatches(verse, row.example, lesson.family)) return null;
    steps.push(Object.freeze({ verse, words, cue: row.cue, mode: row.mode }));
  }
  return Object.freeze({ id: lesson.id, title: lesson.title, steps: Object.freeze(steps) });
}

export function buildChantReturn(verses: ReadonlyMap<string, AnalysedVerse>): ChantLesson | null {
  const lesson = lessonById("torah-sof-pasuk")!;
  const steps: ChantStep[] = [];
  for (const row of returnPlan()) {
    const verse = verses.get(verseKey(row.ref));
    if (!verse || !verse.wordReady || !matchingFamily(verse, row.words, row.family!) || !matchingTropes(verse, row.words, row.tropes!)) return null;
    steps.push(Object.freeze({ verse, words: row.words, cue: row.cue, mode: row.mode }));
  }
  return Object.freeze({ id: "return", title: "Try a familiar ending on new words", steps: Object.freeze(steps) });
}

/** All course examples plus the deliberately paired beginner examples travel in the existing public/offline pack. */
export const chantCourseRefs = (): readonly string[] => Object.freeze([...new Set([...CHANT_EXTRA_REFS, ...pathLessons("torah").flatMap(lesson => lesson.examples.map(example => example.ref))])]);
