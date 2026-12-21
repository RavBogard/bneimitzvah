import { exampleMatches, type AnalysedVerse } from "./verse";
import { lessonById, melodyOfRef, pathLessons, type Example, type Lesson, type Melody, type TropeId } from "./course";
import { localDay, type Progress } from "./progress";

/**
 * A small, sung task. The screen supplies human-recording playback for exactly this range. `audio` is "words" when the verse's
 * recording has word timing, so the range can be cut and each word replayed; "verse" when it has a recording without word
 * timing, so the screen plays the whole verse and says that word-by-word practice is not available for it.
 */
export type ChantStep = Readonly<{
  verse: AnalysedVerse;
  words: readonly [number, number];
  cue: string;
  mode: "echo" | "try" | "join" | "scroll";
  audio: "words" | "verse";
}>;

/** A guided path still uses the established lesson ids, progress and review cards. */
export type ChantLesson = Readonly<{ id: string; title: string; steps: readonly ChantStep[] }>;

type StepPlan = Readonly<{ ref: string; words: readonly [number, number]; cue: string; mode: ChantStep["mode"]; addContext?: boolean; family?: string; tropes?: readonly TropeId[]; example?: Example;
  /** The verse has a recording but no word timing: play it whole rather than refuse the lesson (the rare signs only). */ wholeVerse?: boolean }>;

/** The tracks of the chant path. A learner picks Torah or haftarah; neither is a prerequisite of the other. */
export type ChantTrackId = "torah" | "haftarah" | "signs" | "endings";
export const CHANT_ORDER = Object.freeze([
  "torah-sof-pasuk", "torah-etnachta", "torah-first-verse", "torah-zakef", "torah-tevir", "torah-revia",
  "torah-azla", "torah-segol", "torah-telisha-ketana", "torah-pazer", "torah-zakef-gadol",
] as const);
/** The older haftarah units' order, with the first whole verse brought forward as the Torah track does (research, December 19). */
export const HAFTARAH_CHANT_ORDER = Object.freeze([
  "haftarah-sof-pasuk", "haftarah-etnachta", "haftarah-first-verse", "haftarah-zakef", "haftarah-revia", "haftarah-tevir",
  "haftarah-azla", "haftarah-segol", "haftarah-telisha-ketana", "haftarah-pazer", "haftarah-zakef-gadol", "haftarah-sof-haftarah",
] as const);
/** The signs the first two tracks leave out, most common first. */
export const SIGNS_CHANT_ORDER = Object.freeze([
  "torah-geresh", "torah-yetiv", "torah-telisha-gedola", "torah-legarmeh", "torah-shalshelet", "torah-mercha-kefula", "torah-karnei-farah",
] as const);
/** The cadences a reader needs at the edges of a reading. The end of the haftarah is the haftarah track's own last lesson. */
export const ENDINGS_CHANT_ORDER = Object.freeze(["torah-sof-aliyah", "torah-sof-sefer", "haftarah-sof-haftarah"] as const);

export type ChantTrack = Readonly<{ id: ChantTrackId; title: string; lessons: readonly string[] }>;
/**
 * The tracks as a learner sees them. A lesson held in lessons.json (`"held": true`, waiting on a listening check) is not a
 * known lesson, so it is left out here and from every list, address and pack built from these; a track whose remaining
 * lessons all sit in an earlier track is dropped (Endings, while its two Torah lessons are held).
 */
export const CHANT_TRACKS: readonly ChantTrack[] = Object.freeze(([
  { id: "torah", title: "Torah", lessons: CHANT_ORDER },
  { id: "haftarah", title: "Haftarah", lessons: HAFTARAH_CHANT_ORDER },
  { id: "signs", title: "Rare signs", lessons: SIGNS_CHANT_ORDER },
  { id: "endings", title: "Endings", lessons: ENDINGS_CHANT_ORDER },
] as const).flatMap((track, index, all) => {
  const lessons = track.lessons.filter(id => lessonById(id) !== null);
  const earlier = new Set(all.slice(0, index).flatMap(row => row.lessons as readonly string[]));
  return lessons.some(id => !earlier.has(id)) ? [Object.freeze({ id: track.id, title: track.title, lessons: Object.freeze(lessons) })] : [];
}));
export const chantTrack = (id: ChantTrackId): ChantTrack => CHANT_TRACKS.find(track => track.id === id) ?? CHANT_TRACKS[0];
export const isChantTrack = (value: unknown): value is ChantTrackId => CHANT_TRACKS.some(track => track.id === value);
/** A lesson's own track: the first that lists it (the end of the haftarah belongs to the haftarah track and is also listed under Endings). */
export const chantTrackOf = (id: string): ChantTrackId | null => CHANT_TRACKS.find(track => track.lessons.includes(id))?.id ?? null;

