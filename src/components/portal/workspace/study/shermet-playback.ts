import type { ReferenceAudioElement } from "../../../../lib/reference-audio/playback";
import type { ReadingPlaybackState, ReadingSelection } from "./main-playback";
import type { ShermetTiming } from "../../../../lib/reference-audio/shermet-timing";
import type { ShermetTimedClip } from "../../../../lib/reference-audio/shermet-timed-audio";
import { applyRecordingTempo, recordingPitchSupported, validRecordingSpeed } from "../../../../lib/reference-audio/recording-tempo";
import { holidayAudioPath, type HolidayMelody } from "../../../../lib/reference-audio/holiday-melody";
export type ShermetPlaybackTiming = {
  timing(index: number, signal: AbortSignal): Promise<ShermetTiming | null>;
  clip(index: number, word: number, signal: AbortSignal): Promise<ShermetTimedClip | null>;
};

type VerseAudio = ReferenceAudioElement & Pick<HTMLAudioElement, "ended">;

/** Whole-verse human recordings. No PocketTorah timing is reused.
 * `holiday` names the melody the reading's occasion calls for where a recording of it covers the verse: a whole verse plays that
 * first and the ordinary recording if it cannot load. Holiday recordings carry no word timing, so words never follow them and a word
 * drill always uses the ordinary recording's own timing. */
