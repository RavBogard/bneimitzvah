"use client";
import { useEffect, useState } from "react";
import { NO_HOLIDAY_RECORDINGS, parseHolidayRecordings, type HolidayRecordings } from "../../../../lib/reference-audio/holiday-melody";
export type ShermetDiscovery = Readonly<{ refs: ReadonlySet<string>; holiday: HolidayRecordings }>;
let catalog: { expires: number; work: Promise<ShermetDiscovery> } | null = null;
/** One bounded metadata discovery per page interval, shared by the main text,
 * assigned reading and any lifted verse. Audio is never fetched here. The holiday
 * melodies ride in the same answer; a copy with recordings off lists none. */
export function getShermetDiscovery(): Promise<ShermetDiscovery> {
  if (catalog && catalog.expires > Date.now()) return catalog.work;
  const work = fetch("/api/shermet-audio/catalog", { signal: AbortSignal.timeout(10000), cache: "no-store", credentials: "omit", redirect: "error" })
    .then(async response => {
      if (!response.ok) throw new Error("Recording metadata unavailable");
      const text = await response.text();
      if (text.length > 2 * 1024 * 1024) throw new Error("Recording metadata unavailable");
      const value = JSON.parse(text);
      if (!Array.isArray(value.refs) || value.refs.length > 30000 || value.refs.some((ref: unknown) => typeof ref !== "string" || ref.length > 100)) throw new Error("Recording metadata unavailable");
      return { refs: new Set<string>(value.refs), holiday: value.holiday === undefined ? NO_HOLIDAY_RECORDINGS : parseHolidayRecordings(value.holiday) };
    });
  catalog = { expires: Date.now() + 60000, work };
  void work.catch(() => { if (catalog?.work === work) catalog = null; });
  return work;
}
/** The ordinary verse recordings alone. */
export const getShermetRecordingRefs = () => getShermetDiscovery().then(value => value.refs);
/** Metadata only: no remote audio is downloaded until an explicit play. */
export function useShermetRecordingAvailability(refs: readonly string[]) {
  const [available, setAvailable] = useState<ReadonlySet<string>>(new Set());
  const [holiday, setHoliday] = useState<HolidayRecordings>(NO_HOLIDAY_RECORDINGS);
  const [pending, setPending] = useState(true);
  useEffect(() => {
    let current = true; setAvailable(new Set()); setPending(true);
    void getShermetDiscovery().then(value => { if (current) { setAvailable(new Set(refs.filter(ref => value.refs.has(ref)))); setHoliday(value.holiday); setPending(false); } }).catch(() => { if (current) setPending(false); });
    return () => { current = false; };
  }, [refs]);
  return { refs: available, holiday, pending };
}