/** A Hebrew sign name shown with its common English name (Daniel's house rule for Learn). */
export const CHANT_SIGN_NAMES: Readonly<Partial<Record<string, string>>> = Object.freeze({
  "torah-geresh": "גֵּרֵשׁ · גֵּרְשַׁיִם", "torah-yetiv": "יְתִיב", "torah-telisha-gedola": "תְּלִישָׁא גְדוֹלָה", "torah-legarmeh": "מֻנַּח לְגַרְמֵיהּ",
  "torah-shalshelet": "שַׁלְשֶׁלֶת", "torah-mercha-kefula": "מֵרְכָא כְפוּלָה", "torah-karnei-farah": "קַרְנֵי פָרָה · יֶרַח בֶּן יוֹמוֹ",
});

export const chantLessonById = (id: string | null | undefined): Lesson | null => {
  const lesson = id ? lessonById(id) : null;
  return lesson && chantTrackOf(lesson.id) ? lesson : null;
};

/** The first unseen guided task of a track. Existing catalogue completion remains valid. */
export function nextChantLesson(progress: Progress, track: ChantTrackId = "torah"): Lesson | null {
  return chantTrack(track).lessons.map(id => lessonById(id)!).find(lesson => !progress.lessons[lesson.id]) ?? null;
}

export const chantHref = (lesson: Lesson | string | null | undefined) => {
  const id = typeof lesson === "string" ? lesson : lesson?.id;
  return id && chantLessonById(id) ? `/learn/chant?lesson=${encodeURIComponent(id)}` : "/learn/chant";
};
/** A track's resume address: the Torah track is the chant path's own default. */
export const chantTrackHref = (track: ChantTrackId) => track === "torah" ? "/learn/chant" : `/learn/chant?track=${track}`;

/** The held-out return practice of each melody, and the lesson whose completion starts its three days. */
export type ChantReturnId = "return" | "return-haftarah";
const RETURN_OF: Readonly<Record<ChantReturnId, Readonly<{ after: string; title: string; plan: readonly StepPlan[] }>>> = Object.freeze({
  return: Object.freeze({ after: "torah-sof-pasuk", title: "Try a familiar ending on new words", plan: Object.freeze([
    { ref: "Numbers 33:5", words: [3, 4] as const, cue: "Try this familiar ending on new words before you listen.", mode: "try" as const, family: "sof-pasuk", tropes: ["tipcha", "silluq"] as const },
    { ref: "Exodus 25:8", words: [3, 4] as const, cue: "Now compare it with the ending you practiced before.", mode: "echo" as const, family: "sof-pasuk", tropes: ["tipcha", "silluq"] as const },
  ]) }),
  "return-haftarah": Object.freeze({ after: "haftarah-sof-pasuk", title: "Try a familiar haftarah ending on new words", plan: Object.freeze([
    { ref: "Hosea 2:3", words: [3, 4] as const, cue: "Try this familiar haftarah ending on new words before you listen.", mode: "try" as const, family: "sof-pasuk", tropes: ["tipcha", "silluq"] as const },
    { ref: "Isaiah 40:1", words: [3, 4] as const, cue: "Now compare it with the ending you practiced before.", mode: "echo" as const, family: "sof-pasuk", tropes: ["tipcha", "silluq"] as const },
  ]) }),
});
export const CHANT_RETURNS: readonly ChantReturnId[] = Object.freeze(["return", "return-haftarah"]);
export const isChantReturn = (value: unknown): value is ChantReturnId => (CHANT_RETURNS as readonly unknown[]).includes(value);
export const chantReturnTitle = (id: ChantReturnId) => RETURN_OF[id].title;
/** The held-out verses: in the offline pack, never in a session pool before their return. */
const heldOut = (id: ChantReturnId) => RETURN_OF[id].plan.filter(row => !Object.values(PLANS).flat().some(other => other.ref === row.ref)).map(row => row.ref);

