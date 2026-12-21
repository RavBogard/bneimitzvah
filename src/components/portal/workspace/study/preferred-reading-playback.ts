import { createShortReadingPlayback } from "./short-main-playback";
import { createShermetPlayback, type ShermetPlaybackTiming } from "./shermet-playback";
import { preferredReadingSource } from "../../../../lib/reference-audio/reading-coverage";
import type { ReadingPlaybackState, ReadingSelection } from "./main-playback";
import type { HolidayMelody } from "../../../../lib/reference-audio/holiday-melody";

type PocketInput = Parameters<typeof createShortReadingPlayback>[0];
type Transport = Pick<ReturnType<typeof createShortReadingPlayback>, "state" | "select" | "play" | "pause" | "suspend" | "setRepeat" | "setSpeed" | "dispose">;
export function createPreferredReadingPlayback(input: PocketInput & {
  preference: "shermet" | "pockettorah"; available(): ReadonlySet<string>; canContinue(): boolean; timed?: ShermetPlaybackTiming;
  resolveAvailability?(): Promise<ReadonlySet<string>>;
  /** The holiday melody the reading's occasion plays first for a verse, where a recording covers it (holiday-melody.ts). */
  holiday?(ref: string): HolidayMelody | null;
  speeds?: Readonly<{ shermet: number; pockettorah: number }>;
}, factories = { pockettorah: createShortReadingPlayback, shermet: createShermetPlayback }) {
  let source: "shermet" | "pockettorah" = "pockettorah", fallback: ReadingPlaybackState["fallback"];
  let heard = false, closed = false;
  let selectionTurn = 0, resolvedAvailability: ReadonlySet<string> | null = null;
  let state: ReadingPlaybackState;
  // PocketTorah never plays a holiday melody, so its state never carries one.
  const publish = (next: ReadingPlaybackState) => { state = { ...next, source, fallback, ...source === "pockettorah" ? { melody: undefined } : {} }; input.onState(state); };
  const pocket = factories.pockettorah({ ...input, initialSpeed: input.speeds?.pockettorah, canContinue: () => !closed && source === "pockettorah" && input.canContinue(), onState: next => { if (!closed && source === "pockettorah") publish(next); } });
  const shermet = factories.shermet({ verses: input.verses, available: () => resolvedAvailability ?? input.available(), timed: input.timed, initialSpeed: input.speeds?.shermet, holiday: input.holiday,
    repeatEnabled: input.repeatEnabled, onEnded: input.onEnded,
    canContinue: () => !closed && source === "shermet" && input.canContinue(), onActiveWord: input.onActiveWord,
    onState(next) {
      if (closed || source !== "shermet") return;
      if (next.playback.status === "playing") heard = true;
      // Once heard, the selected voice stays fixed until another explicit
      // selection. A late media failure never swaps voices during a verse.
      if (!heard && next.verse !== null && ["error", "unavailable"].includes(next.playback.status) && input.canContinue()) {
        source = "pockettorah"; fallback = next.selection === "verse" ? "failed" : "timing"; shermet.suspend();
        void pocket.select(next.verse, next.selection);
        return;
      }
      publish(next);
    },
  });
  state = { ...pocket.state, source };
  const active = (): Transport => source === "shermet" ? shermet : pocket;
  return {
    get state() { return state; },
    async select(index: number, selection: ReadingSelection = "verse") {
      if (closed || !input.canContinue() || !input.verses[index]) return;
      // Stop both before replacing source identity, so old callbacks cannot
      // publish state for the newly selected recording.
      // Pause the current selection while discovering its next source. Keep
      // same-source decoded assets alive for a verse-to-word transition.
      active().pause(); heard = false;
      const turn = ++selectionTurn;
      if (input.preference === "shermet" && input.resolveAvailability) {
        try { resolvedAvailability = await input.resolveAvailability(); } catch { resolvedAvailability = input.available(); }
        if (closed || turn !== selectionTurn || !input.canContinue()) return;
      }
      const ref = input.verses[index].ref, ordinary = (resolvedAvailability ?? input.available()).has(ref);
      // Fallback order: the occasion's holiday melody, the ordinary Shermet recording, then PocketTorah. A word drill needs the ordinary timing.
      const covered = selection === "verse" ? ordinary || Boolean(input.holiday?.(ref)) : ordinary;
      const nextSource = preferredReadingSource(input.preference, covered && (selection === "verse" || Boolean(input.timed)));
      if (source !== nextSource) active().suspend();
      source = nextSource;
      fallback = input.preference === "shermet" && source === "pockettorah" ? covered ? "timing" : "missing" : undefined;
      await active().select(index, selection);
    },
    play: () => active().play(), pause() { selectionTurn++; active().pause(); },
    suspend() { selectionTurn++; pocket.suspend(); shermet.suspend(); },
    setRepeat: (value: boolean) => active().setRepeat(value), setSpeed: (value: number) => active().setSpeed(value),
    dispose() { closed = true; selectionTurn++; pocket.dispose(); shermet.dispose(); },
  };
}
