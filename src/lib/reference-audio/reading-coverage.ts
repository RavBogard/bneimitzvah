export type ReadingRecording = "shermet" | "pockettorah";
export const DEFAULT_READING_RECORDING: ReadingRecording = "shermet";
export type RecordingCheck = "available" | "missing" | "unknown";
export type RecordingCoverage = Readonly<{ verse: RecordingCheck; word: RecordingCheck }>;
export type PlaybackCoverage = ReadingRecording | "missing" | "unknown";
import type { HolidayMelody } from "./holiday-melody";
/** `melody`: the whole verse plays this holiday melody on the reading's occasion (holiday-melody.ts); word practice keeps the ordinary recording. */
export type VerseRecordingCoverage = Readonly<{ ref: string; verse: PlaybackCoverage; word: PlaybackCoverage; melody?: HolidayMelody }>;

export function preferredReadingSource(preference: ReadingRecording, shermetAvailable: boolean): ReadingRecording {
  return preference === "shermet" && shermetAvailable ? "shermet" : "pockettorah";
}

export function resolveReadingCoverage(shermet: RecordingCheck, pocketTorah: RecordingCheck): PlaybackCoverage {
  if (shermet === "unknown") return "unknown";
  const source = preferredReadingSource(DEFAULT_READING_RECORDING, shermet === "available");
  return source === "shermet" || pocketTorah === "available" ? source : pocketTorah;
}
