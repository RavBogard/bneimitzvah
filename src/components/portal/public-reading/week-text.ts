"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { PortalRequestError } from "../api";
import type { StudyPage, StudyVerse } from "../workspace/study/api";
import { fetchPublicRefReading, fetchPublicText, refSource, type PublicSource } from "./api";

/**
 * The weekly home's text: the Shabbat's own server pages (fetched by date, so the CDN and the browser keep one copy for the reader, the home and
 * Lein), cut to the verses a step shows. A run of verses `[start, end)` is taken from the one or more pages it lies on.
 */
export type VerseRun = Readonly<{ verses: readonly StudyVerse[]; chapters: StudyPage["chapters"] }>;

export function usePageCache(source: PublicSource) {
  const pages = useRef(new Map<number, Promise<StudyPage>>());
  return useCallback((offset: number) => {
    let work = pages.current.get(offset);
    if (!work) { work = fetchPublicText(source, offset, new AbortController().signal); pages.current.set(offset, work); void work.catch(() => pages.current.delete(offset)); }
    return work;
  }, [source]);
}

export async function loadRun(source: PublicSource, fetchPage: (offset: number) => Promise<StudyPage>, start: number, end: number): Promise<VerseRun> {
  const { pages, verseCount } = source.passage;
  const lying = pages.filter((row, at) => row.offset < end && (pages[at + 1]?.offset ?? verseCount) > start).map(row => row.offset);
  const loaded = await Promise.all(lying.map(fetchPage));
  const verses: StudyVerse[] = [], chapters: StudyPage["chapters"] = [];
  for (let position = start; position < end; position++) {
    const page = loaded.find(row => position >= row.offset && position < row.offset + row.verses.length), verse = page?.verses[position - page.offset];
    if (!verse) throw new PortalRequestError(503);
    verses.push(verse);
  }
  const touched = new Set(verses.map(row => row.ref.replace(/:[1-9]\d*$/, "")));
  for (const page of loaded) for (const chapter of page.chapters) if (touched.has(chapter.ref) && !chapters.some(item => item.ref === chapter.ref)) chapters.push(chapter);
  return Object.freeze({ verses: Object.freeze(verses), chapters });
}

/** The verses `[start, end)` once loaded, a failure's status, or null while loading. `retry` asks again. */
export function useRun(source: PublicSource, fetchPage: (offset: number) => Promise<StudyPage>, start: number, end: number) {
  const [state, setState] = useState<{ key: string; run?: VerseRun; error?: number } | null>(null), [attempt, setAttempt] = useState(0);
  const key = `${start}|${end}|${attempt}`;
  useEffect(() => {
    let live = true;
    if (end <= start) return;
    loadRun(source, fetchPage, start, end).then(run => { if (live) setState({ key, run }); },
      error => { if (live) setState({ key, error: error instanceof PortalRequestError ? error.status : 503 }); });
    return () => { live = false; };
  }, [source, fetchPage, start, end, key]);
  const current = state?.key === key ? state : null;
  return { run: current?.run ?? null, error: current?.error ?? null, retry: useCallback(() => setAttempt(value => value + 1), []) };
}

/** A ref's own reading (the passage Read's Commentaries are read on), a failure's status, or null while loading. */
export function useRefSource(ref: string, kind: "torah" | "haftarah" = "torah") {
  const [state, setState] = useState<{ key: string; source?: PublicSource; error?: number } | null>(null), [attempt, setAttempt] = useState(0);
  const key = `${kind}|${ref}|${attempt}`;
  useEffect(() => {
    const controller = new AbortController();
    fetchPublicRefReading(ref, kind, controller.signal).then(value => { if (!controller.signal.aborted) setState({ key, source: refSource(value) }); },
      error => { if (!controller.signal.aborted) setState({ key, error: error instanceof PortalRequestError ? error.status : 503 }); });
    return () => controller.abort();
  }, [ref, kind, key]);
  const current = state?.key === key ? state : null;
  return { source: current?.source ?? null, error: current?.error ?? null, attempt, retry: useCallback(() => setAttempt(value => value + 1), []) };
}