/** A reminder is available after three local calendar days. It never creates a course completion. */
export function chantReturnAvailable(progress: Progress, now: number, id: ChantReturnId = "return"): boolean {
  const completed = progress.lessons[RETURN_OF[id].after]?.done;
  if (!completed || !Number.isFinite(Date.parse(completed))) return false;
  const day = (value: number) => Date.parse(`${localDay(value)}T00:00:00Z`);
  return day(now) - day(Date.parse(completed)) >= 3 * 86_400_000;
}

const verseKey = (ref: string) => `${melodyOfRef(ref)}:${ref}`;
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
const TRY_CUE = "Read the Hebrew first. Try this new phrase, then listen to compare.";
const JOIN_CUE = "Put the phrase back in its verse. Start at the phrase beside it and continue through both.";
const WHOLE_CUE = "Chant the whole verse without the reader leading.";

function genericPlan(lesson: Lesson): StepPlan[] {
  const [modelAt, newWordsAt] = CURATED_PAIRS[lesson.id] ?? [0, 1];
  const model = firstExample(lesson, modelAt), newWords = firstExample(lesson, newWordsAt);
  return [
    { ref: model.ref, words: model.words, cue: FAMILY_CUES[lesson.id] ?? `Hear this ${lesson.title.toLowerCase()} phrase, then echo it in your own range.`, mode: "echo", example: model },
    { ref: newWords.ref, words: newWords.words, cue: TRY_CUE, mode: "try", example: newWords },
    { ref: model.ref, words: model.words, cue: JOIN_CUE, mode: "join", addContext: true },
  ];
}

/** A model phrase, the same marks on new words, then the model back in its verse: the generic shape, on curated verses. */
const pair = (family: string, tropes: readonly TropeId[], model: readonly [string, number, number], fresh: readonly [string, number, number], cue: string): StepPlan[] => [
  { ref: model[0], words: [model[1], model[2]], cue, mode: "echo", family, tropes },
  { ref: fresh[0], words: [fresh[1], fresh[2]], cue: TRY_CUE, mode: "try", family, tropes },
  { ref: model[0], words: [model[1], model[2]], cue: JOIN_CUE, mode: "join", addContext: true },
];

/**
 * The curated steps, by lesson. Every verse here was checked on December 21, 2026 against the live text (the engine's units and
 * phrases) and Cantor Shermet's published word timing, as the Torah steps were; tests/app/learn-chant-tracks.test.ts holds the
 * same checks offline. A step whose verse, trope pattern or timing no longer matches makes the lesson refuse, never guess.
 */
