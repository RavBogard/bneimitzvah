import type { ReferencePlaybackState } from "../../../../lib/reference-audio/playback";
import type { HolidayMelody } from "../../../../lib/reference-audio/holiday-melody";
export type ReadingSelection = "verse" | number;
export type ReadingPlaybackState = Readonly<{ verse: number | null; selection: ReadingSelection; playback: ReferencePlaybackState; timingHeld: boolean; suspended: boolean;
  source?: "shermet" | "pockettorah"; fallback?: "missing" | "timing" | "failed";
  /** The holiday melody the cantor's recording is in, when it is not the ordinary one (holiday-melody.ts). */
  melody?: HolidayMelody;
}>;
