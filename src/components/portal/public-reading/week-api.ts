"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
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
/** The guide for one portion, asked for once while its reading is open; a failure can be retried. Null asks for nothing. */
export function useWeeklyGuide(slug: string | null): WeeklyGuideState {
  const [state, setState] = useState<{ key: string; answer?: WeeklyGuideAnswer | null; failed?: boolean } | null>(null), [attempt, setAttempt] = useState(0);
  const key = `${slug}|${attempt}`;
  useEffect(() => {
    if (!slug) return;
    const controller = new AbortController();
    setState({ key });
    fetchWeeklyGuide(slug, controller.signal).then(answer => { if (!controller.signal.aborted) setState({ key, answer }); },
      () => { if (!controller.signal.aborted) setState({ key, failed: true }); });
    return () => controller.abort();
  }, [slug, key]);
  const current = state?.key === key ? state : null, retry = useCallback(() => setAttempt(value => value + 1), []);
  if (!slug) return { answer: null, loading: false, failed: false, retry };
  return { answer: current?.answer ?? null, loading: !current || current.answer === undefined && !current.failed, failed: Boolean(current?.failed), retry };
}

/**
 * The week's chosen verses, kept on this device only (Daniel, 2026-12-19, step 1 of the weekly home; step 2 keeps them with the account):
 * one canonical Torah ref per Shabbat date, the latest few weeks. Nothing about the person is stored.
 */
export const WEEK_PASSAGE_KEY = "crc-torah:week-passage/v1";
const KEPT_WEEKS = 6;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** One value per Shabbat date under `key`; a date or value that fails `valid`, or anything unreadable, is left out. */
function readWeeks<T>(key: string, valid: (value: unknown) => value is T): Record<string, T> {
  try {
    const raw = JSON.parse(window.localStorage.getItem(key) ?? "null") as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw as Record<string, unknown>).filter((entry): entry is [string, T] => DATE.test(entry[0]) && valid(entry[1])));
  } catch { return {}; }
}
/** Sets (or, with null, drops) one date's value and keeps only the latest few weeks. */
function writeWeek<T>(key: string, valid: (value: unknown) => value is T, date: string, value: T | null): void {
  if (!DATE.test(date)) return;
  try {
    const all = readWeeks(key, valid);
    if (value !== null) all[date] = value; else delete all[date];
    const kept = Object.keys(all).sort().slice(-KEPT_WEEKS);
    window.localStorage.setItem(key, JSON.stringify(Object.fromEntries(kept.map(item => [item, all[item]]))));
  } catch { /* Storage blocked: it stays for this visit. */ }
}
const isPassage = (value: unknown): value is string => typeof value === "string" && canonicalReadingRef(value, "torah")?.ref === value;
export function readWeekPassage(date: string): string | null { return readWeeks(WEEK_PASSAGE_KEY, isPassage)[date] ?? null; }
export function rememberWeekPassage(date: string, ref: string | null): void { writeWeek(WEEK_PASSAGE_KEY, isPassage, date, ref); }

/**
 * The week's starred sources, kept on this device only (Daniel, 2026-12-19: "Mark the two or three sources you plan to use and see them gathered
 * with your verses"; a private bookmark, no sharing): per Shabbat date, the portion and each starred source's ref and verse, the same weeks as
 * the passage. Nothing about the person is stored.
 */
export const WEEK_STARS_KEY = "crc-torah:week-stars/v1";
export type WeekStar = Readonly<{ ref: string; verse: string }>;
type WeekStars = Readonly<{ reading: string; stars: readonly WeekStar[] }>;
/** No more stars a week than a guide has sources. */
const MAX_STARS = 24;
const plain = (value: unknown, maximum: number): value is string => typeof value === "string" && value.length > 0 && value.length <= maximum && !/[\x00-\x1f\x7f]/.test(value);
const isStar = (value: unknown): value is WeekStar => {
  const row = value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  return Boolean(row) && Object.keys(row!).length === 2 && plain(row!.ref, 240) && plain(row!.verse, 120);
};
const isWeekStars = (value: unknown): value is WeekStars => {
  const row = value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  return Boolean(row) && Object.keys(row!).length === 2 && plain(row!.reading, 80) && Array.isArray(row!.stars) && row!.stars.length > 0 && row!.stars.length <= MAX_STARS && row!.stars.every(isStar);
};
export const starKey = (star: WeekStar) => `${star.ref}|${star.verse}`;
/** The stars kept for this Shabbat, if they were made for this portion. */
export function readWeekStars(date: string, reading: string): readonly WeekStar[] {
  const kept = readWeeks(WEEK_STARS_KEY, isWeekStars)[date];
  return kept && kept.reading === reading ? kept.stars.map(star => Object.freeze({ ref: star.ref, verse: star.verse })) : [];
}
export function rememberWeekStars(date: string, reading: string, stars: readonly WeekStar[]): void {
  const value = stars.slice(0, MAX_STARS).map(star => ({ ref: star.ref, verse: star.verse }));
  writeWeek(WEEK_STARS_KEY, isWeekStars, date, value.length ? { reading, stars: value } : null);
}
/** The week's stars, read from this device once the home is open and written back on each change. */
export function useWeekStars(date: string, reading: string) {
  const [state, setState] = useState<{ key: string; stars: readonly WeekStar[] }>({ key: "", stars: [] }), key = `${date}|${reading}`;
  useEffect(() => { setState({ key, stars: readWeekStars(date, reading) }); }, [date, reading, key]);
  const stars = state.key === key ? state.stars : [];
  const starred = useMemo(() => new Set(stars.map(starKey)), [stars]);
  const toggle = useCallback((star: WeekStar) => setState(current => {
    const base = current.key === key ? current.stars : [], has = base.some(item => starKey(item) === starKey(star));
    const next = has ? base.filter(item => starKey(item) !== starKey(star)) : [...base, { ref: star.ref, verse: star.verse }].slice(-MAX_STARS);
    rememberWeekStars(date, reading, next);
    return { key, stars: next };
  }), [date, reading, key]);
  return { starred, toggle };
}