const WRITTEN_PLANS: Readonly<Record<string, readonly StepPlan[]>> = Object.freeze({
  "torah-sof-pasuk": [
    { ref: "Exodus 25:8", words: [3, 4], cue: "On the first word, the little mark under the last syllable tells you where the tune turns. When the reader stops, sing both words back.", mode: "echo", family: "sof-pasuk", tropes: ["tipcha", "silluq"] },
    { ref: "Exodus 25:8", words: [0, 2], cue: "Hear the rest in the middle of the verse. Echo these words, then keep the ending in mind.", mode: "echo", family: "etnachta", tropes: ["mercha", "tipcha", "etnachta"] },
    { ref: "Exodus 25:8", words: [0, 4], cue: "Now connect the rest to the ending. Chant the whole verse without the reader leading.", mode: "join", tropes: ["mercha", "tipcha", "etnachta", "tipcha", "silluq"] },
    { ref: "Genesis 42:26", words: [3, 4], cue: "Same marks, shorter words. Try singing them before you listen.", mode: "try", family: "sof-pasuk", tropes: ["tipcha", "silluq"] },
  ],
  "torah-etnachta": [
    { ref: "Exodus 25:8", words: [0, 2], cue: "This phrase rests without finishing. Hear it, then echo it.", mode: "echo", family: "etnachta", tropes: ["mercha", "tipcha", "etnachta"] },
    { ref: "Numbers 24:5", words: [0, 2], cue: "Find the rest in new words. Try the first half before you listen.", mode: "try", family: "etnachta", tropes: ["mercha", "tipcha", "etnachta"] },
    { ref: "Exodus 25:8", words: [0, 4], cue: "Sing across the rest and continue to the ending.", mode: "join" },
  ],
  "torah-first-verse": [
    { ref: "Genesis 1:1", words: [0, 2], cue: "Hear the first phrase, then echo it in your own range.", mode: "echo" },
    { ref: "Genesis 1:1", words: [3, 6], cue: "Try the ending from the Hebrew before you listen.", mode: "try" },
    { ref: "Genesis 1:1", words: [0, 6], cue: "Connect both phrases and chant the verse without the reader leading.", mode: "join" },
    { ref: "Genesis 1:1", words: [0, 6], cue: "Use the tikkun after you have tried the pointed verse. Return to one word if you need help.", mode: "scroll" },
  ],
  // Haftarah. The same shape as the Torah track; the haftarah is read from a pointed text, so its first verse has no letters-only step.
  "haftarah-sof-pasuk": [
    { ref: "Isaiah 40:1", words: [3, 4], cue: "This is the haftarah tune. Tipcha falls low, then the last word rises and comes back home. When the reader stops, sing both words back.", mode: "echo", family: "sof-pasuk", tropes: ["tipcha", "silluq"] },
    { ref: "Isaiah 40:1", words: [0, 2], cue: "Hear the rest in the middle of the verse. Echo these words, then keep the ending in mind.", mode: "echo", family: "etnachta", tropes: ["mercha", "tipcha", "etnachta"] },
    { ref: "Isaiah 40:1", words: [0, 4], cue: "Now connect the rest to the ending. Chant the whole verse without the reader leading.", mode: "join", tropes: ["mercha", "tipcha", "etnachta", "tipcha", "silluq"] },
    { ref: "Amos 3:3", words: [3, 4], cue: "Same marks, new words. Try singing them before you listen.", mode: "try", family: "sof-pasuk", tropes: ["tipcha", "silluq"] },
  ],
  "haftarah-etnachta": [
    { ref: "Isaiah 40:1", words: [0, 2], cue: "This phrase rests without finishing. Hear it, then echo it.", mode: "echo", family: "etnachta", tropes: ["mercha", "tipcha", "etnachta"] },
    { ref: "Hosea 13:5", words: [0, 2], cue: "Find the rest in new words. Try the first half before you listen.", mode: "try", family: "etnachta", tropes: ["mercha", "tipcha", "etnachta"] },
    { ref: "Isaiah 40:1", words: [0, 4], cue: "Sing across the rest and continue to the ending.", mode: "join" },
  ],
  "haftarah-first-verse": [
    { ref: "Isaiah 54:7", words: [0, 2], cue: "Hear the first phrase, then echo it in your own range.", mode: "echo", family: "etnachta", tropes: ["mercha", "tipcha", "etnachta"] },
    { ref: "Isaiah 54:7", words: [3, 5], cue: "Try the ending from the Hebrew before you listen.", mode: "try", family: "sof-pasuk", tropes: ["mercha", "tipcha", "silluq"] },
    { ref: "Isaiah 54:7", words: [0, 5], cue: "Connect both phrases and chant the verse without the reader leading.", mode: "join" },
  ],
  "haftarah-zakef": pair("zakef", ["pashta", "munach", "zakef-katan"], ["Isaiah 43:21", 0, 2], ["Isaiah 41:8", 0, 2], "In the haftarah, zakef takes one step up and drops. Listen for the munach before it leaping up, then echo the phrase."),
  "haftarah-revia": pair("revia", ["munach", "revia"], ["Judges 13:3", 3, 4], ["Isaiah 54:8", 0, 1], "Follow the walk down to the home note on the last word."),
  "haftarah-tevir": pair("tevir", ["darga", "tevir"], ["Isaiah 51:12", 0, 1], ["Ezekiel 37:20", 2, 3], "Listen for the drop to the bottom and the climb back on the last word."),
  "haftarah-azla": pair("azla", ["kadma", "geresh"], ["Amos 9:12", 0, 1], ["I Kings 1:10", 1, 2], "Carry the first word up into the second, to the top of your range."),
  "haftarah-segol": pair("segol", ["zarka", "munach", "segol"], ["II Kings 4:26", 0, 2], ["Ezekiel 45:18", 0, 2], "Hear zarka wind down, then segol answer with a short rise and a step down."),
  "haftarah-telisha-ketana": pair("telisha-ketana", ["telisha-ketana"], ["Ezekiel 44:27", 0, 0], ["Jeremiah 46:25", 0, 0], "Sing the turn. It is longer than the Torah's. Keep moving into the next phrase."),
  "haftarah-pazer": pair("pazer", ["munach", "pazer"], ["Joshua 5:10", 3, 4], ["I Kings 5:31", 0, 1], "Climb with the reader on the last word, then come back down."),
  "haftarah-zakef-gadol": pair("zakef-gadol", ["zakef-gadol"], ["I Kings 8:10", 0, 0], ["Zechariah 3:3", 0, 0], "Sustain the high part, then let the word settle."),
  "haftarah-sof-haftarah": [
    { ref: "Isaiah 40:1", words: [3, 4], cue: "First hear an ordinary haftarah verse ending.", mode: "echo", family: "sof-pasuk", tropes: ["tipcha", "silluq"] },
    { ref: "Isaiah 1:27", words: [3, 4], cue: "This is the last verse of a haftarah. Hear the last word rise to the top and settle long, then echo the phrase.", mode: "echo", family: "sof-haftarah", tropes: ["tipcha", "silluq"] },
    { ref: "Isaiah 60:22", words: [6, 9], cue: "Another haftarah ends here. Try it before you listen.", mode: "try", family: "sof-haftarah", tropes: ["mercha", "tipcha", "mercha", "silluq"] },
    { ref: "Isaiah 1:27", words: [0, 4], cue: "Chant the whole verse and close the haftarah. Use this ending only on a haftarah's last verse.", mode: "join" },
  ],
  // Rare signs.
  "torah-geresh": [
    { ref: "Exodus 38:20", words: [0, 0], cue: "Gershayim has two strokes above the word. Hear it, then sing it back.", mode: "echo", family: "azla", tropes: ["gershayim"] },
    { ref: "Exodus 16:2", words: [0, 0], cue: "Geresh has one stroke, with no kadma on the word before it. Hear it, then sing it back.", mode: "echo", family: "azla", tropes: ["geresh"] },
    { ref: "Genesis 16:7", words: [0, 0], cue: "Two strokes on a new word. Try it before you listen.", mode: "try", family: "azla", tropes: ["gershayim"] },
    { ref: "Exodus 38:20", words: [0, 4], cue: WHOLE_CUE, mode: "join", tropes: ["gershayim", "darga", "tevir", "tipcha", "silluq"] },
  ],
  "torah-yetiv": [
    { ref: "Genesis 13:17", words: [0, 2], cue: "Yetiv sits before the first letter of its word and leads into zakef. Hear the phrase, then echo it.", mode: "echo", family: "zakef", tropes: ["yetiv", "munach", "zakef-katan"] },
    { ref: "Numbers 9:16", words: [0, 2], cue: TRY_CUE, mode: "try", family: "zakef", tropes: ["yetiv", "munach", "zakef-katan"] },
    { ref: "Genesis 13:17", words: [0, 2], cue: JOIN_CUE, mode: "join", addContext: true },
  ],
  "torah-telisha-gedola": [
    { ref: "Leviticus 1:7", words: [0, 0], cue: "Telisha gedola sits at the start of its word; telisha ketana sits at the end. Hear it, then sing it back in your own range.", mode: "echo", family: "pazer", tropes: ["telisha-gedola"] },
    { ref: "Genesis 46:26", words: [0, 0], cue: "The same sign on a new word. Try it before you listen.", mode: "try", family: "pazer", tropes: ["telisha-gedola"] },
    { ref: "Leviticus 1:7", words: [0, 0], cue: JOIN_CUE, mode: "join", addContext: true },
  ],
  "torah-legarmeh": [
    { ref: "Genesis 41:22", words: [2, 4], cue: "A munach followed by a vertical line is munach legarmeh. The voice pauses after it. Hear the three words, then echo them.", mode: "echo", tropes: ["munach-legarmeh", "munach", "revia"] },
    { ref: "Exodus 6:5", words: [0, 2], cue: "The same marks at the start of a verse. Try them before you listen.", mode: "try", tropes: ["munach-legarmeh", "munach", "revia"] },
    { ref: "Genesis 41:22", words: [2, 9], cue: "Start at the line and continue to the end of the verse.", mode: "join", tropes: ["munach-legarmeh", "munach", "revia", "tevir", "mercha", "tipcha", "mercha", "silluq"] },
  ],
  "torah-shalshelet": [
    { ref: "Genesis 24:12", words: [0, 0], cue: "Shalshelet, the chain, stands four times in the Torah, each time on a verse's first word. Hear its long chain of notes, then sing it back.", mode: "echo", family: "segol", tropes: ["shalshelet"] },
    { ref: "Genesis 19:16", words: [0, 0], cue: "Another of the four. Try it before you listen.", mode: "try", family: "segol", tropes: ["shalshelet"] },
    { ref: "Genesis 19:16", words: [0, 0], cue: JOIN_CUE, mode: "join", addContext: true },
  ],
  "torah-mercha-kefula": [
    { ref: "Numbers 32:42", words: [5, 8], cue: "Mercha kefula, the double mercha, appears five times in the Torah, each time after darga. Hear it lead into the ending, then echo the phrase.", mode: "echo", family: "sof-pasuk", tropes: ["darga", "mercha-kefula", "tipcha", "silluq"] },
    { ref: "Exodus 5:15", words: [7, 10], cue: "Same marks, new words. Try the ending before you listen.", mode: "try", family: "sof-pasuk", tropes: ["darga", "mercha-kefula", "tipcha", "silluq"] },
    { ref: "Numbers 32:42", words: [0, 8], cue: WHOLE_CUE, mode: "join" },
  ],
  "torah-karnei-farah": [
    { ref: "Numbers 35:5", words: [3, 5], cue: "Karnei farah and yerach ben yomo stand together once in the Torah, here in the middle of this verse. Find the three marked words, then hear the whole verse.", mode: "echo", family: "pazer", tropes: ["munach", "yerach-ben-yomo", "karnei-farah"], wholeVerse: true },
    { ref: "Numbers 35:5", words: [3, 5], cue: "Try the three words from the text. Then hear the verse again to compare.", mode: "try", family: "pazer", tropes: ["munach", "yerach-ben-yomo", "karnei-farah"], wholeVerse: true },
  ],
  // Endings.
  "torah-sof-aliyah": [
    { ref: "Exodus 25:8", words: [3, 4], cue: "First hear an ordinary verse ending.", mode: "echo", family: "sof-pasuk", tropes: ["tipcha", "silluq"] },
    { ref: "Genesis 11:32", words: [6, 8], cue: "This verse ends an aliyah, just before the blessing after the reading. Hear how the last word is drawn out, then echo the phrase.", mode: "echo", family: "sof-pasuk", tropes: ["mercha", "tipcha", "silluq"] },
    { ref: "Genesis 25:18", words: [8, 10], cue: "Another aliyah ends here. Try it before you listen.", mode: "try", family: "sof-pasuk", tropes: ["mercha", "tipcha", "silluq"] },
    { ref: "Genesis 11:32", words: [0, 8], cue: "Chant the whole verse and close the aliyah. Use this ending only on an aliyah's last verse.", mode: "join" },
  ],
  "torah-sof-sefer": [
    { ref: "Genesis 50:26", words: [7, 9], cue: "This is the last verse of Genesis. Hear how the reader closes the book, then echo the phrase.", mode: "echo", family: "sof-pasuk", tropes: ["mercha", "tipcha", "silluq"] },
    { ref: "Genesis 50:26", words: [0, 9], cue: "Chant the whole verse. When a book ends, the congregation then says חֲזַק חֲזַק וְנִתְחַזֵּק, be strong, be strong, and let us strengthen one another. This recording ends with the verse.", mode: "join" },
  ],
});

