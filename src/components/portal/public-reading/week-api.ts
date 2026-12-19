"use client";
import { useCallback, useEffect, useState } from "react";
import { PortalRequestError } from "../api";
import { getJson } from "./api";
import { plainCredit } from "../../../lib/readings/edition-credit";
import { canonicalReadingRef } from "../../../lib/readings/reading-ref";
import { weeklyStudyGuide, type WeeklyStudyGuide } from "../../../lib/readings/weekly-sources";

/** The one public read of a weekly portion's guide, the same signed in or out. */
export const weeklyGuidePath = (slug: string) => `/api/public/weekly-guide?${new URLSearchParams([["reading", slug]]).toString()}`;
export type WeeklyGuideAnswer = Readonly<{ guide: WeeklyStudyGuide; rabbiName: string }>;

/** Exactly the public answer's shape; a 404 (no guide for this portion) is null, anything else malformed is a failure. */
export function parseWeeklyGuide(value: unknown, slug: string): WeeklyGuideAnswer {
  const row = value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  const guide = row && row.reading === slug && Object.keys(row).length === 3 ? weeklyStudyGuide(row.guide) : null, rabbiName = row ? plainCredit(row.rabbiName, 120) : null;
  if (!guide || !rabbiName || rabbiName !== row?.rabbiName) throw new PortalRequestError(503);
  return Object.freeze({ guide, rabbiName });
}
export async function fetchWeeklyGuide(slug: string, signal: AbortSignal): Promise<WeeklyGuideAnswer | null> {
  try { return parseWeeklyGuide(await getJson(weeklyGuidePath(slug), 256 * 1024, signal), slug); }
  catch (error) { if (error instanceof PortalRequestError && error.status === 404) return null; throw error; }
}

export type WeeklyGuideState = Readonly<{ answer: WeeklyGuideAnswer | null; loading: boolean; failed: boolean; retry(): void }>;
/** The guide for one portion, asked for once while the home is open; a failure can be retried. */
export function useWeeklyGuide(slug: string): WeeklyGuideState {
  const [state, setState] = useState<{ key: string; answer?: WeeklyGuideAnswer | null; failed?: boolean } | null>(null), [attempt, setAttempt] = useState(0);
  const key = `${slug}|${attempt}`;
  useEffect(() => {
    const controller = new AbortController();
    setState({ key });
    fetchWeeklyGuide(slug, controller.signal).then(answer => { if (!controller.signal.aborted) setState({ key, answer }); },
      () => { if (!controller.signal.aborted) setState({ key, failed: true }); });
    return () => controller.abort();
  }, [slug, key]);
  const current = state?.key === key ? state : null, retry = useCallback(() => setAttempt(value => value + 1), []);
  return { answer: current?.answer ?? null, loading: !current || current.answer === undefined && !current.failed, failed: Boolean(current?.failed), retry };
}

/**
 * The week's chosen verses, kept on this device only (Daniel, 2026-12-19, step 1 of the weekly home; step 2 keeps them with the account):
 * one canonical Torah ref per Shabbat date, the latest few weeks. Nothing about the person is stored.
 */
export const WEEK_PASSAGE_KEY = "crc-torah:week-passage/v1";
const KEPT_WEEKS = 6;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
function readAll(): Record<string, string> {
  try {
    const raw = JSON.parse(window.localStorage.getItem(WEEK_PASSAGE_KEY) ?? "null") as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw as Record<string, unknown>).filter((entry): entry is [string, string] => DATE.test(entry[0]) && typeof entry[1] === "string" && canonicalReadingRef(entry[1], "torah")?.ref === entry[1]));
  } catch { return {}; }
}
export function readWeekPassage(date: string): string | null { return readAll()[date] ?? null; }
export function rememberWeekPassage(date: string, ref: string | null): void {
  try {
    const all = readAll();
    if (ref) all[date] = ref; else delete all[date];
    const kept = Object.keys(all).sort().slice(-KEPT_WEEKS);
    window.localStorage.setItem(WEEK_PASSAGE_KEY, JSON.stringify(Object.fromEntries(kept.map(key => [key, all[key]]))));
  } catch { /* Storage blocked: the passage stays for this visit. */ }
}