export function createShermetPlayback(input: {
  verses: readonly { ref: string }[]; available: ReadonlySet<string> | (() => ReadonlySet<string>); canContinue(): boolean;
  holiday?(ref: string): HolidayMelody | null;
  onEnded?(index: number, selection: ReadingSelection): void;
  repeatEnabled?(): boolean;
  onState(state: ReadingPlaybackState): void; onActiveWord(value: { verse: number; index: number } | null): void;
  timed?: ShermetPlaybackTiming;
  initialSpeed?: number;
  audio?(): VerseAudio;
}) {
  let state: ReadingPlaybackState = { verse: null, selection: "verse", timingHeld: false, suspended: false,
    playback: { status: "idle", selection: "verse", repeat: false, speed: validRecordingSpeed(input.initialSpeed ?? 1) ? input.initialSpeed ?? 1 : 1, speedSupported: false, wordsReady: false, wordCount: 0, retryPlay: false } };
  let media: VerseAudio | null = null, closed = false, generation = 0, lastPlay = 0, wantsPlay = false;
  // The verse whose holiday recording failed to load in this selection: it plays the ordinary recording instead.
  let holidayFailed: string | null = null, sounded = false;
  let abort = new AbortController(), url: string | null = null, frame: number | null = null;
  let words: readonly { word: number; start: number; end: number }[] = [];
  const publish = (patch: Partial<ReadingPlaybackState>, playback = {}) => { state = { ...state, ...patch, playback: { ...state.playback, ...playback } }; input.onState(state); };
  const allowed = () => !closed && input.canContinue();
  function clearWord() { if (frame !== null) cancelAnimationFrame(frame); frame = null; input.onActiveWord(null); }
  function sounding() { sounded = true; if (state.playback.status === "playing") { clearWord(); follow(); } }
  function tempo() { if (media) applyRecordingTempo(media, "shermet", state.playback.speed); }
  function follow() {
    frame = null;
    if (!allowed() || !media || state.playback.status !== "playing" || state.verse === null) { input.onActiveWord(null); return; }
    const word = words.find(word => word.start <= media!.currentTime && media!.currentTime < word.end);
    input.onActiveWord(word ? { verse: state.verse, index: word.word } : null);
    if (typeof requestAnimationFrame === "function") frame = requestAnimationFrame(follow);
  }
  function drop() {
    generation++; wantsPlay = false; abort.abort(); abort = new AbortController(); words = []; clearWord();
    if (media) { media.pause(); media.removeEventListener("ended", ended); media.removeEventListener("error", failed); media.removeEventListener("playing", sounding); media.removeEventListener("waiting", clearWord); media.removeEventListener("seeking", clearWord); media.removeEventListener("ratechange", tempo); media.removeAttribute("src"); media.load(); media = null; }
    if (url) { URL.revokeObjectURL(url); url = null; }
  }
  function failed() {
    if (!allowed()) return;
    const verse = state.verse, ref = verse === null ? null : input.verses[verse]?.ref;
    // Holiday melody first, the ordinary recording second: a holiday file that never sounded hands over before anything else does.
    if (state.melody && !sounded && verse !== null && ref && ordinary(ref)) { holidayFailed = ref; void select(verse, "verse", true); return; }
    drop(); publish({}, { status: "error" });
  }
  const ordinary = (ref: string) => (typeof input.available === "function" ? input.available() : input.available).has(ref);
  function ended(event: Event) {
    if (!media || !Object.is(event.currentTarget, media) || !media.ended || !wantsPlay) return;
    if (!allowed()) { drop(); return; }
    if (state.playback.repeat && (input.repeatEnabled?.() ?? true)) { media.currentTime = 0; void play(); return; }
    const { verse, selection } = state, ticket = generation;
    wantsPlay = false;
    clearWord(); publish({}, { status: "ready" });
    if (verse !== null && allowed() && generation === ticket) input.onEnded?.(verse, selection);
  }
  async function play() {
    if (!allowed() || state.timingHeld || state.verse === null) return;
    if (!media) { await select(state.verse, state.selection); return; }
    const selected = media, ticket = generation, attempt = ++lastPlay; wantsPlay = true;
    try {
      tempo();
      await selected.play();
      if (!allowed() || ticket !== generation || media !== selected || attempt !== lastPlay) { if (!allowed() || media !== selected || !wantsPlay) selected.pause(); return; }
      publish({ suspended: false }, { status: "playing", retryPlay: false });
      clearWord(); follow();
    } catch { if (allowed() && ticket === generation && attempt === lastPlay) { wantsPlay = false; publish({}, { status: "ready", retryPlay: true }); } }
  }
  async function select(index: number, selection: ReadingSelection = "verse", retry = false) {
    if (!allowed() || !Number.isSafeInteger(index) || !input.verses[index]) return;
    drop();
    const ref = input.verses[index].ref;
    if (!retry) holidayFailed = null;
    sounded = false;
    const melody = selection === "verse" && holidayFailed !== ref ? input.holiday?.(ref) ?? null : null;
    publish({ verse: index, selection, timingHeld: selection !== "verse", suspended: false, melody: melody ?? undefined }, { selection, status: "loading", retryPlay: false, wordsReady: false, wordCount: 0 });
    if (!melody && !ordinary(ref)) { publish({}, { status: "unavailable", repeat: false }); return; }
    const ticket = generation, signal = abort.signal;
    let clip: ShermetTimedClip | null = null;
    if (selection !== "verse") {
      if (!input.timed) { publish({}, { status: "ready", repeat: false }); return; }
      try { clip = await input.timed.clip(index, selection, signal); } catch { /* Timing holds use the fallback source. */ }
      if (signal.aborted || !allowed() || generation !== ticket) return;
      if (!clip) { publish({}, { status: "unavailable", repeat: false }); return; }
      words = clip.words; publish({ timingHeld: false }, { wordsReady: true });
    }
    media = input.audio?.() ?? new Audio();
    if (clip) url = URL.createObjectURL(clip.blob);
    media.preload = "auto"; media.src = url ?? (melody ? holidayAudioPath(ref, melody) : `/api/shermet-audio?${new URLSearchParams({ ref })}`);
    media.addEventListener("ended", ended); media.addEventListener("error", failed);
    media.addEventListener("playing", sounding); media.addEventListener("waiting", clearWord); media.addEventListener("seeking", clearWord);
    publish({}, { speedSupported: recordingPitchSupported(media) });
    media.addEventListener("ratechange", tempo); tempo();
    if (selection === "verse" && input.timed && !melody) {
      void input.timed.timing(index, signal).then(row => {
        if (row && !signal.aborted && allowed() && generation === ticket) { words = row.words.map((word, i) => ({ ...word, word: i })); publish({}, { wordsReady: true, wordCount: row.wordCount }); }
      }).catch(() => {});
    }
    await play();
  }
  return {
    get state() { return state; }, select, play,
    pause() { generation++; wantsPlay = false; media?.pause(); clearWord(); publish({}, { status: state.playback.status === "playing" ? "ready" : state.playback.status }); },
    suspend() { drop(); publish({ suspended: true }, { status: state.verse === null ? "idle" : "ready" }); },
    setRepeat(value: boolean) { if (allowed() && !state.timingHeld) publish({}, { repeat: value }); },
    setSpeed(value: number) { if (allowed() && media && state.playback.speedSupported && validRecordingSpeed(value)) { publish({}, { speed: value }); tempo(); } },
    dispose() { closed = true; drop(); },
  };
}
