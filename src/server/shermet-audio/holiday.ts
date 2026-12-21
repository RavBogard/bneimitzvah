import mapping from "./holiday-melodies.json";
import catalog from "./nonverse-catalog.json";
import { parseShermetLibrary, type ShermetLibraryItem } from "../../lib/reference-audio/shermet-library";
import { isHolidayMelody, type HolidayMelody } from "../../lib/reference-audio/holiday-melody";

/** One verse in a holiday melody, joined to the library row that holds its verified recording. */
export type HolidayRecording = Readonly<{ melody: HolidayMelody; kind: "torah" | "megillah"; ref: string; itemId: string; sourceId: number; sha256: string; bytes: number; mimeType: "audio/mpeg" | "audio/wav" }>;
export const holidayKey = (melody: string, ref: string) => `${melody}\n${ref}`;

/**
 * The mapping (scripts/shermet-holiday-melodies.mjs) names library item ids only; the recording itself comes from the verified
 * library row, and a row that is missing, unavailable, ambiguous or names another verse grants nothing. The result is the whole
 * allow-list of holiday audio: no request can name any other file.
 */
export function holidayRecordingIndex(value: unknown, library: readonly ShermetLibraryItem[]): ReadonlyMap<string, HolidayRecording> {
  const out = new Map<string, HolidayRecording>();
  const rows = value && typeof value === "object" && (value as { version?: unknown }).version === 1 ? (value as { items?: unknown }).items : null;
  if (!Array.isArray(rows)) return out;
  const items = new Map(library.map(item => [item.id, item])), conflicted = new Set<string>();
  for (const row of rows as Record<string, unknown>[]) {
    if (!row || typeof row !== "object" || !isHolidayMelody(row.melody) || typeof row.ref !== "string" || typeof row.itemId !== "string" || (row.kind !== "torah" && row.kind !== "megillah")) continue;
    const item = items.get(row.itemId);
    if (!item || item.status !== "available" || item.recordings.length !== 1 || item.ref !== row.ref || item.kind !== row.kind) continue;
    const [recording] = item.recordings, key = holidayKey(row.melody, row.ref);
    // Two rows for one verse and melody: neither is offered.
    if (conflicted.has(key) || out.has(key)) { out.delete(key); conflicted.add(key); continue; }
    out.set(key, Object.freeze({ melody: row.melody, kind: row.kind, ref: row.ref, itemId: item.id, sourceId: recording.sourceId, sha256: recording.sha256, bytes: recording.bytes,
      mimeType: recording.mimeType === "audio/wav" ? "audio/wav" : "audio/mpeg" }));
  }
  return out;
}

export const HOLIDAY_RECORDINGS = holidayRecordingIndex(mapping, parseShermetLibrary(catalog));