/** The plans of known lessons only: a held lesson's steps stay written here but load nothing and pack nothing. */
const PLANS: Readonly<Record<string, readonly StepPlan[]>> = Object.freeze(Object.fromEntries(Object.entries(WRITTEN_PLANS).filter(([id]) => lessonById(id) !== null)));

function planFor(lesson: Lesson): readonly StepPlan[] {
  return PLANS[lesson.id] ?? genericPlan(lesson);
}

const matchingTropes = (verse: AnalysedVerse, words: readonly [number, number], expected: readonly TropeId[]) => verse.units.slice(words[0], words[1] + 1).map(unit => unit.trope).every((trope, index) => trope === expected[index]) && expected.length === words[1] - words[0] + 1;
const matchingFamily = (verse: AnalysedVerse, words: readonly [number, number], family: string) => verse.phrases.some(phrase => phrase.family === family && phrase.units[0] <= words[0] && phrase.units[1] >= words[1]);

function buildSteps(plan: readonly StepPlan[], verses: ReadonlyMap<string, AnalysedVerse>, family: Lesson["family"]): ChantStep[] | null {
  const steps: ChantStep[] = [];
  for (const row of plan) {
    const verse = verses.get(verseKey(row.ref));
    const phrase = verse?.phrases.find(candidate => candidate.units[0] <= row.words[0] && candidate.units[1] >= row.words[1]);
    const neighbour = row.addContext && verse && phrase ? verse.phrases[phrase.index + 1] ?? verse.phrases[phrase.index - 1] : null;
    const words: readonly [number, number] = neighbour && phrase ? [Math.min(phrase.units[0], neighbour.units[0]), Math.max(phrase.units[1], neighbour.units[1])] : row.words;
    if (!verse || !verse.wordReady && !row.wholeVerse || words[0] < 0 || words[1] >= verse.units.length || words[0] > words[1]
      || row.family && !matchingFamily(verse, words, row.family) || row.tropes && !matchingTropes(verse, words, row.tropes)
      || row.example && !exampleMatches(verse, row.example, family)) return null;
    steps.push(Object.freeze({ verse, words, cue: row.cue, mode: row.mode, audio: verse.wordReady ? "words" as const : "verse" as const }));
  }
  return steps;
}

/** Build a playable lesson only from verses whose current public recording has word timing (or, for a rare sign, a whole recording). */
export function buildChantLesson(lesson: Lesson, verses: ReadonlyMap<string, AnalysedVerse>): ChantLesson | null {
  const steps = buildSteps(planFor(lesson), verses, lesson.family);
  return steps ? Object.freeze({ id: lesson.id, title: lesson.title, steps: Object.freeze(steps) }) : null;
}

export function buildChantReturn(verses: ReadonlyMap<string, AnalysedVerse>, id: ChantReturnId = "return"): ChantLesson | null {
  const steps = buildSteps(RETURN_OF[id].plan, verses, null);
  return steps ? Object.freeze({ id, title: RETURN_OF[id].title, steps: Object.freeze(steps) }) : null;
}

type VerseRow = Readonly<{ kind: Melody; ref: string }>;
const rows = (refs: readonly string[]): VerseRow[] => [...new Set(refs)].map(ref => Object.freeze({ kind: melodyOfRef(ref), ref }));
/** The verses one lesson's session loads beyond its own catalogue examples. Never a held-out return verse. */
export const chantSessionVerses = (lesson: Lesson): readonly VerseRow[] => Object.freeze(rows(planFor(lesson).map(row => row.ref)));
/** The verses a return loads: its held-out verse and the verse it is compared with. */
export const chantReturnVerses = (id: ChantReturnId): readonly VerseRow[] => Object.freeze(rows(RETURN_OF[id].plan.map(row => row.ref)));

/** References that are deliberately outside lessons.json but need the same public text and timing pack. */
export const CHANT_EXTRA_REFS = Object.freeze([...new Set([...Object.values(PLANS).flat(), ...Object.values(RETURN_OF).flatMap(row => row.plan)].map(row => row.ref))]);
/** The held-out return verses belong in the offline pack, never in a session pool before that return. */
export const CHANT_HELD_OUT_REFS = Object.freeze(CHANT_RETURNS.flatMap(heldOut));
/** The Torah track's two beginner verses that every Torah session used to load; kept as the beginner pair's names. */
export const CHANT_SESSION_EXTRA_REFS = Object.freeze(["Exodus 25:8", "Genesis 42:26"]);

/** All course examples plus the curated chant verses travel in the existing public/offline pack, in their own melody's passages. */
export const chantCourseRefs = (kind: Melody = "torah"): readonly string[] => Object.freeze([...new Set([
  ...CHANT_EXTRA_REFS.filter(ref => melodyOfRef(ref) === kind), ...pathLessons(kind).flatMap(lesson => lesson.examples.map(example => example.ref))])]);

/** Every curated step's verse, range and expected marks, returns included, for the offline checks in tests; the screens never read it. */
export const chantPlanSteps = (): readonly Readonly<{ lesson: string; ref: string; words: readonly [number, number]; tropes: readonly TropeId[] | null; wholeVerse: boolean }>[] =>
  [...Object.entries(PLANS), ...Object.entries(RETURN_OF).map(([id, row]) => [id, row.plan] as const)].flatMap(([lesson, plan]) =>
    plan.map(row => Object.freeze({ lesson, ref: row.ref, words: row.words, tropes: row.tropes ?? null, wholeVerse: row.wholeVerse === true })));
